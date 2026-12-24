# ORDER API SPEC

## Create Order / Booking API
Endpoint: POST /api/orders
Headers:
Authorization - Bearer <token>
Idempotency-Key - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
Role: ATTENDEE, ORGANIZER, ADMIN
Request Body:
```json
{
  "eventId": "660e8400-e29b-41d4-a716-446655440001",
  "items": [
    {
      "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
      "quantity": 2
    }
  ]
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440001",
    "orderCode": "ORD-20261211-0001",
    "userId": "550e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "status": "PENDING",
    "totalAmount": 3000000,
    "expiresAt": "2026-12-11T08:45:00.000Z",
    "paidAt": null,
    "items": [
      {
        "id": "9a0e8400-e29b-41d4-a716-446655440001",
        "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
        "quantity": 2,
        "unitPrice": 1500000,
        "subtotal": 3000000
      }
    ],
    "createdAt": "2026-12-11T08:30:00.000Z",
    "updatedAt": "2026-12-11T08:30:00.000Z"
  },
  "message": "Create order success"
}
```
Response Body Error (400 / 401):
```json
{
  "status": 400,
  "data": null,
  "message": "Idempotency-Key header is required"
}
```
Response Body Error (409):
```json
{
  "status": 409,
  "data": null,
  "message": "Insufficient ticket quota for selected tier"
}
```
Response Body Error (422):
```json
{
  "status": 422,
  "data": null,
  "message": "Event is not open for booking"
}
```

## Pay / Confirm Order API (Admin Override)
Endpoint: POST /api/orders/:id/pay
Headers:
Authorization - Bearer <token>
Role: ADMIN (automated payment confirmations must use `POST /api/orders/webhook/payment`)
Request Body:
```json
{
  "paymentMethod": "VIRTUAL_ACCOUNT",
  "paymentReference": "PAY-20261211-0001"
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440001",
    "orderCode": "ORD-20261211-0001",
    "status": "PAID",
    "totalAmount": 3000000,
    "paidAt": "2026-12-11T08:35:00.000Z",
    "updatedAt": "2026-12-11T08:35:00.000Z"
  },
  "message": "Order paid and confirmed successfully"
}
```
Response Body Error (403 / 404 / 409 / 422):
```json
{
  "status": 409,
  "data": null,
  "message": "Order cannot be paid because it is already EXPIRED"
}
```

## Payment Webhook API (HMAC-SHA256)
Endpoint: POST /api/orders/webhook/payment
Headers:
X-Webhook-Timestamp - <unix_epoch_seconds> (accepted within ±300s replay window)
X-Webhook-Signature - HMAC-SHA256 hex digest of "<X-Webhook-Timestamp>.<rawBody>"
Request Body:
```json
{
  "orderId": "990e8400-e29b-41d4-a716-446655440001",
  "paymentMethod": "QRIS",
  "paymentReference": "WH-PAY-20261224-0001"
}
```
Response Body Success (200):
```json
{
  "status": 200,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440001",
    "orderCode": "ORD-20261211-0001",
    "status": "PAID",
    "totalAmount": 3000000,
    "paidAt": "2026-12-11T08:35:00.000Z",
    "updatedAt": "2026-12-11T08:35:00.000Z"
  },
  "message": "Order paid and confirmed via webhook"
}
```

## List Orders API
Endpoint: GET /api/orders
Headers:
Authorization - Bearer <token>
Role: ATTENDEE (own orders), ORGANIZER (own events), ADMIN
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- eventId (optional: uuid)
- status (optional: PENDING | PAID | EXPIRED | CANCELLED)
- tierId (optional: uuid)
- startDate (optional: ISO 8601 date-time)
- endDate (optional: ISO 8601 date-time)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "990e8400-e29b-41d4-a716-446655440001",
      "orderCode": "ORD-20261211-0001",
      "userId": "550e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "status": "PAID",
      "totalAmount": 3000000,
      "expiresAt": "2026-12-11T08:45:00.000Z",
      "paidAt": "2026-12-11T08:35:00.000Z",
      "createdAt": "2026-12-11T08:30:00.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 1
  },
  "message": "Get orders success"
}
```
Response Body Error (400 / 401):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid date range: endDate must be after startDate"
}
```

## Get Order Detail API
Endpoint: GET /api/orders/:id
Headers:
Authorization - Bearer <token>
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440001",
    "orderCode": "ORD-20261211-0001",
    "userId": "550e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "idempotencyKey": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "status": "PAID",
    "totalAmount": 3000000,
    "expiresAt": "2026-12-11T08:45:00.000Z",
    "paidAt": "2026-12-11T08:35:00.000Z",
    "items": [
      {
        "id": "9a0e8400-e29b-41d4-a716-446655440001",
        "ticketTierId": "770e8400-e29b-41d4-a716-446655440001",
        "quantity": 2,
        "unitPrice": 1500000,
        "subtotal": 3000000
      }
    ],
    "createdAt": "2026-12-11T08:30:00.000Z",
    "updatedAt": "2026-12-11T08:35:00.000Z"
  },
  "message": "Get order detail success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Order not found"
}
```

## Cancel Order API
Endpoint: POST /api/orders/:id/cancel
Headers:
Authorization - Bearer <token>
Role: ATTENDEE (owner), ORGANIZER, ADMIN
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "990e8400-e29b-41d4-a716-446655440001",
    "orderCode": "ORD-20261211-0001",
    "status": "CANCELLED",
    "updatedAt": "2026-12-11T08:40:00.000Z"
  },
  "message": "Order cancelled and quota released successfully"
}
```
Response Body Error (403 / 404 / 409):
```json
{
  "status": 409,
  "data": null,
  "message": "Only PENDING orders can be cancelled"
}
```
