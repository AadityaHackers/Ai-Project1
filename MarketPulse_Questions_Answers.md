# MarketPulse Architecture Interview Guide — Questions with Answers

This is an expanded, interview-ready version of the original question guide. Answers are written in a practical way: start with the direct answer, explain the MarketPulse design, and mention important trade-offs. The core product context comes from the MarketPulse project documentation; the multi-tenant architecture, event pipeline, queues, and operational topics are architecture-level design recommendations that extend that brief.

## How to use this guide

- **For a short interview:** give the first two or three sentences of an answer.
- **For a technical interview:** explain the flow, data model, security boundary, and trade-off.
- **For a design question:** draw the request/event flow and identify failure points.
- Do not claim an advanced component is implemented unless it is actually present in your code. Explain whether it is part of the current implementation or a proposed production-ready extension.

---

# Basic

## Product and architecture

### 1. What problem does MarketPulse solve, and who are its primary users?

**Answer:** MarketPulse is a B2B sales and marketing intelligence platform. It helps a business maintain target-company information, manage contacts and leads, track prospect engagement, calculate buying-intent scores, prioritize accounts, run campaigns, and monitor performance from a dashboard.

Its primary users are administrators, sales managers, sales representatives, and marketing managers. For example, a company selling ERP software to jewellery businesses can use MarketPulse to identify jewellery companies, see which ones viewed product or pricing pages, and prioritize companies that show stronger buying signals.

A **tenant** is a customer organization using the SaaS platform. A **user** is an individual account that belongs to a tenant and has a role such as Admin or Sales Representative. One tenant can have many users.

### 2. What does MERN stand for, and what responsibility does each technology have?

**Answer:** MERN stands for **MongoDB, Express.js, React.js, and Node.js**.

- **MongoDB:** stores users, companies, contacts, leads, activities, campaigns, tasks, and notifications.
- **Express.js:** defines backend routes and middleware and handles HTTP requests.
- **React.js:** builds the user interface, forms, tables, dashboards, and navigation.
- **Node.js:** runs the JavaScript backend environment and application server.

Supporting tools can include Mongoose for MongoDB object modeling, JWT for authentication, bcrypt for password hashing, Socket.IO for real-time notifications, and Recharts or Chart.js for charts. The overall architecture can remain MERN even if a queue, cache, or email provider is added.

### 3. How do the React dashboard, the website tracking script, and the REST API differ?

**Answer:** The React dashboard is an authenticated application used by employees to view and modify business data. It sends requests with the user's access token, and the backend checks the user's tenant and permissions.

The tracking script runs on a public demonstration website. It sends events such as page views, pricing-page visits, brochure downloads, and enquiry submissions. It is an untrusted public client, so it must not be allowed to choose an arbitrary tenant or perform privileged operations.

The REST API is the server-side interface that validates both types of requests, applies business rules, accesses MongoDB, and returns responses. A public site identifier can identify a configured tracking site, but it is not a secret credential.

### 4. Where is REST an appropriate communication choice, and where is Socket.IO more appropriate?

**Answer:** REST is appropriate for request/response operations such as login, listing companies, creating leads, updating campaign details, searching, filtering, and retrieving dashboard data.

Socket.IO is useful when the server needs to notify a connected user quickly—for example, when a new lead is assigned or a high-intent company is identified. The notification should normally be persisted first, then emitted over Socket.IO.

Socket.IO should not replace REST for ordinary CRUD operations or become the only source of truth. A disconnected client can miss a socket event, so it must be able to fetch the latest state through REST.

### 5. What is the responsibility of a route, controller, service, and repository?

**Answer:**

- **Route:** maps an HTTP method and URL to middleware and a controller, such as `POST /api/leads`.
- **Controller:** translates the HTTP request into application input and translates the result into an HTTP response. It should remain relatively thin.
- **Service:** contains business rules and workflows, such as assigning a lead, calculating intent, or creating a campaign.
- **Repository/data-access layer:** encapsulates database queries and persistence operations.

A controller should not contain large scoring algorithms, duplicated authorization rules, or complex MongoDB queries. Separating these layers makes logic easier to test and maintain.

### 6. Walk through an HTTP request from React to MongoDB.

**Answer:** A user submits a form in React. The frontend sends an HTTPS request to an Express endpoint, usually through Axios or Fetch. Express matches the route and runs middleware such as request parsing, authentication, authorization, and validation.

The controller reads the validated input and calls a service. The service applies business rules and calls the repository or Mongoose model. MongoDB executes the query or write. The result returns through the service and controller, and Express sends a suitable HTTP status and JSON response. Errors are passed to centralized error middleware.

For example, when creating a lead, the backend should verify that the referenced company and contact belong to the current tenant and that the acting user is allowed to create or assign that lead.

## Data and security fundamentals

### 7. What information might be stored in an `activityEvents` document?

**Answer:** An activity event can store:

- a unique event or delivery ID;
- `tenantId` and configured `siteId`;
- event type, such as `page_view` or `brochure_download`;
- page URL or normalized page identifier;
- event timestamp (`occurredAt`) and server receipt timestamp;
- pseudonymous visitor or session identifier;
- associated company ID, if the visitor has been resolved to a company;
- safe event metadata, such as product category;
- processing status and rule/version information.

Avoid collecting unnecessary personal information. Email addresses, names, IP addresses, and other identifiers should be handled only when there is a clear purpose and appropriate access, retention, and privacy controls.

### 8. Why should tenant-owned data include `tenantId`?

**Answer:** `tenantId` provides a clear ownership boundary between customer organizations. It allows the backend to scope reads, updates, deletes, analytics, and background jobs to the correct tenant.

The tenant must be derived from a trusted authenticated session or trusted server-side site configuration—not accepted from an arbitrary browser field. Tenant scoping should be enforced in repository queries and authorization checks, not merely hidden in the React interface.

### 9. What is the purpose of a MongoDB unique index, and what unique constraints would you consider in MarketPulse?

**Answer:** A unique index prevents duplicate values for the indexed key or key combination. In a multi-tenant application, uniqueness is often tenant-scoped.

Examples include a compound unique index on `{ tenantId, normalizedEmail }` for users if the product requires email uniqueness within a tenant, `{ tenantId, siteKey }` for site configuration, and `{ tenantId, eventId }` for event deduplication. The exact constraints depend on product rules.

Application-level checks alone are not enough because two requests can pass a check at the same time. The database index is the final protection against concurrent duplicate inserts. The application should handle duplicate-key errors cleanly.

### 10. What is the difference between authentication and authorization?

**Answer:** **Authentication** answers, “Who are you?” It verifies identity, for example by validating a login and issuing an access token.

**Authorization** answers, “What are you allowed to do?” It checks role, tenant membership, ownership, and resource-level permissions.

A valid Sales Representative may be authenticated but not authorized to read another representative's unassigned lead. The backend must check both identity and permission for every protected operation.

### 11. What are JWTs and bcrypt used for?

**Answer:** JWT is a signed token format commonly used to carry claims such as user ID, tenant ID, role, issuer, audience, and expiry. The backend verifies the signature and relevant claims before accepting a protected request.

bcrypt is a password-hashing algorithm. The application stores a salted password hash, not the original password, and uses bcrypt comparison during login.

A JWT is not automatically revocable just because a user logs out or their role changes. A production system may use short-lived access tokens, refresh-token rotation, session records, or token-version checks to support revocation and current permission checks.

### 12. What is the difference between an access token and a refresh token?

**Answer:** An access token is short-lived and is sent to access protected APIs. A refresh token is longer-lived and is used to obtain a new access token without asking the user to log in again.

Refresh tokens should be protected more carefully, stored in a secure mechanism such as an HttpOnly, Secure cookie where appropriate, rotated when used, and revocable through server-side session records. If a previously used refresh token appears again, the system can detect possible token theft and revoke the token family.

Access tokens should have limited scope and lifetime. Logout should invalidate the server-side refresh session even if an already-issued access token remains valid until expiry.

### 13. Why are client-side route guards not a security control?

**Answer:** React route guards improve user experience by redirecting unauthenticated users and hiding pages that their role should not use. However, users can call backend endpoints directly using browser tools, scripts, or Postman.

Therefore, every protected API must validate the access token and enforce role, tenant, and resource permissions on the server. Socket.IO connections and event handlers need equivalent checks.

### 14. What makes a website tracking identifier different from an API credential?

**Answer:** A tracking identifier is expected to appear in public website code, so visitors can inspect it. It identifies which configured website is sending events; it must not grant access to customer records, user accounts, or administrative APIs.

The server should map the public identifier to a site configuration and derive the tenant from that trusted record. It should also apply origin checks, rate limits, payload validation, and abuse monitoring. Since the identifier is public, it must never be treated as a password or secret API key.

### 15. What does an `allowedOrigins` setting protect against, and what are its limits?

**Answer:** `allowedOrigins` is a server-side allow-list of website origins permitted to submit tracking events for a configured site. It helps prevent unrelated websites from casually using that site's public tracking identifier.

However, an Origin header can be absent or forged by non-browser clients, so origin validation is not authentication. It does not prove that an event is genuine, prevent all bots, or authorize access to tenant data. Combine it with server-derived tenant context, schema validation, rate limits, event deduplication, and monitoring.

---

# Intermediate

## Modular monolith and request flows

### 16. Why is a modular monolith reasonable for MarketPulse's initial release?

**Answer:** A modular monolith keeps the application in one deployable backend while separating business areas into modules such as authentication, companies, leads, activities, scoring, campaigns, analytics, and notifications.

This is suitable for an educational or early-stage product because it is easier to develop, test, deploy, and debug than many microservices. Modules can share a database and common infrastructure without requiring distributed transactions and service-to-service networking from day one.

It becomes too tightly coupled when modules depend heavily on each other's internal implementation, share uncontrolled data access, or cannot be changed and tested independently. Clear module interfaces and service boundaries help preserve the option to extract a service later.

### 17. Trace a website page view from the tracking script to MongoDB.

**Answer:** The tracking script creates an event with a stable event ID, public site identifier, event type, page information, visitor/session reference, and event timestamp. It may batch several events to reduce network overhead and sends them over HTTPS to a public ingestion endpoint.

The endpoint validates request size and schema, checks the event type, looks up the site identifier, checks site status and allowed origin, and derives `tenantId` from the server-side site configuration. It normalizes the event and inserts it into MongoDB with a unique deduplication key.

After durable receipt, the API can acknowledge the event. A worker then resolves the company if possible, updates the intent score, records score history, and creates notifications if required. Each stage should be observable and retry-safe.

### 18. Why can the API acknowledge an event before scoring finishes?

**Answer:** Scoring may involve database updates, company resolution, aggregation, and notification work. Performing all of that during the public ingestion request can increase response time and make event collection less reliable.

The API can first persist the event durably and then return an accepted response, such as HTTP `202 Accepted`, while a worker processes it asynchronously. The important condition is that the acknowledgment means the event has been safely recorded—not merely placed in a temporary in-memory queue.

The UI should distinguish “received” from “fully processed” if users need to understand processing status.

### 19. How should the ingestion endpoint derive `tenantId`?

**Answer:** It should look up the submitted public site identifier in a server-controlled site configuration collection. That record contains the owning tenant, allowed origins, status, and other settings. The backend derives `tenantId` from this record.

The browser must not be trusted to submit the tenant ID. If a tenant ID is included in the payload, the backend should ignore it or reject the request. This prevents a caller from changing the tenant field to write events into another customer's account.

### 20. What payload validation is required before accepting an event?

**Answer:** Validate:

1. request content type and maximum body size;
2. required fields and field data types;
3. event type against an allow-list;
4. URL and metadata formats and permitted lengths;
5. visitor/session identifier format;
6. event timestamp range and clock-skew tolerance;
7. site identifier validity and site active status;
8. allowed origin where applicable;
9. rate limits and abuse signals;
10. duplicate event ID handling.

Reject malformed input with a stable client error response. Do not trust arbitrary metadata, tenant IDs, company IDs, or role claims from the tracking browser.

### 21. How should API validation errors, authorization errors, and server failures differ in HTTP responses?

**Answer:**

- **400 Bad Request** or **422 Unprocessable Entity:** the request is malformed or fails field/business validation.
- **401 Unauthorized:** authentication is missing, invalid, or expired.
- **403 Forbidden:** the user is authenticated but lacks permission.
- **404 Not Found:** the resource does not exist or is intentionally concealed to avoid revealing cross-tenant resource existence.
- **409 Conflict:** a duplicate or conflicting operation occurred.
- **429 Too Many Requests:** rate limit exceeded.
- **500 Internal Server Error:** unexpected server-side failure.

Use a consistent response shape, for example `{ "error": { "code": "VALIDATION_ERROR", "message": "Please check the submitted fields", "requestId": "..." } }`. Do not return stack traces, secrets, or another tenant's data.

### 22. How would you implement tenant scoping consistently across services and repositories?

**Answer:** After authentication, middleware builds a trusted request context containing the user ID, tenant ID, role, and relevant permissions. Services receive that context explicitly. Repository methods require a tenant ID and include it in every tenant-owned query.

For example, fetch a company using both `_id` and `tenantId`, not `_id` alone. Updates and deletes should use the same scope. Background jobs should carry a trusted tenant ID from the persisted event or job record.

Add integration tests that attempt to read, update, delete, aggregate, and subscribe to resources belonging to a different tenant. A missing tenant context should fail closed.

## Idempotency and async processing

### 23. How do you make event ingestion idempotent for retries?

**Answer:** The tracking client generates a stable event ID and reuses it when retrying the same event. The server creates a unique compound index such as `{ tenantId: 1, eventId: 1 }`.

When the same event is received again, the unique index prevents a second event record. The endpoint can return an acknowledgment indicating that the event was already received. Downstream processing must also be idempotent; deduplicating only the initial HTTP request does not prevent a worker from applying the score twice.

### 24. What is the difference between at-most-once, at-least-once, and exactly-once delivery?

**Answer:**

- **At-most-once:** an event is delivered zero or one time. Duplicates are avoided, but events can be lost.
- **At-least-once:** an event is retried until acknowledged, so it is not easily lost but may be delivered more than once.
- **Exactly-once:** the effect happens once despite retries and failures. This is difficult to guarantee across a network and multiple systems.

For MarketPulse, a practical design is durable at-least-once delivery plus idempotent processing. Unique event IDs and atomic state changes ensure repeated deliveries do not repeatedly increase a score or create duplicate notifications.

### 25. Design the relationship among raw events, current scores, and score history.

**Answer:** Keep three concepts separate:

1. **Raw activity events:** immutable records of what was received, including event ID, tenant/site, event type, visitor/company reference, timestamps, and processing state.
2. **Current company score:** a compact derived record containing the current score, intent classification, rule version, and last calculation time.
3. **Score history:** an audit trail of score changes, including previous and new score, event or batch that caused the change, score components, rule version, and timestamp.

Raw events allow reprocessing. Current scores make company lists and dashboards fast. Score history explains why a score changed and supports auditing.

### 26. What belongs in a background worker, and when should inline processing be moved to one?

**Answer:** A worker is appropriate for work that is slow, retryable, or not required to return immediately to the browser. In MarketPulse this may include company resolution, intent scoring, large analytics refreshes, notification fan-out, campaign calculations, and scheduled reminders.

Move work out of the request path when it causes high latency, creates timeouts, needs retries, or consumes variable resources. Keep simple validation and essential durable persistence in the API. A worker should be idempotent, observable, bounded in concurrency, and able to recover after a crash.

### 27. How should repeatedly failing jobs be handled?

**Answer:** Use a bounded retry policy with exponential backoff and jitter. After the maximum number of attempts, move the job to a dead-letter collection or queue with its error, attempt count, timestamps, and original payload reference.

Alert operators when dead-letter volume or oldest-job age crosses a threshold. Provide a safe way to inspect and replay jobs after fixing the underlying issue. Poison jobs should not retry forever and block healthy work.

### 28. How would you recover an event that was persisted but never queued?

**Answer:** Use a durable outbox or processing-state design. For example, insert the event with `processingStatus: "pending"` in MongoDB. A dispatcher periodically finds pending records and publishes jobs to the queue. Once the worker completes the operation, it marks the event processed.

A crash between database insertion and queue publication is recoverable because the pending record remains. A unique event ID and idempotent worker prevent duplicates if the dispatcher publishes the same job more than once. MongoDB change streams can also trigger dispatch, but a durable reconciliation process is still useful.

### 29. What fields and indexes support a worker that finds unprocessed events by tenant?

**Answer:** Typical fields include `tenantId`, `processingStatus`, `createdAt` or `receivedAt`, `occurredAt`, `eventId`, `attemptCount`, and `nextAttemptAt`.

A possible compound index is `{ processingStatus: 1, nextAttemptAt: 1, receivedAt: 1 }` for a global pending-work scan, or a tenant-scoped index such as `{ tenantId: 1, processingStatus: 1, nextAttemptAt: 1 }` if workers claim jobs per tenant. The best index depends on the actual query and sort pattern, so verify it with `explain()` and workload tests.

Avoid letting one tenant create an unbounded hot queue partition.

## MongoDB and authorization

### 30. Which MongoDB indexes would you introduce for recent tenant events and company score history?

**Answer:** For recent tenant events, a useful starting index is `{ tenantId: 1, receivedAt: -1 }`, possibly combined with event type or site ID if those filters are common. For pending event processing, create a separate index aligned with the worker's status and retry-time query.

For company score history, `{ tenantId: 1, companyId: 1, createdAt: -1 }` supports retrieving a company's recent score changes. A unique event-processing key such as `{ tenantId: 1, eventId: 1 }` helps deduplication.

Indexes should follow actual query patterns and sort order; they should not be added speculatively.

### 31. What trade-offs accompany adding indexes to `activityEvents`?

**Answer:** Indexes make matching and sorting reads faster, but every insert or update may also need to update the indexes. More indexes therefore increase write cost, disk usage, memory/cache pressure, and index-build time.

For a high-volume event collection, index only fields used by important queries, use compound indexes where appropriate, and consider partial indexes for subsets such as pending events. Measure query plans and read/write latency before keeping an index.

### 32. How do you authorize a Sales Representative to see assigned companies but not other companies?

**Answer:** First authenticate the user and confirm their tenant. Then apply a server-side resource filter based on role and assignment. For example, a representative's company query may include `{ tenantId, assignedTo: userId }`, while a manager may be allowed to query all companies within their team or tenant.

The same rule must apply to detail endpoints, updates, exports, aggregations, and Socket.IO rooms. Never fetch all tenant records and rely on React to hide unauthorized rows. Test both allowed and denied cases.

### 33. How would you prevent a customer from submitting an arbitrary `tenantId`?

**Answer:** Do not use a tenant ID from an untrusted request body or query string to establish ownership. For authenticated requests, derive it from the verified server-side user/session context. For public tracking events, derive it from the server-side site configuration associated with the public site identifier.

If the client supplies a tenant ID for convenience, compare it with the trusted context and reject mismatches; never let it override the trusted value.

### 34. How would you design pagination for event lists and notification lists?

**Answer:** For small datasets, offset pagination using `skip` and `limit` is simple. For large or frequently changing event feeds, cursor pagination is more stable and efficient.

A cursor can use a compound ordering such as `createdAt` plus `_id`, with a query for records older than the last returned pair. Include tenant and permission filters in every page query and create indexes that match the filter and sort. Return a `nextCursor` rather than exposing arbitrary offsets for very large collections.

### 35. How can MongoDB aggregation pipelines be made efficient?

**Answer:** Start with a selective `$match` that includes tenant and time-range filters. Use indexes for common match and sort stages, project only needed fields, avoid unwinding large arrays unnecessarily, and group only the required data.

Limit dashboard time windows and result sizes. Use `explain()` to inspect examined documents and execution plans. Pre-aggregate or cache expensive metrics when the required freshness allows it. `allowDiskUse` can help some large aggregations but is not a substitute for a well-designed query.

## Real-time behavior

### 36. How should Socket.IO authenticate a connection?

**Answer:** The client provides an access token during the Socket.IO handshake. The server verifies its signature, expiry, issuer, audience, and current session or membership state. It then attaches trusted user and tenant context to the socket.

The server—not the client—decides which rooms the socket may join. For example, a user may join a tenant room and a personal notification room only after the server checks their permissions. Each sensitive socket event handler should also validate authorization.

### 37. Why should a notification be persisted before emitting it over Socket.IO?

**Answer:** A socket connection is temporary. The user may be offline, disconnected, or on another device when an event is emitted. If the notification is saved in MongoDB first, the user can retrieve it later through REST.

Socket.IO then provides a fast signal that a new notification is available. The persistent record is the source of truth; the socket event is a delivery mechanism.

### 38. What should happen when a client disconnects and reconnects?

**Answer:** The client should reconnect with backoff and reauthenticate. After reconnecting, it should fetch notifications and other relevant state from the last known cursor or timestamp. This recovers events missed while offline.

The client should deduplicate notifications using stable notification IDs and reconcile important data through REST. A successful socket reconnection does not prove that every event sent during the outage was received.

### 39. How do you keep the UI and real-time updates consistent after reconnect?

**Answer:** Treat REST/database state as authoritative. Socket messages should contain an entity or notification ID and, where useful, a sequence number or update timestamp. After reconnect, the client fetches changes since its last cursor and merges them by stable ID/version.

If a socket update arrives before the REST response, version checks help avoid overwriting newer data with older data. The UI should tolerate duplicate and out-of-order socket messages.

### 40. What does horizontal scaling require for Socket.IO?

**Answer:** Multiple API instances need a shared Socket.IO adapter, commonly Redis, so an event emitted by one instance can reach sockets connected to another instance. Depending on the transport and deployment configuration, sticky sessions may also be required.

Rooms should be derived from authenticated server-side context. The deployment needs Redis availability planning, graceful instance shutdown, reconnect behavior, and monitoring for adapter and connection failures.

---

# Advanced

## Concurrency and correctness

### 41. Design a scoring update that remains correct when multiple workers process events for the same company.

**Answer:** Each event must be processed idempotently. A worker first claims or checks the event's processing state using an atomic operation. It then applies the score contribution exactly once using a transaction where appropriate, or a durable state machine/compare-and-set design.

The current score update should be atomic, for example with `$inc` for a simple additive score, while score history uses a unique reference to the source event. If the worker crashes, a retry checks the event and history state before applying the contribution again. For high contention, partition or serialize work by company ID.

### 42. How would you prevent double-counting intent while recovering from worker crashes?

**Answer:** Give every event a stable ID and enforce uniqueness. Model processing as explicit states such as `pending`, `processing`, `processed`, and `failed`, with a lease or claim expiry so abandoned jobs can be recovered.

The event status change, score update, and score-history insert should be coordinated in a MongoDB transaction when the deployment supports transactions and the operations fit. Otherwise use idempotent writes, unique constraints, and reconciliation. A retry must be safe even if the previous worker completed the score update but crashed before acknowledging the job.

### 43. How would you avoid lost updates when two score updates arrive concurrently?

**Answer:** For a simple additive score, MongoDB's atomic `$inc` avoids the read-modify-write race that occurs when two workers read the same old score and overwrite each other.

For more complex calculations, use optimistic concurrency with a version field and compare-and-set update, or serialize processing per company. Keep the raw events and score history so the current score can be rebuilt and verified.

### 44. How would you roll out new scoring rules without making historical totals ambiguous?

**Answer:** Give each scoring configuration a version and effective date. Store the rule version and score components with every score calculation or history entry.

Before activating a new version, run it in shadow mode against representative data and compare results. Then publish it with a clear effective date and decide whether existing scores remain under the old rules or are recomputed. Preserve old versions and audit records so the team can explain why a score changed.

### 45. How do you recalculate historical scores safely?

**Answer:** Use immutable raw activity events as the source data. Select a rule version, replay events in a controlled job, and calculate replacement scores in a separate staging or versioned result set.

Validate totals and sample company histories, then publish the new score version atomically or through a controlled cutover. Make replay idempotent, rate-limit the job, monitor progress, and preserve the previous published score for rollback and audit.

### 46. How would you process events that arrive out of timestamp order?

**Answer:** Distinguish **event time** (when the visitor action occurred) from **processing time** (when the server processed it). Store both.

For purely additive scoring, a late event can still contribute to the total, provided duplicate processing is prevented. For time-decay or recency-based scoring, the system may need to recalculate the affected time window or company score. Define an allowed lateness window, preserve the original timestamp, and make the recalculation deterministic.

## Scale and isolation

### 47. How would the architecture change as ingestion grows from thousands to millions of events per day?

**Answer:** First measure request rate, payload size, database write throughput, queue age, worker throughput, and query patterns. Then introduce or expand event batching, durable queues, multiple worker instances, bounded concurrency, and indexes aligned with ingestion and processing.

At larger scale, partition work by tenant or site, archive old raw events, pre-aggregate analytics, and consider dedicated ingestion capacity. Load-test each change. Do not jump to microservices or sharding until measurements show that simpler scaling options are insufficient.

### 48. How would you partition, archive, or expire activity data?

**Answer:** Define retention classes based on product needs, customer agreements, and applicable legal/privacy requirements. Keep recent events in the operational collection for fast queries, and move older events to cheaper archival storage if they still need to be retained.

TTL indexes can automatically expire records when policy permits, but they should not be used before confirming retention requirements and dependencies. Document the archive format, tenant ownership, restore process, and deletion workflow. Time-based partitioning can help manage very large datasets, but the partition key must match access patterns.

### 49. How would you isolate a very large tenant from smaller tenants' dashboard performance?

**Answer:** Apply tenant-aware query limits, date-range limits, pagination, rate limits, and workload budgets. Precompute expensive dashboard aggregates and use tenant-aware caches. Separate analytics workloads from transactional operations where necessary.

If measurement shows that one tenant still dominates shared resources, consider dedicated worker capacity, read replicas, or isolated analytics infrastructure. Start with query and workload controls before introducing expensive dedicated deployments.

### 50. Which analytics should be precomputed, cached, or queried directly from raw events?

**Answer:** Query raw events directly when the dataset is small, the query is selective, and fresh results are important. Precompute metrics when the same expensive aggregation is repeatedly requested or the event volume makes interactive queries slow.

Cache results when a small amount of staleness is acceptable and the cache can be partitioned by tenant and query parameters. Decide based on freshness requirements, latency, concurrency, cost, and invalidation complexity. Examples of precomputed values include daily page-view counts, lead counts by status, and campaign conversion summaries.

### 51. How would you design queue backpressure?

**Answer:** Monitor queue depth, oldest-job age, worker throughput, retry rate, and downstream database capacity. Limit worker concurrency and ingestion admission so producers do not overwhelm consumers.

When capacity is constrained, preserve already accepted durable events, throttle or reject new requests with `429` or `503` where appropriate, and prioritize critical work. Use bounded retries and dead-letter handling. Never hide overload by accepting unlimited work into process memory.

### 52. How would you protect the API from a rapidly growing worker backlog?

**Answer:** Separate API availability from processing capacity. The API should only acknowledge events after durable storage, and it should apply request-size limits, per-site or per-tenant rate limits, and admission controls based on storage and backlog health.

Expose processing delay to operators and, if useful, to users. If the system cannot safely accept more work, return a retryable response rather than accepting data that may be lost. Scale workers carefully and identify poison jobs instead of increasing concurrency without limits.

### 53. How would you scale MongoDB if a single dashboard aggregation becomes a hotspot?

**Answer:** Inspect the query plan, examined documents, index usage, execution time, and tenant/time-range filters first. Improve indexes and pipeline stages, reduce the scanned time range, and project only required fields.

If the aggregation is still expensive, pre-aggregate results, cache them, or move analytics reads to a suitable replica/workload. Increase cluster capacity if justified. Sharding should be considered only after identifying a shard key that supports query routing and write distribution.

### 54. How would you choose a MongoDB shard key for event data?

**Answer:** Evaluate cardinality, write distribution, tenant size variation, common query filters, and whether queries can target a small shard range. A tenant-only shard key can cause a very large tenant to become a hotspot. A timestamp-only key can create monotonically increasing write hotspots.

A compound or hashed strategy may distribute writes better, but can make tenant/time-range queries more expensive. Use real workload measurements and a migration/resharding plan before selecting a key.

## Distributed real-time systems

### 55. How would you avoid duplicate or out-of-order real-time notifications across API instances?

**Answer:** Persist each notification with a stable ID and, if ordering matters, a sequence number scoped to the user or tenant. Use a shared Socket.IO adapter for cross-instance fan-out.

Clients deduplicate by notification ID and compare sequence/version values before applying updates. Socket messages should be treated as hints; after reconnect or detecting a gap, the client retrieves the authoritative notification list through REST.

### 56. What consistency guarantee should Socket.IO updates provide?

**Answer:** Socket.IO should generally be treated as best-effort, low-latency delivery—not as a durable exactly-once transport. Messages may be delayed, duplicated, or missed during disconnects.

The database and REST API provide authoritative state. Persistent notification records, stable IDs, and a replay/synchronization endpoint let clients recover missed messages and deduplicate repeats.

### 57. How would you revoke access for an active Socket.IO connection?

**Answer:** Associate each socket with a server-side session and tenant membership. When a user logs out, is disabled, loses a role, or is removed from a tenant, publish a revocation signal through shared infrastructure and disconnect or reauthorize affected sockets.

Use short-lived tokens and validate current session/permission state for sensitive socket actions. Do not rely indefinitely on role claims captured only at connection time.

### 58. How would Redis failover affect queues and Socket.IO?

**Answer:** The effect depends on whether Redis is used only for Socket.IO fan-out or also as the durable job queue. If it is only the Socket.IO adapter, live cross-instance notifications may be delayed or unavailable, but persisted notifications remain retrievable through REST.

If Redis is also the queue, durability depends on its persistence, replication, and acknowledgment configuration. The system should have retry/reconnect behavior, alerts, and a recovery plan. For critical events, keep a durable source of truth such as MongoDB rather than relying solely on transient in-memory delivery.

## Security

### 59. How would you rotate JWT signing keys safely?

**Answer:** Use key identifiers (`kid`) in tokens and maintain a key set containing the active signing key and previous verification keys during a transition. Start signing new tokens with the new key while continuing to verify unexpired tokens signed by the old key.

After the overlap period, remove the old key. Keep access-token lifetimes short and rotate refresh tokens. If a key is compromised, revoke affected sessions and invalidate the compromised key immediately according to the incident plan.

### 60. How would cookie-based authentication mitigate CSRF and XSS?

**Answer:** HttpOnly cookies prevent JavaScript from directly reading the token, reducing token theft through some XSS attacks. Secure cookies are sent only over HTTPS, and an appropriate SameSite setting can reduce cross-site request exposure.

Cookie authentication still needs CSRF protection, such as CSRF tokens and/or strict Origin checks for state-changing requests. XSS must also be mitigated through output encoding, safe rendering, content security policy, dependency hygiene, and input handling. HttpOnly does not stop malicious injected JavaScript from making requests as the user.

### 61. How would you design a permission model with customer-specific roles and resource-level permissions?

**Answer:** Begin with role-based access control for common roles such as Admin, Sales Manager, Sales Representative, and Marketing Manager. Define permissions such as `company:read`, `lead:assign`, or `campaign:write`.

Then apply resource-level conditions: a representative can update an assigned lead, while a manager can manage leads within their team. Store customer-specific role templates or explicit grants only if the product requires customization. Define clear allow/deny precedence, audit permission changes, and enforce policies in backend services.

### 62. How would you prove that no API endpoint can access another tenant's data?

**Answer:** Establish a standard tenant-scoped repository interface and require trusted tenant context for every tenant-owned operation. Review all routes, services, aggregations, exports, background jobs, and socket handlers for missing scope.

Build automated negative integration tests: create two tenants, authenticate as a user from tenant A, and attempt to read, update, delete, search, aggregate, or subscribe to tenant B's records. The expected result is denial or a non-revealing not-found response. Add code review checks and security tests to prevent regressions.

### 63. What threats should the tracking endpoint defend against?

**Answer:** Threats include spoofed events, fake tenant identifiers, replayed requests, duplicate submissions, oversized payloads, malformed JSON, automated abuse, rate-limit evasion, origin misuse, sensitive-data leakage, and denial of service.

Controls include HTTPS, server-derived tenant identity, event ID deduplication, schema allow-lists, body-size limits, rate limiting, origin checks, timestamp validation, safe metadata handling, monitoring, and data minimization. A public tracking endpoint cannot fully prove that a human performed an action, so analytics should account for bot and fraud noise.

### 64. How would you handle secrets and signing keys in development and production?

**Answer:** Keep secrets out of source code and Git. Use local environment files that are ignored by Git for development, and a managed secret store or protected deployment environment for production.

Use separate credentials and signing keys for each environment, grant least privilege, rotate secrets, validate required configuration at startup, and restrict who can read production secrets. Commit only an `.env.example` containing placeholder names, never real values.

### 65. What should be logged for security investigations, and what should never be logged?

**Answer:** Log the timestamp, request/correlation ID, actor/user ID, tenant ID, action, resource ID, outcome, source service, and relevant security decision. Record permission failures and suspicious activity without exposing customer data unnecessarily.

Never log passwords, raw access or refresh tokens, signing keys, database credentials, or full sensitive payloads. Avoid logging unnecessary personal information. Logs themselves need access controls, retention rules, and tamper-resistant storage appropriate to the environment.

## Observability and operations

### 66. Which metrics reveal that scoring is falling behind even while API latency appears healthy?

**Answer:** Monitor queue depth, oldest pending event age, event-to-score processing lag, worker throughput, worker utilization, retry count, dead-letter count, and database saturation. API latency can remain healthy because ingestion is only persisting events while workers are falling behind.

A useful service-level indicator is the percentage of accepted events processed within a target time window.

### 67. How would you investigate a slow MongoDB aggregation?

**Answer:** Capture the exact query shape, tenant filter, time range, sort, and parameters. Run `explain("executionStats")` and inspect documents and keys examined, index use, execution stages, and returned document count.

Check whether `$match` and `$sort` can use indexes, whether the pipeline scans too much history, and whether a large `$unwind` or `$group` causes excess work. Then optimize the query or pre-aggregate, and verify the improvement under representative load.

### 68. What alerts would you configure for the ingestion and scoring path?

**Answer:** Configure alerts for ingestion availability and error rate, p95/p99 acknowledgment latency, rejected-event rate, queue depth and oldest-job age, processing lag, worker failures, retry/dead-letter growth, MongoDB write errors, replication lag, disk pressure, and Redis/queue health.

Alerts should have actionable thresholds and runbooks. Avoid alerting on every small fluctuation; use sustained conditions and severity levels.

### 69. How would you trace one event end to end?

**Answer:** Assign a stable event ID at the tracking client and a request/correlation ID at ingestion. Include those identifiers in the persisted event, queue message, worker logs, score-history record, and any resulting notification.

Structured logs and distributed tracing can then show when the event was received, persisted, queued, processed, scored, and notified. Do not include secrets or unnecessary personal data in trace attributes.

### 70. What criteria justify extracting the scoring engine or analytics module into a separate service?

**Answer:** Extraction is justified when there is a measurable need for independent scaling, deployment, availability, security isolation, or technology choice—and when the module has a stable interface and clear ownership.

For example, scoring may need much higher worker throughput than the CRUD API. Before extracting it, consider whether a separate worker process inside the modular monolith solves the problem. A microservice adds network failure modes, deployment complexity, observability needs, and data-consistency challenges, so it should solve a real problem rather than simply make the architecture look advanced.

---

# Architecture scenarios

### 71. A company intent score increased twice after one page view. How do you investigate and fix it?

**Answer:** Trace the event ID through the complete pipeline: tracking client, ingestion endpoint, MongoDB event record, queue publication, worker claim, score update, and score history. Check whether the client generated a new ID during retry, whether the unique index is missing or incorrectly scoped, and whether a worker retry reapplied the score.

Also check concurrent consumers and whether the score update and processed-state transition are atomic. Contain the issue by pausing the affected processing path if necessary. Fix the deduplication/transaction logic, calculate the correct score from immutable raw events, reconcile affected companies, and add a regression test that delivers the same event multiple times.

### 72. Event ingestion remains available but dashboard scores are several minutes behind. What do you do?

**Answer:** The likely issue is downstream processing rather than request ingestion. Check queue depth and oldest-job age, worker throughput and errors, dead-letter count, MongoDB saturation, replica lag, and recent deployments.

Identify whether the backlog is caused by insufficient worker capacity, a poison job, slow database queries, or a downstream dependency. Scale workers with bounded concurrency if safe, isolate failing jobs, and drain the backlog while monitoring database load. Do not simply increase accepted traffic if durable storage or processing capacity is already at risk.

### 73. A tenant can see a company from another tenant. What are your immediate actions and follow-up?

**Answer:** Treat this as a security incident. Immediately restrict the affected endpoint or access path, revoke or isolate affected sessions if appropriate, preserve logs and audit records, and notify the responsible security and product owners.

Then trace the exact request, query, cache key, aggregation, and socket-room path. Look for missing `tenantId` filters, unsafe joins, client-controlled tenant values, and cache collisions. Add negative cross-tenant tests across all resource types and review whether any data was exposed. Follow the organization's incident response and customer notification requirements.

### 74. An index speeds up dashboard reads but slows event writes. What do you decide?

**Answer:** Measure the actual read improvement and write cost: write p95/p99 latency, index storage, cache pressure, and insert throughput. Check whether the index supports a frequent and important query or was added for a rare dashboard filter.

Consider changing the field order, replacing it with a compound or partial index, reducing redundant indexes, pre-aggregating the dashboard, or moving analytics reads to a separate workload. Keep it only if the business value of the read improvement justifies the write and storage overhead.

### 75. A user's Socket.IO connection remains open after its access token expires. What should happen?

**Answer:** Define a clear session policy. The server can disconnect the socket at token expiry or require the client to refresh and reauthenticate. It should not continue trusting an expired token indefinitely.

Sensitive socket operations should validate the current session and permissions, especially after logout, role changes, or tenant removal. Test expiry, refresh, revocation, and reconnect behavior.

### 76. Product requirements change the scoring rules. How do you roll out the change?

**Answer:** Create a new version of the scoring rules and document its effective date. Run the new rules in shadow mode against real or representative events, compare old and new scores, and review edge cases.

Then activate the new version for new events or schedule a controlled historical recomputation, depending on the product decision. Store rule versions and score components in history so users can understand changes. Keep a rollback plan and preserve raw events.

### 77. The queue is unavailable while the API continues accepting events. What do you do?

**Answer:** The API must not rely on an in-memory queue as the only copy of accepted events. Persist events durably in MongoDB with a pending state or use a transactional outbox. Return success only after durable persistence.

Mark processing as delayed, apply admission controls if the backlog or storage is approaching limits, and alert operators. When the queue recovers, dispatch pending events and let idempotent workers process them safely. Reconcile pending records to ensure none were missed.

### 78. A large tenant's analytics queries affect smaller tenants. How do you isolate them?

**Answer:** Add tenant-aware rate limits, query budgets, pagination, maximum date ranges, and concurrency controls. Precompute common analytics and partition cache keys by tenant. Separate analytics workloads from transactional traffic if needed.

If the issue remains, give the large tenant dedicated worker capacity or analytics resources. Use measurements to justify the cost and ensure smaller tenants receive predictable service.

### 79. MongoDB storage approaches capacity limits. What is your plan?

**Answer:** Identify whether growth comes from raw events, indexes, score history, logs, or duplicated data. Review retention policies, remove genuinely unnecessary indexes, and archive cold events to lower-cost storage where appropriate.

Use TTL only where expiration is allowed by product, contractual, and legal requirements. Confirm backups and restore procedures before deleting or moving data. Monitor growth trends and plan capacity before the database reaches a critical threshold.

### 80. A worker deployment starts reprocessing old events. What do you inspect?

**Answer:** Check the deployment's queue acknowledgment and visibility settings, cursor/checkpoint restoration, event processing-state transitions, retry configuration, and deduplication keys. Confirm whether a deployment caused pending jobs to be redelivered or reset completed records.

Reprocessing should be safe because each event has a stable ID and its business effect is idempotent. Monitor score totals and notification counts, stop unsafe consumers if necessary, and reconcile any duplicate side effects before resuming normal processing.

---

# Candidate exercise

## Design a complete page-view flow in 45–60 minutes

A strong solution should explain the following components and their interactions.

### 1. Tracking script payload and security

Example payload:

```json
{
  "eventId": "evt_01HXYZ...",
  "siteId": "public_site_identifier",
  "eventType": "page_view",
  "page": "/pricing",
  "visitorId": "pseudonymous_visitor_id",
  "sessionId": "session_123",
  "occurredAt": "2026-12-09T05:00:00.000Z"
}
```

The payload does not decide the tenant. The server resolves `siteId` to a configured site and obtains `tenantId` from that record. Validate the event type, payload size, timestamp, origin, and rate limit.

### 2. Ingestion endpoint and validation

`POST /api/tracking/events` accepts public tracking events. It validates the schema, resolves the site, normalizes the event, applies deduplication, persists it, and returns an acknowledgment only after durable receipt.

### 3. MongoDB collections and indexes

A reasonable starting design includes:

- `sites`: tenant ownership, public site identifier, allowed origins, status;
- `activityEvents`: immutable event data and processing state;
- `companies`: company profile and current intent score;
- `scoreHistory`: auditable score changes;
- `notifications`: persistent user notifications.

Useful indexes include a unique `{ tenantId, eventId }` on events, `{ tenantId, receivedAt: -1 }` for recent activity, and `{ tenantId, companyId, createdAt: -1 }` for score history.

### 4. Idempotency and queue design

Use a stable event ID and unique database constraint. Store the event as pending and publish it through a durable queue or outbox dispatcher. Workers can receive a job more than once, so processing must be idempotent.

### 5. Scoring concurrency

Calculate the event's score contribution on the backend. Use a unique processed-event record or transaction/state machine so one event contributes once. Use atomic updates or per-company serialization where needed. Record the rule version and score explanation.

### 6. Notification persistence and Socket.IO delivery

If the score crosses a high-intent threshold, create a notification record in MongoDB first. Then emit a Socket.IO event to authorized user/tenant rooms. The client can retrieve missed notifications through REST after reconnecting.

### 7. Tenant authorization tests

Create two tenants and verify that a user from one tenant cannot read, modify, aggregate, export, or subscribe to the other's companies, events, scores, or notifications. Test public ingestion with a forged tenant ID and confirm that it is ignored or rejected.

### 8. Metrics and alerts

Track accepted events, rejected events, acknowledgment latency, queue depth, oldest pending event age, worker throughput, processing lag, retries, dead letters, database errors, and notification delivery failures.

### 9. Scaling from one instance to multiple instances

Run multiple stateless API instances behind a load balancer, use shared durable storage and a queue, scale workers independently, and use a shared Socket.IO adapter such as Redis for cross-instance room fan-out. Ensure deployment and reconnect behavior are safe.

### 10. Failure, retry, replay, and outage scenarios

Explain what happens if MongoDB is unavailable, the queue is unavailable, a worker crashes after updating a score, a client retries an event, Redis fails, or a user disconnects. The design should preserve durable events, prevent duplicate business effects, expose processing delays, and support controlled replay.

---

# Quick revision sheet

| Topic | Interview point to remember |
|---|---|
| MERN | MongoDB stores data; Express/Node provide backend APIs; React provides UI. |
| Authentication | Verifies identity. |
| Authorization | Checks role, tenant, and resource permissions. |
| JWT | Signed token with claims and expiry; plan for revocation and role changes. |
| bcrypt | Password hashing; never store plaintext passwords. |
| Tenant isolation | Derive tenant context on the server and scope every query. |
| REST | Best for CRUD and request/response workflows. |
| Socket.IO | Fast real-time signal; not the durable source of truth. |
| Event ingestion | Validate, resolve site, derive tenant, deduplicate, persist, acknowledge. |
| Idempotency | Repeated delivery must not repeat the business effect. |
| Queue | Moves slow/retryable work out of the request path. |
| Outbox | Recovers work persisted but not successfully published to a queue. |
| Raw events | Immutable source data for audit and replay. |
| Current score | Fast, derived state for application queries. |
| Score history | Explains how and why a score changed. |
| MongoDB indexes | Improve reads but increase write and storage cost. |
| Cursor pagination | More stable for large, changing event feeds. |
| Backpressure | Bound work and slow/reject producers before the system is overwhelmed. |
| Observability | Measure queue age and processing lag, not only API latency. |
| Microservices | Extract only when independent scaling or ownership justifies the added complexity. |

## Important project-specific clarification

The MarketPulse project brief requires the MERN application, role-based users, companies, contacts, leads, website activity tracking, backend intent scoring, campaigns, analytics, tasks, and notifications. It describes Socket.IO as the real-time notification approach and lists AI features as optional extensions.

This interview guide additionally discusses multi-tenancy, durable queues, outbox patterns, worker recovery, score versioning, Redis adapters, and production incident response. Treat these as architecture design considerations unless they are explicitly implemented in your project. In an interview, be clear about what your current version does and what you would add for a production-scale SaaS platform.
