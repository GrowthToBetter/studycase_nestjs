import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CheckinStatus } from '../checkins/dto/list-checkin-logs-query.dto';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { checkinStatusEnum, ticketStatusEnum } from '../database/schema';
import { EventsRepository } from '../events/events.repository';
import { TicketStatus } from '../tickets/dto/list-tickets-query.dto';
import { CreateExportDto } from './dto/create-export.dto';
import { ListExportsQueryDto } from './dto/list-exports-query.dto';
import { ExportsRepository } from './exports.repository';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str =
    value instanceof Date
      ? value.toISOString()
      : typeof value === 'string' ||
          typeof value === 'number' ||
          typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value);

  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

const DEFAULT_EXPORT_MAX_ROWS = 10_000;
const MAX_EXPORT_BYTES = 5 * 1024 * 1024;
const STALE_EXPORT_MS = 5 * 60_000;
const MAX_CONCURRENT_EXPORTS = 3;

@Injectable()
export class ExportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExportsService.name);
  private readonly pendingJobs = new Set<Promise<void>>();
  private readonly waitQueue: Array<() => void> = [];
  private activeExports = 0;

  constructor(
    private readonly exportsRepository: ExportsRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const recovered = await this.exportsRepository.markStaleProcessingJobsFailed(
      new Date(Date.now() - STALE_EXPORT_MS),
    );
    if (recovered > 0) {
      this.logger.warn(
        `Recovered ${recovered} stale PROCESSING export job(s) to FAILED on startup`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pendingJobs.size > 0) {
      await Promise.allSettled([...this.pendingJobs]);
    }
  }

  async requestExport(user: AuthenticatedUser, dto: CreateExportDto) {
    const event = await this.eventsRepository.findById(dto.eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (user.role === 'ORGANIZER' && event.organizerId !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to export data for this event',
      );
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : undefined;
    const endDate = dto.endDate ? new Date(dto.endDate) : undefined;
    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'Invalid date range: endDate must be after startDate',
      );
    }

    if (dto.status) {
      const allowed: readonly string[] =
        dto.type === 'ATTENDEES'
          ? ticketStatusEnum.enumValues
          : checkinStatusEnum.enumValues;

      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Invalid status filter for ${dto.type} export`,
        );
      }
    }

    const job = await this.exportsRepository.createJob({
      requestedBy: user.id,
      eventId: dto.eventId,
      type: dto.type,
      filters: {
        status: dto.status ?? null,
        tierId: dto.tierId ?? null,
        gateId: dto.gateId ?? null,
        startDate: dto.startDate ?? null,
        endDate: dto.endDate ?? null,
      },
    });

    this.enqueueJob(job.id, dto, startDate, endDate);

    return {
      jobId: job.id,
      eventId: job.eventId,
      type: job.type,
      status: job.status,
      createdAt: job.createdAt,
    };
  }

  async findAll(user: AuthenticatedUser, query: ListExportsQueryDto) {
    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const { items, totalItems } = await this.exportsRepository.findPaginated({
      page,
      size,
      requestedBy: user.role === 'ADMIN' ? undefined : user.id,
      eventId: query.eventId,
      type: query.type,
      status: query.status,
    });

    const totalPage = totalItems === 0 ? 0 : Math.ceil(totalItems / size);

    return {
      items,
      paging: {
        page,
        size,
        total_page: totalPage,
        total_items: totalItems,
      },
    };
  }

  async findOne(jobId: string, user: AuthenticatedUser) {
    const job = await this.exportsRepository.findById(jobId);
    if (!job) {
      throw new NotFoundException('Export job not found');
    }

    if (user.role !== 'ADMIN' && job.requestedBy !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to view this export job',
      );
    }

    return {
      jobId: job.id,
      eventId: job.eventId,
      type: job.type,
      status: job.status,
      totalRecords: job.totalRecords,
      content: job.content,
      errorMessage: job.errorMessage,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    };
  }

  private async acquireExportSlot(): Promise<void> {
    if (this.activeExports < MAX_CONCURRENT_EXPORTS) {
      this.activeExports++;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
    this.activeExports++;
  }

  private releaseExportSlot(): void {
    this.activeExports = Math.max(0, this.activeExports - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private enqueueJob(
    jobId: string,
    dto: CreateExportDto,
    startDate?: Date,
    endDate?: Date,
  ): void {
    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        void this.acquireExportSlot()
          .then(() =>
            this.processExportJob(jobId, dto, startDate, endDate).finally(
              () => this.releaseExportSlot(),
            ),
          )
          .finally(resolve);
      });
    });

    this.pendingJobs.add(task);
    void task.finally(() => this.pendingJobs.delete(task));
  }

  private async processExportJob(
    jobId: string,
    dto: CreateExportDto,
    startDate?: Date,
    endDate?: Date,
  ): Promise<void> {
    const maxRows = Number(
      this.configService.get<string>('EXPORT_MAX_ROWS') ??
        DEFAULT_EXPORT_MAX_ROWS,
    );

    try {
      if (dto.type === 'ATTENDEES') {
        const rows = await this.exportsRepository.fetchAttendeesForExport({
          eventId: dto.eventId,
          status: dto.status as TicketStatus | undefined,
          tierId: dto.tierId,
          gateId: dto.gateId,
          startDate,
          endDate,
          limit: maxRows + 1,
        });

        if (rows.length > maxRows) {
          throw new Error(
            `Export exceeds maximum limit of ${maxRows} rows; narrow your filters`,
          );
        }

        const csv = buildCsv(
          [
            'ticketCode',
            'attendeeName',
            'attendeeEmail',
            'tierName',
            'status',
            'checkedInAt',
            'gateCode',
          ],
          rows.map((r) => [
            r.ticketCode,
            r.attendeeName,
            r.attendeeEmail,
            r.tierName,
            r.status,
            r.checkedInAt,
            r.gateCode,
          ]),
        );

        if (Buffer.byteLength(csv, 'utf8') > MAX_EXPORT_BYTES) {
          throw new Error(
            'Export payload exceeds 5MB limit; narrow your filters',
          );
        }

        await this.exportsRepository.markCompleted(jobId, rows.length, csv);
        return;
      }

      const rows = await this.exportsRepository.fetchCheckinLogsForExport({
        eventId: dto.eventId,
        status: dto.status as CheckinStatus | undefined,
        tierId: dto.tierId,
        gateId: dto.gateId,
        startDate,
        endDate,
        limit: maxRows + 1,
      });

      if (rows.length > maxRows) {
        throw new Error(
          `Export exceeds maximum limit of ${maxRows} rows; narrow your filters`,
        );
      }

      const csv = buildCsv(
        [
          'id',
          'ticketCode',
          'status',
          'reason',
          'tierName',
          'gateCode',
          'scannerEmail',
          'scannedAt',
        ],
        rows.map((r) => [
          r.id,
          r.ticketCode,
          r.status,
          r.reason,
          r.tierName,
          r.gateCode,
          r.scannerEmail,
          r.scannedAt,
        ]),
      );

      if (Buffer.byteLength(csv, 'utf8') > MAX_EXPORT_BYTES) {
        throw new Error(
          'Export payload exceeds 5MB limit; narrow your filters',
        );
      }

      await this.exportsRepository.markCompleted(jobId, rows.length, csv);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export job failed';
      this.logger.error(`Export job ${jobId} failed: ${msg}`);
      await this.exportsRepository.markFailed(jobId, msg);
    }
  }
}
