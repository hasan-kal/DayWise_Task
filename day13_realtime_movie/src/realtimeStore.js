function createRealtimeStore(maxEventsPerUser = 100) {
  const logs = new Map();
  const seqByUser = new Map();

  function nextSeq(userId) {
    const current = seqByUser.get(userId) || 0;
    const next = current + 1;
    seqByUser.set(userId, next);
    return next;
  }

  function appendEvent(userId, eventName, payload) {
    const seq = nextSeq(userId);
    const event = {
      eventId: `${userId}-${seq}`,
      seq,
      eventName,
      emittedAt: new Date().toISOString(),
      payload
    };

    const log = logs.get(userId) || [];
    log.push(event);
    while (log.length > maxEventsPerUser) {
      log.shift();
    }
    logs.set(userId, log);

    return event;
  }

  function replayLastEvent(userId) {
    const log = logs.get(userId) || [];
    return log.length ? log[log.length - 1] : null;
  }

  function getMissedEvents(userId, lastSeq) {
    const parsed = Number(lastSeq || 0);
    const log = logs.get(userId) || [];
    return log.filter((event) => event.seq > parsed);
  }

  return {
    appendEvent,
    getMissedEvents,
    replayLastEvent
  };
}

module.exports = {
  createRealtimeStore
};
