const { createRealtimeStore } = require("../src/realtimeStore");
const { createClientState, applyRealtimeEvent } = require("../src/clientState");

describe("day13 realtime behavior", () => {
  test("replays only missed events on reconnect", () => {
    const store = createRealtimeStore(10);
    store.appendEvent(101, "watchlist.updated", { watchlist: [] });
    store.appendEvent(101, "recommendations.reranked", { ranked: [] });
    store.appendEvent(101, "recommendations.reranked", { ranked: [{ movieId: "m2" }] });

    const missed = store.getMissedEvents(101, 1);
    expect(missed).toHaveLength(2);
    expect(missed[0].seq).toBe(2);
    expect(missed[1].seq).toBe(3);
  });

  test("ignores duplicate and stale events on client", () => {
    let state = createClientState();

    const first = {
      eventId: "101-3",
      seq: 3,
      eventName: "recommendations.reranked",
      emittedAt: new Date().toISOString(),
      payload: { ranked: [{ movieId: "m2", title: "Inception", score: 90 }] }
    };

    let result = applyRealtimeEvent(state, first);
    state = result.state;
    expect(result.applied).toBe(true);
    expect(state.lastSeq).toBe(3);

    result = applyRealtimeEvent(state, first);
    state = result.state;
    expect(result.applied).toBe(false);
    expect(result.reason).toBe("duplicate-event-id");
    expect(state.lastSeq).toBe(3);

    const stale = {
      eventId: "101-2",
      seq: 2,
      eventName: "recommendations.reranked",
      emittedAt: new Date().toISOString(),
      payload: { ranked: [{ movieId: "m1", title: "Arrival", score: 88 }] }
    };

    result = applyRealtimeEvent(state, stale);
    state = result.state;
    expect(result.applied).toBe(false);
    expect(result.reason).toBe("stale-sequence");
    expect(state.recommendations[0].movieId).toBe("m2");
  });
});
