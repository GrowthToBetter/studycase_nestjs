import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { ticketTiers } from '../database/schema';
import { TicketTierStatus } from './dto/create-ticket-tier.dto';

@Injectable()
export class TicketTiersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(data: {
    eventId: string;
    name: string;
    description: string | null;
    price: number;
    totalQuota: number;
    availableQuota: number;
    saleStartAt: Date | null;
    saleEndAt: Date | null;
    status: TicketTierStatus;
  }) {
    const [created] = await this.db
      .insert(ticketTiers)
      .values(data)
      .returning();

    return created;
  }

  async findAllByEventId(eventId: string, status?: TicketTierStatus) {
    const where = status
      ? and(eq(ticketTiers.eventId, eventId), eq(ticketTiers.status, status))
      : eq(ticketTiers.eventId, eventId);

    return this.db
      .select({
        id: ticketTiers.id,
        eventId: ticketTiers.eventId,
        name: ticketTiers.name,
        price: ticketTiers.price,
        totalQuota: ticketTiers.totalQuota,
        availableQuota: ticketTiers.availableQuota,
        status: ticketTiers.status,
        createdAt: ticketTiers.createdAt,
      })
      .from(ticketTiers)
      .where(where)
      .orderBy(asc(ticketTiers.createdAt));
  }

  async findByIdAndEventId(id: string, eventId: string) {
    const [tier] = await this.db
      .select()
      .from(ticketTiers)
      .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)))
      .limit(1);

    return tier ?? null;
  }

  async update(
    id: string,
    eventId: string,
    data: Partial<{
      name: string;
      description: string | null;
      price: number;
      totalQuota: number;
      availableQuota: number;
      saleStartAt: Date | null;
      saleEndAt: Date | null;
      status: TicketTierStatus;
    }>,
  ) {
    const [updated] = await this.db
      .update(ticketTiers)
      .set(data)
      .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)))
      .returning();

    return updated;
  }

  async deleteByIdAndEventId(id: string, eventId: string): Promise<void> {
    await this.db
      .delete(ticketTiers)
      .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)));
  }
}
