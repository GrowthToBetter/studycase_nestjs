# GATE API SPEC

## Create Gate API
Endpoint: POST /api/events/:eventId/gates
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Request Body:
```json
{
  "name": "VIP Main Entrance",
  "code": "GATE-VIP-1",
  "location": "North Lobby Floor 1",
  "isActive": true
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "VIP Main Entrance",
    "code": "GATE-VIP-1",
    "location": "North Lobby Floor 1",
    "isActive": true,
    "createdAt": "2026-12-10T10:50:00.000Z",
    "updatedAt": "2026-12-10T10:50:00.000Z"
  },
  "message": "Create gate success"
}
```
Response Body Error (409 / 422):
```json
{
  "status": 409,
  "data": null,
  "message": "Gate with this code already exists for this event"
}
```

## List Gates API
Endpoint: GET /api/events/:eventId/gates
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER, STAFF
Query Params:
- isActive (optional: true | false)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "id": "880e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "name": "VIP Main Entrance",
      "code": "GATE-VIP-1",
      "location": "North Lobby Floor 1",
      "isActive": true,
      "createdAt": "2026-12-10T10:50:00.000Z"
    },
    {
      "id": "880e8400-e29b-41d4-a716-446655440002",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "name": "Regular Entrance A",
      "code": "GATE-REG-A",
      "location": "West Lobby Floor 1",
      "isActive": true,
      "createdAt": "2026-12-10T10:52:00.000Z"
    }
  ],
  "message": "Get gates success"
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

## Update Gate API
Endpoint: PATCH /api/events/:eventId/gates/:gateId
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Request Body:
```json
{
  "name": "VIP North Entrance",
  "location": "North Lobby Wing B",
  "isActive": false
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "name": "VIP North Entrance",
    "code": "GATE-VIP-1",
    "location": "North Lobby Wing B",
    "isActive": false,
    "updatedAt": "2026-12-10T10:55:00.000Z"
  },
  "message": "Update gate success"
}
```
Response Body Error (403 / 404 / 409):
```json
{
  "status": 404,
  "data": null,
  "message": "Gate not found"
}
```

## Delete Gate API
Endpoint: DELETE /api/events/:eventId/gates/:gateId
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (event owner)
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "880e8400-e29b-41d4-a716-446655440001"
  },
  "message": "Delete gate success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Gate not found"
}
```
