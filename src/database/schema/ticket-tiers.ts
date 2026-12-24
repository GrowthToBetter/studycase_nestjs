import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { events } from './events';
import { eventTicketSchema } from './pg-schema';

export const ticketTierStatusEnum = eventTicketSchema.enum(
  'ticket_tier_status',
  ['ACTIVE', 'INACTIVE', 'SOLD_OUT'],
);

export const ticketTiers = eventTicketSchema.table(
  'ticket_tiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    price: bigint('price', { mode: 'number' }).notNull(),
    totalQuota: integer('total_quota').notNull(),
    availableQuota: integer('available_quota').notNull(),
    saleStartAt: timestamp('sale_start_at', { withTimezone: true }),
    saleEndAt: timestamp('sale_end_at', { withTimezone: true }),
    status: ticketTierStatusEnum('status').default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_ticket_tiers_event_name').on(table.eventId, table.name),
    index('idx_ticket_tiers_event_status').on(table.eventId, table.status),
    check('chk_ticket_tiers_price_non_negative', sql`${table.price} >= 0`),
    check(
      'chk_ticket_tiers_total_quota_positive',
      sql`${table.totalQuota} >= 1`,
    ),
    check(
      'chk_ticket_tiers_available_quota_bounds',
      sql`${table.availableQuota} >= 0 AND ${table.availableQuota} <= ${table.totalQuota}`,
    ),
    check(
      'chk_ticket_tiers_sale_window',
      sql`${table.saleStartAt} IS NULL OR ${table.saleEndAt} IS NULL OR ${table.saleEndAt} > ${table.saleStartAt}`,
    ),
  ],
);
