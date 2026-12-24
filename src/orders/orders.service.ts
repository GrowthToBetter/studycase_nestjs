import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  getQrSecret,
  getWebhookSecret,
  verifyWebhookSignature,
} from '../common/utils/crypto.util';
import { EventsRepository } from '../events/events.repository';
import { WaitlistService } from '../waitlist/waitlist.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { PayOrderDto } from './dto/pay-order.dto';
import { PaymentWebhookDto } from './dto/payment-webhook.dto';
import { OrdersRepository } from './orders.repository';

@Injectable()
export class OrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersService.name);
  private expirationTimer?: NodeJS.Timeout;
  private isSweeping = false;

  constructor(
    private readonly ordersRepository: OrdersRepository,
    private readonly eventsRepository: EventsRepository,
    private readonly cacheService: CacheService,
    private readonly waitlistService: WaitlistService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    // Fail fast on startup in production if signing secrets are missing
    getQrSecret(this.configService.get<string>('QR_SECRET'));
    getWebhookSecret(this.configService.get<string>('WEBHOOK_SECRET'));

    const intervalMs = Number(
      this.configService.get<string>('ORDER_EXPIRY_SWEEP_MS') ?? 15_000,
    );
    if (intervalMs > 0) {
      this.expirationTimer = setInterval(() => {
        if (this.isSweeping) return;
        this.isSweeping = true;
        void this.expireOverdueOrders()
          .catch((err: unknown) => {
            this.logger.error(
              err instanceof Error ? err.message : 'Order expiry sweep failed',
            );
          })
          .finally(() => {
            this.isSweeping = false;
          });
      }, intervalMs);
      this.expirationTimer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.expirationTimer) {
      clearInterval(this.expirationTimer);
    }
  }

  async create(
    user: AuthenticatedUser,
    idempotencyKey: string | undefined,
    dto: CreateOrderDto,
  ) {
    const key = idempotencyKey?.trim();
    if (!key) {
      throw new BadRequestException('Idempotency-Key header is required');
    }
    if (key.length > 128) {
      throw new BadRequestException(
        'Idempotency-Key must not exceed 128 characters',
      );
    }

    const seenTiers = new Set<string>();
    for (const item of dto.items) {
      if (seenTiers.has(item.ticketTierId)) {
        throw new BadRequestException(
          'Duplicate ticketTierId in order items is not allowed',
        );
      }
      seenTiers.add(item.ticketTierId);
    }

    const ttlMinutes = Number(
      this.configService.get<string>('ORDER_TTL_MINUTES') ?? 15,
    );

    const { order, replayed } = await this.ordersRepository.createAtomic({
      userId: user.id,
      eventId: dto.eventId,
      idempotencyKey: key,
      items: dto.items,
      ttlMinutes,
    });

    if (!replayed) {
      await this.cacheService.invalidateEventDashboard(dto.eventId);
    }

    return order;
  }

  async pay(orderId: string, user: AuthenticatedUser, dto: PayOrderDto) {
    const qrSecret = getQrSecret(this.configService.get<string>('QR_SECRET'));
    const result = await this.ordersRepository.payAtomic({
      orderId,
      user,
      qrSecret,
      paymentMethod: dto.paymentMethod,
      paymentReference: dto.paymentReference,
    });

    if (result.expiredNow) {
      await this.cacheService.invalidateEventDashboard(result.eventId);
      this.waitlistService.enqueueQuotaReleaseNotifications(
        result.releasedItems,
      );
      throw new ConflictException(
        'Order cannot be paid because it is already EXPIRED',
      );
    }

    const paid = result.order;
    await this.cacheService.invalidateEventDashboard(paid.eventId);

    return {
      id: paid.id,
      orderCode: paid.orderCode,
      status: paid.status,
      totalAmount: paid.totalAmount,
      paidAt: paid.paidAt,
      updatedAt: paid.updatedAt,
    };
  }

  async handlePaymentWebhook(
    signature: string | undefined,
    timestamp: string | undefined,
    rawBody: string,
    dto: PaymentWebhookDto,
  ) {
    const webhookSecret = getWebhookSecret(
      this.configService.get<string>('WEBHOOK_SECRET'),
    );

    if (
      !verifyWebhookSignature(rawBody, timestamp, signature, webhookSecret)
    ) {
      throw new UnauthorizedException('Invalid or expired webhook signature');
    }

    const qrSecret = getQrSecret(this.configService.get<string>('QR_SECRET'));
    const result = await this.ordersRepository.payAtomic({
      orderId: dto.orderId,
      qrSecret,
      paymentMethod: dto.paymentMethod,
      paymentReference: dto.paymentReference,
    });

    if (result.expiredNow) {
      await this.cacheService.invalidateEventDashboard(result.eventId);
      this.waitlistService.enqueueQuotaReleaseNotifications(
        result.releasedItems,
      );
      throw new ConflictException(
        'Order cannot be paid because it is already EXPIRED',
      );
    }

    const paid = result.order;
    await this.cacheService.invalidateEventDashboard(paid.eventId);

    return {
      id: paid.id,
      orderCode: paid.orderCode,
      status: paid.status,
      totalAmount: paid.totalAmount,
      paidAt: paid.paidAt,
      updatedAt: paid.updatedAt,
    };
  }

  async findAll(user: AuthenticatedUser, query: ListOrdersQueryDto) {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;

    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException(
        'Invalid date range: endDate must be after startDate',
      );
    }

    const page = query.page ?? 1;
    const size = query.size ?? 10;

    const { items, totalItems } = await this.ordersRepository.findPaginated({
      page,
      size,
      userId:
        user.role !== 'ADMIN' && user.role !== 'ORGANIZER'
          ? user.id
          : undefined,
      organizerId: user.role === 'ORGANIZER' ? user.id : undefined,
      eventId: query.eventId,
      status: query.status,
      tierId: query.tierId,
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

  async findOne(orderId: string, user: AuthenticatedUser) {
    const order = await this.ordersRepository.findByIdWithItems(orderId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (user.role !== 'ADMIN' && order.userId !== user.id) {
      if (user.role === 'ORGANIZER') {
        const event = await this.eventsRepository.findById(order.eventId);
        if (event?.organizerId === user.id) {
          return order;
        }
      }
      throw new ForbiddenException(
        'Forbidden: you do not have permission to view this order',
      );
    }

    return order;
  }

  async cancel(orderId: string, user: AuthenticatedUser) {
    const result = await this.ordersRepository.cancelAtomic(orderId, user);
    if (result.expiredNow) {
      await this.cacheService.invalidateEventDashboard(result.eventId);
      this.waitlistService.enqueueQuotaReleaseNotifications(
        result.releasedItems,
      );
      throw new ConflictException(
        'Order cannot be cancelled because it is already EXPIRED',
      );
    }

    await this.cacheService.invalidateEventDashboard(result.cancelled.eventId);
    this.waitlistService.enqueueQuotaReleaseNotifications(result.releasedItems);
    return {
      id: result.cancelled.id,
      orderCode: result.cancelled.orderCode,
      status: result.cancelled.status,
      updatedAt: result.cancelled.updatedAt,
    };
  }

  async expireOverdueOrders(): Promise<number> {
    const batchSize = 50;
    const maxBatches = 20;
    let totalExpired = 0;

    for (let batch = 0; batch < maxBatches; batch++) {
      const { eventIds, releasedItems } =
        await this.ordersRepository.expireOverdueOrders(batchSize);

      if (eventIds.length === 0) break;

      totalExpired += eventIds.length;
      await this.cacheService.invalidateEventDashboards(eventIds);
      this.waitlistService.enqueueQuotaReleaseNotifications(releasedItems);

      if (eventIds.length < batchSize) break;
    }

    return totalExpired;
  }
}
