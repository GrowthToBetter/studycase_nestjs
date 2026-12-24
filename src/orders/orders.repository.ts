import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  lte,
  SQL,
  sql,
} from 'drizzle-orm';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { signQrPayload } from '../common/utils/crypto.util';
import { getPgConstraint, hasPgCode } from '../common/utils/pg-error.util';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import {
  events,
  orderItems,
  orders,
  tickets,
  ticketTiers,
} from '../database/schema';
import { OrderStatus } from './dto/list-orders-query.dto';

function generateCode(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = randomBytes(6).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${randPart}`;
}

function hashOrderRequest(
  eventId: string,
  sortedItems: Array<{ ticketTierId: string; quantity: number }>,
): string {
  return createHash('sha256')
    .update(JSON.stringify({ eventId, items: sortedItems }))
    .digest('hex');
}

@Injectable()
export class OrdersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findByUserAndIdempotencyKey(userId: string, idempotencyKey: string) {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.userId, userId),
          eq(orders.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    if (!order) return null;

    const items = await this.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    return { ...order, items };
  }

  async createAtomic(params: {
    userId: string;
    eventId: string;
    idempotencyKey: string;
    items: Array<{ ticketTierId: string; quantity: number }>;
    ttlMinutes: number;
  }) {
    const sortedItems = [...params.items].sort((a, b) =>
      a.ticketTierId.localeCompare(b.ticketTierId),
    );
    const tierIds = sortedItems.map((i) => i.ticketTierId);
    const requestHash = hashOrderRequest(params.eventId, sortedItems);

    const maxCodeRetries = 3;
    for (let attempt = 1; attempt <= maxCodeRetries; attempt++) {
      try {
        return await this.db.transaction(async (tx) => {
          const [existingOrder] = await tx
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.userId, params.userId),
                eq(orders.idempotencyKey, params.idempotencyKey),
              ),
            )
            .limit(1);

          if (existingOrder) {
            if (
              existingOrder.requestHash &&
              existingOrder.requestHash !== requestHash
            ) {
              throw new ConflictException(
                'Idempotency-Key has already been used with a different request payload',
              );
            }
            const existingItems = await tx
              .select()
              .from(orderItems)
              .where(eq(orderItems.orderId, existingOrder.id));
            return {
              order: { ...existingOrder, items: existingItems },
              replayed: true,
            };
          }

          const [event] = await tx
            .select()
            .from(events)
            .where(eq(events.id, params.eventId))
            .limit(1);

          if (!event) {
            throw new NotFoundException('Event not found');
          }
          if (event.status !== 'PUBLISHED') {
            throw new UnprocessableEntityException(
              'Event is not open for booking',
            );
          }

          const lockedTiers = await tx
            .select()
            .from(ticketTiers)
            .where(
              and(
                eq(ticketTiers.eventId, params.eventId),
                inArray(ticketTiers.id, tierIds),
              ),
            )
            .orderBy(asc(ticketTiers.id))
            .for('update');

          if (lockedTiers.length !== tierIds.length) {
            throw new NotFoundException('Ticket tier not found for this event');
          }

          const tierMap = new Map(lockedTiers.map((t) => [t.id, t]));
          const now = new Date();
          let totalAmount = 0;

          const preparedItems: Array<{
            ticketTierId: string;
            quantity: number;
            unitPrice: number;
            subtotal: number;
            newAvailableQuota: number;
            newStatus: 'ACTIVE' | 'INACTIVE' | 'SOLD_OUT';
          }> = [];

          for (const item of sortedItems) {
            const tier = tierMap.get(item.ticketTierId)!;

            if (tier.status === 'INACTIVE') {
              throw new UnprocessableEntityException(
                `Ticket tier "${tier.name}" is not available for purchase`,
              );
            }
            if (tier.saleStartAt && now < tier.saleStartAt) {
              throw new UnprocessableEntityException(
                `Sale for ticket tier "${tier.name}" has not started yet`,
              );
            }
            if (tier.saleEndAt && now > tier.saleEndAt) {
              throw new UnprocessableEntityException(
                `Sale for ticket tier "${tier.name}" has ended`,
              );
            }
            if (
              tier.status === 'SOLD_OUT' ||
              tier.availableQuota < item.quantity
            ) {
              throw new ConflictException(
                'Insufficient ticket quota for selected tier',
              );
            }

            const subtotal = tier.price * item.quantity;
            const newAvailableQuota = tier.availableQuota - item.quantity;
            totalAmount += subtotal;
            if (!Number.isSafeInteger(totalAmount)) {
              throw new UnprocessableEntityException(
                'Order total exceeds safe integer limit',
              );
            }
            preparedItems.push({
              ticketTierId: tier.id,
              quantity: item.quantity,
              unitPrice: tier.price,
              subtotal,
              newAvailableQuota,
              newStatus: newAvailableQuota === 0 ? 'SOLD_OUT' : tier.status,
            });
          }

          await this.batchUpdateTierQuotas(
            tx,
            preparedItems.map((item) => ({
              id: item.ticketTierId,
              availableQuota: item.newAvailableQuota,
              status: item.newStatus,
            })),
          );

          const expiresAt = new Date(now.getTime() + params.ttlMinutes * 60_000);

          const [createdOrder] = await tx
            .insert(orders)
            .values({
              orderCode: generateCode('ORD'),
              userId: params.userId,
              eventId: params.eventId,
              idempotencyKey: params.idempotencyKey,
              requestHash,
              status: 'PENDING',
              totalAmount,
              expiresAt,
            })
            .returning();

          const createdItems = await tx
            .insert(orderItems)
            .values(
              preparedItems.map((item) => ({
                orderId: createdOrder.id,
                ticketTierId: item.ticketTierId,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                subtotal: item.subtotal,
              })),
            )
            .returning();

          return {
            order: { ...createdOrder, items: createdItems },
            replayed: false,
          };
        });
      } catch (err) {
        if (hasPgCode(err, '23505')) {
          const constraint = getPgConstraint(err);
          if (constraint === 'uq_orders_code' && attempt < maxCodeRetries) {
            continue;
          }
          if (
            !constraint ||
            constraint === 'uq_orders_user_idempotency_key'
          ) {
            const existing = await this.findByUserAndIdempotencyKey(
              params.userId,
              params.idempotencyKey,
            );
            if (existing) {
              if (
                existing.requestHash &&
                existing.requestHash !== requestHash
              ) {
                throw new ConflictException(
                  'Idempotency-Key has already been used with a different request payload',
                );
              }
              return { order: existing, replayed: true };
            }
          }
        }
        throw err;
      }
    }

    throw new ConflictException('Failed to allocate unique order code');
  }

  async payAtomic(params: {
    orderId: string;
    user?: AuthenticatedUser;
    qrSecret: string;
    paymentMethod?: string;
    paymentReference?: string;
  }) {
    try {
      const result = await this.db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, params.orderId))
          .for('update');

        if (!order) {
          throw new NotFoundException('Order not found');
        }

        if (params.user) {
          await this.assertCanAccessOrder(tx, order, params.user);
        }

        const now = new Date();

        if (order.status === 'PENDING' && order.expiresAt <= now) {
          const releasedItems = await this.releaseOrderQuota(tx, order.id);
          await tx
            .update(orders)
            .set({ status: 'EXPIRED' })
            .where(eq(orders.id, order.id));
          return {
            expiredNow: true as const,
            eventId: order.eventId,
            releasedItems,
          };
        }

        if (order.status !== 'PENDING') {
          throw new ConflictException(
            `Order cannot be paid because it is already ${order.status}`,
          );
        }

        const [event] = await tx
          .select({ status: events.status })
          .from(events)
          .where(eq(events.id, order.eventId))
          .limit(1);

        if (!event || event.status !== 'PUBLISHED') {
          throw new UnprocessableEntityException(
            'Order cannot be paid because the event is not PUBLISHED',
          );
        }

        const normalizedPaymentMethod = params.paymentMethod?.trim() || null;
        const normalizedPaymentReference =
          params.paymentReference?.trim() || null;

        const [paidOrder] = await tx
          .update(orders)
          .set({
            status: 'PAID',
            paidAt: now,
            paymentMethod: normalizedPaymentMethod,
            paymentReference: normalizedPaymentReference,
          })
          .where(eq(orders.id, order.id))
          .returning();

        const items = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, order.id));

        const ticketsToInsert = items.flatMap((item) =>
          Array.from({ length: item.quantity }, () => {
            const ticketCode = generateCode('TKT');
            return {
              ticketCode,
              qrPayload: signQrPayload(ticketCode, params.qrSecret),
              orderId: order.id,
              orderItemId: item.id,
              eventId: order.eventId,
              ticketTierId: item.ticketTierId,
              userId: order.userId,
              status: 'VALID' as const,
            };
          }),
        );

        if (ticketsToInsert.length > 0) {
          await tx.insert(tickets).values(ticketsToInsert);
        }

        return { expiredNow: false as const, order: paidOrder };
      });

      return result;
    } catch (err) {
      if (
        hasPgCode(err, '23505') &&
        getPgConstraint(err) === 'uq_orders_payment_reference'
      ) {
        throw new ConflictException('Payment reference has already been used');
      }
      throw err;
    }
  }

  async cancelAtomic(orderId: string, user: AuthenticatedUser) {
    return this.db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .for('update');

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      await this.assertCanAccessOrder(tx, order, user);

      const now = new Date();
      if (order.status === 'PENDING' && order.expiresAt <= now) {
        const releasedItems = await this.releaseOrderQuota(tx, order.id);
        await tx
          .update(orders)
          .set({ status: 'EXPIRED' })
          .where(eq(orders.id, order.id));
        return {
          expiredNow: true as const,
          eventId: order.eventId,
          releasedItems,
        };
      }

      if (order.status !== 'PENDING') {
        throw new ConflictException('Only PENDING orders can be cancelled');
      }

      const releasedItems = await this.releaseOrderQuota(tx, order.id);

      const [cancelled] = await tx
        .update(orders)
        .set({ status: 'CANCELLED' })
        .where(eq(orders.id, order.id))
        .returning({
          id: orders.id,
          eventId: orders.eventId,
          orderCode: orders.orderCode,
          status: orders.status,
          updatedAt: orders.updatedAt,
        });

      return { expiredNow: false as const, cancelled, releasedItems };
    });
  }

  async expireOverdueOrders(limit = 50): Promise<{
    eventIds: string[];
    releasedItems: Array<{ ticketTierId: string; quantity: number }>;
  }> {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const overdue = await tx
        .select({ id: orders.id, eventId: orders.eventId })
        .from(orders)
        .where(and(eq(orders.status, 'PENDING'), lte(orders.expiresAt, now)))
        .limit(limit)
        .for('update', { skipLocked: true });

      if (overdue.length === 0) return { eventIds: [], releasedItems: [] };

      const orderIds = overdue.map((o) => o.id);
      const items = await tx
        .select({
          ticketTierId: orderItems.ticketTierId,
          quantity: orderItems.quantity,
        })
        .from(orderItems)
        .where(inArray(orderItems.orderId, orderIds));

      await this.restoreQuotaBatch(tx, items);

      await tx
        .update(orders)
        .set({ status: 'EXPIRED' })
        .where(inArray(orders.id, orderIds));

      return {
        eventIds: overdue.map((o) => o.eventId),
        releasedItems: items,
      };
    });
  }

  async findPaginated(params: {
    page: number;
    size: number;
    userId?: string;
    organizerId?: string;
    eventId?: string;
    status?: OrderStatus;
    tierId?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.userId) conditions.push(eq(orders.userId, params.userId));
    if (params.organizerId) {
      conditions.push(
        exists(
          this.db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.id, orders.eventId),
                eq(events.organizerId, params.organizerId),
              ),
            ),
        ),
      );
    }
    if (params.eventId) conditions.push(eq(orders.eventId, params.eventId));
    if (params.status) conditions.push(eq(orders.status, params.status));
    if (params.startDate) {
      conditions.push(gte(orders.createdAt, params.startDate));
    }
    if (params.endDate) {
      conditions.push(lte(orders.createdAt, params.endDate));
    }
    if (params.tierId) {
      conditions.push(
        exists(
          this.db
            .select({ id: orderItems.id })
            .from(orderItems)
            .where(
              and(
                eq(orderItems.orderId, orders.id),
                eq(orderItems.ticketTierId, params.tierId),
              ),
            ),
        ),
      );
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select({
          id: orders.id,
          orderCode: orders.orderCode,
          userId: orders.userId,
          eventId: orders.eventId,
          status: orders.status,
          totalAmount: orders.totalAmount,
          expiresAt: orders.expiresAt,
          paidAt: orders.paidAt,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(where)
        .orderBy(desc(orders.createdAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(orders).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }

  async findByIdWithItems(orderId: string) {
    const [orderRows, itemRows] = await Promise.all([
      this.db.select().from(orders).where(eq(orders.id, orderId)).limit(1),
      this.db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId)),
    ]);

    const order = orderRows[0];
    if (!order) return null;

    return { ...order, items: itemRows };
  }

  private async releaseOrderQuota(
    tx: Parameters<Parameters<DrizzleDB['transaction']>[0]>[0],
    orderId: string,
  ): Promise<Array<{ ticketTierId: string; quantity: number }>> {
    const items = await tx
      .select({
        ticketTierId: orderItems.ticketTierId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    await this.restoreQuotaBatch(tx, items);
    return items;
  }

  private async restoreQuotaBatch(
    tx: Parameters<Parameters<DrizzleDB['transaction']>[0]>[0],
    items: Array<{ ticketTierId: string; quantity: number }>,
  ): Promise<void> {
    if (items.length === 0) return;

    const qtyByTier = new Map<string, number>();
    for (const item of items) {
      qtyByTier.set(
        item.ticketTierId,
        (qtyByTier.get(item.ticketTierId) ?? 0) + item.quantity,
      );
    }

    const sortedTierIds = [...qtyByTier.keys()].sort();
    const lockedTiers = await tx
      .select()
      .from(ticketTiers)
      .where(inArray(ticketTiers.id, sortedTierIds))
      .orderBy(asc(ticketTiers.id))
      .for('update');

    const updates = lockedTiers.map((tier) => {
      const releaseQty = qtyByTier.get(tier.id) ?? 0;
      const newAvailable = Math.min(
        tier.totalQuota,
        tier.availableQuota + releaseQty,
      );
      return {
        id: tier.id,
        availableQuota: newAvailable,
        status:
          tier.status === 'SOLD_OUT' && newAvailable > 0
            ? ('ACTIVE' as const)
            : tier.status,
      };
    });

    await this.batchUpdateTierQuotas(tx, updates);
  }

  private async batchUpdateTierQuotas(
    tx: Parameters<Parameters<DrizzleDB['transaction']>[0]>[0],
    updates: Array<{
      id: string;
      availableQuota: number;
      status: 'ACTIVE' | 'INACTIVE' | 'SOLD_OUT';
    }>,
  ): Promise<void> {
    if (updates.length === 0) return;

    const quotaCases = sql.join(
      updates.map((u) => sql`WHEN ${u.id}::uuid THEN ${u.availableQuota}::int`),
      sql` `,
    );
    const statusCases = sql.join(
      updates.map(
        (u) =>
          sql`WHEN ${u.id}::uuid THEN ${u.status}::event_ticket.ticket_tier_status`,
      ),
      sql` `,
    );

    await tx
      .update(ticketTiers)
      .set({
        availableQuota: sql`CASE ${ticketTiers.id} ${quotaCases} END`,
        status: sql`CASE ${ticketTiers.id} ${statusCases} END`,
      })
      .where(
        inArray(
          ticketTiers.id,
          updates.map((u) => u.id),
        ),
      );
  }

  private async assertCanAccessOrder(
    tx: Parameters<Parameters<DrizzleDB['transaction']>[0]>[0],
    order: { userId: string; eventId: string },
    user: AuthenticatedUser,
  ): Promise<void> {
    if (user.role === 'ADMIN' || order.userId === user.id) return;

    if (user.role === 'ORGANIZER') {
      const [event] = await tx
        .select({ organizerId: events.organizerId })
        .from(events)
        .where(eq(events.id, order.eventId))
        .limit(1);

      if (event?.organizerId === user.id) return;
    }

    throw new ForbiddenException(
      'Forbidden: you do not have permission to access this order',
    );
  }
}
