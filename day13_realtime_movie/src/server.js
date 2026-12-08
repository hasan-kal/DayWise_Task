const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const { createRealtimeStore } = require("./realtimeStore");

const app = express();
app.use(express.json({ limit: "32kb" }));

const TOKENS = {
  "token-user-101": 101,
  "token-user-202": 202
};

const movieCatalog = [
  { id: "m1", title: "Arrival", genres: ["sci-fi", "drama"], baseScore: 82 },
  { id: "m2", title: "Inception", genres: ["sci-fi", "thriller"], baseScore: 89 },
  { id: "m3", title: "The Grand Budapest Hotel", genres: ["comedy", "drama"], baseScore: 76 },
  { id: "m4", title: "The Dark Knight", genres: ["action", "thriller"], baseScore: 88 },
  { id: "m5", title: "Soul", genres: ["animation", "drama"], baseScore: 80 }
];

const users = {
  101: { watchlist: [] },
  202: { watchlist: [] }
};

const realtimeStore = createRealtimeStore(100);
const socketsByUser = new Map();

function getUserIdFromToken(token) {
  return TOKENS[token] || null;
}

function scoreMovieForUser(movie, user) {
  const watchlistGenreBoost = user.watchlist.length
    ? user.watchlist.reduce((boost, item) => {
        return item.genres.some((genre) => movie.genres.includes(genre)) ? boost + 4 : boost;
      }, 0)
    : 0;

  return movie.baseScore + watchlistGenreBoost;
}

function getRankedRecommendations(userId) {
  const user = users[userId] || { watchlist: [] };
  return movieCatalog
    .map((movie) => ({
      movieId: movie.id,
      title: movie.title,
      score: scoreMovieForUser(movie, user)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function sendJson(ws, data) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcastToUser(userId, event) {
  const sockets = socketsByUser.get(userId) || new Set();
  for (const ws of sockets) {
    sendJson(ws, { type: "event", event });
  }
}

function emitEvent(userId, eventName, payload) {
  const event = realtimeStore.appendEvent(userId, eventName, payload);
  broadcastToUser(userId, event);
  return event;
}

function authHttp(req, res, next) {
  const token = req.get("x-auth-token");
  const userId = getUserIdFromToken(token);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  req.userId = userId;
  next();
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/watchlist/add", authHttp, (req, res) => {
  const movieId = String(req.body.movieId || "").trim();
  const movie = movieCatalog.find((item) => item.id === movieId);

  if (!movie) {
    return res.status(400).json({ error: "Unknown movieId" });
  }

  const user = users[req.userId];
  const already = user.watchlist.some((item) => item.id === movie.id);
  if (!already) {
    user.watchlist.push({ id: movie.id, title: movie.title, genres: movie.genres });
  }

  emitEvent(req.userId, "watchlist.updated", {
    watchlist: user.watchlist.map((item) => ({ id: item.id, title: item.title }))
  });

  const ranked = getRankedRecommendations(req.userId);
  emitEvent(req.userId, "recommendations.reranked", {
    reason: "watchlist-change",
    ranked
  });

  res.status(200).json({ ok: true, watchlistCount: user.watchlist.length });
});

app.post("/api/recommendations/refresh", authHttp, (req, res) => {
  const ranked = getRankedRecommendations(req.userId);
  const event = emitEvent(req.userId, "recommendations.reranked", {
    reason: "manual-refresh",
    ranked
  });
  res.status(202).json({ ok: true, seq: event.seq });
});

// Demo-only endpoint to replay the latest event (duplicate delivery simulation).
app.post("/api/debug/replay-last", authHttp, (req, res) => {
  const event = realtimeStore.replayLastEvent(req.userId);
  if (!event) {
    return res.status(404).json({ error: "No events to replay" });
  }

  broadcastToUser(req.userId, event);
  res.status(200).json({ ok: true, replayedEventId: event.eventId, seq: event.seq });
});

function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    const parsedUrl = new URL(req.url, "http://localhost");
    const token = parsedUrl.searchParams.get("token");
    const userId = getUserIdFromToken(token);

    if (!userId) {
      ws.close(1008, "Unauthorized");
      return;
    }

    ws.userId = userId;

    const userSockets = socketsByUser.get(userId) || new Set();
    userSockets.add(ws);
    socketsByUser.set(userId, userSockets);

    const lastSeqFromQuery = Number(parsedUrl.searchParams.get("lastSeq") || 0);
    const missed = realtimeStore.getMissedEvents(userId, lastSeqFromQuery);

    sendJson(ws, {
      type: "connection.ready",
      payload: {
        userId,
        replayedEvents: missed.length,
        reconnectHint: "On disconnect reconnect with ?lastSeq=<lastSeenSeq>"
      }
    });

    for (const event of missed) {
      sendJson(ws, { type: "event", event });
    }

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === "sync.request") {
          const lastSeq = Number(msg.lastSeq || 0);
          const replay = realtimeStore.getMissedEvents(userId, lastSeq);
          for (const event of replay) {
            sendJson(ws, { type: "event", event });
          }
          sendJson(ws, {
            type: "sync.complete",
            payload: { replayedEvents: replay.length, fromSeqExclusive: lastSeq }
          });
        }
      } catch (_err) {
        sendJson(ws, { type: "error", payload: { message: "Invalid JSON message" } });
      }
    });

    ws.on("close", () => {
      const current = socketsByUser.get(userId);
      if (!current) {
        return;
      }
      current.delete(ws);
      if (current.size === 0) {
        socketsByUser.delete(userId);
      }
    });
  });

  return wss;
}

function createServer() {
  const server = http.createServer(app);
  const wss = setupWebSocket(server);
  return { server, wss };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3013);
  const { server } = createServer();
  server.listen(port, () => {
    console.log(`day13 realtime server listening on ${port}`);
  });
}

module.exports = {
  app,
  createServer,
  getRankedRecommendations
};
