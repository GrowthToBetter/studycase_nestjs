import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, count, desc, eq, exists, gte, lte, SQL } from 'drizzle-orm';
import {
  isGateStaffRole,
  UserRole,
} from '../common/decorators/auth.decorators';
import { verifyQrPayload } from '../common/utils/crypto.util';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import {
  checkinAuditLogs,
  events,
  gates,
  gateStaffAssignments,
  gateTicketTiers,
  tickets,
} from '../database/schema';
import { CheckinStatus } from './dto/list-checkin-logs-query.dto';

export type ScanAtomicResult =
  | {
      outcome: 'SUCCESS';
      data: {
        logId: string;
        ticketId: string;
        ticketCode: string;
        eventId: string;
        ticketTierId: string;
        gateId: string;
        scannedBy: string;
        status: 'SUCCESS';
        checkedInAt: Date;
      };
    }
  | {
      outcome:
        | 'GATE_INACTIVE'
        | 'INVALID_TICKET'
        | 'INVALID_QR'
        | 'WRONG_EVENT'
        | 'WRONG_GATE'
        | 'TICKET_CANCELLED'
        | 'TICKET_REVOKED'
        | 'ALREADY_CHECKED_IN';
      message: string;
    };

@Injectable()
export class CheckinsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async scanAtomic(params: {
    eventId: string;
    gateId: string;
    ticketCode?: string;
    qrPayload?: string;
    qrSecret: string;
    scannedBy: string;
    scannerRole: UserRole;
  }): Promise<ScanAtomicResult> {
    return this.db.transaction(async (tx) => {
      const [event] = await tx
        .select({
          id: events.id,
          organizerId: events.organizerId,
          status: events.status,
        })
        .from(events)
        .where(eq(events.id, params.eventId))
        .limit(1);

      if (!event) {
        throw new NotFoundException('Event not found');
      }

      if (
        params.scannerRole === 'ORGANIZER' &&
        event.organizerId !== params.scannedBy
      ) {
        throw new ForbiddenException(
          'Forbidden: you do not have permission to scan tickets for this event',
        );
      }

      if (event.status !== 'PUBLISHED') {
        throw new UnprocessableEntityException(
          'Event is not open for check-in',
        );
      }

      const [gate] = await tx
        .select({ id: gates.id, name: gates.name, isActive: gates.isActive })
        .from(gates)
        .where(
          and(eq(gates.id, params.gateId), eq(gates.eventId, params.eventId)),
        )
        .limit(1);

      if (!gate) {
        throw new NotFoundException('Gate not found for this event');
      }

      if (isGateStaffRole(params.scannerRole)) {
        const [assignment] = await tx
          .select({ staffId: gateStaffAssignments.staffId })
          .from(gateStaffAssignments)
          .where(
            and(
              eq(gateStaffAssignments.gateId, params.gateId),
              eq(gateStaffAssignments.staffId, params.scannedBy),
            ),
          )
          .limit(1);

        if (!assignment) {
          throw new ForbiddenException(
            'Forbidden: you are not assigned to this gate',
          );
        }
      }

      const now = new Date();
      let resolvedTicketCode = params.ticketCode?.trim() ?? '';

      const writeLog = async (
        status: CheckinStatus,
        reason: string | null,
        ticketId: string | null,
        ticketTierId: string | null,
        codeOverride?: string,
      ) => {
        const [log] = await tx
          .insert(checkinAuditLogs)
          .values({
            eventId: params.eventId,
            ticketId,
            ticketTierId,
            gateId: params.gateId,
            scannedBy: params.scannedBy,
            ticketCode: (codeOverride ?? resolvedTicketCode).slice(0, 64),
            status,
            reason,
            scannedAt: now,
          })
          .returning({ id: checkinAuditLogs.id });
        return log.id;
      };

      if (params.qrPayload) {
        const verified = verifyQrPayload(
          params.qrPayload.trim(),
          params.qrSecret,
        );
        resolvedTicketCode = verified.ticketCode;
        if (!verified.valid) {
          await writeLog(
            'INVALID_QR',
            'Invalid or tampered QR signature',
            null,
            null,
            params.qrPayload.trim(),
          );
          return {
            outcome: 'INVALID_QR',
            message: 'Invalid or tampered QR payload',
          };
        }
      }

      if (!gate.isActive) {
        const [ticketMeta] = resolvedTicketCode
          ? await tx
              .select({ id: tickets.id, ticketTierId: tickets.ticketTierId })
              .from(tickets)
              .where(eq(tickets.ticketCode, resolvedTicketCode))
              .limit(1)
          : [];

        await writeLog(
          'GATE_INACTIVE',
          'Gate is currently inactive',
          ticketMeta?.id ?? null,
          ticketMeta?.ticketTierId ?? null,
        );
        return {
          outcome: 'GATE_INACTIVE',
          message: 'Gate is currently inactive',
        };
      }

      const [ticket] = await tx
        .select()
        .from(tickets)
        .where(eq(tickets.ticketCode, resolvedTicketCode))
        .for('update');

      if (!ticket) {
        await writeLog('INVALID_TICKET', 'Ticket code not found', null, null);
        return {
          outcome: 'INVALID_TICKET',
          message: 'Ticket not found',
        };
      }

      if (ticket.eventId !== params.eventId) {
        await writeLog(
          'WRONG_EVENT',
          'Ticket does not belong to this event',
          ticket.id,
          ticket.ticketTierId,
        );
        return {
          outcome: 'WRONG_EVENT',
          message: 'Ticket does not belong to this event',
        };
      }

      const allowedTiers = await tx
        .select({ ticketTierId: gateTicketTiers.ticketTierId })
        .from(gateTicketTiers)
        .where(eq(gateTicketTiers.gateId, params.gateId));

      if (
        allowedTiers.length > 0 &&
        !allowedTiers.some((t) => t.ticketTierId === ticket.ticketTierId)
      ) {
        await writeLog(
          'WRONG_GATE',
          'Ticket tier is not permitted at this gate',
          ticket.id,
          ticket.ticketTierId,
        );
        return {
          outcome: 'WRONG_GATE',
          message: 'Ticket tier is not permitted at this gate',
        };
      }

      if (ticket.status === 'CANCELLED') {
        await writeLog(
          'TICKET_CANCELLED',
          'Ticket is cancelled',
          ticket.id,
          ticket.ticketTierId,
        );
        return {
          outcome: 'TICKET_CANCELLED',
          message: 'Ticket is cancelled',
        };
      }

      if (ticket.status === 'REVOKED') {
        await writeLog(
          'TICKET_REVOKED',
          'Ticket has been revoked',
          ticket.id,
          ticket.ticketTierId,
        );
        return {
          outcome: 'TICKET_REVOKED',
          message: 'Ticket has been revoked',
        };
      }

      if (ticket.status === 'CHECKED_IN') {
        let originalGateName = 'Unknown Gate';
        if (ticket.checkedInGateId) {
          const [origGate] = await tx
            .select({ name: gates.name })
            .from(gates)
            .where(eq(gates.id, ticket.checkedInGateId))
            .limit(1);
          if (origGate) originalGateName = origGate.name;
        }

        const checkedInAtIso = ticket.checkedInAt?.toISOString() ?? 'unknown';
        const message = `Ticket has already been checked in at ${originalGateName} (${checkedInAtIso})`;

        await writeLog(
          'ALREADY_CHECKED_IN',
          'Duplicate scan attempt',
          ticket.id,
          ticket.ticketTierId,
        );
        return {
          outcome: 'ALREADY_CHECKED_IN',
          message,
        };
      }

      await tx
        .update(tickets)
        .set({
          status: 'CHECKED_IN',
          checkedInAt: now,
          checkedInGateId: params.gateId,
        })
        .where(eq(tickets.id, ticket.id));

      const logId = await writeLog(
        'SUCCESS',
        null,
        ticket.id,
        ticket.ticketTierId,
      );

      return {
        outcome: 'SUCCESS',
        data: {
          logId,
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          eventId: ticket.eventId,
          ticketTierId: ticket.ticketTierId,
          gateId: params.gateId,
          scannedBy: params.scannedBy,
          status: 'SUCCESS',
          checkedInAt: now,
        },
      };
    });
  }

  async findLogsPaginated(params: {
    page: number;
    size: number;
    organizerId?: string;
    staffId?: string;
    eventId?: string;
    status?: CheckinStatus;
    tierId?: string;
    gateId?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    const offset = (params.page - 1) * params.size;
    const conditions: SQL[] = [];

    if (params.organizerId) {
      conditions.push(
        exists(
          this.db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.id, checkinAuditLogs.eventId),
                eq(events.organizerId, params.organizerId),
              ),
            ),
        ),
      );
    }
    if (params.staffId) {
      conditions.push(
        exists(
          this.db
            .select({ gateId: gateStaffAssignments.gateId })
            .from(gateStaffAssignments)
            .where(
              and(
                eq(gateStaffAssignments.gateId, checkinAuditLogs.gateId),
                eq(gateStaffAssignments.staffId, params.staffId),
              ),
            ),
        ),
      );
    }
    if (params.eventId) {
      conditions.push(eq(checkinAuditLogs.eventId, params.eventId));
    }
    if (params.status) {
      conditions.push(eq(checkinAuditLogs.status, params.status));
    }
    if (params.tierId) {
      conditions.push(eq(checkinAuditLogs.ticketTierId, params.tierId));
    }
    if (params.gateId) {
      conditions.push(eq(checkinAuditLogs.gateId, params.gateId));
    }
    if (params.startDate) {
      conditions.push(gte(checkinAuditLogs.scannedAt, params.startDate));
    }
    if (params.endDate) {
      conditions.push(lte(checkinAuditLogs.scannedAt, params.endDate));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, totalRows] = await Promise.all([
      this.db
        .select()
        .from(checkinAuditLogs)
        .where(where)
        .orderBy(desc(checkinAuditLogs.scannedAt))
        .limit(params.size)
        .offset(offset),
      this.db.select({ total: count() }).from(checkinAuditLogs).where(where),
    ]);

    return {
      items,
      totalItems: Number(totalRows[0]?.total ?? 0),
    };
  }
}
