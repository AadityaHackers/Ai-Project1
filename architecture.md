# MarketPulse System Architecture

## 1. System Overview and Architecture Pattern

MarketPulse is a multi-tenant B2B sales and marketing intelligence platform built with the MERN stack:

- **MongoDB** stores tenant, user, company, visitor activity, intent-score, and notification data.
- **Express.js and Node.js** provide the REST API, authentication and authorization, business workflows, event ingestion, and Socket.IO gateway.
- **React** provides the authenticated dashboard and customer-facing administration experience.

### Recommended architecture

Start with a **modular monolith**: one backend codebase with explicit domain modules, deployed as an API process and (when needed) a separately scaled worker process. Use **REST over HTTPS** for request/response operations and **Socket.IO** for real-time updates. This is simpler to operate than early microservices while leaving clear boundaries for future extraction.

Suggested backend modules:

- Identity and access
- Tenant and site administration
- Visitor tracking and event ingestion
- Companies and buying intent
- Analytics and reporting
- Notifications

The tracking endpoint should acknowledge valid events quickly. Scoring and expensive analytics should run asynchronously through a job queue as event volume grows. A modular monolith can initially process work inline or with a lightweight worker; adding a queue is an explicit scaling step, not a prerequisite for the first release.

### Design principles

- Enforce tenant boundaries in every backend data-access path.
- Keep controllers thin; place business rules in services.
- Make event processing and score updates retry-safe and idempotent.
- Persist important state before publishing real-time notifications.
- Treat browser tracking identifiers as public site identifiers, never as user credentials.
- Keep raw activity separate from current score state and derived analytics.

## 2. Component Diagram and Architecture Layers

### Plain-text architecture diagram

```text
 Customer Website                         MarketPulse Users
 +-------------------+                    +---------------------+
 | Tracking script   |                    | React dashboard     |
 +---------+---------+                    | Router + UI styling |
           | HTTPS event batches           +----------+----------+
           |                                          | HTTPS REST
           +--------------------+---------------------+
                                v
                  +-------------+--------------+
                  | Node.js / Express API      |<----> Socket.IO
                  | Routes and controllers     |       gateway
                  +-------------+--------------+          ^
                                |                          |
                  +-------------v--------------+           |
                  | Middleware                 |           |
                  | JWT, RBAC, validation,     |           |
                  | tenant checks, rate limits |           |
                  +-------------+--------------+           |
                                |                          |
                  +-------------v--------------+           |
                  | Domain services            |           |
                  | Events, companies, scoring,|           |
                  | analytics, notifications   |           |
                  +------+----------------+----+           |
                         |                |                |
                  +------v------+   +-----v------+         |
                  | MongoDB     |   | Job queue  |         |
                  | tenant data,|   +-----+------+         |
                  | events,     |         |                |
                  | scores,     |   +-----v------+         |
                  | notifications|  | Worker     |---------+
                  +-------------+   | scoring /  |  emits after
                                    | aggregation |  persisting
                                    +------------+

                  Redis is optional for shared queues,
                  caching, and multi-instance Socket.IO.
```

```mermaid
flowchart LR
  subgraph Client
    Web[React Dashboard<br/>React Router, Tailwind or Bootstrap]
    Tracker[Customer Website<br/>MarketPulse tracking script]
  end

  subgraph Backend[Node.js / Express application]
    Routes[REST routes]
    Middleware[Middleware<br/>JWT, RBAC, validation, rate limits]
    Controllers[Controllers]
    Services[Domain services]
    Repositories[MongoDB repositories]
    Socket[Socket.IO gateway]
  end

  subgraph Async[Optional asynchronous processing]
    Queue[(Job queue)]
    Worker[Worker process<br/>company resolution, scoring, aggregation]
  end

  Mongo[(MongoDB)]
  Redis[(Optional Redis<br/>queue and Socket.IO adapter)]

  Web -->|HTTPS REST| Routes
  Web <-->|Authenticated socket| Socket
  Tracker -->|HTTPS event batches| Routes
  Routes --> Middleware --> Controllers --> Services --> Repositories --> Mongo
  Services -->|enqueue work| Queue
  Queue --> Worker
  Worker --> Mongo
  Worker -->|publish persisted updates| Socket
  Queue -. optional Redis-backed queue .-> Redis
  Socket -. multi-instance adapter .-> Redis
```

### Frontend

- **React** renders dashboards, company details, analytics, notifications, and administration screens.
- **React Router** organizes navigation. Client-side route guards improve user experience but are not security controls.
- **Tailwind CSS or Bootstrap** supplies the styling system; select one and use it consistently.
- A shared API client attaches access credentials, handles common HTTP errors, and centralizes request configuration.
- A small, versioned tracking script runs on customer websites independently of the dashboard bundle. It should have a minimal payload and avoid collecting unnecessary personal information.

### Backend request path

1. **Routes** map HTTP methods and paths to controller actions.
2. **Middleware** validates authentication, authorization, input, and request limits.
3. **Controllers** translate HTTP requests and responses without owning domain rules.
4. **Services** implement workflows such as event processing, score calculation, and notification creation.
5. **Repositories** encapsulate MongoDB access and tenant-scoped queries.

The Socket.IO gateway must use equivalent identity and tenant checks. It is not a separate path around REST authorization.

### MongoDB collections and relationships

| Collection | Responsibility | Important fields / relationships |
|---|---|---|
| `tenants` | Customer accounts and tenant configuration | Tenant identity, settings, retention policy |
| `users` | User identities and access | `tenantId`, email, password hash, role, status |
| `sites` | Customer website tracking configuration | `tenantId`, public site identifier, allowed origins |
| `companies` | Resolved company records | `tenantId`, identifiers, profile attributes |
| `visitors` | Browser or visitor identity when permitted | `tenantId`, `siteId`, pseudonymous visitor key |
| `activityEvents` | Normalized visitor events | `tenantId`, `siteId`, `occurredAt`, event type, visitor/company references |
| `intentScores` | Current company score | `tenantId`, `companyId`, score, score version, updated timestamp |
| `scoreHistory` | Score changes and contributing factors | `tenantId`, `companyId`, event/rule references, timestamp |
| `notifications` | Persistent in-app notification state | `tenantId`, `userId` or audience, type, read state, timestamp |

Store `tenantId` on tenant-owned documents and use it in reads, updates, deletes, and unique constraints. Validate all references at the service boundary; do not rely on a client-supplied tenant ID as proof of access.

### Indexing strategy

Indexes should follow measured query patterns. Reasonable initial candidates include:

- `users`: `{ tenantId: 1, email: 1 }` (unique if emails are unique per tenant)
- `sites`: `{ tenantId: 1, siteId: 1 }` (unique as appropriate)
- `activityEvents`: `{ tenantId: 1, siteId: 1, occurredAt: -1 }`
- `activityEvents`: `{ tenantId: 1, companyId: 1, occurredAt: -1 }`
- `intentScores`: `{ tenantId: 1, companyId: 1 }` (unique for one current score per company)
- `notifications`: `{ tenantId: 1, userId: 1, createdAt: -1 }`

Consider a TTL index only where a documented retention policy requires automatic expiry. Indexes improve reads but increase storage and write costs, so validate them using representative query plans and production metrics. For large event volumes, assess time-based archival and sharding only after observing actual bottlenecks.

## 3. Core Data Flows and Workflows

### Website visitor activity tracking

1. A tenant administrator configures a site and installs the MarketPulse tracking script.
2. The script observes supported events (for example, page views or configured engagement events), batches them where practical, and sends them to an HTTPS ingestion endpoint.
3. The endpoint identifies the configured site using a public site identifier. It validates the origin where configured, payload schema, event type, timestamp, and size; it applies rate limits and abuse controls.
4. The service derives the tenant from the trusted site configuration, normalizes the event, adds server-side receipt metadata, and persists it to `activityEvents`.
5. The endpoint acknowledges accepted events quickly. It queues event processing for company resolution and score updates, or uses bounded inline processing during an initial low-volume deployment.
6. A retry or duplicate delivery is handled using a stable event identifier or deduplication key so it does not inflate activity or scores.

Do not treat the tracking identifier as a secret or as authentication. Do not collect sensitive or unnecessary personal data. Apply customer-configured consent and retention requirements, and document what the tracking script captures.

### Buying Intent Scoring Engine

1. A worker consumes a persisted event or event-processing job.
2. The worker resolves the event to a visitor and, where available and permitted, to a company.
3. The scoring service loads the applicable scoring-rule version and calculates the event contribution. The weights, decay rules, and thresholds are product configuration decisions and should be versioned.
4. The service updates the company’s current `intentScores` record and records score history or contributing factors needed for explanation and recalculation.
5. Processing is idempotent: a retried event must not be counted twice. Concurrent updates must use an atomic or version-checked strategy to avoid lost updates.
6. If the score meets a configured notification condition, the service persists a `notifications` record and publishes a real-time update.

Keep raw events separate from current score state. This avoids scanning a company’s complete activity history for routine dashboard reads and allows scores to be recomputed if scoring rules change.

### Real-time notifications with Socket.IO

1. A client establishes a Socket.IO connection using its authenticated session or access token.
2. The gateway validates identity, token expiry, tenant membership, and authorization. It assigns the connection to server-controlled tenant or user rooms.
3. After a score or notification changes, the backend commits the state to MongoDB, then emits a small update to the authorized room.
4. The client can update its view and fetch the authoritative resource through REST. Socket messages are signals, not the sole durable copy of business state.
5. On reconnect, the client can retrieve notifications or current scores since its last known timestamp.

Never let a client choose arbitrary tenant room names. For multiple Socket.IO instances, use a shared adapter such as Redis and ensure the load balancer supports the chosen transport and connection behavior.

## 4. Security and Authentication Flow

### JWT authentication

1. The user submits credentials over HTTPS.
2. The server retrieves the user record and compares the submitted password with the stored **bcrypt** hash. Passwords are never stored or logged in plaintext.
3. On success, the server issues a signed access JWT with a short expiry and only the claims needed for authentication and authorization.
4. A refresh-token flow may be used for longer sessions. Refresh tokens should be protected, rotated, and revocable; logout and suspected compromise should invalidate the relevant session.
5. Protected REST middleware verifies token signature and expiry, establishes the user context, and checks tenant membership.
6. Resource services verify that the requested record belongs to the authorized tenant and that the user’s role permits the action.
7. Socket.IO connections perform equivalent authentication and authorization checks, including handling token expiry for long-lived connections.

Store browser credentials using a deliberate security design (for example, secure, HttpOnly, SameSite cookies where compatible with the deployment). Avoid persisting bearer tokens in locations exposed to injected scripts. Use CSRF protections when cookie-based authentication is used.

### Role-Based Access Control

RBAC must be enforced by the backend on every protected operation. The following is a starting policy to validate with product stakeholders:

| Capability | Admin | Sales Manager | Sales Representative | Marketing Manager |
|---|---:|---:|---:|---:|
| Manage tenant users and settings | Yes | No | No | No |
| View tenant-wide analytics | Yes | Yes | Configurable | Yes |
| Manage sales assignments | Yes | Yes | No | No |
| Access assigned company records | Yes | Yes | Yes | Configurable |
| Manage tracking and marketing settings | Yes | Configurable | No | Yes |

Also apply request validation, rate limits, secure HTTP headers, audit logging for sensitive administrative actions, and tenant-scoped access checks. Treat frontend permission checks as presentation only.

## 5. Deployment and Scalability Considerations

### Hosting and environments

- Serve the React application as static assets through a CDN.
- Deploy the Node.js/Express API and Socket.IO gateway as containerized services behind a load balancer.
- Deploy background workers separately when asynchronous event processing is introduced, allowing worker capacity to scale independently.
- Use a managed MongoDB deployment with backups, monitoring, and regularly tested restore procedures.
- Keep development, staging, and production isolated. Manage signing keys, database credentials, allowed origins, and queue/cache credentials using a secret manager.
- Validate required configuration at startup and fail explicitly if critical values are missing.

### Performance and scaling

- Keep API instances stateless where possible and horizontally scale them behind a load balancer.
- Keep event ingestion fast: validate, persist, acknowledge, and move expensive scoring or aggregation to workers.
- Apply backpressure, bounded retries, and dead-letter handling for jobs that repeatedly fail.
- In MongoDB aggregation pipelines, place selective `$match` stages early, bound time ranges, and align indexes with filters and sorts.
- Precompute or cache high-use dashboard summaries when profiling shows repeated expensive aggregation. Define cache invalidation and preserve tenant isolation.
- Monitor database query latency, index size, write contention, replication lag, event-processing delay, retry counts, API latency, error rates, and active socket connections.
- Establish event retention and archival policies before activity data grows without bounds.
- Use Redis for shared queueing, caching, or a Socket.IO adapter only when the corresponding scale or coordination requirement exists.

### Operational visibility

Use structured logs with correlation IDs to trace an event from ingestion through company resolution, score update, and notification. Avoid logging credentials, tokens, or unnecessary visitor data. Add health/readiness checks and alerts for API availability, worker lag, database connectivity, and abnormal failure rates.

### Suggested evolution

1. Build the first release as a modular Express application with MongoDB and a React dashboard.
2. Add a queue-backed worker when inline event processing begins affecting request latency or reliability.
3. Add shared Socket.IO infrastructure when deploying multiple API instances.
4. Scale MongoDB and consider event archival, pre-aggregation, or sharding based on measured query and storage patterns.
5. Extract a module into a separate service only when independent scaling, ownership, or deployment needs justify the operational cost.
