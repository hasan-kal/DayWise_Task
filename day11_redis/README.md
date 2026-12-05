# Day 11 - Redis Caching

Context: Document approval workflow with version history and approval permissions.

## Read-heavy endpoint selected

`GET /documents`

Reason: In a typical approval dashboard, this endpoint is called repeatedly by reviewers and managers to list all documents and their status. Writes (create/approve) are less frequent than reads.

## Cache design

- Cache key: `documents:list:v1`
- Cached payload: full response data array from `SELECT * FROM documents ORDER BY id`
- TTL: `60` seconds (configurable via `CACHE_TTL_SECONDS`)

## Invalidation strategy

- On `POST /documents`: delete `documents:list:v1` after successful DB write.
- On `POST /documents/:id/approve`: delete `documents:list:v1` after successful approval update and approval insert.
- Defensive fallback: TTL auto-expires stale cache if explicit invalidation fails.

## Cache-miss behavior

1. Check Redis for `documents:list:v1`.
2. If miss (or Redis unavailable), query PostgreSQL.
3. If Redis is available, set cache with `SETEX` using configured TTL.
4. Return response with source marker:
   - `cache` for hit
   - `database-miss` for miss
   - `database-no-redis` when Redis is degraded/unavailable

## Assumptions

- `GET /documents` has significantly higher request volume than write endpoints.
- Slight staleness (<= 60s) is acceptable in list views.
- Strong consistency remains in PostgreSQL; Redis is an optimization layer only.

## Failure case

Failure case: Redis service is down or not reachable.

Expected behavior:

- API still serves `GET /documents` from PostgreSQL.
- Health endpoint shows Redis status as `degraded`.
- No write failure is caused by cache layer because cache delete errors are swallowed and logged.

## How I tested

1. Start services:
   - `cp .env.example .env`
   - `docker compose up --build`
2. Seed documents with repeated writes:
   - `curl -X POST http://localhost:3000/documents -H "Content-Type: application/json" -d '{"title":"Doc A","content":"v1","created_by":"alice"}'`
   - `curl -X POST http://localhost:3000/documents -H "Content-Type: application/json" -d '{"title":"Doc B","content":"v1","created_by":"bob"}'`
3. Measure before/after by calling same endpoint repeatedly:
   - First call is expected DB miss:
     - `curl -s http://localhost:3000/documents | jq '{source, durationMs, count:(.data|length)}'`
   - Follow-up calls within TTL are expected cache hits:
     - `for i in {1..5}; do curl -s http://localhost:3000/documents | jq '{source, durationMs}'; done`
4. Invalidation check:
   - Approve one document:
     - `curl -X POST http://localhost:3000/documents/1/approve -H "Content-Type: application/json" -d '{"approver":"manager1","role":"approver"}'`
   - Next `GET /documents` should show `database-miss` once, then `cache` on subsequent calls.
5. Redis failure behavior check:
   - Stop Redis container: `docker stop approval_cache_redis`
   - `GET /documents` should return `database-no-redis` and still return data.

## Estimated before/after impact

For identical payload size and warm process:

- Before cache (DB every call): each list request incurs SQL query + DB network roundtrip.
- After cache (hot key): Redis in-memory read avoids SQL query.

Typical expectation for local/containerized setup:

- DB path: often around 5-20 ms
- Cache path: often around 1-5 ms
- Estimated reduction: ~60-80% median latency for repeated reads on `GET /documents`

## Notes

- Current implementation caches one read-heavy endpoint as requested.
- For larger data sets, add pagination-aware cache keys, for example:
  - `documents:list:v1:page:<n>:limit:<m>`
