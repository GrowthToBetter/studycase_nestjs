import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, eq, ne, SQL } from 'drizzle-orm';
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

  async findAllByEventId(
    eventId: string,
    status?: TicketTierStatus,
    excludeInactive = false,
  ) {
    const conditions: SQL[] = [eq(ticketTiers.eventId, eventId)];
    if (status) {
      conditions.push(eq(ticketTiers.status, status));
    }
    if (excludeInactive) {
      conditions.push(ne(ticketTiers.status, 'INACTIVE'));
    }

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
      .where(and(...conditions))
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

  async updateAtomic(
    id: string,
    eventId: string,
    dto: {
      name?: string;
      description?: string | null;
      price?: number;
      totalQuota?: number;
      saleStartAt?: Date | null;
      saleEndAt?: Date | null;
      status?: TicketTierStatus;
    },
  ) {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(ticketTiers)
        .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)))
        .for('update');

      if (!existing) {
        throw new NotFoundException('Ticket tier not found');
      }

      const saleStartAt =
        dto.saleStartAt !== undefined ? dto.saleStartAt : existing.saleStartAt;
      const saleEndAt =
        dto.saleEndAt !== undefined ? dto.saleEndAt : existing.saleEndAt;
      if (saleStartAt && saleEndAt && saleEndAt <= saleStartAt) {
        throw new UnprocessableEntityException(
          'saleEndAt must be after saleStartAt',
        );
      }

      let availableQuota: number | undefined;
      let nextStatus: TicketTierStatus | undefined = dto.status;

      if (dto.totalQuota !== undefined) {
        const usedQuota = existing.totalQuota - existing.availableQuota;
        if (dto.totalQuota < usedQuota) {
          throw new UnprocessableEntityException(
            'totalQuota cannot be less than already reserved or sold quota',
          );
        }
        availableQuota = dto.totalQuota - usedQuota;
        if (nextStatus === undefined) {
          if (availableQuota === 0 && existing.status === 'ACTIVE') {
            nextStatus = 'SOLD_OUT';
          } else if (availableQuota > 0 && existing.status === 'SOLD_OUT') {
            nextStatus = 'ACTIVE';
          }
        }
      }

      const [updated] = await tx
        .update(ticketTiers)
        .set({
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.totalQuota !== undefined
            ? { totalQuota: dto.totalQuota, availableQuota }
            : {}),
          ...(dto.saleStartAt !== undefined ? { saleStartAt } : {}),
          ...(dto.saleEndAt !== undefined ? { saleEndAt } : {}),
          ...(nextStatus !== undefined ? { status: nextStatus } : {}),
        })
        .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)))
        .returning();

      const addedQuota =
        (existing.status === 'SOLD_OUT' || existing.availableQuota === 0) &&
        updated.availableQuota > existing.availableQuota
          ? updated.availableQuota - existing.availableQuota
          : 0;

      return { tier: updated, addedQuota };
    });
  }

  async deleteByIdAndEventId(id: string, eventId: string): Promise<void> {
    await this.db
      .delete(ticketTiers)
      .where(and(eq(ticketTiers.id, id), eq(ticketTiers.eventId, eventId)));
  }
}
