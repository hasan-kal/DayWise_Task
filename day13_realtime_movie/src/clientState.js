function createClientState() {
  return {
    lastSeq: 0,
    seenEventIds: new Set(),
    watchlist: [],
    recommendations: []
  };
}

function applyRealtimeEvent(state, event) {
  if (!event || typeof event !== "object") {
    return { state, applied: false, reason: "invalid-event" };
  }

  if (state.seenEventIds.has(event.eventId)) {
    return { state, applied: false, reason: "duplicate-event-id" };
  }

  if (typeof event.seq !== "number" || event.seq <= state.lastSeq) {
    return { state, applied: false, reason: "stale-sequence" };
  }

  const next = {
    ...state,
    lastSeq: event.seq,
    seenEventIds: new Set(state.seenEventIds)
  };
  next.seenEventIds.add(event.eventId);

  if (event.eventName === "watchlist.updated") {
    next.watchlist = event.payload.watchlist || [];
  }

  if (event.eventName === "recommendations.reranked") {
    next.recommendations = event.payload.ranked || [];
  }

  return { state: next, applied: true, reason: "applied" };
}

module.exports = {
  createClientState,
  applyRealtimeEvent
};
