import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { EventsRepository } from '../events/events.repository';
import {
  DashboardRepository,
  EventDashboardMetrics,
} from './dashboard.repository';

@Injectable()
export class DashboardService {
  private readonly inFlight = new Map<string, Promise<EventDashboardMetrics>>();

  constructor(
    private readonly dashboardRepository: DashboardRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
  ) {}

  async getEventDashboard(
    eventId: string,
    user: AuthenticatedUser,
  ): Promise<EventDashboardMetrics> {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (user.role === 'ORGANIZER' && event.organizerId !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to view this event dashboard',
      );
    }

    const cacheKey = this.cacheService.getDashboardKey(eventId);
    const cached = await this.cacheService.get<EventDashboardMetrics>(cacheKey);
    if (cached) {
      return cached;
    }

    const existing = this.inFlight.get(eventId);
    if (existing) {
      return existing;
    }

    const loader = (async () => {
      const metrics = await this.dashboardRepository.getEventMetrics(eventId);
      const ttlSeconds = Number(
        this.configService.get<string>('DASHBOARD_CACHE_TTL_SECONDS') ?? 60,
      );
      await this.cacheService.set(cacheKey, metrics, ttlSeconds);
      return metrics;
    })().finally(() => {
      this.inFlight.delete(eventId);
    });

    this.inFlight.set(eventId, loader);
    return loader;
  }
}
