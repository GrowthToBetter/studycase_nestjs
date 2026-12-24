import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import {
  AuthenticatedUser,
  isGateStaffRole,
} from '../common/decorators/auth.decorators';
import { hasPgCode } from '../common/utils/pg-error.util';
import { EventsRepository } from '../events/events.repository';
import {
  AssignGateStaffDto,
  AssignGateTiersDto,
} from './dto/assign-gate.dto';
import { CreateGateDto } from './dto/create-gate.dto';
import { ListGatesQueryDto } from './dto/list-gates-query.dto';
import { UpdateGateDto } from './dto/update-gate.dto';
import { GatesRepository } from './gates.repository';

@Injectable()
export class GatesService {
  constructor(
    private readonly gatesRepository: GatesRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
  ) {}

  async create(eventId: string, user: AuthenticatedUser, dto: CreateGateDto) {
    await this.assertEventManageable(eventId, user);

    try {
      const created = await this.gatesRepository.create({
        eventId,
        name: dto.name.trim(),
        code: dto.code.trim(),
        location: dto.location ?? null,
        isActive: dto.isActive ?? true,
      });
      await this.cacheService.invalidateEventDashboard(eventId);
      return created;
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Gate with this code already exists for this event',
        );
      }
      throw err;
    }
  }

  async findAll(
    eventId: string,
    user: AuthenticatedUser,
    query: ListGatesQueryDto,
  ) {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (user.role === 'ORGANIZER' && event.organizerId !== user.id) {
      throw new ForbiddenException(
        'Forbidden: you do not have permission to view gates for this event',
      );
    }

    const isActive =
      query.isActive === undefined ? undefined : query.isActive === 'true';

    return this.gatesRepository.findAllByEventId(
      eventId,
      isActive,
      isGateStaffRole(user.role) ? user.id : undefined,
    );
  }

  async update(
    eventId: string,
    gateId: string,
    user: AuthenticatedUser,
    dto: UpdateGateDto,
  ) {
    await this.assertEventManageable(eventId, user);

    const existing = await this.gatesRepository.findByIdAndEventId(
      gateId,
      eventId,
    );
    if (!existing) {
      throw new NotFoundException('Gate not found');
    }

    try {
      const updated = await this.gatesRepository.update(gateId, eventId, {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      });
      await this.cacheService.invalidateEventDashboard(eventId);
      return updated;
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Gate with this code already exists for this event',
        );
      }
      throw err;
    }
  }

  async remove(eventId: string, gateId: string, user: AuthenticatedUser) {
    await this.assertEventManageable(eventId, user);

    const existing = await this.gatesRepository.findByIdAndEventId(
      gateId,
      eventId,
    );
    if (!existing) {
      throw new NotFoundException('Gate not found');
    }

    try {
      await this.gatesRepository.deleteByIdAndEventId(gateId, eventId);
      await this.cacheService.invalidateEventDashboard(eventId);
      return { id: gateId };
    } catch (err) {
      if (hasPgCode(err, '23503')) {
        throw new ConflictException(
          'Cannot delete gate that still has related check-in logs',
        );
      }
      throw err;
    }
  }

  async assignTiers(
    eventId: string,
    gateId: string,
    user: AuthenticatedUser,
    dto: AssignGateTiersDto,
  ) {
    await this.assertEventManageable(eventId, user);
    const gate = await this.gatesRepository.findByIdAndEventId(gateId, eventId);
    if (!gate) {
      throw new NotFoundException('Gate not found');
    }

    const assigned = await this.gatesRepository.replaceAllowedTiers(
      gateId,
      eventId,
      dto.ticketTierIds,
    );
    if (dto.ticketTierIds.length > 0 && assigned.length === 0) {
      throw new BadRequestException(
        'One or more ticketTierIds do not belong to this event',
      );
    }

    return { gateId, ticketTierIds: assigned };
  }

  async assignStaff(
    eventId: string,
    gateId: string,
    user: AuthenticatedUser,
    dto: AssignGateStaffDto,
  ) {
    await this.assertEventManageable(eventId, user);
    const gate = await this.gatesRepository.findByIdAndEventId(gateId, eventId);
    if (!gate) {
      throw new NotFoundException('Gate not found');
    }

    const assigned = await this.gatesRepository.replaceAssignedStaff(
      gateId,
      dto.staffIds,
    );
    if (assigned === null) {
      throw new BadRequestException(
        'One or more staffIds do not exist or do not have STAFF/GATE_STAFF role',
      );
    }

    return { gateId, staffIds: assigned };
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
}
