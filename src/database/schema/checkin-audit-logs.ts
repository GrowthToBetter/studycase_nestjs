import { index, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { events } from './events';
import { gates } from './gates';
import { eventTicketSchema } from './pg-schema';
import { ticketTiers } from './ticket-tiers';
import { tickets } from './tickets';
import { users } from './users';

export const checkinStatusEnum = eventTicketSchema.enum('checkin_status', [
  'SUCCESS',
  'ALREADY_CHECKED_IN',
  'INVALID_TICKET',
  'INVALID_QR',
  'TICKET_CANCELLED',
  'TICKET_REVOKED',
  'WRONG_EVENT',
  'WRONG_GATE',
  'GATE_INACTIVE',
]);

export const checkinAuditLogs = eventTicketSchema.table(
  'checkin_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    ticketId: uuid('ticket_id').references(() => tickets.id, {
      onDelete: 'set null',
    }),
    ticketTierId: uuid('ticket_tier_id').references(() => ticketTiers.id, {
      onDelete: 'set null',
    }),
    gateId: uuid('gate_id')
      .notNull()
      .references(() => gates.id, { onDelete: 'restrict' }),
    scannedBy: uuid('scanned_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ticketCode: varchar('ticket_code', { length: 64 }).notNull(),
    status: checkinStatusEnum('status').notNull(),
    reason: varchar('reason', { length: 255 }),
    scannedAt: timestamp('scanned_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('idx_checkin_logs_event_scanned').on(table.eventId, table.scannedAt),
    index('idx_checkin_logs_status_scanned').on(table.status, table.scannedAt),
    index('idx_checkin_logs_event_status_scanned').on(
      table.eventId,
      table.status,
      table.scannedAt,
    ),
    index('idx_checkin_logs_event_gate_scanned').on(
      table.eventId,
      table.gateId,
      table.scannedAt,
    ),
    index('idx_checkin_logs_event_tier_scanned').on(
      table.eventId,
      table.ticketTierId,
      table.scannedAt,
    ),
    index('idx_checkin_logs_ticket_id').on(table.ticketId),
    index('idx_checkin_logs_scanned_by').on(table.scannedBy),
  ],
);
