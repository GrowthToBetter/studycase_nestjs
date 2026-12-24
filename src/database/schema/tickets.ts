import {
  index,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { events } from './events';
import { gates } from './gates';
import { orderItems } from './order-items';
import { orders } from './orders';
import { eventTicketSchema } from './pg-schema';
import { ticketTiers } from './ticket-tiers';
import { users } from './users';

export const ticketStatusEnum = eventTicketSchema.enum('ticket_status', [
  'VALID',
  'CHECKED_IN',
  'CANCELLED',
  'REVOKED',
]);

export const tickets = eventTicketSchema.table(
  'tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketCode: varchar('ticket_code', { length: 64 }).notNull(),
    qrPayload: varchar('qr_payload', { length: 255 }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    ticketTierId: uuid('ticket_tier_id')
      .notNull()
      .references(() => ticketTiers.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: ticketStatusEnum('status').default('VALID').notNull(),
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    checkedInGateId: uuid('checked_in_gate_id').references(() => gates.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_tickets_code').on(table.ticketCode),
    index('idx_tickets_order_id').on(table.orderId),
    index('idx_tickets_order_item_id').on(table.orderItemId),
    index('idx_tickets_user_created').on(table.userId, table.createdAt),
    index('idx_tickets_status_created').on(table.status, table.createdAt),
    index('idx_tickets_event_status_created').on(
      table.eventId,
      table.status,
      table.createdAt,
    ),
    index('idx_tickets_event_tier_status').on(
      table.eventId,
      table.ticketTierId,
      table.status,
    ),
    index('idx_tickets_event_gate').on(table.eventId, table.checkedInGateId),
  ],
);
