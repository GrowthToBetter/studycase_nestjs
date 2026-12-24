import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import {
  getWebhookSecret,
  signWebhookBody,
} from '../src/common/utils/crypto.util';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import {
  checkinAuditLogs,
  events,
  orders,
  tickets,
  users,
} from '../src/database/schema';

interface ApiBody<T = Record<string, any>> {
  status: number;
  data: T;
  message: string;
}

describe('Full Brief Audit: Refresh Rotation, HMAC Webhook, Signed QR & Gate Restrictions (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;

  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let organizerToken = '';
  let staff1Token = '';
  let staff1Id = '';
  let staff2Token = '';
  let attendeeToken = '';
  let attendeeRefreshToken = '';

  let eventId = '';
  let vipTierId = '';
  let regTierId = '';
  let vipGateId = '';

  const registerAndLogin = async (email: string, role: string) => {
    const reg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: `Audit ${role}`, email, password, role })
      .expect(201);
    const id = (reg.body as ApiBody<{ id: string }>).data.id;
    createdUserIds.push(id);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    const loginData = (
      login.body as ApiBody<{ token: string; refreshToken: string }>
    ).data;
    return { id, token: loginData.token, refreshToken: loginData.refreshToken };
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get<DrizzleDB>(DRIZZLE);

    const [org, s1, s2, att] = await Promise.all([
      registerAndLogin(`e2e-aud-org-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-aud-s1-${runId}@example.com`, 'STAFF'),
      registerAndLogin(`e2e-aud-s2-${runId}@example.com`, 'STAFF'),
      registerAndLogin(`e2e-aud-att-${runId}@example.com`, 'ATTENDEE'),
    ]);

    organizerToken = org.token;
    staff1Token = s1.token;
    staff1Id = s1.id;
    staff2Token = s2.token;
    attendeeToken = att.token;
    attendeeRefreshToken = att.refreshToken;

    const eventRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        title: `Audit Event ${runId}`,
        venue: 'Audit Hall',
        startAt: '2026-12-30T09:00:00.000Z',
        endAt: '2026-12-30T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);
    eventId = (eventRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(eventId);

    const [vipRes, regRes, gateRes] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'VIP', price: 1000000, totalQuota: 10, status: 'ACTIVE' })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({
          name: 'Regular',
          price: 300000,
          totalQuota: 10,
          status: 'ACTIVE',
        })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'VIP Gate', code: 'GATE-VIP-AUD', isActive: true })
        .expect(201),
    ]);

    vipTierId = (vipRes.body as ApiBody<{ id: string }>).data.id;
    regTierId = (regRes.body as ApiBody<{ id: string }>).data.id;
    vipGateId = (gateRes.body as ApiBody<{ id: string }>).data.id;

    // Restrict VIP Gate to VIP tier only & assign Staff 1 only
    await Promise.all([
      request(app.getHttpServer())
        .put(`/api/events/${eventId}/gates/${vipGateId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ ticketTierIds: [vipTierId] })
        .expect(200),
      request(app.getHttpServer())
        .put(`/api/events/${eventId}/gates/${vipGateId}/staff`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ staffIds: [staff1Id] })
        .expect(200),
    ]);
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

  it('rotates refresh tokens on POST /api/auth/refresh and rejects reused tokens (401)', async () => {
    const refreshRes = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: attendeeRefreshToken })
      .expect(200);

    const rotated = (
      refreshRes.body as ApiBody<{
        token: string;
        accessToken: string;
        refreshToken: string;
      }>
    ).data;
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(attendeeRefreshToken);

    // Reusing old refresh token must fail with 401
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: attendeeRefreshToken })
      .expect(401);

    // Update attendeeToken to the newly rotated access token
    attendeeToken = rotated.token;
  });

  it('validates HMAC payment webhook, signed QR integrity, gate-staff/tier rules, and 409 check-in details', async () => {
    // Create order with 1 VIP + 1 Regular ticket
    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .set('Idempotency-Key', `aud-wh-${runId}`)
      .send({
        eventId,
        items: [
          { ticketTierId: vipTierId, quantity: 1 },
          { ticketTierId: regTierId, quantity: 1 },
        ],
      })
      .expect(201);

    const orderData = (
      orderRes.body as ApiBody<{ id: string; totalAmount: number }>
    ).data;
    expect(Number.isInteger(orderData.totalAmount)).toBe(true);
    expect(orderData.totalAmount).toBe(1300000);

    const webhookBody = {
      orderId: orderData.id,
      paymentMethod: 'QRIS',
      paymentReference: `WH-${runId}`,
    };

    // Invalid HMAC signature -> 401
    await request(app.getHttpServer())
      .post('/api/orders/webhook/payment')
      .set('X-Webhook-Signature', 'forged-signature')
      .send(webhookBody)
      .expect(401);

    // Valid HMAC signature -> 200 PAID + signed QR tickets issued
    const canonical = JSON.stringify({
      orderId: webhookBody.orderId,
      paymentMethod: webhookBody.paymentMethod,
      paymentReference: webhookBody.paymentReference,
    });
    const validSig = signWebhookBody(
      canonical,
      getWebhookSecret(process.env.WEBHOOK_SECRET),
    );

    await request(app.getHttpServer())
      .post('/api/orders/webhook/payment')
      .set('X-Webhook-Signature', validSig)
      .send(webhookBody)
      .expect(200);

    const ticketsRes = await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .query({ orderId: orderData.id })
      .expect(200);

    const issued = (
      ticketsRes.body as ApiBody<
        Array<{ ticketTierId: string; qrPayload: string }>
      >
    ).data;
    const vipTicket = issued.find((t) => t.ticketTierId === vipTierId)!;
    const regTicket = issued.find((t) => t.ticketTierId === regTierId)!;
    expect(vipTicket.qrPayload).toContain('.');
    expect(regTicket.qrPayload).toContain('.');

    // Unassigned Staff 2 cannot scan at VIP Gate -> 403
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staff2Token}`)
      .send({ eventId, gateId: vipGateId, qrPayload: vipTicket.qrPayload })
      .expect(403);

    // Tampered QR payload -> 422 + INVALID_QR audit log
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        eventId,
        gateId: vipGateId,
        qrPayload: `${vipTicket.qrPayload}deadbeef`,
      })
      .expect(422);

    // Regular ticket at VIP-only Gate -> 422 + WRONG_GATE audit log
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ eventId, gateId: vipGateId, qrPayload: regTicket.qrPayload })
      .expect(422);

    // Valid VIP signed QR by assigned Staff 1 -> 200 SUCCESS
    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ eventId, gateId: vipGateId, qrPayload: vipTicket.qrPayload })
      .expect(200);

    // Double-scan -> 409 containing original gate name & timestamp
    const dupRes = await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ eventId, gateId: vipGateId, qrPayload: vipTicket.qrPayload })
      .expect(409);

    const dupMessage = (dupRes.body as ApiBody<null>).message;
    expect(dupMessage).toContain('VIP Gate');
    expect(dupMessage).toMatch(/\d{4}-\d{2}-\d{2}T/);

    // Audit logs recorded INVALID_QR and WRONG_GATE
    const [invalidQrLogs, wrongGateLogs] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/checkins/logs')
        .set('Authorization', `Bearer ${organizerToken}`)
        .query({ eventId, status: 'INVALID_QR' })
        .expect(200),
      request(app.getHttpServer())
        .get('/api/checkins/logs')
        .set('Authorization', `Bearer ${organizerToken}`)
        .query({ eventId, status: 'WRONG_GATE' })
        .expect(200),
    ]);

    expect((invalidQrLogs.body as ApiBody<unknown[]>).data).toHaveLength(1);
    expect((wrongGateLogs.body as ApiBody<unknown[]>).data).toHaveLength(1);
  });
});
