class InMemoryQueue {
  constructor() {
    this.pending = [];
    this.inFlight = new Map();
    this.deadLetter = [];
  }

  enqueue(job) {
    this.pending.push(job);
  }

  dequeue() {
    const job = this.pending.shift();
    if (!job) {
      return null;
    }
    this.inFlight.set(job.jobId, job);
    return job;
  }

  ack(jobId) {
    this.inFlight.delete(jobId);
  }

  requeue(job) {
    this.inFlight.delete(job.jobId);
    this.pending.push(job);
  }

  moveToDeadLetter(job, reason) {
    this.inFlight.delete(job.jobId);
    this.deadLetter.push({
      job,
      reason,
      failedAt: new Date().toISOString()
    });
  }

  sizes() {
    return {
      pending: this.pending.length,
      inFlight: this.inFlight.size,
      deadLetter: this.deadLetter.length
    };
  }
}

function computeBackoffMs(attempt) {
  const base = 200;
  const cappedAttempt = Math.min(attempt, 6);
  return base * Math.pow(2, Math.max(0, cappedAttempt - 1));
}

module.exports = {
  InMemoryQueue,
  computeBackoffMs
};
