const { computeBackoffMs } = require("./queue");

function createAlertEvaluator({ idempotencyStore, alertLog }) {
  return async function process(job) {
    const key = job.payload.idempotencyKey;
    if (idempotencyStore.has(key)) {
      return { status: "duplicate", message: "already-processed" };
    }

    const metrics = job.payload.metrics;
    const thresholds = job.payload.thresholds;

    const isFailureInjection = metrics.forceFail === true;
    if (isFailureInjection) {
      throw new Error("Synthetic processing failure");
    }

    const triggered = [];
    if (metrics.latencyP95Ms > thresholds.latencyP95Ms) {
      triggered.push({ metric: "latencyP95Ms", observed: metrics.latencyP95Ms, threshold: thresholds.latencyP95Ms });
    }
    if (metrics.errorRatePct > thresholds.errorRatePct) {
      triggered.push({ metric: "errorRatePct", observed: metrics.errorRatePct, threshold: thresholds.errorRatePct });
    }

    const result = {
      checkId: job.payload.checkId,
      service: job.payload.service,
      triggered,
      severity: triggered.length >= 2 ? "critical" : triggered.length === 1 ? "warning" : "ok",
      evaluatedAt: new Date().toISOString()
    };

    idempotencyStore.add(key);
    alertLog.push(result);

    return { status: "processed", result };
  };
}

async function runSingleAttempt({ queue, jobStore, processFn }) {
  const job = queue.dequeue();
  if (!job) {
    return { processed: false };
  }

  const record = jobStore.get(job.jobId);
  if (!record) {
    queue.ack(job.jobId);
    return { processed: false, reason: "missing-record" };
  }

  record.state = "processing";
  record.updatedAt = new Date().toISOString();

  try {
    const outcome = await processFn(job);
    if (outcome.status === "duplicate") {
      record.state = "completed";
      record.message = "Skipped duplicate idempotencyKey";
    } else {
      record.state = "completed";
      record.result = outcome.result;
      record.message = "Alert evaluation complete";
    }
    record.updatedAt = new Date().toISOString();
    queue.ack(job.jobId);
    return { processed: true, success: true, jobId: job.jobId };
  } catch (err) {
    record.attempt += 1;
    record.lastError = err.message;
    record.updatedAt = new Date().toISOString();

    if (record.attempt > record.maxRetries) {
      record.state = "dead-lettered";
      record.message = "Job moved to dead-letter queue";
      queue.moveToDeadLetter(job, err.message);
      return { processed: true, success: false, deadLettered: true, jobId: job.jobId };
    }

    record.state = "queued";
    const backoffMs = computeBackoffMs(record.attempt);
    record.nextAttemptAt = new Date(Date.now() + backoffMs).toISOString();
    queue.requeue(job);
    return { processed: true, success: false, deadLettered: false, backoffMs, jobId: job.jobId };
  }
}

module.exports = {
  createAlertEvaluator,
  runSingleAttempt
};
