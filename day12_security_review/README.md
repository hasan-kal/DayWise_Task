# Day 12 - Security Review (Fitness Coaching App)

## Context
This is a fresh Day 12 security review project for a fitness coaching app that manages workout plans and progress analytics.

## Scope
Security checks in this submission cover:
- Injection
- Broken access control
- Sensitive-data exposure
- Secrets handling

## Threat Model

### 5 Assets
1. User workout plan records (exercise names, schedules, durations).
2. User progress analytics (completion rates, streak history, trend summaries).
3. User identity context (user ID used for data partitioning).
4. API secrets for external integrations (coaching provider API key).
5. Application availability and integrity (API correctness and uptime).

### 3 Key Threats and Mitigations

| Threat | How it appears in this app | Mitigation used in this project |
|---|---|---|
| Input injection payloads in route parameters | Attacker sends payloads in `:userId` such as `101 OR 1=1` to bypass logic or trigger unsafe downstream behavior. | Strict allowlist validation with `parsePositiveInt` and `400` rejection for malformed IDs. |
| Broken access control (IDOR) | Authenticated user requests another user's progress with `/api/progress/:userId`. | Enforce ownership check: `requestedUserId === req.user.id`, else `403 Forbidden`. |
| Sensitive/secret exposure | Secret values accidentally returned in config/debug endpoints or logs. | Config endpoint only returns boolean presence flag, never raw values; startup log avoids secret/body output. |

## What Was Reviewed

### 1) Injection
- Route parameter validation is now strict numeric only.
- Any malformed `userId` is rejected before business logic.
- Safe outcome demonstrated in tests.

### 2) Broken Access Control
- Endpoint `/api/progress/:userId` now prevents cross-user access.
- This fixes a common IDOR pattern in analytics APIs.

### 3) Sensitive-data Exposure
- `/api/config` intentionally avoids returning `COACHING_API_KEY`.
- Response only reveals whether the key exists (`true/false`).

### 4) Secrets Handling
- Secrets are expected from environment variables, not hardcoded.
- `.env` is ignored via `.gitignore` and `.env.example` contains placeholders only.

## Safe Fix Implemented
Issue addressed: broken access control (IDOR) on progress endpoint.

Implementation: when a user calls `/api/progress/:userId`, the API verifies the requested ID matches the authenticated `x-user-id` context.

Result:
- mismatch -> `403 Forbidden`
- match -> user's analytics returned

## Test Output Evidence
Run:
```bash
npm install
npm test
```

Actual output captured in this environment:
```text
> day12-security-review@1.0.0 test
> jest --runInBand

PASS  tests/security.test.js
	Day 12 security checks
		✓ rejects malformed id input to reduce injection-style payload abuse (11 ms)
		✓ prevents IDOR / broken access control across users (3 ms)
		✓ returns only caller-owned progress (1 ms)
		✓ does not leak secret values from config endpoint (1 ms)
		✓ helper only accepts positive integers

Test Suites: 1 passed, 1 total
Tests:       5 passed, 5 total
Snapshots:   0 total
Time:        0.255 s
Ran all test suites.
```

## Trade-off Note
The current auth model uses `x-user-id` header for simplicity and demonstration speed. This keeps the Day 12 exercise focused on authorization logic, but it is not production-grade authentication. In production, replace it with signed tokens (for example JWT or session-based auth), then keep the same ownership check as a defense-in-depth control.
