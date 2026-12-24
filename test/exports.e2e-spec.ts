import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import {
  checkinAuditLogs,
  events,
  exportJobs,
  orders,
  tickets,
  users,
} from '../src/database/schema';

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

describe('Async CSV Export API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;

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
  let tierId = '';
  let gateId = '';
  let ticketCode = '';
  let qrPayload = '';

  const registerAndLogin = async (email: string, role: string) => {
    const reg = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ name: `Export ${role}`, email, password, role })
      .expect(201);
    const id = (reg.body as ApiBody<{ id: string }>).data.id;
    createdUserIds.push(id);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return { id, token: (login.body as ApiBody<{ token: string }>).data.token };
  };

  const waitForCompletion = async (jobId: string, token: string) => {
    for (let attempt = 0; attempt < 25; attempt++) {
      const res = await request(app.getHttpServer())
        .get(`/api/exports/${jobId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const data = (
        res.body as ApiBody<{
          status: string;
          totalRecords: number;
          content: string | null;
          errorMessage: string | null;
          completedAt: string | null;
        }>
      ).data;
      if (data.status !== 'PROCESSING') return data;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('Export job timed out while PROCESSING');
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get<DrizzleDB>(DRIZZLE);

    const [adm, org, otherOrg, staff, att] = await Promise.all([
      registerAndLogin(`e2e-exp-adm-${runId}@example.com`, 'ADMIN'),
      registerAndLogin(`e2e-exp-org-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-exp-org2-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-exp-staff-${runId}@example.com`, 'STAFF'),
      registerAndLogin(`e2e-exp-att-${runId}@example.com`, 'ATTENDEE'),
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
        title: `Export Event ${runId}`,
        venue: 'Expo Center',
        startAt: '2026-12-30T09:00:00.000Z',
        endAt: '2026-12-30T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);
    eventId = (eventRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(eventId);

    const [tierRes, gateRes] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'VIP', price: 750000, totalQuota: 10, status: 'ACTIVE' })
        .expect(201),
      request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .send({ name: 'Main Gate', code: 'GATE-EXP-1', isActive: true })
        .expect(201),
    ]);
    tierId = (tierRes.body as ApiBody<{ id: string }>).data.id;
    gateId = (gateRes.body as ApiBody<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .put(`/api/events/${eventId}/gates/${gateId}/staff`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ staffIds: [staffId] })
      .expect(200);

    // Book, pay, and check-in 1 ticket
    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .set('Idempotency-Key', `exp-order-${runId}`)
      .send({ eventId, items: [{ ticketTierId: tierId, quantity: 1 }] })
      .expect(201);
    const orderId = (orderRes.body as ApiBody<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post(`/api/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);

    const tRes = await request(app.getHttpServer())
      .get('/api/tickets')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .query({ orderId })
      .expect(200);
    const issuedTicket = (
      tRes.body as ApiBody<Array<{ ticketCode: string; qrPayload: string }>>
    ).data[0];
    ticketCode = issuedTicket.ticketCode;
    qrPayload = issuedTicket.qrPayload;

    await request(app.getHttpServer())
      .post('/api/checkins/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ eventId, gateId, qrPayload })
      .expect(200);
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await db
        .delete(exportJobs)
        .where(inArray(exportJobs.eventId, createdEventIds));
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

  it('enforces RBAC & ownership on POST /api/exports', async () => {
    await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${attendeeToken}`)
      .send({ type: 'ATTENDEES', eventId })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ type: 'ATTENDEES', eventId })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${otherOrgToken}`)
      .send({ type: 'ATTENDEES', eventId })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ type: 'ATTENDEES', eventId, status: 'BOGUS_STATUS' })
      .expect(400);
  });

  it('exports ATTENDEES CSV asynchronously (PROCESSING -> COMPLETED) and enforces job ownership', async () => {
    const queueRes = await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ type: 'ATTENDEES', eventId, tierId, status: 'CHECKED_IN' })
      .expect(202);

    const queueBody = queueRes.body as ApiBody<{
      jobId: string;
      status: string;
    }>;
    expect(queueBody.status).toBe(202);
    expect(queueBody.data.status).toBe('PROCESSING');

    // Non-requester cannot view this export job
    await request(app.getHttpServer())
      .get(`/api/exports/${queueBody.data.jobId}`)
      .set('Authorization', `Bearer ${otherOrgToken}`)
      .expect(403);

    const completed = await waitForCompletion(
      queueBody.data.jobId,
      organizerToken,
    );
    expect(completed.status).toBe('COMPLETED');
    expect(completed.totalRecords).toBe(1);
    expect(completed.completedAt).toBeTruthy();
    expect(completed.content).toContain(
      'ticketCode,attendeeName,attendeeEmail,tierName,status,checkedInAt,gateCode',
    );
    expect(completed.content).toContain(ticketCode);
    expect(completed.content).toContain('GATE-EXP-1');
  });

  it('exports CHECKIN_LOGS CSV asynchronously and lists export jobs', async () => {
    const queueRes = await request(app.getHttpServer())
      .post('/api/exports')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({ type: 'CHECKIN_LOGS', eventId, gateId, status: 'SUCCESS' })
      .expect(202);

    const jobId = (queueRes.body as ApiBody<{ jobId: string }>).data.jobId;
    const completed = await waitForCompletion(jobId, organizerToken);

    expect(completed.status).toBe('COMPLETED');
    expect(completed.totalRecords).toBe(1);
    expect(completed.content).toContain(
      'id,ticketCode,status,reason,tierName,gateCode,scannerEmail,scannedAt',
    );
    expect(completed.content).toContain(ticketCode);
    expect(completed.content).toContain('SUCCESS');

    const listRes = await request(app.getHttpServer())
      .get('/api/exports')
      .set('Authorization', `Bearer ${organizerToken}`)
      .query({ eventId })
      .expect(200);
    const listBody = listRes.body as ApiBody<unknown[]>;
    expect(listBody.data).toHaveLength(2);
    expect(listBody.paging?.total_items).toBe(2);
  });
});
