import {
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { hasPgCode } from '../common/utils/pg-error.util';
import { EventsRepository } from '../events/events.repository';
import { WaitlistService } from '../waitlist/waitlist.service';
import { CreateTicketTierDto } from './dto/create-ticket-tier.dto';
import { ListTicketTiersQueryDto } from './dto/list-ticket-tiers-query.dto';
import { UpdateTicketTierDto } from './dto/update-ticket-tier.dto';
import { TicketTiersRepository } from './ticket-tiers.repository';

@Injectable()
export class TicketTiersService {
  constructor(
    private readonly ticketTiersRepository: TicketTiersRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
    @Inject(forwardRef(() => WaitlistService))
    private readonly waitlistService: WaitlistService,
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
      const created = await this.ticketTiersRepository.create({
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
      await this.cacheService.invalidateEventDashboard(eventId);
      return created;
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Ticket tier with this name already exists for this event',
        );
      }
      throw err;
    }
  }

  async findAll(
    eventId: string,
    query: ListTicketTiersQueryDto,
    user?: AuthenticatedUser,
  ) {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const canManage =
      user?.role === 'ADMIN' ||
      (user?.role === 'ORGANIZER' && event.organizerId === user.id);

    if (event.status !== 'PUBLISHED' && !canManage) {
      throw new NotFoundException('Event not found');
    }

    return this.ticketTiersRepository.findAllByEventId(
      eventId,
      query.status,
      !canManage,
    );
  }

  async findOne(eventId: string, tierId: string, user?: AuthenticatedUser) {
    const [event, tier] = await Promise.all([
      this.eventsRepository.findById(eventId),
      this.ticketTiersRepository.findByIdAndEventId(tierId, eventId),
    ]);
    if (!event || !tier) {
      throw new NotFoundException('Ticket tier not found');
    }

    const canManage =
      user?.role === 'ADMIN' ||
      (user?.role === 'ORGANIZER' && event.organizerId === user.id);

    if ((event.status !== 'PUBLISHED' || tier.status === 'INACTIVE') && !canManage) {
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

    try {
      const { tier: updated, addedQuota } =
        await this.ticketTiersRepository.updateAtomic(tierId, eventId, {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.price !== undefined ? { price: dto.price } : {}),
          ...(dto.totalQuota !== undefined
            ? { totalQuota: dto.totalQuota }
            : {}),
          ...(dto.saleStartAt !== undefined
            ? { saleStartAt: new Date(dto.saleStartAt) }
            : {}),
          ...(dto.saleEndAt !== undefined
            ? { saleEndAt: new Date(dto.saleEndAt) }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        });
      await this.cacheService.invalidateEventDashboard(eventId);
      if (addedQuota > 0) {
        this.waitlistService.enqueueQuotaReleaseNotifications([
          { ticketTierId: tierId, quantity: addedQuota },
        ]);
      }
      return updated;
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
    await this.findOne(eventId, tierId, user);

    try {
      await this.ticketTiersRepository.deleteByIdAndEventId(tierId, eventId);
      await this.cacheService.invalidateEventDashboard(eventId);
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
