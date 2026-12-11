class InMemoryDB {
  constructor() {
    this.documents = new Map();
    this.outbox = [];
    this.notifications = [];
  }

  createVersion({ docId, version, content, approverIds }) {
    const key = `${docId}:v${version}`;
    this.documents.set(key, {
      docId,
      version,
      content,
      status: "PENDING",
      approverIds: [...approverIds],
      approvedBy: [],
      updatedAt: new Date().toISOString()
    });
    return key;
  }

  getVersion(key) {
    return this.documents.get(key);
  }

  saveVersion(key, value) {
    this.documents.set(key, value);
  }

  pushOutbox(event) {
    this.outbox.push(event);
  }

  pendingOutbox() {
    return this.outbox.filter((e) => !e.dispatched);
  }

  markDispatched(eventId) {
    const event = this.outbox.find((e) => e.eventId === eventId);
    if (event) {
      event.dispatched = true;
    }
  }

  addNotification(msg) {
    this.notifications.push(msg);
  }
}

class InMemoryCache {
  constructor() {
    this.store = new Map();
  }

  get(key) {
    return this.store.get(key);
  }

  set(key, val) {
    this.store.set(key, val);
  }

  del(key) {
    this.store.delete(key);
  }
}

class InMemoryQueue {
  constructor() {
    this.available = true;
    this.messages = [];
  }

  setAvailable(available) {
    this.available = available;
  }

  publish(message) {
    if (!this.available) {
      throw new Error("QUEUE_UNAVAILABLE");
    }
    this.messages.push(message);
  }

  consumeAll(handler) {
    while (this.messages.length > 0) {
      const msg = this.messages.shift();
      handler(msg);
    }
  }
}

class ApprovalService {
  constructor({ db, cache, queue }) {
    this.db = db;
    this.cache = cache;
    this.queue = queue;
  }

  fetchVersion(docId, version) {
    const key = `${docId}:v${version}`;
    const cached = this.cache.get(key);
    if (cached) {
      return { source: "cache", data: cached };
    }
    const dbRow = this.db.getVersion(key);
    if (!dbRow) {
      return null;
    }
    this.cache.set(key, dbRow);
    return { source: "db", data: dbRow };
  }

  approve({ docId, version, approverId }) {
    const key = `${docId}:v${version}`;
    const current = this.db.getVersion(key);
    if (!current) {
      return { statusCode: 404, body: { error: "Document version not found" } };
    }

    if (!current.approverIds.includes(approverId)) {
      return { statusCode: 403, body: { error: "Approver does not have permission" } };
    }

    if (!current.approvedBy.includes(approverId)) {
      current.approvedBy.push(approverId);
    }

    if (current.approvedBy.length === current.approverIds.length) {
      current.status = "APPROVED";
    }

    current.updatedAt = new Date().toISOString();
    this.db.saveVersion(key, current);
    this.cache.del(key);

    const event = {
      eventId: `evt-${docId}-${version}-${current.approvedBy.length}`,
      kind: "DocumentApproved",
      docId,
      version,
      approvedBy: [...current.approvedBy],
      dispatched: false
    };
    this.db.pushOutbox(event);

    let queuePublished = true;
    try {
      this.queue.publish(event);
      this.db.markDispatched(event.eventId);
    } catch (_e) {
      queuePublished = false;
    }

    return {
      statusCode: 202,
      body: {
        status: current.status,
        queuePublished,
        outboxPending: this.db.pendingOutbox().length
      }
    };
  }
}

class OutboxRelay {
  constructor({ db, queue }) {
    this.db = db;
    this.queue = queue;
  }

  dispatchPending() {
    const pending = this.db.pendingOutbox();
    let sent = 0;
    for (const event of pending) {
      try {
        this.queue.publish(event);
        this.db.markDispatched(event.eventId);
        sent += 1;
      } catch (_e) {
        break;
      }
    }
    return sent;
  }
}

class NotificationWorker {
  constructor({ db }) {
    this.db = db;
    this.processedEventIds = new Set();
  }

  handle(message) {
    if (this.processedEventIds.has(message.eventId)) {
      return;
    }
    this.processedEventIds.add(message.eventId);
    this.db.addNotification(
      `notify: doc ${message.docId} v${message.version} approvedBy=${message.approvedBy.join(",")}`
    );
  }
}

function buildSystem() {
  const db = new InMemoryDB();
  const cache = new InMemoryCache();
  const queue = new InMemoryQueue();
  const service = new ApprovalService({ db, cache, queue });
  const relay = new OutboxRelay({ db, queue });
  const worker = new NotificationWorker({ db });

  return { db, cache, queue, service, relay, worker };
}

module.exports = {
  buildSystem
};
