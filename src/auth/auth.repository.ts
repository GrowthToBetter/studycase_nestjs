import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNotNull, isNull, lt, or } from 'drizzle-orm';
import {
  AuthenticatedUser,
  UserRole,
} from '../common/decorators/auth.decorators';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { refreshTokens, users } from '../database/schema';

export type ConsumeRefreshResult =
  | { status: 'CONSUMED'; token: typeof refreshTokens.$inferSelect }
  | { status: 'REUSED'; userId: string }
  | { status: 'INVALID' };

@Injectable()
export class AuthRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async findByEmail(email: string) {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user ?? null;
  }

  async findByIdSafe(id: string): Promise<AuthenticatedUser | null> {
    const [user] = await this.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return user ?? null;
  }

  async findSafeBySessionAccessToken(
    userId: string,
    accessTokenHash: string,
  ): Promise<AuthenticatedUser | null> {
    const [user] = await this.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(refreshTokens)
      .innerJoin(users, eq(refreshTokens.userId, users.id))
      .where(
        and(
          eq(refreshTokens.userId, userId),
          eq(refreshTokens.accessTokenHash, accessTokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    return user ?? null;
  }

  async create(data: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<AuthenticatedUser> {
    const [created] = await this.db
      .insert(users)
      .values(data)
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });

    return created;
  }

  async createRefreshToken(data: {
    userId: string;
    tokenHash: string;
    accessTokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.db.insert(refreshTokens).values(data);
  }

  async consumeRefreshTokenAtomic(
    tokenHash: string,
  ): Promise<ConsumeRefreshResult> {
    const now = new Date();
    const [consumed] = await this.db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now),
        ),
      )
      .returning();

    if (consumed) {
      return { status: 'CONSUMED', token: consumed };
    }

    const [existing] = await this.db
      .select({
        userId: refreshTokens.userId,
        revokedAt: refreshTokens.revokedAt,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);

    if (existing?.revokedAt) {
      // Reuse of an already-rotated token indicates theft: revoke all user sessions
      await this.revokeAllUserRefreshTokens(existing.userId);
      return { status: 'REUSED', userId: existing.userId };
    }

    return { status: 'INVALID' };
  }

  async revokeSessionByAccessTokenHash(
    userId: string,
    accessTokenHash: string,
  ): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshTokens.userId, userId),
          eq(refreshTokens.accessTokenHash, accessTokenHash),
          isNull(refreshTokens.revokedAt),
        ),
      );
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)),
      );
  }

  async pruneStaleRefreshTokens(revokedRetentionMs = 24 * 60 * 60 * 1000): Promise<number> {
    const now = new Date();
    const revokedCutoff = new Date(now.getTime() - revokedRetentionMs);

    const deleted = await this.db
      .delete(refreshTokens)
      .where(
        or(
          lt(refreshTokens.expiresAt, now),
          and(
            isNotNull(refreshTokens.revokedAt),
            lt(refreshTokens.revokedAt, revokedCutoff),
          ),
        ),
      )
      .returning({ id: refreshTokens.id });

    return deleted.length;
  }
}
