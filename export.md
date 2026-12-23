# EXPORT API SPEC

## Request Async CSV Export API
Endpoint: POST /api/exports
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER, STAFF
Request Body:
```json
{
  "type": "ATTENDEES",
  "eventId": "660e8400-e29b-41d4-a716-446655440001",
  "status": "VALID",
  "tierId": "770e8400-e29b-41d4-a716-446655440001",
  "startDate": "2026-12-01T00:00:00.000Z",
  "endDate": "2026-12-31T23:59:59.000Z"
}
```
Response Body Success:
```json
{
  "status": 202,
  "data": {
    "jobId": "dd0e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "type": "ATTENDEES",
    "status": "PROCESSING",
    "createdAt": "2026-12-23T10:00:00.000Z"
  },
  "message": "Export job queued"
}
```
Response Body Error (400 / 403 / 404):
```json
{
  "status": 400,
  "data": null,
  "message": "Invalid export type or date range"
}
```

## List Export Jobs API
Endpoint: GET /api/exports
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER, STAFF
Query Params:
- page (optional, default: 1)
- size (optional, default: 10)
- eventId (optional: uuid)
- type (optional: ATTENDEES | CHECKIN_LOGS)
- status (optional: PROCESSING | COMPLETED | FAILED)
Response Body Success:
```json
{
  "status": 200,
  "data": [
    {
      "jobId": "dd0e8400-e29b-41d4-a716-446655440001",
      "eventId": "660e8400-e29b-41d4-a716-446655440001",
      "type": "ATTENDEES",
      "status": "COMPLETED",
      "totalRecords": 2,
      "createdAt": "2026-12-23T10:00:00.000Z",
      "completedAt": "2026-12-23T10:00:01.000Z"
    }
  ],
  "paging": {
    "page": 1,
    "size": 10,
    "total_page": 1,
    "total_items": 1
  },
  "message": "Get export jobs success"
}
```

## Get Async CSV Export Status & Result API
Endpoint: GET /api/exports/:jobId
Headers:
Authorization - Bearer <token>
Role: ADMIN, ORGANIZER (requester/event owner), STAFF (requester)
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "jobId": "dd0e8400-e29b-41d4-a716-446655440001",
    "eventId": "660e8400-e29b-41d4-a716-446655440001",
    "type": "ATTENDEES",
    "status": "COMPLETED",
    "totalRecords": 1,
    "content": "ticketCode,attendeeName,attendeeEmail,tierName,status,checkedInAt,gateCode\nTKT-20261223-ABCD1234,Bara Trahjaga,bara@example.com,VIP Pass,VALID,,",
    "errorMessage": null,
    "createdAt": "2026-12-23T10:00:00.000Z",
    "completedAt": "2026-12-23T10:00:01.000Z"
  },
  "message": "Get export job success"
}
```
Response Body Error (403 / 404):
```json
{
  "status": 404,
  "data": null,
  "message": "Export job not found"
}
```
