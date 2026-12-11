# Day 16 - Queue & Background Jobs

Context: API monitoring dashboard for latency, error rate, and alert thresholds.

## Async task chosen
Asynchronous alert evaluation job triggered from incoming monitoring checks.

Why async:
- The user should not wait on evaluation and downstream alert fan-out.
- Bursty check ingestion can be buffered safely by queue workers.

## Job contract

Job type: `evaluate-alert-thresholds`

Payload example:
```json
{
  "checkId": "chk-latency-1",
  "service": "route-search",
  "metrics": {
    "latencyP95Ms": 480,
    "errorRatePct": 0.7
  },
  "thresholds": {
    "latencyP95Ms": 300,
    "errorRatePct": 1.0
  },
  "idempotencyKey": "chk-latency-1:route-search"
}
```

## Retries and backoff
- `maxRetries` defaults to `3`, configurable per job.
- Exponential backoff policy per failed attempt:
  - formula: `200ms * 2^(attempt-1)`
  - attempts 1..n are capped to avoid unbounded growth.
- Failed jobs are requeued until `attempt > maxRetries`.

## Dead-letter handling
- Once attempts exceed `maxRetries`, job state is set to `dead-lettered`.
- Job is moved to DLQ (`/api/dead-letters`).
- DLQ entry stores failure reason and timestamp.

## Idempotency
- Worker uses `idempotencyKey` set membership before creating alert results.
- Duplicate jobs with the same key are marked completed as "Skipped duplicate" and do not create duplicate alert records.

## What the user sees while processing
- `POST /api/monitoring/evaluations` returns `202 Accepted` with `jobId` and `statusUrl`.
- UI can poll `GET /api/jobs/:jobId` and display states:
  - `queued` -> "Waiting in queue"
  - `processing` -> "Evaluating thresholds"
  - `completed` -> show result/severity
  - `dead-lettered` -> "Processing failed after retries; support notified"

## API summary
- `POST /api/monitoring/evaluations` enqueue alert evaluation
- `POST /api/worker/run-once` process one queued job (demo worker trigger)
- `GET /api/jobs/:jobId` inspect status and result
- `GET /api/dead-letters` inspect dead-letter jobs
- `GET /api/alerts` view generated alert outcomes

## Setup
```bash
cd day16_queue_background_jobs
npm install
npm test
npm start
```

## Design decisions
1. In-memory queue used for assignment simplicity and deterministic testing; replace with Redis, SQS, or RabbitMQ in production.
2. Idempotency is enforced at worker execution boundary, not enqueue boundary, because duplicate deliveries can happen after enqueue.
3. Dead-lettering is explicit and queryable to support operational debugging.
4. Polling job status is chosen for simplicity; could be upgraded to WebSocket updates.

## Verification evidence
Command:
```bash
npm test
```

Actual output:
```text
> day16-queue-background-jobs@1.0.0 test
> node tests/day16.test.js

PASS: async alert evaluation job queued and processed
PASS: idempotency prevents duplicate alert creation
PASS: retries with backoff then dead-letter after max retries
```
