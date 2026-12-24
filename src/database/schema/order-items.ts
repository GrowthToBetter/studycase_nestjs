import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { orders } from './orders';
import { eventTicketSchema } from './pg-schema';
import { ticketTiers } from './ticket-tiers';

export const orderItems = eventTicketSchema.table(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    ticketTierId: uuid('ticket_tier_id')
      .notNull()
      .references(() => ticketTiers.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPrice: bigint('unit_price', { mode: 'number' }).notNull(),
    subtotal: bigint('subtotal', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_order_items_order_tier').on(
      table.orderId,
      table.ticketTierId,
    ),
    index('idx_order_items_tier_id').on(table.ticketTierId),
    check('chk_order_items_quantity_positive', sql`${table.quantity} >= 1`),
    check(
      'chk_order_items_unit_price_non_negative',
      sql`${table.unitPrice} >= 0`,
    ),
    check(
      'chk_order_items_subtotal_non_negative',
      sql`${table.subtotal} >= 0`,
    ),
  ],
);
