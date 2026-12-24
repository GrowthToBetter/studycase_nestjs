import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { events } from './events';
import { eventTicketSchema } from './pg-schema';
import { users } from './users';

export const orderStatusEnum = eventTicketSchema.enum('order_status', [
  'PENDING',
  'PAID',
  'EXPIRED',
  'CANCELLED',
]);

export const orders = eventTicketSchema.table(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderCode: varchar('order_code', { length: 50 }).notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }),
    status: orderStatusEnum('status').default('PENDING').notNull(),
    totalAmount: bigint('total_amount', { mode: 'number' }).notNull(),
    paymentMethod: varchar('payment_method', { length: 50 }),
    paymentReference: varchar('payment_reference', { length: 128 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_orders_code').on(table.orderCode),
    uniqueIndex('uq_orders_user_idempotency_key').on(
      table.userId,
      table.idempotencyKey,
    ),
    uniqueIndex('uq_orders_payment_reference')
      .on(table.paymentReference)
      .where(sql`${table.paymentReference} IS NOT NULL`),
    check(
      'chk_orders_total_amount_non_negative',
      sql`${table.totalAmount} >= 0`,
    ),
    index('idx_orders_event_status_created').on(
      table.eventId,
      table.status,
      table.createdAt,
    ),
    index('idx_orders_user_created').on(table.userId, table.createdAt),
    index('idx_orders_status_created').on(table.status, table.createdAt),
    index('idx_orders_status_expires').on(table.status, table.expiresAt),
  ],
);
