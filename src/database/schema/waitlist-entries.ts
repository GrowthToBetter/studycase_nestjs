import {
  index,
  integer,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { events } from './events';
import { eventTicketSchema } from './pg-schema';
import { ticketTiers } from './ticket-tiers';
import { users } from './users';

export const waitlistStatusEnum = eventTicketSchema.enum('waitlist_status', [
  'WAITING',
  'NOTIFIED',
  'CONVERTED',
  'EXPIRED',
]);

export const waitlistEntries = eventTicketSchema.table(
  'waitlist_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    ticketTierId: uuid('ticket_tier_id')
      .notNull()
      .references(() => ticketTiers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').default(1).notNull(),
    status: waitlistStatusEnum('status').default('WAITING').notNull(),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_waitlist_tier_user').on(table.ticketTierId, table.userId),
    index('idx_waitlist_tier_status_created').on(
      table.ticketTierId,
      table.status,
      table.createdAt,
    ),
    index('idx_waitlist_event_status').on(table.eventId, table.status),
    index('idx_waitlist_user_created').on(table.userId, table.createdAt),
  ],
);
