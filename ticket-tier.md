# TICKET TIER API SPEC

## Create Ticket Tier API
Endpoint: POST /api/events/:eventId/tiers
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Request Body:
```json
{
  "name": "VIP Pass",
  "description": "Front row seating and lounge access",
  "price": 1500000,
  "totalQuota": 100,
  "saleStartAt": "2026-12-10T00:00:00.000Z",
  "saleEndAt": "2026-12-19T23:59:59.000Z",
  "status": "ACTIVE"
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "770e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "VIP Pass",
    "description": "Front row seating and lounge access",
    "price": 1500000,
    "totalQuota": 100,
    "availableQuota": 100,
    "saleStartAt": "2026-12-10T00:00:00.000Z",
    "saleEndAt": "2026-12-19T23:59:59.000Z",
    "status": "ACTIVE",
    "createdAt": "2026-12-10T10:35:00.000Z",
    "updatedAt": "2026-12-10T10:35:00.000Z"
  },
  "message": "Create ticket tier success"
}
```
Response Body Error (409 / 422):
```json
{
  "status": 409,
  "data": null,
  "message": "Ticket tier with this name already exists for this event"
}
```

## List Ticket Tiers API
Endpoint: GET /api/events/:eventId/tiers
Query Params:
- status (optional: ACTIVE | INACTIVE | SOLD_OUT)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "770e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "name": "VIP Pass",
      "price": 1500000,
      "totalQuota": 100,
      "availableQuota": 100,
      "status": "ACTIVE",
      "createdAt": "2026-12-10T10:35:00.000Z"
    },
    {
      "id": "770e8400-e29b-41d4-a716-446655440002",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "name": "Regular Pass",
      "price": 500000,
      "totalQuota": 500,
      "availableQuota": 500,
      "status": "ACTIVE",
      "createdAt": "2026-12-10T10:36:00.000Z"
    }
  ],
  "message": "Get ticket tiers success"
}
```
Response Body Error (404):
```json
{
  "status": 404,
  "data": null,
  "message": "Event not found"
}
```

## Get Ticket Tier Detail API
Endpoint: GET /api/events/:eventId/tiers/:tierId
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "770e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "VIP Pass",
    "description": "Front row seating and lounge access",
    "price": 1500000,
    "totalQuota": 100,
    "availableQuota": 100,
    "saleStartAt": "2026-12-10T00:00:00.000Z",
    "saleEndAt": "2026-12-19T23:59:59.000Z",
    "status": "ACTIVE",
    "createdAt": "2026-12-10T10:35:00.000Z",
    "updatedAt": "2026-12-10T10:35:00.000Z"
  },
  "message": "Get ticket tier detail success"
}
```
Response Body Error (404):
```json
{
  "status": 404,
  "data": null,
  "message": "Ticket tier not found"
}
```

## Update Ticket Tier API
Endpoint: PATCH /api/events/:eventId/tiers/:tierId
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Request Body:
```json
{
  "price": 1750000,
  "totalQuota": 120,
  "status": "ACTIVE"
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "770e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "VIP Pass",
    "description": "Front row seating and lounge access",
    "price": 1750000,
    "totalQuota": 120,
    "availableQuota": 120,
    "status": "ACTIVE",
    "updatedAt": "2026-12-10T10:45:00.000Z"
  },
  "message": "Update ticket tier success"
}
```
Response Body Error (403 / 404 / 422):
```json
{
  "status": 422,
  "data": null,
  "message": "totalQuota cannot be less than already reserved or sold quota"
}
```

## Delete Ticket Tier API
Endpoint: DELETE /api/events/:eventId/tiers/:tierId
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "770e8400-e29b-41d4-a716-446655440001"
  },
  "message": "Delete ticket tier success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Ticket tier not found"
}
```
