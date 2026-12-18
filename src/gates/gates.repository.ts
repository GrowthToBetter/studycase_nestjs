import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { gates } from '../database/schema';

@Injectable()
export class GatesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(data: {
    eventId: string;
    name: string;
    code: string;
    location: string | null;
    isActive: boolean;
  }) {
    const [created] = await this.db.insert(gates).values(data).returning();
    return created;
  }

  async findAllByEventId(eventId: string, isActive?: boolean) {
    const where =
      isActive !== undefined
        ? and(eq(gates.eventId, eventId), eq(gates.isActive, isActive))
        : eq(gates.eventId, eventId);

    return this.db
      .select({
        id: gates.id,
        eventId: gates.eventId,
        name: gates.name,
        code: gates.code,
        location: gates.location,
        isActive: gates.isActive,
        createdAt: gates.createdAt,
      })
      .from(gates)
      .where(where)
      .orderBy(asc(gates.createdAt));
  }

  async findByIdAndEventId(id: string, eventId: string) {
    const [gate] = await this.db
      .select()
      .from(gates)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)))
      .limit(1);

    return gate ?? null;
  }

  async update(
    id: string,
    eventId: string,
    data: Partial<{
      name: string;
      code: string;
      location: string | null;
      isActive: boolean;
    }>,
  ) {
    const [updated] = await this.db
      .update(gates)
      .set(data)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)))
      .returning();

    return updated;
  }

  async deleteByIdAndEventId(id: string, eventId: string): Promise<void> {
    await this.db
      .delete(gates)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)));
  }
}
