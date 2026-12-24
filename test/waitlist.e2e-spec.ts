import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import { events, orders, users, waitlistEntries } from '../src/database/schema';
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

describe('Waitlist API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let ordersService: OrdersService;

  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let organizerToken = '';
  let otherOrgToken = '';
  let buyerToken = '';
  let waiter1Token = '';
  let waiter2Token = '';
  let eventId = '';
  let tierId = '';
  let pendingOrderId = '';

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

    [organizerToken, otherOrgToken, buyerToken, waiter1Token, waiter2Token] =
      await Promise.all([
        registerAndLogin(`e2e-wl-org-${runId}@example.com`, 'ORGANIZER'),
        registerAndLogin(`e2e-wl-org2-${runId}@example.com`, 'ORGANIZER'),
        registerAndLogin(`e2e-wl-buyer-${runId}@example.com`, 'ATTENDEE'),
        registerAndLogin(`e2e-wl-w1-${runId}@example.com`, 'ATTENDEE'),
        registerAndLogin(`e2e-wl-w2-${runId}@example.com`, 'ATTENDEE'),
      ]);

    const eventRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        title: `Waitlist Event ${runId}`,
        venue: 'Main Stadium',
        startAt: '2026-12-29T09:00:00.000Z',
        endAt: '2026-12-29T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);
    eventId = (eventRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(eventId);

    const tierRes = await request(app.getHttpServer())
      .post(`/api/events/${eventId}/tiers`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        name: 'Limited Front Row',
        price: 500000,
        totalQuota: 1,
        status: 'ACTIVE',
      })
      .expect(201);
    tierId = (tierRes.body as ApiBody<{ id: string }>).data.id;
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await db
        .delete(waitlistEntries)
        .where(inArray(waitlistEntries.eventId, createdEventIds));
      await db.delete(orders).where(inArray(orders.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await app.close();
  });

  it('rejects joining waitlist while tier still has available quota (422)', async () => {
    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/tiers/${tierId}/waitlist`)
      .set('Authorization', `Bearer ${waiter1Token}`)
      .send({ quantity: 1 })
      .expect(422);
  });

  it('allows joining waitlist when tier sells out, rejects duplicates (409), and scopes listing', async () => {
    // Buyer reserves the last ticket -> tier becomes SOLD_OUT
    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerToken}`)
      .set('Idempotency-Key', `wl-sellout-${runId}`)
      .send({ eventId, items: [{ ticketTierId: tierId, quantity: 1 }] })
      .expect(201);
    pendingOrderId = (orderRes.body as ApiBody<{ id: string }>).data.id;

    // Waiter 1 joins waitlist (FIFO #1)
    const w1Res = await request(app.getHttpServer())
      .post(`/api/events/${eventId}/tiers/${tierId}/waitlist`)
      .set('Authorization', `Bearer ${waiter1Token}`)
      .send({ quantity: 1 })
      .expect(201);
    expect((w1Res.body as ApiBody<{ status: string }>).data.status).toBe(
      'WAITING',
    );

    // Duplicate join by Waiter 1 -> 409
    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/tiers/${tierId}/waitlist`)
      .set('Authorization', `Bearer ${waiter1Token}`)
      .send({ quantity: 1 })
      .expect(409);

    // Waiter 2 joins waitlist (FIFO #2)
    await request(app.getHttpServer())
      .post(`/api/events/${eventId}/tiers/${tierId}/waitlist`)
      .set('Authorization', `Bearer ${waiter2Token}`)
      .send({ quantity: 1 })
      .expect(201);

    // Owner organizer sees both entries; other organizer sees 0 (anti-IDOR)
    const [ownerList, otherList] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/waitlist')
        .set('Authorization', `Bearer ${organizerToken}`)
        .query({ eventId, tierId, status: 'WAITING' })
        .expect(200),
      request(app.getHttpServer())
        .get('/api/waitlist')
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .query({ eventId })
        .expect(200),
    ]);

    expect((ownerList.body as ApiBody<unknown[]>).data).toHaveLength(2);
    expect((otherList.body as ApiBody<unknown[]>).data).toHaveLength(0);
  });

  it('automatically triggers async waitlist notification (FIFO) when unpaid order expires', async () => {
    // Expire buyer's unpaid order (releases 1 ticket)
    await db
      .update(orders)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orders.id, pendingOrderId));

    const expiredCount = await ordersService.expireOverdueOrders();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    // Poll briefly for async setImmediate waitlist notification worker to complete
    let notifiedEntries: Array<{ status: string; notifiedAt: string | null }> =
      [];
    for (let attempt = 0; attempt < 20; attempt++) {
      const res = await request(app.getHttpServer())
        .get('/api/waitlist')
        .set('Authorization', `Bearer ${waiter1Token}`)
        .query({ eventId, tierId })
        .expect(200);
      notifiedEntries = (
        res.body as ApiBody<
          Array<{ status: string; notifiedAt: string | null }>
        >
      ).data;
      if (notifiedEntries[0]?.status === 'NOTIFIED') break;
      await new Promise((r) => setTimeout(r, 150));
    }

    // FIFO #1 (Waiter 1) is NOTIFIED; FIFO #2 (Waiter 2) stays WAITING because only 1 ticket was released
    expect(notifiedEntries).toHaveLength(1);
    expect(notifiedEntries[0].status).toBe('NOTIFIED');
    expect(notifiedEntries[0].notifiedAt).toBeTruthy();

    const w2List = await request(app.getHttpServer())
      .get('/api/waitlist')
      .set('Authorization', `Bearer ${waiter2Token}`)
      .query({ eventId, tierId })
      .expect(200);
    expect(
      (w2List.body as ApiBody<Array<{ status: string }>>).data[0].status,
    ).toBe('WAITING');

    // Re-sell out the tier (Waiter 1 buys the released ticket), then organizer increases totalQuota -> notifies Waiter 2
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${waiter1Token}`)
      .set('Idempotency-Key', `wl-rebuy-${runId}`)
      .send({ eventId, items: [{ ticketTierId: tierId, quantity: 1 }] })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/events/${eventId}/tiers/${tierId}`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ totalQuota: 2 })
      .expect(200);

    let w2Status = 'WAITING';
    for (let attempt = 0; attempt < 20; attempt++) {
      const res = await request(app.getHttpServer())
        .get('/api/waitlist')
        .set('Authorization', `Bearer ${waiter2Token}`)
        .query({ eventId, tierId })
        .expect(200);
      w2Status = (res.body as ApiBody<Array<{ status: string }>>).data[0]
        ?.status;
      if (w2Status === 'NOTIFIED') break;
      await new Promise((r) => setTimeout(r, 150));
    }
    expect(w2Status).toBe('NOTIFIED');
  });
});
