import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  SQL,
} from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { events, waitlistEntries } from '../database/schema';
import { WaitlistStatus } from './dto/list-waitlist-query.dto';

@Injectable()
export class WaitlistRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(data: {
    eventId: string;
    ticketTierId: string;
    userId: string;
    quantity: number;
  }) {
    const [created] = await this.db
      .insert(waitlistEntries)
      .values(data)
      .returning();
    return created;
  }

  async findPaginated(params: {
    page: number;
    size: number;
    userId?: string;
    organizerId?: string;
    eventId?: string;
    tierId?: string;
    status?: WaitlistStatus;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.userId) {
      conditions.push(eq(waitlistEntries.userId, params.userId));
    }
    if (params.organizerId) {
      conditions.push(
        exists(
          this.db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.id, waitlistEntries.eventId),
                eq(events.organizerId, params.organizerId),
              ),
            ),
        ),
      );
    }
    if (params.eventId) {
      conditions.push(eq(waitlistEntries.eventId, params.eventId));
    }
    if (params.tierId) {
      conditions.push(eq(waitlistEntries.ticketTierId, params.tierId));
    }
    if (params.status) {
      conditions.push(eq(waitlistEntries.status, params.status));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select({
          id: waitlistEntries.id,
          eventId: waitlistEntries.eventId,
          ticketTierId: waitlistEntries.ticketTierId,
          userId: waitlistEntries.userId,
          quantity: waitlistEntries.quantity,
          status: waitlistEntries.status,
          notifiedAt: waitlistEntries.notifiedAt,
          createdAt: waitlistEntries.createdAt,
        })
        .from(waitlistEntries)
        .where(where)
        .orderBy(desc(waitlistEntries.createdAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(waitlistEntries).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async notifyWaitingByReleasedQuota(
    releasedByTier: Map<string, number>,
  ): Promise<
    Array<{ id: string; userId: string; eventId: string; ticketTierId: string }>
  > {
    const tierIds = [...releasedByTier.keys()];
    if (tierIds.length === 0) return [];

    return this.db.transaction(async (tx) => {
      const waitingRows = await tx
        .select({
          id: waitlistEntries.id,
          userId: waitlistEntries.userId,
          eventId: waitlistEntries.eventId,
          ticketTierId: waitlistEntries.ticketTierId,
          quantity: waitlistEntries.quantity,
        })
        .from(waitlistEntries)
        .where(
          and(
            inArray(waitlistEntries.ticketTierId, tierIds),
            eq(waitlistEntries.status, 'WAITING'),
          ),
        )
        .orderBy(asc(waitlistEntries.createdAt))
        .for('update', { skipLocked: true });

      if (waitingRows.length === 0) return [];

      const remaining = new Map(releasedByTier);
      const selected: Array<{
        id: string;
        userId: string;
        eventId: string;
        ticketTierId: string;
      }> = [];

      for (const row of waitingRows) {
        const available = remaining.get(row.ticketTierId) ?? 0;
        if (available < row.quantity) continue;

        selected.push({
          id: row.id,
          userId: row.userId,
          eventId: row.eventId,
          ticketTierId: row.ticketTierId,
        });
        remaining.set(row.ticketTierId, available - row.quantity);
      }

      if (selected.length === 0) return [];

      await tx
        .update(waitlistEntries)
        .set({ status: 'NOTIFIED', notifiedAt: new Date() })
        .where(
          inArray(
            waitlistEntries.id,
            selected.map((s) => s.id),
          ),
        );

      return selected;
    });
  }
}
