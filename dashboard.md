# DASHBOARD API SPEC

## Get Event Dashboard Metrics API
Endpoint: GET /api/events/:eventId/dashboard
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)

Caching Strategy:
- Cached in Redis under key `dashboard:event:{eventId}` (with TTL and single-flight cache stampede protection).
- Cache is automatically invalidated on:
  - New order / booking (`POST /api/orders`)
  - Order payment, cancellation, or expiration
  - Successful ticket check-in (`POST /api/checkins/scan`)
  - Ticket tier or gate create/update/delete, or event deletion

Response Body Success:
```json
{
  "status": 200,
  "data": {
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "orders": {
      "total": 45,
      "pending": 5,
      "paid": 35,
      "expired": 3,
      "cancelled": 2
    },
    "revenue": {
      "paidAmount": 42500000,
      "pendingAmount": 5000000
    },
    "tickets": {
      "totalQuota": 600,
      "availableQuota": 520,
      "reserved": 10,
      "sold": 70,
      "checkedIn": 48,
      "checkinRate": 68.57
    },
    "tiers": [
      {
        "tierId": "770e8400-e29b-41d4-a716-446655440001",
        "name": "VIP Pass",
        "totalQuota": 100,
        "availableQuota": 80,
        "sold": 18,
        "checkedIn": 15
      },
      {
        "tierId": "770e8400-e29b-41d4-a716-446655440002",
        "name": "Regular Pass",
        "totalQuota": 500,
        "availableQuota": 440,
        "sold": 52,
        "checkedIn": 33
      }
    ],
    "gates": [
      {
        "gateId": "880e8400-e29b-41d4-a716-446655440001",
        "name": "VIP Main Entrance",
        "code": "GATE-VIP-1",
        "totalCheckins": 15
      },
      {
        "gateId": "880e8400-e29b-41d4-a716-446655440002",
        "name": "Regular Entrance A",
        "code": "GATE-REG-A",
        "totalCheckins": 33
      }
    ],
    "generatedAt": "2026-12-20T10:00:00.000Z"
  },
  "message": "Get event dashboard metrics success"
}
```
Response Body Error (401 / 403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Event not found"
}
```
