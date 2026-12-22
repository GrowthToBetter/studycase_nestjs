import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/setup-app';
import { DRIZZLE, DrizzleDB } from '../src/database/database.module';
import { events, orders, ticketTiers, users } from '../src/database/schema';

const TOTAL_CONCURRENT_REQUESTS = 100;
const INITIAL_TICKET_QUOTA = 10;

async function runStressTest(): Promise<void> {
  process.env.RATE_LIMIT_MAX = '500';
  process.env.ORDER_EXPIRY_SWEEP_MS = '0';

  const app: INestApplication<App> = await NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
  });
  configureApp(app);
  await app.init();

  const db = app.get<DrizzleDB>(DRIZZLE);
  const runId = Date.now();
  const password = 'Password123!';
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  try {
    const server: App = app.getHttpServer();

    const registerAndLogin = async (email: string, role: string) => {
      const reg = await request(server)
        .post('/api/auth/register')
        .send({ name: `Stress ${role}`, email, password, role })
        .expect(201);
      createdUserIds.push((reg.body as { data: { id: string } }).data.id);

      const login = await request(server)
        .post('/api/auth/login')
        .send({ email, password })
        .expect(200);
      return (login.body as { data: { token: string } }).data.token;
    };

    const [organizerToken, attendeeToken] = await Promise.all([
      registerAndLogin(`stress-org-${runId}@example.com`, 'ORGANIZER'),
      registerAndLogin(`stress-att-${runId}@example.com`, 'ATTENDEE'),
    ]);

    const eventRes = await request(server)
      .post('/api/events')
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        title: `Concurrency Stress Test ${runId}`,
        venue: 'Stress Arena',
        startAt: '2026-12-31T09:00:00.000Z',
        endAt: '2026-12-31T18:00:00.000Z',
        status: 'PUBLISHED',
      })
      .expect(201);
    const eventId = (eventRes.body as { data: { id: string } }).data.id;
    createdEventIds.push(eventId);

    const tierRes = await request(server)
      .post(`/api/events/${eventId}/tiers`)
      .set('Authorization', `Bearer ${organizerToken}`)
      .send({
        name: 'Flash Sale 10',
        price: 100000,
        totalQuota: INITIAL_TICKET_QUOTA,
        status: 'ACTIVE',
      })
      .expect(201);
    const tierId = (tierRes.body as { data: { id: string } }).data.id;

    console.log(
      `Firing ${TOTAL_CONCURRENT_REQUESTS} concurrent booking requests for ${INITIAL_TICKET_QUOTA} remaining tickets...`,
    );
    const startedAt = Date.now();

    const responses = await Promise.all(
      Array.from({ length: TOTAL_CONCURRENT_REQUESTS }, (_, idx) =>
        request(server)
          .post('/api/orders')
          .set('Authorization', `Bearer ${attendeeToken}`)
          .set('Idempotency-Key', `stress-${runId}-${idx}`)
          .send({ eventId, items: [{ ticketTierId: tierId, quantity: 1 }] }),
      ),
    );

    const elapsedMs = Date.now() - startedAt;
    const succeeded = responses.filter((r) => r.status === 201).length;
    const conflicts = responses.filter((r) => r.status === 409).length;
    const other = responses.filter(
      (r) => r.status !== 201 && r.status !== 409,
    );

    const [tierAfter] = await db
      .select({
        totalQuota: ticketTiers.totalQuota,
        availableQuota: ticketTiers.availableQuota,
        status: ticketTiers.status,
      })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, tierId));

    const orderRows = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.eventId, eventId));

    console.log('--- Concurrency Stress Test Result ---');
    console.log(`Elapsed:           ${elapsedMs} ms`);
    console.log(`Total Requests:    ${TOTAL_CONCURRENT_REQUESTS}`);
    console.log(`201 Created:       ${succeeded}`);
    console.log(`409 Conflict:      ${conflicts}`);
    console.log(`Other Statuses:    ${other.length}`);
    console.log(`Orders in DB:      ${orderRows.length}`);
    console.log(`Final Quota:       ${tierAfter.availableQuota}/${tierAfter.totalQuota} (${tierAfter.status})`);

    if (
      succeeded !== INITIAL_TICKET_QUOTA ||
      conflicts !== TOTAL_CONCURRENT_REQUESTS - INITIAL_TICKET_QUOTA ||
      other.length !== 0 ||
      orderRows.length !== INITIAL_TICKET_QUOTA ||
      tierAfter.availableQuota !== 0 ||
      tierAfter.status !== 'SOLD_OUT'
    ) {
      throw new Error('Concurrency invariant violated (overselling or mismatch detected)');
    }

    console.log('PASS: Zero overselling proven with exact final quota = 0.');
  } finally {
    if (createdEventIds.length > 0) {
      await db.delete(orders).where(inArray(orders.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await app.close();
  }
}

runStressTest().catch((err) => {
  console.error('Stress test failed:', err);
  process.exit(1);
});
