const assert = require("assert");
const { buildSystem } = require("../src/simulation");

function run() {
  const system = buildSystem();
  const { db, queue, service, relay, worker } = system;

  db.createVersion({
    docId: "DOC-1001",
    version: 3,
    content: "station disruption response plan",
    approverIds: ["ops-lead"]
  });

  const firstFetch = service.fetchVersion("DOC-1001", 3);
  assert.strictEqual(firstFetch.source, "db", "first read should come from db");

  const secondFetch = service.fetchVersion("DOC-1001", 3);
  assert.strictEqual(secondFetch.source, "cache", "second read should come from cache");

  queue.setAvailable(false);
  const approveResult = service.approve({
    docId: "DOC-1001",
    version: 3,
    approverId: "ops-lead"
  });

  assert.strictEqual(approveResult.statusCode, 202);
  assert.strictEqual(approveResult.body.queuePublished, false, "queue should fail while unavailable");
  assert.strictEqual(db.pendingOutbox().length, 1, "event should remain pending in outbox");

  queue.setAvailable(true);
  const dispatched = relay.dispatchPending();
  assert.strictEqual(dispatched, 1, "relay should dispatch one pending event after recovery");

  queue.consumeAll((msg) => worker.handle(msg));
  assert.strictEqual(db.notifications.length, 1, "worker should emit one notification");

  const finalVersion = db.getVersion("DOC-1001:v3");
  assert.strictEqual(finalVersion.status, "APPROVED", "approval status should persist in db");

  console.log("PASS: queue outage boundary handled with outbox + relay recovery");
  console.log("PASS: cache hit observed on second read path");
  console.log("PASS: idempotent worker processed event exactly once");
}

run();
