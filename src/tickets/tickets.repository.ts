import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, exists, gte, lte, SQL } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import {
  events,
  gates,
  gateStaffAssignments,
  tickets,
} from '../database/schema';
import { TicketStatus } from './dto/list-tickets-query.dto';

@Injectable()
export class TicketsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findPaginated(params: {
    page: number;
    size: number;
    userId?: string;
    organizerId?: string;
    staffId?: string;
    eventId?: string;
    orderId?: string;
    status?: TicketStatus;
    tierId?: string;
    gateId?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.userId) conditions.push(eq(tickets.userId, params.userId));
    if (params.organizerId) {
      conditions.push(
        exists(
          this.db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.id, tickets.eventId),
                eq(events.organizerId, params.organizerId),
              ),
            ),
        ),
      );
    }
    if (params.staffId) {
      conditions.push(
        exists(
          this.db
            .select({ id: gates.id })
            .from(gates)
            .innerJoin(
              gateStaffAssignments,
              eq(gateStaffAssignments.gateId, gates.id),
            )
            .where(
              and(
                eq(gates.eventId, tickets.eventId),
                eq(gateStaffAssignments.staffId, params.staffId),
              ),
            ),
        ),
      );
    }
    if (params.eventId) conditions.push(eq(tickets.eventId, params.eventId));
    if (params.orderId) conditions.push(eq(tickets.orderId, params.orderId));
    if (params.status) conditions.push(eq(tickets.status, params.status));
    if (params.tierId) {
      conditions.push(eq(tickets.ticketTierId, params.tierId));
    }
    if (params.gateId) {
      conditions.push(eq(tickets.checkedInGateId, params.gateId));
    }
    if (params.startDate) {
      conditions.push(gte(tickets.createdAt, params.startDate));
    }
    if (params.endDate) {
      conditions.push(lte(tickets.createdAt, params.endDate));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select({
          id: tickets.id,
          ticketCode: tickets.ticketCode,
          qrPayload: tickets.qrPayload,
          orderId: tickets.orderId,
          orderItemId: tickets.orderItemId,
          eventId: tickets.eventId,
          ticketTierId: tickets.ticketTierId,
          userId: tickets.userId,
          status: tickets.status,
          checkedInAt: tickets.checkedInAt,
          checkedInGateId: tickets.checkedInGateId,
          createdAt: tickets.createdAt,
        })
        .from(tickets)
        .where(where)
        .orderBy(desc(tickets.createdAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(tickets).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findById(id: string) {
    const [ticket] = await this.db
      .select()
      .from(tickets)
      .where(eq(tickets.id, id))
      .limit(1);

    return ticket ?? null;
  }

  async isStaffAssignedToEvent(
    staffId: string,
    eventId: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: gates.id })
      .from(gates)
      .innerJoin(
        gateStaffAssignments,
        eq(gateStaffAssignments.gateId, gates.id),
      )
      .where(
        and(
          eq(gates.eventId, eventId),
          eq(gateStaffAssignments.staffId, staffId),
        ),
      )
      .limit(1);

    return Boolean(row);
  }
}
