import { relations } from 'drizzle-orm';
import { events } from './events';
import { users } from './users';

export * from './pg-schema';
export * from './users';
export * from './events';

export const usersRelations = relations(users, ({ many }) => ({
  events: many(events),
}));

export const eventsRelations = relations(events, ({ one }) => ({
  organizer: one(users, {
    fields: [events.organizerId],
    references: [users.id],
  }),
}));
