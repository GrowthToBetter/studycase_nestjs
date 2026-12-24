import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { hasPgCode } from '../common/utils/pg-error.util';
import { CreateEventDto } from './dto/create-event.dto';
import { ListEventsQueryDto } from './dto/list-events-query.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventsRepository } from './events.repository';

@Injectable()
export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
  ) {}

  async create(organizerId: string, dto: CreateEventDto) {
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);

    if (endAt <= startAt) {
      throw new UnprocessableEntityException('endAt must be after startAt');
    }

    return this.eventsRepository.create({
      organizerId,
      title: dto.title.trim(),
      description: dto.description ?? null,
      venue: dto.venue.trim(),
      startAt,
      endAt,
      status: dto.status ?? 'DRAFT',
    });
  }

  async findAll(query: ListEventsQueryDto, user?: AuthenticatedUser) {
    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const isAdmin = user?.role === 'ADMIN';
    const isOrganizer = user?.role === 'ORGANIZER';

    const { items, totalItems } = await this.eventsRepository.findPaginated({
      page,
      size,
      status: query.status,
      search: query.search?.trim() || undefined,
      publishedOnly: !isAdmin && !isOrganizer,
      visibleOrganizerId: isOrganizer ? user.id : undefined,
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

  async findOne(id: string, user?: AuthenticatedUser) {
    const event = await this.eventsRepository.findById(id);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (
      event.status !== 'PUBLISHED' &&
      user?.role !== 'ADMIN' &&
      event.organizerId !== user?.id
    ) {
      throw new NotFoundException('Event not found');
    }

    return event;
  }

  async update(id: string, user: AuthenticatedUser, dto: UpdateEventDto) {
    const existing = await this.eventsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Event not found');
    }
    this.assertCanManage(existing.organizerId, user);

    const startAt = dto.startAt ? new Date(dto.startAt) : existing.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : existing.endAt;

    if (endAt <= startAt) {
      throw new UnprocessableEntityException('endAt must be after startAt');
    }

    return this.eventsRepository.update(id, {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.description !== undefined
        ? { description: dto.description }
        : {}),
      ...(dto.venue !== undefined ? { venue: dto.venue.trim() } : {}),
      ...(dto.startAt !== undefined ? { startAt } : {}),
      ...(dto.endAt !== undefined ? { endAt } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    });
  }

  async remove(id: string, user: AuthenticatedUser) {
    const existing = await this.eventsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Event not found');
    }
    this.assertCanManage(existing.organizerId, user);

    try {
      await this.eventsRepository.deleteById(id);
      await this.cacheService.invalidateEventDashboard(id);
      return { id };
    } catch (err) {
      if (hasPgCode(err, '23503')) {
        throw new ConflictException(
          'Cannot delete event that still has related orders or records',
        );
      }
      throw err;
    }
  }

  private assertCanManage(organizerId: string, user: AuthenticatedUser): void {
    if (user.role !== 'ADMIN' && organizerId !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to modify this event',
      );
    }
  }
}
