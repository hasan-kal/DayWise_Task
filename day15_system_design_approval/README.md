# Day 15 - System Design Fundamentals

Context: document approval workflow with version history and approval permissions.

## Problem Scope
The system manages versioned documents (for example disruption policies or operational runbooks) that require role-based approvals before they become effective.

## Component-Level Architecture
```mermaid
flowchart LR
  C[Client Apps: Ops Portal / Reviewer UI] --> A[Approval API Service]
  A --> R[(Redis Cache)]
  A --> P[(PostgreSQL)]
  A --> O[(Outbox Table in PostgreSQL)]
  O --> Q[Message Queue]
  Q --> W[Notification Worker]
  W --> N[Email/SMS/Push Provider]

  A --> L[Audit Logger]
  W --> L
```

## API, DB, Cache, Queue (and why)

### API
- `POST /documents`
  - creates a document with version `v1` and approver policy
- `POST /documents/:docId/versions`
  - creates new version `vN`, status `PENDING`
- `POST /documents/:docId/versions/:version/approve`
  - checks approver permission and records approval
- `GET /documents/:docId/versions/:version`
  - returns content, status, approvers, approvals
- `GET /documents/:docId/history`
  - returns version timeline

Reasoning:
- clean separation between write path (approval action) and read path (version/history retrieval)
- explicit version endpoint avoids ambiguous latest-version writes

### DB (PostgreSQL)
Core tables:
- `documents` (doc metadata)
- `document_versions` (immutable content by version)
- `approvals` (who approved which version)
- `approval_policies` (required approvers or roles)
- `outbox_events` (reliable event publication)

Reasoning:
- relational integrity is important for permission checks, version consistency, and auditability

### Cache (Redis)
Cache hot reads for:
- version detail (`doc:{id}:v:{n}`)
- latest version pointer (`doc:{id}:latest`)

Reasoning:
- read-heavy workflows (reviewers repeatedly opening same document) benefit from reduced DB pressure
- cache invalidation occurs on version create/approve

### Queue (Message queue)
Carries events:
- `DocumentApproved`
- `VersionCreated`

Reasoning:
- decouples approval transaction from notification fan-out and downstream analytics
- improves API latency and failure isolation

## Bottleneck
Primary bottleneck: approval write path at the DB layer, specifically contention around `document_versions` and `approvals` inserts during bursts (for example many documents requiring sign-off at shift handover).

Mitigation:
- narrow transaction scope
- proper indexes: `(doc_id, version)`, `(doc_id, version, approver_id)`
- offload non-critical side effects to queue/worker

## Failure Boundary
Failure boundary chosen: queue outage during approval.

Expected behavior:
1. API still commits approval in DB.
2. API writes event to outbox table in same transaction boundary.
3. Event publish may fail immediately, but workflow state remains correct.
4. Outbox relay retries later and eventually publishes.
5. Worker processes idempotently.

Why this boundary matters:
- approval correctness is business-critical
- notifications are important but can be delayed

## One Scaling Option
Scale option: split read and write responsibilities with CQRS-lite.
- Keep approval writes on primary DB.
- Add read replicas and cache-aside for history/version read APIs.
- Keep queue + worker independent with horizontal consumer scaling.

Justification:
- document workflows are often read-heavy (audit/review) with lower write volume
- reduces contention and improves tail latency without redesigning business model

## Assumptions
1. Documents are under 5 MB text/binary metadata reference (actual large files handled separately).
2. Approval policy is deterministic per version at creation time.
3. Approver identity is authenticated upstream (token/session service not shown here).
4. Event processing is at-least-once, so consumers must be idempotent.
5. 99.9% availability target accepts delayed notifications during queue incidents.

## One Failure Case (Applied)
Case: approver submits approval while queue is unavailable.

Observed behavior in simulation:
- API returns accepted (`202`) with `queuePublished=false`.
- Approval state is `APPROVED` in DB.
- Outbox contains one pending event.
- After queue recovery, relay dispatches pending event.
- Worker sends exactly one notification.

## How I Tested the Result
I implemented a runnable simulation for this architecture:
- model: [src/simulation.js](src/simulation.js)
- test: [tests/system_design_test.js](tests/system_design_test.js)

Run:
```bash
npm test
```

Actual output:
```text
PASS: queue outage boundary handled with outbox + relay recovery
PASS: cache hit observed on second read path
PASS: idempotent worker processed event exactly once
```
