import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { EventsRepository } from '../events/events.repository';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';
import { TicketsRepository } from './tickets.repository';

@Injectable()
export class TicketsService {
  constructor(
    private readonly ticketsRepository: TicketsRepository,
    private readonly eventsRepository: EventsRepository,
  ) {}

  async findAll(user: AuthenticatedUser, query: ListTicketsQueryDto) {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'Invalid date range: endDate must be after startDate',
      );
    }

    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const { items, totalItems } = await this.ticketsRepository.findPaginated({
      page,
      size,
      userId: user.role === 'ATTENDEE' ? user.id : undefined,
      organizerId: user.role === 'ORGANIZER' ? user.id : undefined,
      eventId: query.eventId,
      orderId: query.orderId,
      status: query.status,
      tierId: query.tierId,
      gateId: query.gateId,
      startDate,
      endDate,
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

  async findOne(id: string, user: AuthenticatedUser) {
    const ticket = await this.ticketsRepository.findById(id);
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (
      user.role !== 'ADMIN' &&
      user.role !== 'STAFF' &&
      ticket.userId !== user.id
    ) {
      if (user.role === 'ORGANIZER') {
        const event = await this.eventsRepository.findById(ticket.eventId);
        if (event?.organizerId === user.id) {
          return ticket;
        }
      }
      throw new ForbiddenException(
        'Forbidden: you do not have permission to view this ticket',
      );
    }

    return ticket;
  }
}
