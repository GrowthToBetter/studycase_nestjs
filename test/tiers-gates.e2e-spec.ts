import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import { events, ticketTiers, users } from '../src/database/schema';

interface ApiBody<T = Record<string, any>> {
  status: number;
  data: T;
  message: string;
}

describe('Ticket Tiers & Gates API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;

  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let ownerToken = '';
  let otherOrgToken = '';
  let staffToken = '';
  let staffId = '';
  let attendeeToken = '';
  let eventId = '';
  let vipTierId = '';
  let regTierId = '';
  let vipGateId = '';
  let regGateId = '';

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

    const [owner, otherOrg, staff, attendee] = await Promise.all([
      registerAndLogin(`e2e-tg-owner-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-tg-other-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`e2e-tg-staff-${runId}@example.com`, 'STAFF'),
      registerAndLogin(`e2e-tg-att-${runId}@example.com`, 'ATTENDEE'),
    ]);
    ownerToken = owner.token;
    otherOrgToken = otherOrg.token;
    staffToken = staff.token;
    staffId = staff.id;
    attendeeToken = attendee.token;

    const eventRes = await request(app.getHttpServer())
      .post('/api/events')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: `Tiers Gates Event ${runId}`,
        venue: 'Jakarta Convention Center',
        startAt: '2026-12-20T09:00:00.000Z',
        endAt: '2026-12-20T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);

    eventId = (eventRes.body as ApiBody<{ id: string }>).data.id;
    createdEventIds.push(eventId);
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await app.close();
  });

  describe('Ticket Tiers (/api/events/:eventId/tiers)', () => {
    it('POST enforces RBAC, ownership, sale window (422), and unique name (409)', async () => {
      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${attendeeToken}`)
        .send({ name: 'Blocked', price: 100000, totalQuota: 10 })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .send({ name: 'Blocked', price: 100000, totalQuota: 10 })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Bad Window',
          price: 100000,
          totalQuota: 10,
          saleStartAt: '2026-12-19T12:00:00.000Z',
          saleEndAt: '2026-12-10T12:00:00.000Z',
        })
        .expect(422);

      const res1 = await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'VIP Pass',
          description: 'Front row',
          price: 1500000,
          totalQuota: 100,
          saleStartAt: '2026-12-10T00:00:00.000Z',
          saleEndAt: '2026-12-19T23:59:59.000Z',
          status: 'ACTIVE',
        })
        .expect(201);

      const body1 = res1.body as ApiBody<{
        id: string;
        totalQuota: number;
        availableQuota: number;
      }>;
      expect(body1.data.totalQuota).toBe(100);
      expect(body1.data.availableQuota).toBe(100);
      vipTierId = body1.data.id;

      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'VIP Pass', price: 1500000, totalQuota: 50 })
        .expect(409);

      const res2 = await request(app.getHttpServer())
        .post(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Regular Pass',
          price: 500000,
          totalQuota: 200,
          status: 'INACTIVE',
        })
        .expect(201);
      regTierId = (res2.body as ApiBody<{ id: string }>).data.id;
    });

    it('GET hides INACTIVE tiers from public, shows all to owner, and fetches detail', async () => {
      const publicRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers`)
        .expect(200);
      expect((publicRes.body as ApiBody<unknown[]>).data).toHaveLength(1);

      const ownerAllRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect((ownerAllRes.body as ApiBody<unknown[]>).data).toHaveLength(2);

      const activeRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers`)
        .query({ status: 'ACTIVE' })
        .expect(200);
      const activeList = (activeRes.body as ApiBody<Array<{ id: string }>>)
        .data;
      expect(activeList).toHaveLength(1);
      expect(activeList[0].id).toBe(vipTierId);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers`)
        .query({ status: 'INVALID' })
        .expect(400);

      const detailRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers/${vipTierId}`)
        .expect(200);
      expect((detailRes.body as ApiBody<{ id: string }>).data.id).toBe(
        vipTierId,
      );

      // INACTIVE tier detail hidden from public (404)
      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers/${regTierId}`)
        .expect(404);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers/00000000-0000-4000-8000-000000000000`)
        .expect(404);
    });

    it('PATCH updates tier, adjusts quota safely, and rejects totalQuota < usedQuota (422)', async () => {
      await request(app.getHttpServer())
        .patch(`/api/events/${eventId}/tiers/${vipTierId}`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .send({ price: 2000000 })
        .expect(403);

      // Simulate 20 reserved/sold tickets on VIP Pass (100 total, 80 available)
      await db
        .update(ticketTiers)
        .set({ availableQuota: 80 })
        .where(eq(ticketTiers.id, vipTierId));

      await request(app.getHttpServer())
        .patch(`/api/events/${eventId}/tiers/${vipTierId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ totalQuota: 15 })
        .expect(422);

      const updRes = await request(app.getHttpServer())
        .patch(`/api/events/${eventId}/tiers/${vipTierId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ price: 1750000, totalQuota: 120 })
        .expect(200);

      const updBody = updRes.body as ApiBody<{
        price: number;
        totalQuota: number;
        availableQuota: number;
      }>;
      expect(updBody.data.price).toBe(1750000);
      expect(updBody.data.totalQuota).toBe(120);
      expect(updBody.data.availableQuota).toBe(100);
    });

    it('DELETE removes tier for owner and forbids non-owner', async () => {
      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}/tiers/${regTierId}`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}/tiers/${regTierId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/tiers/${regTierId}`)
        .expect(404);
    });
  });

  describe('Gates (/api/events/:eventId/gates)', () => {
    it('POST enforces RBAC, ownership, and unique code per event (409)', async () => {
      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ name: 'Blocked Gate', code: 'GATE-X' })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .send({ name: 'Blocked Gate', code: 'GATE-X' })
        .expect(403);

      const res1 = await request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'VIP Main Entrance',
          code: 'GATE-VIP-1',
          location: 'North Lobby Floor 1',
          isActive: true,
        })
        .expect(201);
      vipGateId = (res1.body as ApiBody<{ id: string }>).data.id;

      await request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Duplicate VIP', code: 'GATE-VIP-1' })
        .expect(409);

      const res2 = await request(app.getHttpServer())
        .post(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Regular Entrance A',
          code: 'GATE-REG-A',
          isActive: false,
        })
        .expect(201);
      regGateId = (res2.body as ApiBody<{ id: string }>).data.id;
    });

    it('GET scopes STAFF to assigned gates, forbids other organizers/attendees, and filters isActive accurately', async () => {
      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .expect(401);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${attendeeToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .expect(403);

      // Unassigned STAFF sees 0 gates
      const unassignedRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(200);
      expect((unassignedRes.body as ApiBody<unknown[]>).data).toHaveLength(0);

      // Assign STAFF to both gates
      await Promise.all([
        request(app.getHttpServer())
          .put(`/api/events/${eventId}/gates/${vipGateId}/staff`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ staffIds: [staffId] })
          .expect(200),
        request(app.getHttpServer())
          .put(`/api/events/${eventId}/gates/${regGateId}/staff`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ staffIds: [staffId] })
          .expect(200),
      ]);

      const staffRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(200);
      expect((staffRes.body as ApiBody<unknown[]>).data).toHaveLength(2);

      const inactiveRes = await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${staffToken}`)
        .query({ isActive: 'false' })
        .expect(200);
      const inactiveList = (inactiveRes.body as ApiBody<Array<{ id: string }>>)
        .data;
      expect(inactiveList).toHaveLength(1);
      expect(inactiveList[0].id).toBe(regGateId);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}/gates`)
        .set('Authorization', `Bearer ${staffToken}`)
        .query({ isActive: 'invalid' })
        .expect(400);
    });

    it('PATCH updates gate and DELETE removes gate for owner', async () => {
      await request(app.getHttpServer())
        .patch(`/api/events/${eventId}/gates/${vipGateId}`)
        .set('Authorization', `Bearer ${otherOrgToken}`)
        .send({ isActive: false })
        .expect(403);

      const updRes = await request(app.getHttpServer())
        .patch(`/api/events/${eventId}/gates/${vipGateId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'VIP North Entrance',
          location: 'North Lobby Wing B',
          isActive: false,
        })
        .expect(200);
      const updBody = updRes.body as ApiBody<{
        name: string;
        isActive: boolean;
      }>;
      expect(updBody.data.name).toBe('VIP North Entrance');
      expect(updBody.data.isActive).toBe(false);

      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}/gates/${regGateId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}/gates/${regGateId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
    });
  });
});
