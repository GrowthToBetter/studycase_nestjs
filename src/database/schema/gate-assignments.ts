import { index, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { gates } from './gates';
import { eventTicketSchema } from './pg-schema';
import { ticketTiers } from './ticket-tiers';
import { users } from './users';

export const gateTicketTiers = eventTicketSchema.table(
  'gate_ticket_tiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gateId: uuid('gate_id')
      .notNull()
      .references(() => gates.id, { onDelete: 'cascade' }),
    ticketTierId: uuid('ticket_tier_id')
      .notNull()
      .references(() => ticketTiers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_gate_ticket_tiers_pair').on(
      table.gateId,
      table.ticketTierId,
    ),
    index('idx_gate_ticket_tiers_tier_id').on(table.ticketTierId),
  ],
);

export const gateStaffAssignments = eventTicketSchema.table(
  'gate_staff_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gateId: uuid('gate_id')
      .notNull()
      .references(() => gates.id, { onDelete: 'cascade' }),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_gate_staff_assignments_pair').on(
      table.gateId,
      table.staffId,
    ),
    index('idx_gate_staff_assignments_staff_id').on(table.staffId),
  ],
);
