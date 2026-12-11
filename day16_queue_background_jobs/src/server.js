const express = require("express");
const crypto = require("crypto");
const { InMemoryQueue } = require("./queue");
const { createAlertEvaluator, runSingleAttempt } = require("./processor");

const app = express();
app.use(express.json({ limit: "32kb" }));

const queue = new InMemoryQueue();
const jobStore = new Map();
const idempotencyStore = new Set();
const alertLog = [];

const processFn = createAlertEvaluator({ idempotencyStore, alertLog });

function generateJobId() {
  return crypto.randomBytes(8).toString("hex");
}

function validatePayload(payload) {
  if (!payload || typeof payload !== "object") {
    return "payload must be an object";
  }
  if (!payload.checkId || !payload.service) {
    return "checkId and service are required";
  }
  if (!payload.metrics || !payload.thresholds) {
    return "metrics and thresholds are required";
  }
  const requiredNumbers = [
    payload.metrics.latencyP95Ms,
    payload.metrics.errorRatePct,
    payload.thresholds.latencyP95Ms,
    payload.thresholds.errorRatePct
  ];
  if (requiredNumbers.some((v) => typeof v !== "number" || Number.isNaN(v))) {
    return "metric and threshold values must be numeric";
  }
  return null;
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, queue: queue.sizes() });
});

app.post("/api/monitoring/evaluations", (req, res) => {
  const err = validatePayload(req.body);
  if (err) {
    return res.status(400).json({ error: err });
  }

  const maxRetries = Number.isInteger(req.body.maxRetries) ? req.body.maxRetries : 3;
  const idempotencyKey = req.body.idempotencyKey || `${req.body.checkId}:${req.body.service}`;
  const jobId = generateJobId();
  const createdAt = new Date().toISOString();

  const job = {
    jobId,
    type: "evaluate-alert-thresholds",
    payload: {
      ...req.body,
      idempotencyKey
    }
  };

  const record = {
    jobId,
    state: "queued",
    type: job.type,
    attempt: 0,
    maxRetries,
    message: "Queued for background processing",
    createdAt,
    updatedAt: createdAt,
    nextAttemptAt: null,
    lastError: null,
    result: null,
    payloadSummary: {
      checkId: req.body.checkId,
      service: req.body.service,
      idempotencyKey
    }
  };

  jobStore.set(jobId, record);
  queue.enqueue(job);

  return res.status(202).json({
    jobId,
    statusUrl: `/api/jobs/${jobId}`,
    state: record.state,
    message: record.message
  });
});

app.post("/api/worker/run-once", async (_req, res) => {
  const result = await runSingleAttempt({ queue, jobStore, processFn });
  res.status(200).json(result);
});

app.get("/api/jobs/:jobId", (req, res) => {
  const record = jobStore.get(req.params.jobId);
  if (!record) {
    return res.status(404).json({ error: "job not found" });
  }
  return res.status(200).json(record);
});

app.get("/api/dead-letters", (_req, res) => {
  res.status(200).json({ count: queue.deadLetter.length, items: queue.deadLetter });
});

app.get("/api/alerts", (_req, res) => {
  res.status(200).json({ count: alertLog.length, items: alertLog });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3016);
  app.listen(port, () => {
    console.log(`day16 queue server listening on ${port}`);
  });
}

module.exports = {
  app,
  queue,
  jobStore,
  idempotencyStore,
  alertLog
};
