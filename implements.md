# MarketPulse Implementation Guide

This guide turns the [system architecture](./architecture.md) into a build plan. It describes a practical MVP, repository structure, data models, API boundaries, security controls, testing, deployment, and a phased delivery sequence.

## 1. Implementation Goals

Build a maintainable MERN modular monolith that supports:

- tenant and user administration;
- secure website event ingestion;
- company and intent-score data;
- tenant-scoped REST APIs;
- persistent notifications;
- real-time score and notification updates;
- retry-safe event processing;
- horizontally scalable API instances;
- observable failures and operational health.

Start with the smallest deployable system. Do not add Redis, worker services, or microservices until a measured requirement exists.

## 2. Recommended Technology Choices

| Area | Initial choice | Reason |
|---|---|---|
| Frontend | React with React Router | Authenticated SPA, dashboard views, and route-level UX |
| Styling | Tailwind CSS or Bootstrap | Choose one system and use it consistently |
| Backend | Node.js and Express | Straightforward modular monolith and MERN alignment |
| Database | MongoDB | Fits entity and activity-document use cases |
| Authentication | Secure HttpOnly cookie session or short JWT + refresh flow | Choose based on deployment and CSRF needs |
| Passwords | bcrypt or Argon2 with established work factors | Resist offline password attacks |
| Validation | Zod or Joi | Shared request schemas and typed validation |
| Real-time | Socket.IO | Tenant rooms and reconnection support |
| Queue | MongoDB-backed processing first; Redis/BullMQ later | Avoid infrastructure complexity until required |
| Tests | Vitest/Jest, React Testing Library, Supertest, MongoDB test container | Covers units, APIs, UI, and integration |

Keep MongoDB as the first source of durable state. Redis is optional for shared queues, caching, and Socket.IO adapters.

## 3. Monorepo Structure

```text
marketpulse/
  apps/
    web/                 # React application
    api/                 # Express modular monolith
    worker/              # Optional separate worker process
  packages/
    shared/              # Validation, types, constants, error contracts
  infrastructure/
    docker/
    terraform/
  docs/
  package.json
```

For an MVP, use workspaces but deploy `apps/api` and `apps/web` separately. Create `apps/worker` only when asynchronous processing is introduced.

## 4. Backend Module Structure

```text
apps/api/src/
  config/
  middleware/
    auth.ts
    authorize.ts
    tenant.ts
    validate.ts
    error-handler.ts
  modules/
    identity/
      identity.routes.ts
      identity.controller.ts
      identity.service.ts
      identity.repository.ts
      identity.schemas.ts
    tenants/
    sites/
    tracking/
    companies/
    scoring/
    analytics/
    notifications/
  socket/
  jobs/
  shared/
  app.ts
  server.ts
```

Responsibilities:

- routes: HTTP method, path, middleware, and controller mapping;
- middleware: authentication, authorization, validation, limits, and tenant context;
- controllers: request/response translation only;
- services: business rules and cross-repository workflows;
- repositories: MongoDB operations and mandatory tenant filters;
- workers/jobs: retry-safe event processing and derived state.

## 5. Frontend Structure

```text
apps/web/src/
  app/
  components/
  features/
    auth/
    tenants/
    sites/
    companies/
    analytics/
    notifications/
  hooks/
  services/
  stores/
  routes/
  styles/
```

Implementation conventions:

- centralize API configuration and error handling;
- represent loading, empty, error, and stale states;
- use route guards for UX only;
- enforce permissions on API responses and UI rendering;
- fetch authoritative REST state after receiving socket updates;
- use a stable notification and company update model.

## 6. Shared Data Models

Use MongoDB `_id` ObjectIds for internal identity and stable external IDs for public APIs. Never expose MongoDB ObjectIds as the only security boundary.

### tenants

```text
tenantId                ObjectId/string
name
status
settings
retentionPolicy
createdAt
updatedAt
```

### users

```text
tenantId
email
passwordHash
role
status
assignedCompanyIds
lastLoginAt
createdAt
updatedAt
```

Add a compound unique index on `{ tenantId: 1, email: 1 }`.

### sites

```text
tenantId
siteId
name
allowedOrigins
status
retentionPolicy
createdAt
updatedAt
```

The public `siteId` identifies configuration but does not grant tenant authentication.

### activityEvents

```text
eventId                 # stable client or server delivery ID
tenantId
siteId
visitorKey
companyId               # optional
type
occurredAt
receivedAt
attributes
processingStatus
processingAttempts
processedAt
scoreRuleVersion
createdAt
```

Add a unique deduplication index on `{ tenantId: 1, eventId: 1 }`.

### intentScores

```text
tenantId
companyId
score
scoreVersion
contributingFactors
lastEventAt
updatedAt
```

Add a unique index on `{ tenantId: 1, companyId: 1 }`.

### scoreHistory

```text
tenantId
companyId
eventId
ruleVersion
delta
previousScore
resultingScore
factors
occurredAt
createdAt
```

Deduplicate history on `{ tenantId: 1, eventId: 1, ruleVersion: 1 }` where one event should contribute once.

### notifications

```text
tenantId
recipientUserId         # or audience fields
type
title
body
resourceType
resourceId
readAt
createdAt
```

Add a compound index on `{ tenantId: 1, recipientUserId: 1, createdAt: -1 }`.

## 7. MongoDB Indexes

Create indexes only after confirming query patterns. Initial candidates:

```text
users:         { tenantId: 1, email: 1 } unique
sites:         { tenantId: 1, siteId: 1 } unique
activityEvents:{ tenantId: 1, eventId: 1 } unique
activityEvents:{ tenantId: 1, siteId: 1, occurredAt: -1 }
activityEvents:{ tenantId: 1, companyId: 1, occurredAt: -1 }
activityEvents:{ tenantId: 1, processingStatus: 1, occurredAt: 1 }
intentScores:  { tenantId: 1, companyId: 1 } unique
notifications: { tenantId: 1, recipientUserId: 1, createdAt: -1 }
```

Before adding an index:

1. capture representative queries;
2. run `explain("executionStats")`;
3. test write throughput and index build impact;
4. monitor storage, cache, and memory;
5. remove or revise indexes that do not prove measurable value.

## 8. Authentication and Authorization

### Initial session decision

Use secure, HttpOnly, SameSite cookies for the first release unless bearer tokens are required for a specific deployment.

Cookie requirements:

- HTTPS only;
- `Secure`;
- `HttpOnly`;
- deliberate `SameSite` setting;
- server-side session or short-lived signed session reference;
- CSRF token or equivalent origin validation;
- session logout and password-change invalidation.

JWT alternative:

- short access-token lifetime;
- refresh-token rotation;
- revocable refresh session;
- key ID in the token header;
- no passwords or secrets in claims;
- no bearer tokens persisted in browser script-accessible storage.

### Backend authorization

Every protected endpoint must:

1. authenticate the request;
2. derive a trusted tenant context;
3. check role or permissions;
4. apply tenant and resource filters;
5. reject cross-tenant resource IDs.

Do not accept a client-supplied tenant ID as proof of membership.

For RBAC, implement one reusable capability check instead of role comparisons spread through controllers:

```text
assertCan(user, capability, resource)
```

The resource check must cover:

- tenant membership;
- role capabilities;
- company assignments;
- tenant or site status;
- optional customer-specific permissions.

### Socket authorization

Authenticate the socket handshake with the same session or token rules as REST. Assign server-controlled rooms:

```text
tenant:<tenantId>
user:<tenantId>:<userId>
role:<tenantId>:<role>
```

Never allow a client to join an arbitrary room. Revalidate expiry and membership for sensitive actions and disconnect stale sessions after a configured grace period.

## 9. REST API Design

Use versioned paths such as `/api/v1`.

### Identity and sessions

```text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
POST   /api/v1/auth/refresh
GET    /api/v1/auth/me
POST   /api/v1/auth/password/change
```

### Tenants and users

```text
GET    /api/v1/tenants/me
PATCH  /api/v1/tenants/me
GET    /api/v1/users
POST   /api/v1/users
PATCH  /api/v1/users/:userId
DELETE /api/v1/users/:userId
```

### Sites

```text
GET    /api/v1/sites
POST   /api/v1/sites
PATCH  /api/v1/sites/:siteId
DELETE /api/v1/sites/:siteId
GET    /api/v1/sites/:siteId/script
```

### Tracking

```text
POST   /api/v1/tracking/events
POST   /api/v1/tracking/events/batch
```

The tracking endpoint should:

- require no dashboard JWT;
- identify the tenant through trusted server-side site configuration;
- validate origin, payload size, timestamp, event type, and batch limits;
- generate or validate `eventId`;
- rate-limit public traffic;
- durably persist accepted events;
- return accepted and duplicate counts quickly.

### Companies and intent

```text
GET    /api/v1/companies
GET    /api/v1/companies/:companyId
GET    /api/v1/companies/:companyId/activity
GET    /api/v1/companies/:companyId/score-history
PATCH  /api/v1/companies/:companyId/assignment
```

### Analytics and notifications

```text
GET    /api/v1/analytics/summary
GET    /api/v1/analytics/companies
GET    /api/v1/notifications
PATCH  /api/v1/notifications/:notificationId/read
POST   /api/v1/notifications/read-all
```

Use cursor pagination for activity and notifications. Use bounded date ranges for analytics.

### API response conventions

Success:

```json
{
  "data": {},
  "meta": {}
}
```

Error:

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "The requested resource is not available.",
    "correlationId": "..."
  }
}
```

Avoid exposing stack traces, database errors, internal user names, or tenant existence to unauthorized users.

## 10. Event Tracking Implementation

### Tracking script

Implement a small, versioned script that:

- loads configuration using the public `siteId`;
- supports only documented event types;
- batches events within a bounded queue;
- stores at most a bounded number of pending events in browser storage;
- sends events over HTTPS;
- retries with exponential backoff;
- generates a stable ID for each event;
- collects no unnecessary personal information.

Do not store credentials or tenant secrets in the script.

### Ingestion transaction

For each event:

1. validate the public site and origin;
2. derive tenant ID from server-side site configuration;
3. validate event schema and timestamp;
4. normalize fields;
5. insert or recognize an existing event ID atomically;
6. enqueue processing or mark it pending;
7. return a `202 Accepted`-style response for asynchronous work.

If queue infrastructure is unavailable, use MongoDB as the durable pending-state store and a worker or scheduled reconciler to process it. Do not acknowledge events that were not durably persisted.

## 11. Scoring Worker

### Processing state machine

```text
received -> processing -> processed
                    \-> retry
                    \-> dead_letter
```

Implement an atomic claim before processing:

```text
processingStatus = received
processingLockUntil = now + lease
processingAttempt += 1
```

The worker should:

1. claim one event with an expiry-safe lease;
2. load the event's active rule version;
3. resolve or update company context;
4. atomically apply the score contribution;
5. write score history;
6. mark the event processed;
7. persist a notification if thresholds require it;
8. publish a real-time signal after state commit.

Prevent double-counting with event-ID deduplication and immutable processed state.

For concurrent score updates, prefer an atomic MongoDB `$inc` and separate history insert pattern, or optimistic version updates if compensation is required. If score and history must be a single durable unit, use MongoDB transactions only after workload and index requirements justify their complexity.

## 12. Notification and Real-Time Flow

1. The worker or domain service commits notification state to MongoDB.
2. It creates a socket payload containing only IDs and a short update summary.
3. It emits to the tenant and recipient rooms.
4. The client reconciles by calling the authoritative REST endpoint.
5. On reconnect, the client resynchronizes notifications and score state by cursor or timestamp.

Persist notifications before emit. Socket.IO is not the source of truth.

## 13. Queue and Backpressure

MVP:

- store events with `processingStatus`;
- run an in-process or separate worker on a bounded schedule;
- limit concurrent processing;
- retry failed events with bounded exponential delay;
- create dead-letter records after a configured attempt limit.

Scale-up trigger:

- worker lag exceeds the product freshness target;
- queue backlog grows faster than throughput;
- database or API p99 latency crosses its budget;
- independent worker scaling is needed.

At that point, add Redis/BullMQ or a managed queue, bounded producer admission, and shared Socket.IO adapter support.

## 14. Frontend MVP Screens

### Authentication

- login;
- session expiry handling;
- role-aware navigation;
- logout.

### Dashboard

- tenant summary metrics;
- recently active companies;
- highest-intent companies;
- processing/score freshness status.

### Companies

- searchable, paginated company list;
- tenant-scoped company details;
- current score;
- event timeline;
- score history.

### Administration

- users and roles;
- tracking sites;
- tracking script installation instructions;
- retention and notification settings.

### Notifications

- unread count;
- notification list;
- mark read;
- navigate to related company or event.

## 15. Testing Strategy

### Unit tests

Test:

- score rules;
- RBAC capabilities;
- event validation;
- timestamp and schema normalization;
- retry state transitions;
- notification threshold logic.

### API integration tests

Test with a MongoDB test instance:

- login and logout;
- password hash verification;
- tenant-scoped CRUD;
- cross-tenant rejection;
- assigned-company access;
- invalid and oversized events;
- duplicate event IDs;
- cursor pagination;
- socket room authorization.

### Worker tests

Test:

- duplicate event delivery;
- concurrent worker claims;
- worker crash and lock expiry;
- retry exhaustion;
- replay and recomputation;
- score update and history consistency.

### Frontend tests

Test:

- route guards;
- permission-aware controls;
- loading and error states;
- socket reconnect reconciliation;
- notification read state.

### End-to-end tests

Run the full flow:

```text
tracking script -> event API -> MongoDB -> worker -> score -> notification -> socket -> React
```

## 16. Security and Privacy Controls

Implement:

- HTTPS throughout;
- helmet-style secure headers;
- input schema validation;
- request size limits;
- public endpoint rate limits;
- bcrypt or Argon2 password storage;
- CSRF and XSS protections;
- audit records for sensitive admin actions;
- correlation IDs;
- secret manager integration;
- startup environment validation;
- per-tenant MongoDB filters;
- origin allow-list validation;
- data minimization and retention policies.

Never log passwords, refresh tokens, access tokens, CSRF secrets, or unnecessary visitor information.

## 17. Observability

### Structured logs

Include:

- timestamp;
- correlation ID;
- event ID;
- tenant ID;
- user ID if authorized context exists;
- service and operation;
- resource type and ID;
- outcome and latency.

Avoid logging payload secrets or sensitive user attributes.

### Metrics

Track:

- event ingest rate and acknowledgment latency;
- accepted, rejected, duplicate, and replayed events;
- queue depth and oldest pending event age;
- worker throughput and processing latency;
- retry, dead-letter, and lock-expiry counts;
- API status codes and p50/p95/p99 latency;
- MongoDB command latency and replication lag;
- active socket connections and room fan-out;
- cache hit rate if cache infrastructure is used.

### Health checks

- `/health/live`: process is alive;
- `/health/ready`: MongoDB and critical dependencies are usable;
- worker heartbeat and backlog reporting.

### Alerts

Alert on:

- worker lag beyond the freshness target;
- queue backlog growth;
- repeated ingest failures;
- dead-letter growth;
- MongoDB connection or replication problems;
- elevated 5xx and authentication failures;
- cross-tenant authorization test failures.

## 18. Deployment

### Environments

Maintain isolated development, staging, and production environments:

- separate MongoDB clusters or databases;
- separate secrets;
- separate allowed origins;
- staging tracking identifiers;
- non-production test data only;
- regular backup and restore exercises.

### Containers

The API should be stateless:

- serve behind an HTTPS load balancer;
- scale API replicas horizontally;
- health checks for liveness and readiness;
- graceful shutdown and socket draining;
- immutable container configuration;
- managed secrets.

The web application should be built once and served as static CDN assets.

The worker should be deployable separately and scale independently, but share the same domain services and MongoDB models.

### CI/CD pipeline

```text
install -> lint -> typecheck -> unit tests -> build
-> API integration tests -> frontend tests
-> container build -> staging deploy
-> migration and smoke tests -> production deploy
```

Require database migration/backup gates for schema or index changes.

## 19. Phased Delivery

### Phase 1: Foundation

Deliver:

- monorepo and configuration;
- MongoDB connection;
- tenant, user, and site collections;
- login and session flow;
- tenant-scoped RBAC middleware;
- React shell and route guards;
- Docker development environment.

Exit criteria:

- an authorized user can log in;
- unauthorized cross-tenant requests fail;
- development and staging configuration is isolated.

### Phase 2: Tracking and Companies

Deliver:

- tracking script;
- public event endpoint;
- event schema and origin validation;
- duplicate event handling;
- company, visitor, and activity views;
- initial MongoDB indexes.

Exit criteria:

- a test website sends a page-view event;
- event retries do not create duplicate raw events;
- company activity is visible only to the owning tenant.

### Phase 3: Scoring

Deliver:

- versioned score rules;
- durable processing state;
- retry-safe worker;
- current intent scores;
- score history;
- replay tooling.

Exit criteria:

- duplicate worker delivery cannot inflate a score;
- concurrent updates do not lose increments;
- rule version and score factors are visible.

### Phase 4: Notifications and Dashboard

Deliver:

- persistent notifications;
- unread notification UI;
- Socket.IO tenant and user rooms;
- reconnect reconciliation;
- analytics summary;
- dashboard company views.

Exit criteria:

- notifications survive disconnect/reconnect;
- socket updates reconcile with REST;
- no client can join another tenant's room.

### Phase 5: Operations and Scale

Deliver:

- metrics and dashboards;
- queue backlog and worker alerts;
- retention and archival tools;
- backup and restore test;
- load testing;
- Redis only if measured scale requirements exist.

Exit criteria:

- backlog freshness and failure behavior are measurable;
- production restore can be demonstrated;
- load tests preserve tenant isolation and scoring correctness.

## 20. Definition of Done

A feature is complete only when it includes:

- validated tenant and authorization behavior;
- database indexes and migrations;
- API and worker integration tests;
- negative cross-tenant tests;
- structured logs and correlation IDs;
- relevant metrics and alerts;
- documented operational behavior;
- frontend loading and failure states;
- retry and replay behavior for asynchronous work;
- rollback or feature-flag behavior where appropriate.

## 21. Initial Technical Risks

| Risk | Mitigation |
|---|---|
| Cross-tenant data access | Mandatory tenant context, scoped repositories, negative tests |
| Duplicate scoring | Stable event IDs, unique indexes, atomic processing state |
| Queue loss | Durable event/pending state or transactional outbox |
| Tracking abuse | Validation, origin checks, rate limits, batch and size limits |
| Worker backlog | Backpressure, bounded retries, dead letters, lag alerts |
| Stale real-time state | Persist before emit, REST reconciliation, reconnect cursors |
| Index write cost | Representative benchmarks and explain-plan validation |
| Premature scaling | Modular monolith, worker extraction only from measured need |
| Rule ambiguity | Rule versions, immutable history, replay and audit tooling |

## 22. Product Assumptions to Confirm

Before implementation, confirm:

- whether email uniqueness is global or tenant-specific;
- scoring thresholds and decay rules;
- company resolution provider and data source;
- consent and visitor identity requirements;
- event and notification retention periods;
- assigned-company versus tenant-wide sales access;
- analytics freshness requirements;
- target event volume and burst behavior;
- customer role customization requirements;
- whether cross-region deployment is required.
