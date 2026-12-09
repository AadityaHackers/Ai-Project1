# Identity and Tenant Foundation — Requirements

## Purpose
Deliver the first deployable backend slice for MarketPulse: tenant-aware user identity, secure dashboard login, and a trusted tenant context for subsequent modules.

## Scope
- Node.js 20+ and Express 4 API workspace using ES modules.
- MongoDB persistence through Mongoose.
- Tenant and user data models.
- Tenant-scoped unique user email constraint.
- Password hashing and verification with bcrypt.
- Short-lived signed access token stored in an HttpOnly cookie.
- Login, logout, and current-user endpoints under `/api/v1/auth`.
- Server-side tenant context derived only from verified identity claims.
- Login rate limiting, request validation, secure headers, CORS allow-list, JSON body limits, and safe error responses.
- Health liveness endpoint and graceful database/server shutdown.

## Functional requirements
1. An active user can sign in with a valid email and password.
2. Invalid credentials return the same generic message whether the email is unknown or the password is wrong.
3. A user belonging to a suspended tenant cannot sign in.
4. Password hashes are never returned by API responses or selected by default.
5. Successful login sets an HttpOnly, SameSite=Strict authentication cookie.
6. Logout clears the authentication cookie and returns HTTP 204.
7. The current-user endpoint requires a valid token and rechecks that the user remains active in the claimed tenant.
8. Tenant identity must come from the verified token, never from a request-body or query parameter.
9. Login requests are rate-limited and malformed inputs return HTTP 400.
10. Unhandled errors return a generic HTTP 500 response without stack traces or database details.

## Data requirements
- Tenant: name, status, settings, retention policy, timestamps.
- User: tenantId, normalized email, passwordHash, role, status, assigned company IDs, last login, timestamps.
- Unique compound index: `{ tenantId: 1, email: 1 }`.
- Supported roles: admin, sales_manager, sales_representative, marketing_manager.

## API contract
| Method | Path | Access | Success |
|---|---|---|---|
| POST | `/api/v1/auth/login` | Public, rate-limited | 200 + user payload + HttpOnly cookie |
| POST | `/api/v1/auth/logout` | Public | 204 + cleared cookie |
| GET | `/api/v1/auth/me` | Authenticated | 200 + current user |

## Environment
Required: `MONGODB_URI`, `JWT_SECRET` (minimum 32 characters).
Optional: `NODE_ENV`, `PORT`, `JWT_EXPIRES_IN`, `AUTH_COOKIE_NAME`, `COOKIE_DOMAIN`, `CORS_ORIGINS`.

## Acceptance criteria
- API starts only when environment configuration is valid and MongoDB is reachable.
- A valid login sets the configured HttpOnly cookie.
- Invalid login never reveals whether an email exists.
- Suspended tenants and disabled users are rejected.
- A token for one tenant cannot be used to request a user in another tenant.
- Password hashes are excluded from serialized user objects and normal queries.
- CORS accepts only configured browser origins with credentials enabled.
- Liveness endpoint returns `{ "status": "ok" }`.
- Module includes automated tests for validation, authentication, and tenant isolation before production release.

## Out of scope
- Public tenant registration and invitations.
- User administration UI and CRUD endpoints.
- Refresh-token rotation, password reset, MFA, and email verification.
- Fine-grained capability/assignment authorization.
- Sites, visitor tracking, scoring, analytics, notifications, and Socket.IO.
- Redis, external queues, and microservices.
