import { relations } from 'drizzle-orm';
import { checkinAuditLogs } from './checkin-audit-logs';
import { events } from './events';
import { exportJobs } from './export-jobs';
import {
  gateStaffAssignments,
  gateTicketTiers,
} from './gate-assignments';
import { gates } from './gates';
import { orderItems } from './order-items';
import { orders } from './orders';
import { refreshTokens } from './refresh-tokens';
import { ticketTiers } from './ticket-tiers';
import { tickets } from './tickets';
import { users } from './users';
import { waitlistEntries } from './waitlist-entries';

export * from './pg-schema';
export * from './users';
export * from './events';
export * from './ticket-tiers';
export * from './gates';
export * from './orders';
export * from './order-items';
export * from './tickets';
export * from './checkin-audit-logs';
export * from './waitlist-entries';
export * from './export-jobs';
export * from './refresh-tokens';
export * from './gate-assignments';

export const usersRelations = relations(users, ({ many }) => ({
  events: many(events),
  orders: many(orders),
  tickets: many(tickets),
  scannedCheckinLogs: many(checkinAuditLogs),
  waitlistEntries: many(waitlistEntries),
  exportJobs: many(exportJobs),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  organizer: one(users, {
    fields: [events.organizerId],
    references: [users.id],
  }),
  ticketTiers: many(ticketTiers),
  gates: many(gates),
  orders: many(orders),
  tickets: many(tickets),
  checkinAuditLogs: many(checkinAuditLogs),
  waitlistEntries: many(waitlistEntries),
  exportJobs: many(exportJobs),
}));

export const ticketTiersRelations = relations(ticketTiers, ({ one, many }) => ({
  event: one(events, {
    fields: [ticketTiers.eventId],
    references: [events.id],
  }),
  orderItems: many(orderItems),
  tickets: many(tickets),
  checkinAuditLogs: many(checkinAuditLogs),
  waitlistEntries: many(waitlistEntries),
}));

export const gatesRelations = relations(gates, ({ one, many }) => ({
  event: one(events, {
    fields: [gates.eventId],
    references: [events.id],
  }),
  checkedInTickets: many(tickets),
  checkinAuditLogs: many(checkinAuditLogs),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  event: one(events, {
    fields: [orders.eventId],
    references: [events.id],
  }),
  items: many(orderItems),
  tickets: many(tickets),
}));

export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  ticketTier: one(ticketTiers, {
    fields: [orderItems.ticketTierId],
    references: [ticketTiers.id],
  }),
  tickets: many(tickets),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  order: one(orders, {
    fields: [tickets.orderId],
    references: [orders.id],
  }),
  orderItem: one(orderItems, {
    fields: [tickets.orderItemId],
    references: [orderItems.id],
  }),
  event: one(events, {
    fields: [tickets.eventId],
    references: [events.id],
  }),
  ticketTier: one(ticketTiers, {
    fields: [tickets.ticketTierId],
    references: [ticketTiers.id],
  }),
  user: one(users, {
    fields: [tickets.userId],
    references: [users.id],
  }),
  checkedInGate: one(gates, {
    fields: [tickets.checkedInGateId],
    references: [gates.id],
  }),
  checkinAuditLogs: many(checkinAuditLogs),
}));

export const checkinAuditLogsRelations = relations(
  checkinAuditLogs,
  ({ one }) => ({
    event: one(events, {
      fields: [checkinAuditLogs.eventId],
      references: [events.id],
    }),
    ticket: one(tickets, {
      fields: [checkinAuditLogs.ticketId],
      references: [tickets.id],
    }),
    ticketTier: one(ticketTiers, {
      fields: [checkinAuditLogs.ticketTierId],
      references: [ticketTiers.id],
    }),
    gate: one(gates, {
      fields: [checkinAuditLogs.gateId],
      references: [gates.id],
    }),
    scanner: one(users, {
      fields: [checkinAuditLogs.scannedBy],
      references: [users.id],
    }),
  }),
);

export const waitlistEntriesRelations = relations(
  waitlistEntries,
  ({ one }) => ({
    event: one(events, {
      fields: [waitlistEntries.eventId],
      references: [events.id],
    }),
    ticketTier: one(ticketTiers, {
      fields: [waitlistEntries.ticketTierId],
      references: [ticketTiers.id],
    }),
    user: one(users, {
      fields: [waitlistEntries.userId],
      references: [users.id],
    }),
  }),
);

export const exportJobsRelations = relations(exportJobs, ({ one }) => ({
  requester: one(users, {
    fields: [exportJobs.requestedBy],
    references: [users.id],
  }),
  event: one(events, {
    fields: [exportJobs.eventId],
    references: [events.id],
  }),
}));

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, {
    fields: [refreshTokens.userId],
    references: [users.id],
  }),
}));

export const gateTicketTiersRelations = relations(
  gateTicketTiers,
  ({ one }) => ({
    gate: one(gates, {
      fields: [gateTicketTiers.gateId],
      references: [gates.id],
    }),
    ticketTier: one(ticketTiers, {
      fields: [gateTicketTiers.ticketTierId],
      references: [ticketTiers.id],
    }),
  }),
);

export const gateStaffAssignmentsRelations = relations(
  gateStaffAssignments,
  ({ one }) => ({
    gate: one(gates, {
      fields: [gateStaffAssignments.gateId],
      references: [gates.id],
    }),
    staff: one(users, {
      fields: [gateStaffAssignments.staffId],
      references: [users.id],
    }),
  }),
);
