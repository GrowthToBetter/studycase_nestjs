import { index, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { eventTicketSchema } from './pg-schema';
import { users } from './users';

export const refreshTokens = eventTicketSchema.table(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    accessTokenHash: varchar('access_token_hash', { length: 128 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('uq_refresh_tokens_hash').on(table.tokenHash),
    uniqueIndex('uq_refresh_tokens_access_hash').on(table.accessTokenHash),
    index('idx_refresh_tokens_user_id').on(table.userId),
    index('idx_refresh_tokens_expires_at').on(table.expiresAt),
  ],
);
