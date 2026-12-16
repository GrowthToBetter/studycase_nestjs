import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { EventsRepository } from '../events/events.repository';
import { CreateGateDto } from './dto/create-gate.dto';
import { ListGatesQueryDto } from './dto/list-gates-query.dto';
import { UpdateGateDto } from './dto/update-gate.dto';
import { GatesRepository } from './gates.repository';

function hasPgCode(err: unknown, code: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === code || e.cause?.code === code;
}

@Injectable()
export class GatesService {
  constructor(
    private readonly gatesRepository: GatesRepository,
    private readonly eventsRepository: EventsRepository,
  ) {}

  async create(eventId: string, user: AuthenticatedUser, dto: CreateGateDto) {
    await this.assertEventManageable(eventId, user);

    try {
      return await this.gatesRepository.create({
        eventId,
        name: dto.name.trim(),
        code: dto.code.trim(),
        location: dto.location ?? null,
        isActive: dto.isActive ?? true,
      });
    } catch (err) {
      if (hasPgCode(err, '23505')) {
        throw new ConflictException(
          'Gate with this code already exists for this event',
        );
      }
      throw err;
    }
  }

  async findAll(eventId: string, query: ListGatesQueryDto) {
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const isActive =
      query.isActive === undefined ? undefined : query.isActive === 'true';

    return this.gatesRepository.findAllByEventId(eventId, isActive);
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
      return await this.gatesRepository.update(gateId, eventId, {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.code !== undefined ? { code: dto.code.trim() } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      });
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
