import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import { events, users } from '../src/database/schema';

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

describe('Auth & Events API (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;

  const runId = Date.now();
  const organizer1Email = `e2e-org1-${runId}@example.com`;
  const organizer2Email = `e2e-org2-${runId}@example.com`;
  const attendeeEmail = `e2e-att-${runId}@example.com`;
  const password = 'Password123!';

  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  let organizer1Token = '';
  let organizer2Token = '';
  let attendeeToken = '';
  let eventId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get<DrizzleDB>(DRIZZLE);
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

  describe('Auth (/api/auth)', () => {
    it('POST /api/auth/register creates organizer and attendee users', async () => {
      const res1 = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name: 'Organizer One',
          email: organizer1Email,
          password,
          role: 'ORGANIZER',
        })
        .expect(201);

      const body1 = res1.body as ApiBody<{
        id: string;
        email: string;
        role: string;
        password?: string;
      }>;
      expect(body1.status).toBe(201);
      expect(body1.data.email).toBe(organizer1Email);
      expect(body1.data.role).toBe('ORGANIZER');
      expect(body1.data.password).toBeUndefined();
      createdUserIds.push(body1.data.id);

      const res2 = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name: 'Organizer Two',
          email: organizer2Email,
          password,
          role: 'ORGANIZER',
        })
        .expect(201);
      createdUserIds.push((res2.body as ApiBody<{ id: string }>).data.id);

      const res3 = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name: 'Attendee User',
          email: attendeeEmail,
          password,
        })
        .expect(201);
      const body3 = res3.body as ApiBody<{ id: string; role: string }>;
      expect(body3.data.role).toBe('ATTENDEE');
      createdUserIds.push(body3.data.id);
    });

    it('POST /api/auth/register rejects duplicate email with 409', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          name: 'Duplicate User',
          email: organizer1Email,
          password,
        })
        .expect(409);

      const body = res.body as ApiBody<null>;
      expect(body.status).toBe(409);
      expect(body.data).toBeNull();
    });

    it('POST /api/auth/login rejects wrong password with 401', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: organizer1Email, password: 'WrongPassword!' })
        .expect(401);
    });

    it('POST /api/auth/login returns JWT token and allows /me', async () => {
      const login1 = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: organizer1Email, password })
        .expect(200);
      organizer1Token = (login1.body as ApiBody<{ token: string }>).data.token;
      expect(organizer1Token).toBeTruthy();

      const login2 = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: organizer2Email, password })
        .expect(200);
      organizer2Token = (login2.body as ApiBody<{ token: string }>).data.token;

      const login3 = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: attendeeEmail, password })
        .expect(200);
      attendeeToken = (login3.body as ApiBody<{ token: string }>).data.token;

      const meRes = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .expect(200);
      const meBody = meRes.body as ApiBody<{
        email: string;
        password?: string;
        token?: string;
      }>;
      expect(meBody.data.email).toBe(organizer1Email);
      expect(meBody.data.password).toBeUndefined();
      expect(meBody.data.token).toBeUndefined();
    });

    it('GET /api/auth/me without token returns 401, unknown route returns 404', async () => {
      await request(app.getHttpServer()).get('/api/auth/me').expect(401);
      await request(app.getHttpServer()).get('/api/not-found-route').expect(404);
    });
  });

  describe('Events (/api/events)', () => {
    it('POST /api/events forbids ATTENDEE with 403', async () => {
      await request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${attendeeToken}`)
        .send({
          title: `Forbidden Event ${runId}`,
          venue: 'JCC',
          startAt: '2026-12-20T09:00:00.000Z',
          endAt: '2026-12-20T18:00:00.000Z',
        })
        .expect(403);
    });

    it('POST /api/events rejects whitespace-only title/venue with 400 and endAt <= startAt with 422', async () => {
      await request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .send({
          title: '   ',
          venue: 'JCC',
          startAt: '2026-12-20T09:00:00.000Z',
          endAt: '2026-12-20T18:00:00.000Z',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .send({
          title: `Invalid Dates ${runId}`,
          venue: 'JCC',
          startAt: '2026-12-20T18:00:00.000Z',
          endAt: '2026-12-20T09:00:00.000Z',
        })
        .expect(422);
    });

    it('POST /api/events creates an event for ORGANIZER', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/events')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .send({
          title: `Jakarta Tech Conf ${runId}`,
          description: 'Annual conference',
          venue: 'Jakarta Convention Center',
          startAt: '2026-12-20T09:00:00.000Z',
          endAt: '2026-12-20T18:00:00.000Z',
          status: 'DRAFT',
        })
        .expect(201);

      const body = res.body as ApiBody<{ id: string; status: string }>;
      expect(body.status).toBe(201);
      expect(body.data.status).toBe('DRAFT');
      eventId = body.data.id;
      createdEventIds.push(eventId);
    });

    it('GET /api/events hides DRAFT from anonymous callers and shows own DRAFT to owner', async () => {
      const publicDraftRes = await request(app.getHttpServer())
        .get('/api/events')
        .query({ page: 1, size: 10, status: 'DRAFT', search: String(runId) })
        .expect(200);
      expect((publicDraftRes.body as ApiBody<unknown[]>).data).toHaveLength(0);

      const res = await request(app.getHttpServer())
        .get('/api/events')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .query({ page: 1, size: 10, status: 'DRAFT', search: String(runId) })
        .expect(200);

      const body = res.body as ApiBody<Array<{ id: string }>>;
      expect(body.data.some((e) => e.id === eventId)).toBe(true);
      expect(body.paging?.page).toBe(1);
      expect(body.paging?.total_items).toBeGreaterThanOrEqual(1);

      await request(app.getHttpServer())
        .get('/api/events')
        .query({ status: 'INVALID' })
        .expect(400);
    });

    it('GET /api/events/:id hides DRAFT from public (404), shows to owner, and validates UUID', async () => {
      await request(app.getHttpServer())
        .get(`/api/events/${eventId}`)
        .expect(404);

      const res = await request(app.getHttpServer())
        .get(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${organizer1Token}`)
        .expect(200);
      expect((res.body as ApiBody<{ id: string }>).data.id).toBe(eventId);

      await request(app.getHttpServer())
        .get('/api/events/not-a-uuid')
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/events/00000000-0000-4000-8000-000000000000')
        .expect(404);
    });

    it('PATCH /api/events/:id forbids non-owner and allows owner', async () => {
      await request(app.getHttpServer())
        .patch(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${organizer2Token}`)
        .send({ status: 'PUBLISHED' })
        .expect(403);

      const res = await request(app.getHttpServer())
        .patch(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${organizer1Token}`)
        .send({ title: `Updated Tech Conf ${runId}`, status: 'PUBLISHED' })
        .expect(200);

      const body = res.body as ApiBody<{ title: string; status: string }>;
      expect(body.data.status).toBe('PUBLISHED');
      expect(body.data.title).toContain('Updated Tech Conf');
    });

    it('DELETE /api/events/:id forbids non-owner and allows owner', async () => {
      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${organizer2Token}`)
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${organizer1Token}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/events/${eventId}`)
        .expect(404);
    });
  });

  describe('Auth Logout', () => {
    it('DELETE /api/auth/logout revokes token immediately', async () => {
      await request(app.getHttpServer())
        .delete('/api/auth/logout')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${organizer1Token}`)
        .expect(401);
    });
  });
});
