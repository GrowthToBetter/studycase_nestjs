import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { EventsRepository } from '../events/events.repository';
import { CreateTicketTierDto } from './dto/create-ticket-tier.dto';
import { ListTicketTiersQueryDto } from './dto/list-ticket-tiers-query.dto';
import { UpdateTicketTierDto } from './dto/update-ticket-tier.dto';
import { TicketTiersRepository } from './ticket-tiers.repository';

function hasPgCode(err: unknown, code: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === code || e.cause?.code === code;
}

@Injectable()
export class TicketTiersService {
  constructor(
    private readonly ticketTiersRepository: TicketTiersRepository,
    private readonly eventsRepository: EventsRepository,
  ) {}

  async create(
    eventId: string,
    user: AuthenticatedUser,
    dto: CreateTicketTierDto,
  ) {
    await this.assertEventManageable(eventId, user);

    const saleStartAt = dto.saleStartAt ? new Date(dto.saleStartAt) : null;
    const saleEndAt = dto.saleEndAt ? new Date(dto.saleEndAt) : null;
    this.assertValidSaleWindow(saleStartAt, saleEndAt);

    try {
      return await this.ticketTiersRepository.create({
        eventId,
        name: dto.name.trim(),
        description: dto.description ?? null,
        price: dto.price,
        totalQuota: dto.totalQuota,
        availableQuota: dto.totalQuota,
        saleStartAt,
        saleEndAt,
        status: dto.status ?? 'ACTIVE',
      });
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Ticket tier with this name already exists for this event',
        );
      }
      throw err;
    }
  }

  async findAll(eventId: string, query: ListTicketTiersQueryDto) {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    return this.ticketTiersRepository.findAllByEventId(eventId, query.status);
  }

  async findOne(eventId: string, tierId: string) {
    const tier = await this.ticketTiersRepository.findByIdAndEventId(
      tierId,
      eventId,
    );
    if (!tier) {
      throw new NotFoundException('Ticket tier not found');
    }

    return tier;
  }

  async update(
    eventId: string,
    tierId: string,
    user: AuthenticatedUser,
    dto: UpdateTicketTierDto,
  ) {
    await this.assertEventManageable(eventId, user);
    const existing = await this.findOne(eventId, tierId);

    const saleStartAt =
      dto.saleStartAt !== undefined
        ? new Date(dto.saleStartAt)
        : existing.saleStartAt;
    const saleEndAt =
      dto.saleEndAt !== undefined
        ? new Date(dto.saleEndAt)
        : existing.saleEndAt;
    this.assertValidSaleWindow(saleStartAt, saleEndAt);

    let availableQuota: number | undefined;
    if (dto.totalQuota !== undefined) {
      const usedQuota = existing.totalQuota - existing.availableQuota;
      if (dto.totalQuota < usedQuota) {
        throw new UnprocessableEntityException(
          'totalQuota cannot be less than already reserved or sold quota',
        );
      }
      availableQuota = dto.totalQuota - usedQuota;
    }

    try {
      return await this.ticketTiersRepository.update(tierId, eventId, {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.totalQuota !== undefined
          ? { totalQuota: dto.totalQuota, availableQuota }
          : {}),
        ...(dto.saleStartAt !== undefined ? { saleStartAt } : {}),
        ...(dto.saleEndAt !== undefined ? { saleEndAt } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      });
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Ticket tier with this name already exists for this event',
        );
      }
      throw err;
    }
  }

  async remove(eventId: string, tierId: string, user: AuthenticatedUser) {
    await this.assertEventManageable(eventId, user);
    await this.findOne(eventId, tierId);

    try {
      await this.ticketTiersRepository.deleteByIdAndEventId(tierId, eventId);
      return { id: tierId };
    } catch (err) {
      if (hasPgCode(err, '23503')) {
        throw new ConflictException(
          'Cannot delete ticket tier that still has related orders or tickets',
        );
      }
      throw err;
    }
  }

  private async assertEventManageable(
    eventId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (user.role !== 'ADMIN' && event.organizerId !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to manage this event',
      );
    }
  }

  private assertValidSaleWindow(
    saleStartAt: Date | null,
    saleEndAt: Date | null,
  ): void {
    if (saleStartAt && saleEndAt && saleEndAt <= saleStartAt) {
      throw new UnprocessableEntityException(
        'saleEndAt must be after saleStartAt',
      );
    }
  }
}
