# MarketPulse Architecture Interview Guide

This guide uses [architecture.md](./architecture.md) to assess candidates from fundamental MERN concepts through distributed systems, security, data modeling, and operational incident response.

For each question, the interviewer should listen for:

- an explicit requirement or trade-off;
- tenant, security, and failure considerations;
- a diagram or data-flow explanation;
- the ability to choose and justify a simpler first version;
- concrete tests and observability;
- awareness of operational and scaling limits.

## Basic

### Product and architecture

1. What problem does MarketPulse solve, and who are its primary users?
   - Follow-up: What is the difference between a tenant and a user?
   - Strong answer: explain customer activity visibility, company resolution, intent scoring, sales workflows, and self-service administration.

2. What does MERN stand for, and what responsibility does each technology have?
   - Follow-up: Which pieces could be replaced without changing the overall architecture?
   - Strong answer: MongoDB for persistence, Express and Node.js for the API and business workflows, React for the UI, and a choice of supporting infrastructure for real-time and async processing.

3. How do the React dashboard, the website tracking script, and the REST API differ?
   - Follow-up: What data may cross each trust boundary?
   - Strong answer: distinguish interactive authenticated clients from public collection clients and explain that the public site identifier is not a credential.

4. Where is REST an appropriate communication choice, and where is Socket.IO more appropriate?
   - Follow-up: What operations are not good candidates for Socket.IO?
   - Strong answer: REST for CRUD and request/response workflows; Socket.IO for low-latency, server-to-authorized-client update signals.

5. What is the responsibility of a route, controller, service, and repository?
   - Follow-up: What should not be placed in a controller?
   - Strong answer: route mapping, HTTP translation, domain workflows, and MongoDB encapsulation respectively.

6. Walk through an HTTP request from React to MongoDB.
   - Include routing, middleware, validation, authentication, authorization, service logic, repository access, response, and error handling.

### Data and security fundamentals

7. What information might be stored in an `activityEvents` document?
   - Strong answer: tenant/site context, event type and identifier, timestamp, pseudonymous visitor reference, company reference when resolved, normalized attributes, source metadata, and processing state.
   - Follow-up: Which fields should be classified as sensitive or personally identifiable?

8. Why should tenant-owned data include `tenantId`?
   - Strong answer: tenant isolation should be enforced at the storage and query layers, not inferred only from UI state.

9. What is the purpose of a MongoDB unique index, and what unique constraints would you consider in MarketPulse?
   - Discuss per-tenant users, sites, and company scores, while recognizing that MongoDB uniqueness is normally scoped to the index and must include `tenantId`.

10. What is the difference between authentication and authorization?
    - Follow-up: A valid user can be authenticated but unauthorized to read a company. Explain how both checks work.

11. What are JWTs and bcrypt used for?
    - Strong answer: signed bearer access tokens and password hashing respectively. Explain that JWTs do not make user role or tenant membership dynamically revocable unless the application verifies current session or role state.

12. What is the difference between an access token and a refresh token?
    - Discuss lifetime, exposure, rotation, revocation, storage, and scope.

13. Why are client-side route guards not a security control?
    - Strong answer: users can bypass browser code; every API and Socket.IO operation still needs server-side authorization.

14. What makes a website tracking identifier different from an API credential?
    - Strong answer: it identifies a configured site and is publicly observable, so it must not grant tenant access or allow arbitrary tenant selection.

15. What does an `allowedOrigins` setting protect against, and what are its limits?
    - Discuss origin validation as a guard against misuse, but distinguish it from authentication and server-controlled tenant derivation.

## Intermediate

### Modular monolith and request flows

16. Why is a modular monolith reasonable for MarketPulse's initial release?
    - Compare deployment simplicity and shared data access with premature microservice operational cost.
    - Follow-up: When would the modular monolith become too tightly coupled?

17. Trace a website page view from the tracking script to MongoDB.
    - Require a complete sequence: batching, HTTPS, schema validation, trusted site lookup, normalization, persistence, acknowledgment, and async processing.

18. Why can the API acknowledge an event before scoring finishes?
    - Discuss latency and availability, while noting that acknowledgment means durable receipt, not processing success.

19. How should the ingestion endpoint derive `tenantId`?
    - Strong answer: from the server-side site configuration associated with a validated public site identifier, never from a tenant ID in the browser payload.

20. What payload validation is required before accepting an event?
    - Cover JSON/schema shape, event type allow-list, size, timestamp sanity, visitor key format, tenant/site state, origin and rate limits.

21. How should API validation errors, authorization errors, and server failures differ in HTTP responses?
    - Include status codes, stable error structures, correlation IDs, and safe messages that do not leak tenant data.

22. How would you implement tenant scoping consistently across services and repositories?
    - Discuss tenant context derived from authenticated identity or trusted site configuration, scoped repository methods, and tests that attempt cross-tenant access.

### Idempotency and async processing

23. How do you make event ingestion idempotent for retries?
    - Include a stable event or delivery identifier, a unique server index or deduplication record, atomic insert semantics, and an idempotent acknowledgment response.

24. What is the difference between at-most-once, at-least-once, and exactly-once delivery?
    - In the context of MarketPulse, explain that exactly-once network delivery is not usually guaranteed; business operations should be made retry-safe.

25. Design the relationship among raw events, current scores, and score history.
    - Explain why raw events are immutable audit data, while current scores are derived state and history captures explainable score changes.

26. What belongs in a background worker, and when should inline processing be moved to one?
    - Discuss company resolution, scoring, expensive aggregation, notification fan-out, and latency or crash-recovery signals.

27. How should repeatedly failing jobs be handled?
    - Cover bounded exponential retry, dead-letter storage, inspectable failure details, alerting, manual replay, and poison-job protection.

28. How would you recover an event that was persisted but never queued?
    - Explain an outbox or durable "pending processing" state, then compare polling, change streams, and queue transaction options.

29. What fields and indexes support a worker that finds unprocessed events by tenant?
    - Discuss indexes on `processingStatus`, `tenantId`, `occurredAt`, and bounded work queues while avoiding unbounded hot partitions.

### MongoDB and authorization

30. Which MongoDB indexes would you introduce for recent tenant events and company score history?
    - Cover ESR-style query planning, tenant-first scoping, timestamp sorting, and compound unique constraints.

31. What trade-offs accompany adding indexes to `activityEvents`?
    - Discuss read speed, write amplification, storage, cache pressure, build cost, cardinality, and query requirements.

32. How do you authorize a Sales Representative to see assigned companies but not other companies?
    - Include server-side role and resource checks in queries and mutations, plus assigned-company filters and tests.

33. How would you prevent a customer from submitting an arbitrary `tenantId`?
    - Explain that tenant context comes from an authenticated session or validated site configuration and that a client value must be ignored or rejected.

34. How would you design pagination for event lists and notification lists?
    - Compare cursor-based and offset pagination; discuss stable ordering, tenant filters, and index alignment.

35. How can MongoDB aggregation pipelines be made efficient?
    - Cover early selective `$match`, bounded time ranges, useful sort indexes, projected fields, pipeline-stage order, and `allowDiskUse` only after understanding the trade-offs.

### Real-time behavior

36. How should Socket.IO authenticate a connection?
    - Discuss access token validation, tenant membership, role state, room membership, expiry handling, and avoiding arbitrary client-supplied rooms.

37. Why should a notification be persisted before emitting it over Socket.IO?
    - Explain that sockets are notifications or signals, not a durable source of truth.

38. What should happen when a client disconnects and reconnects?
    - Cover reconnection, resynchronization from a cursor or timestamp, missed persistent notifications, stale UI state, and deduplicated rendering.

39. How do you keep the UI and real-time updates consistent after reconnect?
    - Explain REST reconciliation and server sequence identifiers or timestamps.

40. What does horizontal scaling require for Socket.IO?
    - Cover sticky sessions or transport behavior, Redis or another shared adapter, room fan-out, and graceful drain.

## Advanced

### Concurrency and correctness

41. Design a scoring update that remains correct when multiple workers process events for the same company.
    - Include per-event deduplication, atomic increment or versioned state updates, bounded retries, and immutable history.

42. How would you prevent double-counting intent while recovering from worker crashes?
    - Explain a transaction or state machine covering event status, score update, and history when supported, or an atomic compare-and-set pattern with durable reconciliation.

43. How would you avoid lost updates when two score updates arrive concurrently?
    - Compare MongoDB atomic `$inc`, optimistic concurrency with a version field, and serializing updates by company key.

44. How would you roll out new scoring rules without making historical totals ambiguous?
    - Cover rule versions, score components, explanation fields, dry runs, shadow processing, controlled recomputation, and score auditability.

45. How do you recalculate historical scores safely?
    - Require immutable raw events, rule-version records, replay tooling, idempotent aggregate rebuilds, and an audit trail for publication.

46. How would you process events that arrive out of timestamp order?
    - Explain event-time versus processing-time semantics, replay windows, monotonic score adjustments, and whether late events invalidate derived analytics.

### Scale and isolation

47. How would the architecture change as ingestion grows from thousands to millions of events per day?
    - Discuss event batching, queue partitioning, async workers, indexes, object-size limits, capacity tests, retention, partitioning, and measured infrastructure upgrades.

48. How would you partition, archive, or expire activity data?
    - Cover retention classes, tenant-specific policies, hashed or time-based partition choices, archive format, restore capability, TTL where appropriate, and legal/compliance requirements.

49. How would you isolate a very large tenant from smaller tenants' dashboard performance?
    - Discuss tenant-aware rate limits, query caps, read replicas or dedicated capacity if justified, pre-aggregation, and worker priority controls.

50. Which analytics should be precomputed, cached, or queried directly from raw events?
    - Define data volume, freshness, concurrency, latency, staleness tolerance, cache invalidation, cost, and tenant isolation.

51. How would you design queue backpressure?
    - Cover queue depth, worker capacity, producer throttling or admission control, bounded retries, dead letters, priority, and preserving durable accepted events.

52. How would you protect the API from a rapidly growing worker backlog?
    - Distinguish API admission from processing guarantees; add bounded in-memory queues, durable storage, limits, 429 responses, and backlog alerts.

53. How would you scale MongoDB if a single dashboard aggregation becomes a hotspot?
    - Start with query plans and indexes, then evaluate pre-aggregation, caching, read replicas, larger capacity, workload isolation, and sharding only with a proven shard key.

54. How would you choose a MongoDB shard key for event data?
    - Discuss tenant isolation, write distribution, query routing, compound keys, resharding cost, and avoiding hotspotting by timestamp or tenant.

### Distributed real-time systems

55. How would you avoid duplicate or out-of-order real-time notifications across API instances?
    - Use event IDs or sequence numbers, persisted notification IDs, Redis fan-out, tenant/user rooms, and client-side deduplication.

56. What consistency guarantee should Socket.IO updates provide?
    - Explain best-effort delivery, REST as the authoritative state, and replayable persistent notifications.

57. How would you revoke access for an active Socket.IO connection?
    - Track session state, enforce short-lived tokens or session checks, revalidate on sensitive actions, and disconnect membership- or tenant-invalid connections.

58. How would Redis failover affect queues and Socket.IO?
    - Discuss degraded mode, queue durability, reconnect behavior, stale room routing, persistence, and high availability.

### Security

59. How would you rotate JWT signing keys safely?
    - Cover key identifiers, overlapping verification keys, short access-token lifetimes, refresh-token rotation, and immediate revocation for a compromise.

60. How would cookie-based authentication mitigate CSRF and XSS?
    - Discuss secure, HttpOnly, and appropriate SameSite cookies; CSRF tokens or origin validation; CSP; input sanitization; and avoiding browser token storage.

61. How would you design a permission model with customer-specific roles and resource-level permissions?
    - Compare role templates, explicit grants, policy evaluation, allow/deny precedence, group or assignment attributes, and audited changes.

62. How would you prove that no API endpoint can access another tenant's data?
    - Describe a tenant-scoped repository policy, reusable authorization helpers, static checks, integration tests for every resource type, and negative cross-tenant tests.

63. What threats should the tracking endpoint defend against?
    - Cover spoofed payloads, abuse, replay, oversized requests, origin misuse, secret exposure, data minimization, and denial of service.

64. How would you handle secrets and signing keys in development and production?
    - Discuss secret managers, environment isolation, least privilege, rotation, CI/CD protection, and startup validation.

65. What should be logged for security investigations, and what should never be logged?
    - Include actor, tenant, resource, action, correlation ID, and outcome; exclude passwords, access tokens, refresh tokens, and unnecessary personal data.

### Observability and operations

66. Which metrics reveal that scoring is falling behind even while API latency appears healthy?
    - Queue depth and age, oldest pending event age, worker throughput, retry and dead-letter counts, lag from event time to processing time, and database saturation.

67. How would you investigate a slow MongoDB aggregation?
    - Capture query shape and tenant scope, inspect explain plans and execution metrics, check indexes, cardinality, time ranges, contention, and replica lag, then load-test a fix.

68. What alerts would you configure for the ingestion and scoring path?
    - Cover availability, 5xx and 4xx error rates, ingest acknowledgment latency, processing delay, queue growth, job failures, MongoDB errors, replication lag, and disk pressure.

69. How would you trace one event end to end?
    - Use an event ID and correlation ID consistently in ingestion logs, queue messages, worker operations, score history, and notifications.

70. What criteria justify extracting the scoring engine or analytics module into a separate service?
    - Require independent scaling or availability, clear ownership, stable interfaces, enough data-flow volume or isolation value, and evidence that the operational cost is justified.

## Architecture Scenarios

### 71. A company intent score increased twice after one page view

Trace the event ID through ingestion, deduplication, queue delivery, worker processing, and score history. Check for missing unique constraints, retry behavior, concurrent score updates, duplicate queue consumers, and rule execution for each event. Contain the issue by pausing the affected worker or rule if necessary, then replay a corrected idempotent operation and reconcile score history.

### 72. Event ingestion remains available but dashboard scores are several minutes behind

Inspect queue depth and age, worker throughput, database saturation, retry and dead-letter counts, replica lag, recent deployments, and downstream calls. Recover by scale-out with bounded concurrency, drain backlog carefully, correct or isolate poison jobs, and avoid simply acknowledging more work than workers can durable-store.

### 73. A tenant can see a company from another tenant

Immediate actions:

- revoke or isolate the affected session/API instance;
- block affected endpoints or tenant access if needed;
- preserve logs and audit state;
- notify responsible security owners.

Investigation and prevention:

- trace the exact query and authorization path;
- search for missing `tenantId` filters and unvalidated joins;
- review cache and Socket.IO room keys;
- add negative cross-tenant tests across REST, repositories, aggregation, and Socket.IO.

### 74. An index speeds up dashboard reads but slows event writes

Measure index maintenance cost, write p99/p99.9 latency, storage, cache use, and actual read benefit. Compare removing, revising, partializing, or building the index separately. Keep the index only if production read value justifies write and storage cost.

### 75. A user's Socket.IO connection remains open after its access token expires

Define expected behavior based on session policy: disconnect on expiry or require a refresh and reauthorization. For sensitive operations, validate current session and permissions in REST and socket handlers. Do not trust a stale JWT claim after logout or tenant removal.

### 76. Product requirements change the scoring rules

Version and shadow-test the rules, publish a clear effective date, explain the new score components, and run controlled recomputation. Preserve raw events and previous rule versions so old history remains auditable and current totals can be rolled back.

### 77. The queue is unavailable while the API continues accepting events

Do not lose events: durably persist accepted events or use an outbox in MongoDB, indicate degraded processing status, apply bounded ingestion limits, and alert on queue and backlog health. When the queue recovers, replay only pending records and preserve deduplication.

### 78. A large tenant's analytics queries affect smaller tenants

Consider tenant-aware query budgets, pagination and range limits, read replicas, dedicated analytics capacity, pre-aggregation, cache partitioning, and workload isolation. Use a proven escalation path before adding dedicated infrastructure.

### 79. MongoDB storage approaches capacity limits

Review retention and archive policies, diagnose index and data growth, move cold raw events to cheaper storage if appropriate, and test restore procedures. Avoid deleting history until tenant, legal, and product requirements are confirmed.

### 80. A worker deployment starts reprocessing old events

Check deployment versioning, queue visibility settings, cursor or checkpoint restoration, event status transitions, and deduplication keys. Reprocessing should be monotonic and side-effect-safe so it cannot inflate scores or recreate notifications.

## Candidate Exercise

Ask the candidate to sketch a design for a complete page-view flow in 45-60 minutes.

They should cover:

1. tracking script payload and security;
2. ingestion endpoint and validation;
3. MongoDB collections and indexes;
4. idempotency and queue design;
5. scoring concurrency;
6. notification persistence and Socket.IO delivery;
7. tenant authorization tests;
8. metrics and alerts;
9. scaling from one instance to multiple API and worker instances;
10. failure, retry, replay, and outage scenarios.
