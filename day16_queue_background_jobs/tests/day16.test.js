const assert = require("assert");
const { app, queue, jobStore, idempotencyStore, alertLog } = require("../src/server");

function listen(serverApp) {
  return new Promise((resolve) => {
    const server = serverApp.listen(0, () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

async function callJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function run() {
  queue.pending.length = 0;
  queue.deadLetter.length = 0;
  queue.inFlight.clear();
  jobStore.clear();
  idempotencyStore.clear();
  alertLog.length = 0;

  const { server, port } = await listen(app);
  const base = `http://127.0.0.1:${port}`;

  try {
    const enqueueRes = await callJson(`${base}/api/monitoring/evaluations`, {
      method: "POST",
      body: JSON.stringify({
        checkId: "chk-latency-1",
        service: "route-search",
        metrics: { latencyP95Ms: 480, errorRatePct: 0.7 },
        thresholds: { latencyP95Ms: 300, errorRatePct: 1.0 },
        idempotencyKey: "same-key"
      })
    });

    assert.strictEqual(enqueueRes.status, 202);
    const jobId = enqueueRes.body.jobId;

    const workerOne = await callJson(`${base}/api/worker/run-once`, { method: "POST", body: "{}" });
    assert.strictEqual(workerOne.status, 200);
    assert.strictEqual(workerOne.body.success, true);

    const firstJobStatus = await callJson(`${base}/api/jobs/${jobId}`);
    assert.strictEqual(firstJobStatus.body.state, "completed");
    assert.strictEqual(alertLog.length, 1);

    const duplicateEnqueue = await callJson(`${base}/api/monitoring/evaluations`, {
      method: "POST",
      body: JSON.stringify({
        checkId: "chk-latency-1",
        service: "route-search",
        metrics: { latencyP95Ms: 520, errorRatePct: 0.8 },
        thresholds: { latencyP95Ms: 300, errorRatePct: 1.0 },
        idempotencyKey: "same-key"
      })
    });

    const duplicateJobId = duplicateEnqueue.body.jobId;
    await callJson(`${base}/api/worker/run-once`, { method: "POST", body: "{}" });
    const duplicateJob = await callJson(`${base}/api/jobs/${duplicateJobId}`);
    assert.strictEqual(duplicateJob.body.state, "completed");
    assert.match(duplicateJob.body.message, /duplicate/i);
    assert.strictEqual(alertLog.length, 1);

    const failingEnqueue = await callJson(`${base}/api/monitoring/evaluations`, {
      method: "POST",
      body: JSON.stringify({
        checkId: "chk-errors-9",
        service: "notice-feed",
        metrics: { latencyP95Ms: 90, errorRatePct: 9.2, forceFail: true },
        thresholds: { latencyP95Ms: 200, errorRatePct: 2.0 },
        idempotencyKey: "fail-key",
        maxRetries: 2
      })
    });

    const failJobId = failingEnqueue.body.jobId;

    const r1 = await callJson(`${base}/api/worker/run-once`, { method: "POST", body: "{}" });
    const r2 = await callJson(`${base}/api/worker/run-once`, { method: "POST", body: "{}" });
    const r3 = await callJson(`${base}/api/worker/run-once`, { method: "POST", body: "{}" });

    assert.strictEqual(r1.body.deadLettered, false);
    assert.strictEqual(r2.body.deadLettered, false);
    assert.strictEqual(r3.body.deadLettered, true);

    const failedStatus = await callJson(`${base}/api/jobs/${failJobId}`);
    assert.strictEqual(failedStatus.body.state, "dead-lettered");

    const dlq = await callJson(`${base}/api/dead-letters`);
    assert.strictEqual(dlq.body.count, 1);

    console.log("PASS: async alert evaluation job queued and processed");
    console.log("PASS: idempotency prevents duplicate alert creation");
    console.log("PASS: retries with backoff then dead-letter after max retries");
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
