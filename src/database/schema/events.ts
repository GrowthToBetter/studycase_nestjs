import { sql } from 'drizzle-orm';
import {
  check,
  index,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { eventTicketSchema } from './pg-schema';
import { users } from './users';

export const eventStatusEnum = eventTicketSchema.enum('event_status', [
  'DRAFT',
  'PUBLISHED',
  'CANCELLED',
  'COMPLETED',
]);

export const events = eventTicketSchema.table(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizerId: uuid('organizer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    venue: varchar('venue', { length: 255 }).notNull(),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    status: eventStatusEnum('status').default('DRAFT').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('idx_events_organizer_id').on(table.organizerId),
    index('idx_events_status_start_at').on(table.status, table.startAt),
    index('idx_events_created_at').on(table.createdAt),
    check('chk_events_date_range', sql`${table.endAt} > ${table.startAt}`),
  ],
);
