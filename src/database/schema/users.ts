import { timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { eventTicketSchema } from './pg-schema';

export const userRoleEnum = eventTicketSchema.enum('user_role', [
  'ADMIN',
  'ORGANIZER',
  'STAFF',
  'ATTENDEE',
]);

export const users = eventTicketSchema.table(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    password: varchar('password', { length: 255 }).notNull(),
    role: userRoleEnum('role').default('ATTENDEE').notNull(),
    token: varchar('token', { length: 512 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_users_email').on(table.email),
    uniqueIndex('uq_users_token').on(table.token),
  ],
);
