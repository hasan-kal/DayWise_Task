# Day 13 - Realtime Feature (Movie Discovery App)

## Feature Implemented
Realtime recommendation reranking for a movie discovery app with filters/watchlist context.

When a user updates their watchlist, the server reranks recommendations and pushes events over WebSocket.

## Realtime Event Contract

### Transport
- WebSocket endpoint: `ws://localhost:3013/ws`
- Authorization: query token, example `?token=token-user-101`

### Events
1. `connection.ready`
```json
{
  "type": "connection.ready",
  "payload": {
    "userId": 101,
    "replayedEvents": 2,
    "reconnectHint": "On disconnect reconnect with ?lastSeq=<lastSeenSeq>"
  }
}
```

2. `event` with `watchlist.updated`
```json
{
  "type": "event",
  "event": {
    "eventId": "101-4",
    "seq": 4,
    "eventName": "watchlist.updated",
    "emittedAt": "2026-12-08T10:00:00.000Z",
    "payload": {
      "watchlist": [{ "id": "m2", "title": "Inception" }]
    }
  }
}
```

3. `event` with `recommendations.reranked`
```json
{
  "type": "event",
  "event": {
    "eventId": "101-5",
    "seq": 5,
    "eventName": "recommendations.reranked",
    "emittedAt": "2026-12-08T10:00:01.000Z",
    "payload": {
      "reason": "watchlist-change",
      "ranked": [
        { "movieId": "m2", "title": "Inception", "score": 93 },
        { "movieId": "m1", "title": "Arrival", "score": 90 }
      ]
    }
  }
}
```

4. Client-initiated replay request
```json
{ "type": "sync.request", "lastSeq": 12 }
```

5. Replay completion ack
```json
{
  "type": "sync.complete",
  "payload": {
    "replayedEvents": 1,
    "fromSeqExclusive": 12
  }
}
```

## Reconnect Behavior
- Client stores `lastSeq` from processed events.
- On reconnect, client passes `lastSeq` in websocket query string.
- Server replays events where `event.seq > lastSeq` from an in-memory per-user log.
- Client can also send `sync.request` with `lastSeq` if needed after connection.

## Authorization
- Token-to-user mapping is enforced server-side.
- Unauthorized websocket clients are closed with code `1008`.
- HTTP trigger routes use `x-auth-token`; user identity is derived from token (not trusted from body params).

## Stale and Duplicate Handling
- Each event has both `eventId` and monotonically increasing `seq`.
- Client state reducer ignores:
  - Duplicate events (`eventId` already seen)
  - Stale/out-of-order events (`seq <= lastSeq`)
- This protects ranking UI from replay storms or network reordering.

## Compact Implementation Note
- Core server: `src/server.js`.
- Event log + replay: `src/realtimeStore.js`.
- Client-side idempotency reducer: `src/clientState.js`.
- Demo edge-case script: `src/demo-edge-case.js`.
- Tests: `tests/realtime.test.js`.

## Edge Case Demonstration (Duplicate + Stale)
Run:
```bash
npm install
npm test
npm run demo:edge
```

Actual test output:
```text
> day13-realtime-movie@1.0.0 test
> jest --runInBand

PASS  tests/realtime.test.js
  day13 realtime behavior
    ✓ replays only missed events on reconnect (2 ms)
    ✓ ignores duplicate and stale events on client (1 ms)

Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
Snapshots:   0 total
Time:        0.158 s
Ran all test suites.
```

Actual edge-case demo output:
```text
> day13-realtime-movie@1.0.0 demo:edge
> node src/demo-edge-case.js

step-1 new event: applied=true reason=applied lastSeq=7
step-2 duplicate replay: applied=false reason=duplicate-event-id lastSeq=7
step-3 stale event: applied=false reason=stale-sequence lastSeq=7
final recommendations: Inception, Arrival
```
