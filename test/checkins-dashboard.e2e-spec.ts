import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import {
  checkinAuditLogs,
  events,
  orders,
  tickets,
  users,
} from '../src/database/schema';
import { OrdersService } from '../src/orders/orders.service';

interface ApiBody<T = Record<string, any>> {
  status: number;
  data: T;
  paging?: {
    page: number;
    size: number;
    total_page: number;
    total_items: number;
  };
  message: string;
}

describe('Check-in & Dashboard API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let ordersService: OrdersService;

  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let adminToken = '';
  let organizerToken = '';
  let otherOrgToken = '';
  let staffToken = '';
  let staffId = '';
  let attendeeToken = '';
  let eventId = '';
  let vipTierId = '';
  let activeGateId = '';
  let inactiveGateId = '';
  let ticketCode1 = '';
  let qrPayload1 = '';
  let qrPayload2 = '';

  const registerAndLogin = async (email: string, role: string) => {
    const reg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: `User ${role}`, email, password, role })
      .expect(201);
    const id = (reg.body as ApiBody<{ id: string }>).data.id;
    createdUserIds.push(id);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return { id, token: (login.body as ApiBody<{ token: string }>).data.token };
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get<DrizzleDB>(DRIZZLE);
    ordersService = app.get<OrdersService>(OrdersService);

    const [adm, org, otherOrg, staff, att] = await Promise.all([
      registerAndLogin(`e2e-cd-adm-${runId}@example.com`, 'ADMIN'),
      registerAndLogin(`e2e-cd-org-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-cd-org2-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-cd-staff-${runId}@example.com`, 'STAFF'),
      registerAndLogin(`e2e-cd-att-${runId}@example.com`, 'ATTENDEE'),
    ]);
    adminToken = adm.token;
    organizerToken = org.token;
    otherOrgToken = otherOrg.token;
    staffToken = staff.token;
    staffId = staff.id;
    attendeeToken = att.token;

    const eventRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        title: `Checkin Dashboard Event ${runId}`,
        venue: 'JCC Main Hall',
        startAt: '2026-12-28T09:00:00.000Z',
        endAt: '2026-12-28T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);
    eventId = (eventRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(eventId);

    const [tierRes, activeGateRes, inactiveGateRes] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          name: 'VIP Pass',
          price: 1000000,
          totalQuota: 20,
          status: 'ACTIVE',
        })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'Gate A', code: 'GATE-A', isActive: true })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'Gate Closed', code: 'GATE-CLOSED', isActive: false })
        .expect(201),
    ]);

    vipTierId = (tierRes.body as ApiBody<{ id: string }>).data.id;
    activeGateId = (activeGateRes.body as ApiBody<{ id: string }>).data.id;
    inactiveGateId = (inactiveGateRes.body as ApiBody<{ id: string }>).data.id;

    // Assign staff to both gates (fail-closed gate assignment)
    await Promise.all([
      request(app.getHttpServer())
        .put(`/api/events/${eventId}/gates/${activeGateId}/staff`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ staffIds: [staffId] })
        .expect(200),
      request(app.getHttpServer())
        .put(`/api/events/${eventId}/gates/${inactiveGateId}/staff`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ staffIds: [staffId] })
        .expect(200),
    ]);

    // Create and pay an order for 2 tickets
    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .set('Idempotency-Key', `cd-init-${runId}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 2 }] })
      .expect(201);
    const orderId = (orderRes.body as ApiBody<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ paymentMethod: 'VIRTUAL_ACCOUNT' })
      .expect(200);

    const ticketsRes = await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .query({ orderId })
      .expect(200);
    const list = (
      ticketsRes.body as ApiBody<
        Array<{ ticketCode: string; qrPayload: string }>
      >
    ).data;
    ticketCode1 = list[0].ticketCode;
    qrPayload1 = list[0].qrPayload;
    qrPayload2 = list[1].qrPayload;
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await db
        .delete(checkinAuditLogs)
        .where(inArray(checkinAuditLogs.eventId, createdEventIds));
      await db
        .delete(tickets)
        .where(inArray(tickets.eventId, createdEventIds));
      await db.delete(orders).where(inArray(orders.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await app.close();
  });

  it('POST /api/checkins/scan enforces RBAC, requires signed QR for staff, handles invalid/inactive cases, and prevents double-scan', async () => {
    // Attendee cannot scan
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .send({ eventId, gateId: activeGateId, qrPayload: qrPayload1 })
      .expect(403);

    // STAFF cannot bypass HMAC by sending raw ticketCode without qrPayload
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId: activeGateId, ticketCode: ticketCode1 })
      .expect(400);

    // Inactive gate -> 422 + GATE_INACTIVE audit log
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId: inactiveGateId, qrPayload: qrPayload1 })
      .expect(422);

    // Unknown ticket (ADMIN manual ticketCode override) -> 404 + INVALID_TICKET audit log
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventId, gateId: activeGateId, ticketCode: 'TKT-NON-EXISTENT' })
      .expect(404);

    // First valid scan -> 200 SUCCESS
    const scanOk = await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId: activeGateId, qrPayload: qrPayload1 })
      .expect(200);
    expect((scanOk.body as ApiBody<{ status: string }>).data.status).toBe(
      'SUCCESS',
    );

    // Sequential double-scan -> 409 ALREADY_CHECKED_IN
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId: activeGateId, qrPayload: qrPayload1 })
      .expect(409);
  });

  it('POST /api/checkins/scan prevents concurrent double-scan race condition', async () => {
    const parallelScans = Array.from({ length: 5 }, () =>
      request(app.getHttpServer())
        .post('/api/checkins/scan')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ eventId, gateId: activeGateId, qrPayload: qrPayload2 }),
    );

    const results = await Promise.all(parallelScans);
    const succeeded = results.filter((r) => r.status === 200);
    const conflicts = results.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(1);
    expect(conflicts).toHaveLength(4);
  });

  it('GET /api/checkins/logs supports pagination and filtering (date range, status, tier, gate)', async () => {
    const startDate = new Date(Date.now() - 3_600_000).toISOString();
    const endDate = new Date(Date.now() + 3_600_000).toISOString();

    const successLogs = await request(app.getHttpServer())
      .get('/api/checkins/logs')
      .set('Authorization', `Bearer ${staffToken}`)
      .query({
        eventId,
        status: 'SUCCESS',
        tierId: vipTierId,
        gateId: activeGateId,
        startDate,
        endDate,
      })
      .expect(200);
    const successBody = successLogs.body as ApiBody<unknown[]>;
    expect(successBody.data).toHaveLength(2);
    expect(successBody.paging?.total_items).toBe(2);

    const dupLogs = await request(app.getHttpServer())
      .get('/api/checkins/logs')
      .set('Authorization', `Bearer ${staffToken}`)
      .query({ eventId, status: 'ALREADY_CHECKED_IN' })
      .expect(200);
    expect((dupLogs.body as ApiBody<unknown[]>).data).toHaveLength(5);

    const invalidLogs = await request(app.getHttpServer())
      .get('/api/checkins/logs')
      .set('Authorization', `Bearer ${staffToken}`)
      .query({ eventId, status: 'INVALID_TICKET' })
      .expect(200);
    expect((invalidLogs.body as ApiBody<unknown[]>).data).toHaveLength(1);

    const inactiveLogs = await request(app.getHttpServer())
      .get('/api/checkins/logs')
      .set('Authorization', `Bearer ${staffToken}`)
      .query({ eventId, status: 'GATE_INACTIVE', gateId: inactiveGateId })
      .expect(200);
    expect((inactiveLogs.body as ApiBody<unknown[]>).data).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/api/checkins/logs')
      .set('Authorization', `Bearer ${staffToken}`)
      .query({ startDate: endDate, endDate: startDate })
      .expect(400);
  });

  it('GET /api/events/:eventId/dashboard caches metrics and invalidates on booking, expiration, and check-in', async () => {
    await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${attendeeToken}`)
      .expect(403);

    // 1. First read populates cache
    const dash1 = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);

    const body1 = dash1.body as ApiBody<{
      orders: { total: number; pending: number; paid: number; expired: number };
      revenue: { paidAmount: number; pendingAmount: number };
      tickets: {
        totalQuota: number;
        availableQuota: number;
        sold: number;
        checkedIn: number;
        checkinRate: number;
      };
      gates: Array<{ gateId: string; totalCheckins: number }>;
      generatedAt: string;
    }>;

    expect(body1.data.orders.paid).toBe(1);
    expect(body1.data.revenue.paidAmount).toBe(2000000);
    expect(body1.data.tickets.sold).toBe(2);
    expect(body1.data.tickets.checkedIn).toBe(2);
    expect(body1.data.tickets.checkinRate).toBe(100);
    const activeGateMetric = body1.data.gates.find(
      (g) => g.gateId === activeGateId,
    );
    expect(activeGateMetric?.totalCheckins).toBe(2);

    // 2. Second immediate read hits cache (identical generatedAt)
    const dash2 = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);
    expect((dash2.body as ApiBody<{ generatedAt: string }>).data.generatedAt).toBe(
      body1.data.generatedAt,
    );

    // 3. New booking invalidates cache
    const bookingRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .set('Idempotency-Key', `cd-inv-book-${runId}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 3 }] })
      .expect(201);
    const pendingOrderId = (bookingRes.body as ApiBody<{ id: string }>).data.id;

    const dash3 = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);
    const body3 = dash3.body as ApiBody<{
      orders: { pending: number };
      revenue: { pendingAmount: number };
      tickets: { reserved: number; availableQuota: number };
      generatedAt: string;
    }>;
    expect(body3.data.orders.pending).toBe(1);
    expect(body3.data.revenue.pendingAmount).toBe(3000000);
    expect(body3.data.tickets.reserved).toBe(3);
    expect(body3.data.tickets.availableQuota).toBe(15);

    // 4. Order expiration invalidates cache
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, pendingOrderId));
    await ordersService.expireOverdueOrders();

    const dash4 = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);
    const body4 = dash4.body as ApiBody<{
      orders: { pending: number; expired: number };
      tickets: { availableQuota: number; reserved: number };
    }>;
    expect(body4.data.orders.pending).toBe(0);
    expect(body4.data.orders.expired).toBe(1);
    expect(body4.data.tickets.availableQuota).toBe(18);
    expect(body4.data.tickets.reserved).toBe(0);

    // 5. Pay a fresh order + scan check-in invalidates cache
    const order2Res = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .set('Idempotency-Key', `cd-inv-checkin-${runId}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 1 }] })
      .expect(201);
    const order2Id = (order2Res.body as ApiBody<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/orders/${order2Id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);

    // Warm dashboard cache before check-in (sold=3, checkedIn=2)
    const dashBeforeScan = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);
    expect(
      (dashBeforeScan.body as ApiBody<{ tickets: { checkedIn: number } }>).data
        .tickets.checkedIn,
    ).toBe(2);

    const tRes = await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .query({ orderId: order2Id })
      .expect(200);
    const newQr = (tRes.body as ApiBody<Array<{ qrPayload: string }>>)
      .data[0].qrPayload;

    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId: activeGateId, qrPayload: newQr })
      .expect(200);

    // Dashboard immediately reflects checkedIn=3 after check-in invalidation
    const dashAfterScan = await request(app.getHttpServer())
      .get(`/api/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .expect(200);
    expect(
      (dashAfterScan.body as ApiBody<{ tickets: { checkedIn: number } }>).data
        .tickets.checkedIn,
    ).toBe(3);
  });

  it('scopes Organizer reads and scans strictly to their own events (anti-IDOR)', async () => {
    const [ordersRes, ticketsRes, logsRes] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/orders')
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .query({ eventId })
        .expect(200),
      request(app.getHttpServer())
        .get('/api/tickets')
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .query({ eventId })
        .expect(200),
      request(app.getHttpServer())
        .get('/api/checkins/logs')
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .query({ eventId })
        .expect(200),
    ]);

    expect((ordersRes.body as ApiBody<unknown[]>).data).toHaveLength(0);
    expect((ticketsRes.body as ApiBody<unknown[]>).data).toHaveLength(0);
    expect((logsRes.body as ApiBody<unknown[]>).data).toHaveLength(0);

    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${otherOrgToken}`)
      .send({ eventId, gateId: activeGateId, qrPayload: qrPayload1 })
      .expect(403);

    // STAFF is blocked from orders, waitlist, and event revenue dashboard (anti-IDOR)
    await Promise.all([
      request(app.getHttpServer())
        .get('/api/orders')
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(403),
      request(app.getHttpServer())
        .get('/api/waitlist')
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(403),
      request(app.getHttpServer())
        .get(`/api/events/${eventId}/dashboard`)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(403),
    ]);
  });
});
