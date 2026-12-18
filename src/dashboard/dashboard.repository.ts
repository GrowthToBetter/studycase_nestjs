import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '../database/database.module';
import { gates, orders, tickets, ticketTiers } from '../database/schema';

export interface EventDashboardMetrics {
  eventId: string;
  orders: {
    total: number;
    pending: number;
    paid: number;
    expired: number;
    cancelled: number;
  };
  revenue: {
    paidAmount: number;
    pendingAmount: number;
  };
  tickets: {
    totalQuota: number;
    availableQuota: number;
    reserved: number;
    sold: number;
    checkedIn: number;
    checkinRate: number;
  };
  tiers: Array<{
    tierId: string;
    name: string;
    totalQuota: number;
    availableQuota: number;
    sold: number;
    checkedIn: number;
  }>;
  gates: Array<{
    gateId: string;
    name: string;
    code: string;
    totalCheckins: number;
  }>;
  generatedAt: string;
}

@Injectable()
export class DashboardRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getEventMetrics(eventId: string): Promise<EventDashboardMetrics> {
    const [orderStats, tierRows, ticketTierStats, gateRows, gateCheckinStats] =
      await Promise.all([
        this.db
          .select({
            status: orders.status,
            orderCount: count(),
            totalAmount: sql<number>`coalesce(sum(${orders.totalAmount}), 0)`,
          })
          .from(orders)
          .where(eq(orders.eventId, eventId))
          .groupBy(orders.status),

        this.db
          .select({
            id: ticketTiers.id,
            name: ticketTiers.name,
            totalQuota: ticketTiers.totalQuota,
            availableQuota: ticketTiers.availableQuota,
          })
          .from(ticketTiers)
          .where(eq(ticketTiers.eventId, eventId))
          .orderBy(asc(ticketTiers.createdAt)),

        this.db
          .select({
            ticketTierId: tickets.ticketTierId,
            status: tickets.status,
            ticketCount: count(),
          })
          .from(tickets)
          .where(eq(tickets.eventId, eventId))
          .groupBy(tickets.ticketTierId, tickets.status),

        this.db
          .select({
            id: gates.id,
            name: gates.name,
            code: gates.code,
          })
          .from(gates)
          .where(eq(gates.eventId, eventId))
          .orderBy(asc(gates.createdAt)),

        this.db
          .select({
            gateId: tickets.checkedInGateId,
            checkinCount: count(),
          })
          .from(tickets)
          .where(
            and(
              eq(tickets.eventId, eventId),
              eq(tickets.status, 'CHECKED_IN'),
              isNotNull(tickets.checkedInGateId),
            ),
          )
          .groupBy(tickets.checkedInGateId),
      ]);

    const orderSummary = {
      total: 0,
      pending: 0,
      paid: 0,
      expired: 0,
      cancelled: 0,
    };
    let paidAmount = 0;
    let pendingAmount = 0;

    for (const row of orderStats) {
      const cnt = Number(row.orderCount);
      const amt = Number(row.totalAmount);
      orderSummary.total += cnt;

      if (row.status === 'PENDING') {
        orderSummary.pending = cnt;
        pendingAmount = amt;
      } else if (row.status === 'PAID') {
        orderSummary.paid = cnt;
        paidAmount = amt;
      } else if (row.status === 'EXPIRED') {
        orderSummary.expired = cnt;
      } else if (row.status === 'CANCELLED') {
        orderSummary.cancelled = cnt;
      }
    }

    const soldByTier = new Map<string, number>();
    const checkedInByTier = new Map<string, number>();
    let totalSold = 0;
    let totalCheckedIn = 0;

    for (const row of ticketTierStats) {
      const cnt = Number(row.ticketCount);
      if (row.status === 'VALID' || row.status === 'CHECKED_IN') {
        soldByTier.set(
          row.ticketTierId,
          (soldByTier.get(row.ticketTierId) ?? 0) + cnt,
        );
        totalSold += cnt;
      }
      if (row.status === 'CHECKED_IN') {
        checkedInByTier.set(
          row.ticketTierId,
          (checkedInByTier.get(row.ticketTierId) ?? 0) + cnt,
        );
        totalCheckedIn += cnt;
      }
    }

    let totalQuota = 0;
    let availableQuota = 0;
    const tiers = tierRows.map((tier) => {
      totalQuota += tier.totalQuota;
      availableQuota += tier.availableQuota;
      return {
        tierId: tier.id,
        name: tier.name,
        totalQuota: tier.totalQuota,
        availableQuota: tier.availableQuota,
        sold: soldByTier.get(tier.id) ?? 0,
        checkedIn: checkedInByTier.get(tier.id) ?? 0,
      };
    });

    const checkinsByGate = new Map<string, number>();
    for (const row of gateCheckinStats) {
      if (row.gateId) {
        checkinsByGate.set(row.gateId, Number(row.checkinCount));
      }
    }

    const gateBreakdown = gateRows.map((gate) => ({
      gateId: gate.id,
      name: gate.name,
      code: gate.code,
      totalCheckins: checkinsByGate.get(gate.id) ?? 0,
    }));

    const reserved = Math.max(0, totalQuota - availableQuota - totalSold);
    const checkinRate =
      totalSold > 0
        ? Number(((totalCheckedIn / totalSold) * 100).toFixed(2))
        : 0;

    return {
      eventId,
      orders: orderSummary,
      revenue: {
        paidAmount,
        pendingAmount,
      },
      tickets: {
        totalQuota,
        availableQuota,
        reserved,
        sold: totalSold,
        checkedIn: totalCheckedIn,
        checkinRate,
      },
      tiers,
      gates: gateBreakdown,
      generatedAt: new Date().toISOString(),
    };
  }
}
