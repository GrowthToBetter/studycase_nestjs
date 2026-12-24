import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import {
  events,
  orders,
  tickets,
  ticketTiers,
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

describe('Orders & Tickets API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let ordersService: OrdersService;

  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let adminToken = '';
  let organizerToken = '';
  let attendeeAToken = '';
  let attendeeBToken = '';
  let draftEventId = '';
  let eventId = '';
  let vipTierId = '';
  let raceTierId = '';

  let paidOrderId = '';
  let cancelOrderId = '';

  const registerAndLogin = async (email: string, role: string) => {
    const reg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: `User ${role}`, email, password, role })
      .expect(201);
    createdUserIds.push((reg.body as ApiBody<{ id: string }>).data.id);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return (login.body as ApiBody<{ token: string }>).data.token;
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

    [adminToken, organizerToken, attendeeAToken, attendeeBToken] =
      await Promise.all([
        registerAndLogin(`e2e-ot-adm-${runId}@example.com`, 'ADMIN'),
        registerAndLogin(`e2e-ot-org-${runId}@example.com`, 'ORGANIZER'),
        registerAndLogin(`e2e-ot-attA-${runId}@example.com`, 'ATTENDEE'),
        registerAndLogin(`e2e-ot-attB-${runId}@example.com`, 'ATTENDEE'),
      ]);

    const [draftRes, pubRes] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          title: `Draft Event ${runId}`,
          venue: 'Draft Venue',
          startAt: '2026-12-25T09:00:00.000Z',
          endAt: '2026-12-25T18:00:00.000Z',
          status: 'DRAFT',
        })
        .expect(201),
      request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          title: `Published Event ${runId}`,
          venue: 'Main Arena',
          startAt: '2026-12-26T09:00:00.000Z',
          endAt: '2026-12-26T18:00:00.000Z',
          status: 'PUBLISHED',
        })
        .expect(201),
    ]);

    draftEventId = (draftRes.body as ApiBody<{ id: string }>).data.id;
    eventId = (pubRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(draftEventId, eventId);

    const [vipRes, raceRes] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          name: 'VIP Pass',
          price: 1500000,
          totalQuota: 10,
          status: 'ACTIVE',
        })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          name: 'Limited Flash Tier',
          price: 250000,
          totalQuota: 5,
          status: 'ACTIVE',
        })
        .expect(201),
    ]);

    vipTierId = (vipRes.body as ApiBody<{ id: string }>).data.id;
    raceTierId = (raceRes.body as ApiBody<{ id: string }>).data.id;
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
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

  it('POST /api/orders validates Idempotency-Key (400) and published event (422)', async () => {
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 1 }] })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', `draft-${runId}`)
      .send({
        eventId: draftEventId,
        items: [{ ticketTierId: vipTierId, quantity: 1 }],
      })
      .expect(422);
  });

  it('POST /api/orders supports idempotent replay and per-user Idempotency-Key scope', async () => {
    const sharedKey = `shared-key-${runId}`;

    const first = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 2 }] })
      .expect(201);

    const firstBody = first.body as ApiBody<{
      id: string;
      totalAmount: number;
      status: string;
      items: Array<{ quantity: number }>;
    }>;
    expect(firstBody.data.totalAmount).toBe(3000000);
    expect(firstBody.data.status).toBe('PENDING');
    expect(firstBody.data.items).toHaveLength(1);
    paidOrderId = firstBody.data.id;

    // Replay by Attendee A with exact same payload returns the same order without deducting quota again
    const replay = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 2 }] })
      .expect(201);
    expect((replay.body as ApiBody<{ id: string }>).data.id).toBe(paidOrderId);

    // Replay by Attendee A with a DIFFERENT payload must fail with 409 Conflict
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 3 }] })
      .expect(409);

    // Different user (Attendee B) using the SAME Idempotency-Key succeeds with a distinct order
    const userBOrder = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeBToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 1 }] })
      .expect(201);
    cancelOrderId = (userBOrder.body as ApiBody<{ id: string }>).data.id;
    expect(cancelOrderId).not.toBe(paidOrderId);

    // Quota should be 10 - 2 - 1 = 7 (not 5!)
    const [tier] = await db
      .select({ availableQuota: ticketTiers.availableQuota })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, vipTierId));
    expect(tier.availableQuota).toBe(7);
  });

  it('POST /api/orders/:id/pay blocks self-payment (403) and allows ADMIN confirmation', async () => {
    // Attendee cannot self-pay their own order (must use HMAC payment webhook)
    await request(app.getHttpServer())
      .post(`/api/orders/${paidOrderId}/pay`)
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .send({ paymentMethod: 'VIRTUAL_ACCOUNT' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/orders/${paidOrderId}/pay`)
      .set('Authorization', `Bearer ${attendeeBToken}`)
      .send({ paymentMethod: 'VIRTUAL_ACCOUNT' })
      .expect(403);

    const payRes = await request(app.getHttpServer())
      .post(`/api/orders/${paidOrderId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        paymentMethod: 'VIRTUAL_ACCOUNT',
        paymentReference: `PAY-${runId}`,
      })
      .expect(200);

    const payBody = payRes.body as ApiBody<{ status: string; paidAt: string }>;
    expect(payBody.data.status).toBe('PAID');
    expect(payBody.data.paidAt).toBeTruthy();

    // Paying again returns 409
    await request(app.getHttpServer())
      .post(`/api/orders/${paidOrderId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(409);

    // Tickets endpoint lists 2 issued VALID tickets
    const ticketsRes = await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .query({ orderId: paidOrderId, status: 'VALID', tierId: vipTierId })
      .expect(200);

    const ticketsBody = ticketsRes.body as ApiBody<
      Array<{ id: string; ticketCode: string; status: string }>
    >;
    expect(ticketsBody.data).toHaveLength(2);
    expect(ticketsBody.data[0].ticketCode).not.toBe(
      ticketsBody.data[1].ticketCode,
    );
    expect(ticketsBody.paging?.total_items).toBe(2);

    const ticketId = ticketsBody.data[0].id;
    await request(app.getHttpServer())
      .get(`/api/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${attendeeBToken}`)
      .expect(403);
  });

  it('POST /api/orders/:id/cancel releases quota for PENDING order and rejects PAID order', async () => {
    await request(app.getHttpServer())
      .post(`/api/orders/${paidOrderId}/cancel`)
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .expect(409);

    const cancelRes = await request(app.getHttpServer())
      .post(`/api/orders/${cancelOrderId}/cancel`)
      .set('Authorization', `Bearer ${attendeeBToken}`)
      .expect(200);
    expect((cancelRes.body as ApiBody<{ status: string }>).data.status).toBe(
      'CANCELLED',
    );

    // Quota restored from 7 -> 8
    const [tier] = await db
      .select({ availableQuota: ticketTiers.availableQuota })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, vipTierId));
    expect(tier.availableQuota).toBe(8);
  });

  it('releases quota on expired PENDING orders (batch sweep & lazy expiration on /pay)', async () => {
    const exp1 = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', `exp-sweep-${runId}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 2 }] })
      .expect(201);
    const exp1Id = (exp1.body as ApiBody<{ id: string }>).data.id;

    // Backdate expiresAt to trigger batch sweep
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, exp1Id));

    const expiredCount = await ordersService.expireOverdueOrders();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const [exp1Row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, exp1Id));
    expect(exp1Row.status).toBe('EXPIRED');

    // Also test lazy expiration on /pay
    const exp2 = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .set('Idempotency-Key', `exp-lazy-${runId}`)
      .send({ eventId, items: [{ ticketTierId: vipTierId, quantity: 1 }] })
      .expect(201);
    const exp2Id = (exp2.body as ApiBody<{ id: string }>).data.id;

    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, exp2Id));

    await request(app.getHttpServer())
      .post(`/api/orders/${exp2Id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(409);

    // Both expired orders released their quota -> VIP availableQuota back to 8
    const [tier] = await db
      .select({ availableQuota: ticketTiers.availableQuota })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, vipTierId));
    expect(tier.availableQuota).toBe(8);
  });

  it('prevents overselling under concurrent bookings (12 parallel requests for 5 tickets)', async () => {
    const requests = Array.from({ length: 12 }, (_, idx) =>
      request(app.getHttpServer())
        .post('/api/orders')
        .set('Authorization', `Bearer ${attendeeAToken}`)
        .set('Idempotency-Key', `race-${runId}-${idx}`)
        .send({ eventId, items: [{ ticketTierId: raceTierId, quantity: 1 }] }),
    );

    const results = await Promise.all(requests);
    const succeeded = results.filter((r) => r.status === 201);
    const conflicted = results.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(conflicted).toHaveLength(7);

    const [tier] = await db
      .select({
        availableQuota: ticketTiers.availableQuota,
        status: ticketTiers.status,
      })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, raceTierId));
    expect(tier.availableQuota).toBe(0);
    expect(tier.status).toBe('SOLD_OUT');
  });

  it('supports Orders & Tickets pagination, filters, and detail access control', async () => {
    const ordersRes = await request(app.getHttpServer())
      .get('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .query({
        page: 1,
        size: 5,
        eventId,
        status: 'PAID',
        tierId: vipTierId,
      })
      .expect(200);

    const ordersBody = ordersRes.body as ApiBody<Array<{ id: string }>>;
    expect(ordersBody.data).toHaveLength(1);
    expect(ordersBody.data[0].id).toBe(paidOrderId);

    const detailRes = await request(app.getHttpServer())
      .get(`/api/orders/${paidOrderId}`)
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .expect(200);
    expect(
      (detailRes.body as ApiBody<{ items: unknown[] }>).data.items,
    ).toHaveLength(1);

    await request(app.getHttpServer())
      .get(`/api/orders/${paidOrderId}`)
      .set('Authorization', `Bearer ${attendeeBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/orders')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .query({
        startDate: '2026-12-31T00:00:00.000Z',
        endDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeAToken}`)
      .query({ status: 'INVALID' })
      .expect(400);
  });
});
