# AUTH API SPEC

## Register User API
Endpoint: POST /api/auth/register
Request Body:
```json
{
  "name": "Bara Trahjaga",
  "email": "bara@example.com",
  "password": "Password123!",
  "role": "ATTENDEE"
}
```
Response Body Success:
```json
{
  "status": 201,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "name": "Bara Trahjaga",
    "email": "bara@example.com",
    "role": "ATTENDEE",
    "createdAt": "2026-12-10T10:00:00.000Z",
    "updatedAt": "2026-12-10T10:00:00.000Z"
  },
  "message": "User registered successfully"
}
```
Response Body Error (400 / 422):
```json
{
  "status": 422,
  "data": null,
  "message": "Validation failed: email must be a valid email address"
}
```
Response Body Error (409):
```json
{
  "status": 409,
  "data": null,
  "message": "User with this email already exists"
}
```

## Login User API
Endpoint: POST /api/auth/login
Request Body:
```json
{
  "email": "bara@example.com",
  "password": "Password123!"
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "Bara Trahjaga",
      "email": "bara@example.com",
      "role": "ATTENDEE"
    }
  },
  "message": "Login successful"
}
```
Response Body Error (401):
```json
{
  "status": 401,
  "data": null,
  "message": "Invalid email or password"
}
```

## Refresh Token API
Endpoint: POST /api/auth/refresh
Note: Strict atomic refresh token rotation with reuse detection (reusing an already-rotated refresh token revokes all active user sessions).
Request Body:
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "Bara Trahjaga",
      "email": "bara@example.com",
      "role": "ATTENDEE"
    }
  },
  "message": "Token refreshed successfully"
}
```
Response Body Error (401):
```json
{
  "status": 401,
  "data": null,
  "message": "Refresh token is revoked or invalid"
}
```

## Logout User API
Endpoint: DELETE /api/auth/logout
Headers:
Authorization - Bearer <token>
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "email": "bara@example.com"
  },
  "message": "Logout successful"
}
```
Response Body Error (401):
```json
{
  "status": 401,
  "data": null,
  "message": "Unauthorized"
}
```

## Get Current User API
Endpoint: GET /api/auth/me
Headers:
Authorization - Bearer <token>
Response Body Success:
```json
{
  "status": 200,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "name": "Bara Trahjaga",
    "email": "bara@example.com",
    "role": "ATTENDEE",
    "createdAt": "2026-12-10T10:00:00.000Z",
    "updatedAt": "2026-12-10T10:00:00.000Z"
  },
  "message": "Get current user success"
}
```
Response Body Error (401):
```json
{
  "status": 401,
  "data": null,
  "message": "Unauthorized"
}
```
