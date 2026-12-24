import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import {
  AuthenticatedUser,
  isGateStaffRole,
} from '../common/decorators/auth.decorators';
import { getQrSecret } from '../common/utils/crypto.util';
import { CheckinsRepository } from './checkins.repository';
import { ListCheckinLogsQueryDto } from './dto/list-checkin-logs-query.dto';
import { ScanTicketDto } from './dto/scan-ticket.dto';

@Injectable()
export class CheckinsService {
  constructor(
    private readonly checkinsRepository: CheckinsRepository,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
  ) {}

  async scan(user: AuthenticatedUser, dto: ScanTicketDto) {
    const qrPayload = dto.qrPayload?.trim();
    const ticketCode = dto.ticketCode?.trim();

    if (!qrPayload && !ticketCode) {
      throw new BadRequestException(
        'Either qrPayload or ticketCode (ADMIN only) must be provided',
      );
    }

    if (!qrPayload && user.role !== 'ADMIN') {
      throw new BadRequestException(
        'Signed qrPayload is required for ticket check-in',
      );
    }

    const qrSecret = getQrSecret(this.configService.get<string>('QR_SECRET'));
    const result = await this.checkinsRepository.scanAtomic({
      eventId: dto.eventId,
      gateId: dto.gateId,
      ticketCode,
      qrPayload,
      qrSecret,
      scannedBy: user.id,
      scannerRole: user.role,
    });

    if (result.outcome === 'SUCCESS') {
      await this.cacheService.invalidateEventDashboard(dto.eventId);
      return result.data;
    }

    if (result.outcome === 'INVALID_TICKET') {
      throw new NotFoundException(result.message);
    }

    if (result.outcome === 'ALREADY_CHECKED_IN') {
      throw new ConflictException(result.message);
    }

    throw new UnprocessableEntityException(result.message);
  }

  async findLogs(user: AuthenticatedUser, query: ListCheckinLogsQueryDto) {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'Invalid date range: endDate must be after startDate',
      );
    }

    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const { items, totalItems } = await this.checkinsRepository.findLogsPaginated(
      {
        page,
        size,
        organizerId: user.role === 'ORGANIZER' ? user.id : undefined,
        staffId: isGateStaffRole(user.role) ? user.id : undefined,
        eventId: query.eventId,
        status: query.status,
        tierId: query.tierId,
        gateId: query.gateId,
        startDate,
        endDate,
      },
    );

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
}
