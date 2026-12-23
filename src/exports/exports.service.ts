import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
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

@Injectable()
export class ExportsService implements OnModuleDestroy {
  private readonly logger = new Logger(ExportsService.name);
  private readonly pendingJobs = new Set<Promise<void>>();

  constructor(
    private readonly exportsRepository: ExportsRepository,
    private readonly eventsRepository: EventsRepository,
  ) {}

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

  private enqueueJob(
    jobId: string,
    dto: CreateExportDto,
    startDate?: Date,
    endDate?: Date,
  ): void {
    const task = new Promise<void>((resolve) => {
      setImmediate(() => {
        void this.processExportJob(jobId, dto, startDate, endDate).finally(
          resolve,
        );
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
    try {
      if (dto.type === 'ATTENDEES') {
        const rows = await this.exportsRepository.fetchAttendeesForExport({
          eventId: dto.eventId,
          status: dto.status as TicketStatus | undefined,
          tierId: dto.tierId,
          gateId: dto.gateId,
          startDate,
          endDate,
        });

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
      });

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

      await this.exportsRepository.markCompleted(jobId, rows.length, csv);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export job failed';
      this.logger.error(`Export job ${jobId} failed: ${msg}`);
      await this.exportsRepository.markFailed(jobId, msg);
    }
  }
}
