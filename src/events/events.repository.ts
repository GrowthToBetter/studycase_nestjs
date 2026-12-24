import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, ilike, or, SQL } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { events } from '../database/schema';
import { EventStatus } from './dto/create-event.dto';

@Injectable()
export class EventsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(data: {
    organizerId: string;
    title: string;
    description: string | null;
    venue: string;
    startAt: Date;
    endAt: Date;
    status: EventStatus;
  }) {
    const [created] = await this.db.insert(events).values(data).returning();
    return created;
  }

  async findPaginated(params: {
    page: number;
    size: number;
    status?: EventStatus;
    search?: string;
    publishedOnly?: boolean;
    visibleOrganizerId?: string;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.publishedOnly) {
      conditions.push(eq(events.status, 'PUBLISHED'));
    } else if (params.visibleOrganizerId) {
      const visibilityCond = or(
        eq(events.status, 'PUBLISHED'),
        eq(events.organizerId, params.visibleOrganizerId),
      );
      if (visibilityCond) {
        conditions.push(visibilityCond);
      }
    }

    if (params.status) {
      conditions.push(eq(events.status, params.status));
    }
    if (params.search) {
      const escaped = params.search.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      const pattern = `%${escaped}%`;
      const searchCond = or(
        ilike(events.title, pattern),
        ilike(events.venue, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select({
          id: events.id,
          organizerId: events.organizerId,
          title: events.title,
          venue: events.venue,
          startAt: events.startAt,
          endAt: events.endAt,
          status: events.status,
          createdAt: events.createdAt,
        })
        .from(events)
        .where(where)
        .orderBy(desc(events.createdAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(events).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findById(id: string) {
    const [event] = await this.db
      .select()
      .from(events)
      .where(eq(events.id, id))
      .limit(1);

    return event ?? null;
  }

  async update(
    id: string,
    data: Partial<{
      title: string;
      description: string | null;
      venue: string;
      startAt: Date;
      endAt: Date;
      status: EventStatus;
    }>,
  ) {
    const [updated] = await this.db
      .update(events)
      .set(data)
      .where(eq(events.id, id))
      .returning();

    return updated;
  }

  async deleteById(id: string): Promise<void> {
    await this.db.delete(events).where(eq(events.id, id));
  }
}
