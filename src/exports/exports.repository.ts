import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, lte, SQL } from 'drizzle-orm';
import { CheckinStatus } from '../checkins/dto/list-checkin-logs-query.dto';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import {
  checkinAuditLogs,
  exportJobs,
  gates,
  tickets,
  ticketTiers,
  users,
} from '../database/schema';
import { TicketStatus } from '../tickets/dto/list-tickets-query.dto';
import { ExportType } from './dto/create-export.dto';
import { ExportStatus } from './dto/list-exports-query.dto';

@Injectable()
export class ExportsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async createJob(data: {
    requestedBy: string;
    eventId: string;
    type: ExportType;
    filters: Record<string, unknown>;
  }) {
    const [created] = await this.db
      .insert(exportJobs)
      .values({
        requestedBy: data.requestedBy,
        eventId: data.eventId,
        type: data.type,
        status: 'PROCESSING',
        filters: data.filters,
      })
      .returning();

    return created;
  }

  async markCompleted(
    jobId: string,
    totalRecords: number,
    content: string,
  ): Promise<void> {
    await this.db
      .update(exportJobs)
      .set({
        status: 'COMPLETED',
        totalRecords,
        content,
        errorMessage: null,
        completedAt: new Date(),
      })
      .where(eq(exportJobs.id, jobId));
  }

  async markFailed(jobId: string, errorMessage: string): Promise<void> {
    await this.db
      .update(exportJobs)
      .set({
        status: 'FAILED',
        errorMessage: errorMessage.slice(0, 500),
        completedAt: new Date(),
      })
      .where(eq(exportJobs.id, jobId));
  }

  async markStaleProcessingJobsFailed(staleBefore: Date): Promise<number> {
    const updated = await this.db
      .update(exportJobs)
      .set({
        status: 'FAILED',
        errorMessage: 'Export interrupted by server restart',
        completedAt: new Date(),
      })
      .where(
        and(
          eq(exportJobs.status, 'PROCESSING'),
          lte(exportJobs.createdAt, staleBefore),
        ),
      )
      .returning({ id: exportJobs.id });

    return updated.length;
  }

  async findById(jobId: string) {
    const [job] = await this.db
      .select()
      .from(exportJobs)
      .where(eq(exportJobs.id, jobId))
      .limit(1);

    return job ?? null;
  }

  async findPaginated(params: {
    page: number;
    size: number;
    requestedBy?: string;
    eventId?: string;
    type?: ExportType;
    status?: ExportStatus;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.requestedBy) {
      conditions.push(eq(exportJobs.requestedBy, params.requestedBy));
    }
    if (params.eventId) {
      conditions.push(eq(exportJobs.eventId, params.eventId));
    }
    if (params.type) {
      conditions.push(eq(exportJobs.type, params.type));
    }
    if (params.status) {
      conditions.push(eq(exportJobs.status, params.status));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select({
          jobId: exportJobs.id,
          eventId: exportJobs.eventId,
          type: exportJobs.type,
          status: exportJobs.status,
          totalRecords: exportJobs.totalRecords,
          createdAt: exportJobs.createdAt,
          completedAt: exportJobs.completedAt,
        })
        .from(exportJobs)
        .where(where)
        .orderBy(desc(exportJobs.createdAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(exportJobs).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async fetchAttendeesForExport(params: {
    eventId: string;
    status?: TicketStatus;
    tierId?: string;
    gateId?: string;
    startDate?: Date;
    endDate?: Date;
    limit: number;
  }) {
    const conditions: SQL[] = [eq(tickets.eventId, params.eventId)];

    if (params.status) conditions.push(eq(tickets.status, params.status));
    if (params.tierId) conditions.push(eq(tickets.ticketTierId, params.tierId));
    if (params.gateId) {
      conditions.push(eq(tickets.checkedInGateId, params.gateId));
    }
    if (params.startDate) {
      conditions.push(gte(tickets.createdAt, params.startDate));
    }
    if (params.endDate) {
      conditions.push(lte(tickets.createdAt, params.endDate));
    }

    return this.db
      .select({
        ticketCode: tickets.ticketCode,
        attendeeName: users.name,
        attendeeEmail: users.email,
        tierName: ticketTiers.name,
        status: tickets.status,
        checkedInAt: tickets.checkedInAt,
        gateCode: gates.code,
      })
      .from(tickets)
      .innerJoin(users, eq(tickets.userId, users.id))
      .innerJoin(ticketTiers, eq(tickets.ticketTierId, ticketTiers.id))
      .leftJoin(gates, eq(tickets.checkedInGateId, gates.id))
      .where(and(...conditions))
      .orderBy(desc(tickets.createdAt))
      .limit(params.limit);
  }

  async fetchCheckinLogsForExport(params: {
    eventId: string;
    status?: CheckinStatus;
    tierId?: string;
    gateId?: string;
    startDate?: Date;
    endDate?: Date;
    limit: number;
  }) {
    const conditions: SQL[] = [eq(checkinAuditLogs.eventId, params.eventId)];

    if (params.status) {
      conditions.push(eq(checkinAuditLogs.status, params.status));
    }
    if (params.tierId) {
      conditions.push(eq(checkinAuditLogs.ticketTierId, params.tierId));
    }
    if (params.gateId) {
      conditions.push(eq(checkinAuditLogs.gateId, params.gateId));
    }
    if (params.startDate) {
      conditions.push(gte(checkinAuditLogs.scannedAt, params.startDate));
    }
    if (params.endDate) {
      conditions.push(lte(checkinAuditLogs.scannedAt, params.endDate));
    }

    return this.db
      .select({
        id: checkinAuditLogs.id,
        ticketCode: checkinAuditLogs.ticketCode,
        status: checkinAuditLogs.status,
        reason: checkinAuditLogs.reason,
        tierName: ticketTiers.name,
        gateCode: gates.code,
        scannerEmail: users.email,
        scannedAt: checkinAuditLogs.scannedAt,
      })
      .from(checkinAuditLogs)
      .innerJoin(gates, eq(checkinAuditLogs.gateId, gates.id))
      .innerJoin(users, eq(checkinAuditLogs.scannedBy, users.id))
      .leftJoin(ticketTiers, eq(checkinAuditLogs.ticketTierId, ticketTiers.id))
      .where(and(...conditions))
      .orderBy(desc(checkinAuditLogs.scannedAt))
      .limit(params.limit);
  }
}
