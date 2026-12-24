# Event Ticket & Check-in RESTful API

High-concurrency Event Ticketing, Gate Check-in, Real-Time Cached Dashboard, Waitlist, and Async CSV Export backend built with **NestJS**, **TypeScript**, **PostgreSQL**, **Drizzle ORM**, and **Redis**.

## Architecture & Highlights

- **3-Layer Clean Architecture per Module:** `Controller -> Service -> Repository`
- **Database Schema Isolation:** Dedicated PostgreSQL schema `event_ticket` via Drizzle ORM (`pgSchema('event_ticket')`) with 13 normalized tables, strict ENUMs, and composite filter/aggregation indexes.
- **High-Concurrency Booking (Zero Overselling):** Single ACID transaction with row-level pessimistic locking (`SELECT ... FOR UPDATE` with sorted lock acquisition order to prevent deadlocks) + per-user composite unique `Idempotency-Key`.
- **Automatic Order Expiration & Quota Release:** Periodic background sweep (`FOR UPDATE SKIP LOCKED`) + lazy expiration check on payment, automatically returning quota and dispatching async FIFO waitlist notifications.
- **Auth & RBAC Security:** JWT Access Token + Refresh Token rotation (`refresh_tokens` with SHA-256 hash), `AuthGuard`, `RolesGuard`, Organizer anti-IDOR event scoping, `helmet`, `1mb` payload limit, and `@nestjs/throttler` rate limiting.
- **Payment Webhook & Tamper-Proof QR:** HMAC-SHA256 verified payment webhook (`POST /api/orders/webhook/payment`), HMAC-signed non-sequential QR payloads, gate-to-tier restrictions, gate-to-staff assignments, atomic double-scan protection (`409` with original gate & timestamp), and immutable check-in audit trail.
- **Redis Caching + Bounded LRU Fallback:** Event dashboard metrics cached in Redis (`dashboard:event:{eventId}`) with automatic invalidation on bookings, payments, cancellations, expirations, and check-ins, plus bounded LRU memory fallback when Redis is unavailable.
- **Async CSV Export:** Background export jobs (`PROCESSING` -> `COMPLETED` / `FAILED`) for Attendees & Check-in Audit Logs with RFC-4180 escaping and formula-injection protection.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `REDIS_URL`, `QR_SECRET`, and `WEBHOOK_SECRET`.
3. Run database migrations:
   ```bash
   npm run db:migrate
   ```
4. Start the development server:
   ```bash
   npm run start:dev
   ```
5. Open Swagger UI at `http://localhost:3000/api/docs`.

## Scripts

```bash
npm run build         # Compile TypeScript
npm run lint          # ESLint check
npm test              # Unit tests
npm run test:e2e      # Full E2E test suite (8 suites)
npm run test:stress   # 100 concurrent booking requests for 10 tickets (proves 0 oversell)
npm run db:generate   # Generate Drizzle SQL migrations
npm run db:migrate    # Apply Drizzle migrations
```

## API Spec Documents

- [auth.md](./auth.md)
- [event.md](./event.md)
- [ticket-tier.md](./ticket-tier.md)
- [gate.md](./gate.md)
- [order.md](./order.md)
- [ticket.md](./ticket.md)
- [checkin.md](./checkin.md)
- [dashboard.md](./dashboard.md)
- [waitlist.md](./waitlist.md)
- [export.md](./export.md)
