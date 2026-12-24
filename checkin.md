# CHECK-IN API SPEC

## Scan Ticket Check-in API
Endpoint: POST /api/checkins/scan
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner), STAFF / GATE_STAFF (must be assigned to gate — fail-closed)
Note: Signed `qrPayload` (HMAC-SHA256) is required for non-ADMIN scanners; `ticketCode` alone is ADMIN manual override only. Event must be `PUBLISHED`.
Request Body:
```json
{
  "eventId": "660e8400-e29b-41d4-a716-446655440001",
  "gateId": "880e8400-e29b-41d4-a716-446655440001",
  "qrPayload": "TKT-20261211-VIP-0001.a1b2c3d4e5f6..."
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "logId": "bb0e8400-e29b-41d4-a716-446655440001",
    "ticketId": "aa0e8400-e29b-41d4-a716-446655440001",
    "ticketCode": "TKT-20261211-VIP-0001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
    "gateId": "880e8400-e29b-41d4-a716-446655440001",
    "scannedBy": "550e8400-e29b-41d4-a716-446655440002",
    "status": "SUCCESS",
    "checkedInAt": "2026-12-20T09:05:00.000Z"
  },
  "message": "Ticket check-in successful"
}
```
Response Body Error (401 / 403):
```json
{
  "status": 403,
  "data": null,
  "message": "Forbidden: only ADMIN, ORGANIZER, or STAFF can scan tickets"
}
```
Response Body Error (409 — Double Scan):
```json
{
  "status": 409,
  "data": null,
  "message": "Ticket has already been checked in"
}
```
Response Body Error (422 — Invalid Business State):
```json
{
  "status": 422,
  "data": null,
  "message": "Ticket is cancelled or does not belong to this event"
}
```

## List Check-in Audit Logs API
Endpoint: GET /api/checkins/logs
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (own events), STAFF / GATE_STAFF (assigned gates only)
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- eventId (optional: uuid)
- status (optional: SUCCESS | ALREADY_CHECKED_IN | INVALID_TICKET | INVALID_QR | TICKET_CANCELLED | TICKET_REVOKED | WRONG_EVENT | WRONG_GATE | GATE_INACTIVE)
- tierId (optional: uuid)
- gateId (optional: uuid)
- startDate (optional: ISO 8601 date-time)
- endDate (optional: ISO 8601 date-time)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "bb0e8400-e29b-41d4-a716-446655440002",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "ticketId": "aa0e8400-e29b-41d4-a716-446655440001",
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "gateId": "880e8400-e29b-41d4-a716-446655440001",
      "scannedBy": "550e8400-e29b-41d4-a716-446655440002",
      "ticketCode": "TKT-20261211-VIP-0001",
      "status": "ALREADY_CHECKED_IN",
      "reason": "Duplicate scan attempt",
      "scannedAt": "2026-12-20T09:07:00.000Z"
    },
    {
      "id": "bb0e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "ticketId": "aa0e8400-e29b-41d4-a716-446655440001",
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "gateId": "880e8400-e29b-41d4-a716-446655440001",
      "scannedBy": "550e8400-e29b-41d4-a716-446655440002",
      "ticketCode": "TKT-20261211-VIP-0001",
      "status": "SUCCESS",
      "reason": null,
      "scannedAt": "2026-12-20T09:05:00.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 2
  },
  "message": "Get check-in audit logs success"
}
```
Response Body Error (400 / 401 / 403):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid date range or status filter"
}
```
