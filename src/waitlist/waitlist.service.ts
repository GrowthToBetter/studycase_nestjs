import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { hasPgCode } from '../common/utils/pg-error.util';
import { EventsRepository } from '../events/events.repository';
import { TicketTiersRepository } from '../ticket-tiers/ticket-tiers.repository';
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import { ListWaitlistQueryDto } from './dto/list-waitlist-query.dto';
import { WaitlistRepository } from './waitlist.repository';

@Injectable()
export class WaitlistService implements OnModuleDestroy {
  private readonly logger = new Logger(WaitlistService.name);
  private readonly pendingJobs = new Set<Promise<void>>();

  constructor(
    private readonly waitlistRepository: WaitlistRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly ticketTiersRepository: TicketTiersRepository,
  ) {}

  async onModuleDestroy(): Promise<void> {
    if (this.pendingJobs.size > 0) {
      await Promise.allSettled([...this.pendingJobs]);
    }
  }

  async join(
    eventId: string,
    tierId: string,
    user: AuthenticatedUser,
    dto: JoinWaitlistDto,
  ) {
    const [event, tier] = await Promise.all([
      this.eventsRepository.findById(eventId),
      this.ticketTiersRepository.findByIdAndEventId(tierId, eventId),
    ]);

    if (!event) {
      throw new NotFoundException('Event not found');
    }
    if (event.status !== 'PUBLISHED') {
      throw new UnprocessableEntityException(
        'Event is not open for waitlist registration',
      );
    }
    if (!tier) {
      throw new NotFoundException('Ticket tier not found');
    }
    if (tier.status !== 'SOLD_OUT' && tier.availableQuota > 0) {
      throw new UnprocessableEntityException(
        'Waitlist is only available when the ticket tier is sold out',
      );
    }

    try {
      return await this.waitlistRepository.create({
        eventId,
        ticketTierId: tierId,
        userId: user.id,
        quantity: dto.quantity ?? 1,
      });
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'User is already on the waitlist for this tier',
        );
      }
      throw err;
    }
  }

  async findAll(user: AuthenticatedUser, query: ListWaitlistQueryDto) {
    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const { items, totalItems } = await this.waitlistRepository.findPaginated({
      page,
      size,
      userId:
        user.role !== 'ADMIN' && user.role !== 'ORGANIZER'
          ? user.id
          : undefined,
      organizerId: user.role === 'ORGANIZER' ? user.id : undefined,
      eventId: query.eventId,
      tierId: query.tierId,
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

  enqueueQuotaReleaseNotifications(
    releasedItems: Array<{ ticketTierId: string; quantity: number }>,
  ): void {
    if (releasedItems.length === 0) return;

    const job = new Promise<void>((resolve) => {
      setImmediate(() => {
        void this.processQuotaReleaseNotifications(releasedItems)
          .catch((err: unknown) => {
            this.logger.error(
              err instanceof Error
                ? `Waitlist notify failed: ${err.message}`
                : 'Waitlist notify failed',
            );
          })
          .finally(resolve);
      });
    });

    this.pendingJobs.add(job);
    void job.finally(() => this.pendingJobs.delete(job));
  }

  async processQuotaReleaseNotifications(
    releasedItems: Array<{ ticketTierId: string; quantity: number }>,
  ): Promise<number> {
    const releasedByTier = new Map<string, number>();
    for (const item of releasedItems) {
      releasedByTier.set(
        item.ticketTierId,
        (releasedByTier.get(item.ticketTierId) ?? 0) + item.quantity,
      );
    }

    const notified =
      await this.waitlistRepository.notifyWaitingByReleasedQuota(
        releasedByTier,
      );

    for (const entry of notified) {
      this.logger.log(
        `Async waitlist notification dispatched: entry=${entry.id} user=${entry.userId} tier=${entry.ticketTierId}`,
      );
    }

    return notified.length;
  }
}
