const { createClientState, applyRealtimeEvent } = require("./clientState");

function printResult(label, result) {
  console.log(`${label}: applied=${result.applied} reason=${result.reason} lastSeq=${result.state.lastSeq}`);
}

let state = createClientState();

const validEvent = {
  eventId: "101-7",
  seq: 7,
  eventName: "recommendations.reranked",
  emittedAt: new Date().toISOString(),
  payload: {
    reason: "watchlist-change",
    ranked: [
      { movieId: "m2", title: "Inception", score: 93 },
      { movieId: "m1", title: "Arrival", score: 90 }
    ]
  }
};

let outcome = applyRealtimeEvent(state, validEvent);
state = outcome.state;
printResult("step-1 new event", outcome);

outcome = applyRealtimeEvent(state, validEvent);
state = outcome.state;
printResult("step-2 duplicate replay", outcome);

const staleEvent = {
  eventId: "101-6",
  seq: 6,
  eventName: "recommendations.reranked",
  emittedAt: new Date().toISOString(),
  payload: {
    reason: "late-arrival",
    ranked: [{ movieId: "m5", title: "Soul", score: 70 }]
  }
};

outcome = applyRealtimeEvent(state, staleEvent);
state = outcome.state;
printResult("step-3 stale event", outcome);

console.log("final recommendations:", state.recommendations.map((item) => item.title).join(", "));
