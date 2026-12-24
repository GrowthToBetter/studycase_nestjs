import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, exists, inArray, SQL } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import {
  gates,
  gateStaffAssignments,
  gateTicketTiers,
  ticketTiers,
  users,
} from '../database/schema';

@Injectable()
export class GatesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async create(data: {
    eventId: string;
    name: string;
    code: string;
    location: string | null;
    isActive: boolean;
  }) {
    const [created] = await this.db.insert(gates).values(data).returning();
    return created;
  }

  async findAllByEventId(
    eventId: string,
    isActive?: boolean,
    staffId?: string,
  ) {
    const conditions: SQL[] = [eq(gates.eventId, eventId)];
    if (isActive !== undefined) {
      conditions.push(eq(gates.isActive, isActive));
    }
    if (staffId) {
      conditions.push(
        exists(
          this.db
            .select({ gateId: gateStaffAssignments.gateId })
            .from(gateStaffAssignments)
            .where(
              and(
                eq(gateStaffAssignments.gateId, gates.id),
                eq(gateStaffAssignments.staffId, staffId),
              ),
            ),
        ),
      );
    }

    return this.db
      .select({
        id: gates.id,
        eventId: gates.eventId,
        name: gates.name,
        code: gates.code,
        location: gates.location,
        isActive: gates.isActive,
        createdAt: gates.createdAt,
      })
      .from(gates)
      .where(and(...conditions))
      .orderBy(asc(gates.createdAt));
  }

  async findByIdAndEventId(id: string, eventId: string) {
    const [gate] = await this.db
      .select()
      .from(gates)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)))
      .limit(1);

    return gate ?? null;
  }

  async update(
    id: string,
    eventId: string,
    data: Partial<{
      name: string;
      code: string;
      location: string | null;
      isActive: boolean;
    }>,
  ) {
    const [updated] = await this.db
      .update(gates)
      .set(data)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)))
      .returning();

    return updated;
  }

  async deleteByIdAndEventId(id: string, eventId: string): Promise<void> {
    await this.db
      .delete(gates)
      .where(and(eq(gates.id, id), eq(gates.eventId, eventId)));
  }

  async replaceAllowedTiers(
    gateId: string,
    eventId: string,
    ticketTierIds: string[],
  ): Promise<string[]> {
    const uniqueIds = [...new Set(ticketTierIds)];

    return this.db.transaction(async (tx) => {
      if (uniqueIds.length > 0) {
        const validTiers = await tx
          .select({ id: ticketTiers.id })
          .from(ticketTiers)
          .where(
            and(
              eq(ticketTiers.eventId, eventId),
              inArray(ticketTiers.id, uniqueIds),
            ),
          );
        if (validTiers.length !== uniqueIds.length) {
          return [];
        }
      }

      await tx
        .delete(gateTicketTiers)
        .where(eq(gateTicketTiers.gateId, gateId));

      if (uniqueIds.length > 0) {
        await tx
          .insert(gateTicketTiers)
          .values(uniqueIds.map((ticketTierId) => ({ gateId, ticketTierId })));
      }

      return uniqueIds;
    });
  }

  async replaceAssignedStaff(
    gateId: string,
    staffIds: string[],
  ): Promise<string[] | null> {
    const uniqueIds = [...new Set(staffIds)];

    return this.db.transaction(async (tx) => {
      if (uniqueIds.length > 0) {
        const validStaff = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              inArray(users.id, uniqueIds),
              inArray(users.role, ['STAFF', 'GATE_STAFF']),
            ),
          );
        if (validStaff.length !== uniqueIds.length) {
          return null;
        }
      }

      await tx
        .delete(gateStaffAssignments)
        .where(eq(gateStaffAssignments.gateId, gateId));

      if (uniqueIds.length > 0) {
        await tx
          .insert(gateStaffAssignments)
          .values(uniqueIds.map((staffId) => ({ gateId, staffId })));
      }

      return uniqueIds;
    });
  }
}
