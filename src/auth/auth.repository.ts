import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  AuthenticatedUser,
  UserRole,
} from '../common/decorators/auth.decorators';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { users } from '../database/schema';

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

  async findSafeByIdAndTokenHash(
    id: string,
    tokenHash: string,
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
      .from(users)
      .where(and(eq(users.id, id), eq(users.token, tokenHash)))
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

  async updateToken(id: string, tokenHash: string | null): Promise<void> {
    await this.db
      .update(users)
      .set({ token: tokenHash })
      .where(eq(users.id, id));
  }
}
