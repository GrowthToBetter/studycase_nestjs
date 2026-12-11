import { relations } from 'drizzle-orm';
import { events } from './events';
import { gates } from './gates';
import { ticketTiers } from './ticket-tiers';
import { users } from './users';

export * from './pg-schema';
export * from './users';
export * from './events';
export * from './ticket-tiers';
export * from './gates';

export const usersRelations = relations(users, ({ many }) => ({
  events: many(events),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  organizer: one(users, {
    fields: [events.organizerId],
    references: [users.id],
  }),
  ticketTiers: many(ticketTiers),
  gates: many(gates),
}));

export const ticketTiersRelations = relations(ticketTiers, ({ one }) => ({
  event: one(events, {
    fields: [ticketTiers.eventId],
    references: [events.id],
  }),
}));

export const gatesRelations = relations(gates, ({ one }) => ({
  event: one(events, {
    fields: [gates.eventId],
    references: [events.id],
  }),
}));
