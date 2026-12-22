import {
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { events } from './events';
import { eventTicketSchema } from './pg-schema';
import { users } from './users';

export const exportTypeEnum = eventTicketSchema.enum('export_type', [
  'ATTENDEES',
  'CHECKIN_LOGS',
]);

export const exportStatusEnum = eventTicketSchema.enum('export_status', [
  'PROCESSING',
  'COMPLETED',
  'FAILED',
]);

export const exportJobs = eventTicketSchema.table(
  'export_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    type: exportTypeEnum('type').notNull(),
    status: exportStatusEnum('status').default('PROCESSING').notNull(),
    filters: jsonb('filters'),
    totalRecords: integer('total_records').default(0).notNull(),
    content: text('content'),
    errorMessage: varchar('error_message', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('idx_export_jobs_requested_created').on(
      table.requestedBy,
      table.createdAt,
    ),
    index('idx_export_jobs_event_status').on(table.eventId, table.status),
  ],
);
