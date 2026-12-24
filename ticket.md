# TICKET API SPEC

## List Tickets API
Endpoint: GET /api/tickets
Headers:
Authorization - Bearer <token>
Note: `qrPayload` (HMAC-SHA256 signed QR) is only returned to the ticket owner and `ADMIN`; it is masked (`null`) for `ORGANIZER` and `STAFF`/`GATE_STAFF`.
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- eventId (optional: uuid)
- orderId (optional: uuid)
- status (optional: VALID | CHECKED_IN | CANCELLED | REVOKED)
- tierId (optional: uuid)
- gateId (optional: uuid — filters tickets checked in at a specific gate)
- startDate (optional: ISO 8601 date-time)
- endDate (optional: ISO 8601 date-time)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "aa0e8400-e29b-41d4-a716-446655440001",
      "ticketCode": "TKT-20261211-VIP-0001",
      "orderId": "990e8400-e29b-41d4-a716-446655440001",
      "orderItemId": "9a0e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "userId": "550e8400-e29b-41d4-a716-446655440001",
      "status": "VALID",
      "checkedInAt": null,
      "checkedInGateId": null,
      "createdAt": "2026-12-11T08:35:00.000Z"
    },
    {
      "id": "aa0e8400-e29b-41d4-a716-446655440002",
      "ticketCode": "TKT-20261211-VIP-0002",
      "orderId": "990e8400-e29b-41d4-a716-446655440001",
      "orderItemId": "9a0e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "userId": "550e8400-e29b-41d4-a716-446655440001",
      "status": "CHECKED_IN",
      "checkedInAt": "2026-12-20T09:10:00.000Z",
      "checkedInGateId": "880e8400-e29b-41d4-a716-446655440001",
      "createdAt": "2026-12-11T08:35:00.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 2
  },
  "message": "Get tickets success"
}
```
Response Body Error (400 / 401):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid ticket status filter"
}
```

## Get Ticket Detail API
Endpoint: GET /api/tickets/:id
Headers:
Authorization - Bearer <token>
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "aa0e8400-e29b-41d4-a716-446655440001",
    "ticketCode": "TKT-20261211-VIP-0001",
    "orderId": "990e8400-e29b-41d4-a716-446655440001",
    "orderItemId": "9a0e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
    "userId": "550e8400-e29b-41d4-a716-446655440001",
    "status": "VALID",
    "checkedInAt": null,
    "checkedInGateId": null,
    "createdAt": "2026-12-11T08:35:00.000Z",
    "updatedAt": "2026-12-11T08:35:00.000Z"
  },
  "message": "Get ticket detail success"
}
```
Response Body Error (401 / 403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Ticket not found"
}
```
