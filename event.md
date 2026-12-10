# EVENT API SPEC

## Create Event API
Endpoint: POST /api/events
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER
Request Body:
```json
{
  "title": "Jakarta Tech Conference 2026",
  "description": "Annual engineering and product conference in Jakarta",
  "venue": "Jakarta Convention Center",
  "startAt": "2026-12-20T09:00:00.000Z",
  "endAt": "2026-12-20T18:00:00.000Z",
  "status": "DRAFT"
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "organizerId": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Jakarta Tech Conference 2026",
    "description": "Annual engineering and product conference in Jakarta",
    "venue": "Jakarta Convention Center",
    "startAt": "2026-12-20T09:00:00.000Z",
    "endAt": "2026-12-20T18:00:00.000Z",
    "status": "DRAFT",
    "createdAt": "2026-12-10T10:15:00.000Z",
    "updatedAt": "2026-12-10T10:15:00.000Z"
  },
  "message": "Create event success"
}
```
Response Body Error (401 / 403 / 422):
```json
{
  "status": 422,
  "data": null,
  "message": "endAt must be after startAt"
}
```

## List Events API
Endpoint: GET /api/events
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- status (optional: DRAFT | PUBLISHED | CANCELLED | COMPLETED)
- search (optional: filter by title or venue)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440001",
      "organizerId": "550e8400-e29b-41d4-a716-446655440001",
      "title": "Jakarta Tech Conference 2026",
      "venue": "Jakarta Convention Center",
      "startAt": "2026-12-20T09:00:00.000Z",
      "endAt": "2026-12-20T18:00:00.000Z",
      "status": "PUBLISHED",
      "createdAt": "2026-12-10T10:15:00.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 1
  },
  "message": "Get events success"
}
```
Response Body Error (400):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid status filter"
}
```

## Get Event Detail API
Endpoint: GET /api/events/:id
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "organizerId": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Jakarta Tech Conference 2026",
    "description": "Annual engineering and product conference in Jakarta",
    "venue": "Jakarta Convention Center",
    "startAt": "2026-12-20T09:00:00.000Z",
    "endAt": "2026-12-20T18:00:00.000Z",
    "status": "PUBLISHED",
    "createdAt": "2026-12-10T10:15:00.000Z",
    "updatedAt": "2026-12-10T10:20:00.000Z"
  },
  "message": "Get event detail success"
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

## Update Event API
Endpoint: PATCH /api/events/:id
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (owner)
Request Body:
```json
{
  "title": "Jakarta Tech Conference 2026 - Main Stage",
  "status": "PUBLISHED"
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001",
    "organizerId": "550e8400-e29b-41d4-a716-446655440001",
    "title": "Jakarta Tech Conference 2026 - Main Stage",
    "description": "Annual engineering and product conference in Jakarta",
    "venue": "Jakarta Convention Center",
    "startAt": "2026-12-20T09:00:00.000Z",
    "endAt": "2026-12-20T18:00:00.000Z",
    "status": "PUBLISHED",
    "updatedAt": "2026-12-10T10:30:00.000Z"
  },
  "message": "Update event success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 403,
  "data": null,
  "message": "Forbidden: you do not have permission to modify this event"
}
```

## Delete Event API
Endpoint: DELETE /api/events/:id
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (owner)
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440001"
  },
  "message": "Delete event success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Event not found"
}
```
