# WAITLIST API SPEC

## Join Waitlist API
Endpoint: POST /api/events/:eventId/tiers/:tierId/waitlist
Headers:
Authorization - Bearer <token>
Role: ATTENDEE, ORGANIZER, ADMIN
Request Body:
```json
{
  "quantity": 2
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "cc0e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
    "userId": "550e8400-e29b-41d4-a716-446655440001",
    "quantity": 2,
    "status": "WAITING",
    "notifiedAt": null,
    "createdAt": "2026-12-22T10:00:00.000Z",
    "updatedAt": "2026-12-22T10:00:00.000Z"
  },
  "message": "Joined waitlist successfully"
}
```
Response Body Error (409 — Duplicate or Tier Still Available):
```json
{
  "status": 409,
  "data": null,
  "message": "User is already on the waitlist for this tier"
}
```
Response Body Error (422 — Tier Not Sold Out):
```json
{
  "status": 422,
  "data": null,
  "message": "Waitlist is only available when the ticket tier is sold out"
}
```

## List Waitlist Entries API
Endpoint: GET /api/waitlist
Headers:
Authorization - Bearer <token>
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- eventId (optional: uuid)
- tierId (optional: uuid)
- status (optional: WAITING | NOTIFIED | CONVERTED | EXPIRED)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "cc0e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "userId": "550e8400-e29b-41d4-a716-446655440001",
      "quantity": 2,
      "status": "NOTIFIED",
      "notifiedAt": "2026-12-22T10:15:00.000Z",
      "createdAt": "2026-12-22T10:00:00.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 1
  },
  "message": "Get waitlist entries success"
}
```
Response Body Error (400 / 401):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid waitlist status filter"
}
```

## Async Notification Behavior
- When an unpaid `PENDING` order expires and releases reserved quota back to a `ticket_tier`, the system asynchronously selects FIFO `WAITING` entries for that tier (up to the released quota), updates their status to `NOTIFIED` with `notifiedAt`, and dispatches an async availability notification.
