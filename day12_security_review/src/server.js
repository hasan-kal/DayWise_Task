const express = require("express");

const app = express();
app.use(express.json({ limit: "32kb" }));

const workoutsByUser = {
  101: [
    { id: 1, title: "Strength Block A", durationMin: 45, completed: true },
    { id: 2, title: "HIIT Session", durationMin: 30, completed: false }
  ],
  202: [
    { id: 3, title: "Mobility + Core", durationMin: 35, completed: true },
    { id: 4, title: "Endurance Ride", durationMin: 50, completed: false }
  ]
};

function parsePositiveInt(value) {
  if (!/^\d+$/.test(String(value))) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function authMiddleware(req, res, next) {
  const userHeader = req.get("x-user-id");
  const userId = parsePositiveInt(userHeader);

  if (!userId) {
    return res.status(401).json({
      error: "Authentication required",
      details: "Provide x-user-id header with a numeric user id"
    });
  }

  req.user = { id: userId };
  next();
}

app.use(authMiddleware);

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/api/workouts", (req, res) => {
  const workouts = workoutsByUser[req.user.id] || [];
  res.json({ userId: req.user.id, workouts });
});

app.get("/api/progress/:userId", (req, res) => {
  const requestedUserId = parsePositiveInt(req.params.userId);

  if (!requestedUserId) {
    return res.status(400).json({
      error: "Invalid user id",
      details: "userId must be a positive integer"
    });
  }

  // Broken access control fix: the requested record must belong to caller.
  if (requestedUserId !== req.user.id) {
    return res.status(403).json({
      error: "Forbidden",
      details: "You can only view your own progress"
    });
  }

  const workouts = workoutsByUser[requestedUserId] || [];
  const completed = workouts.filter((w) => w.completed).length;
  const total = workouts.length;
  const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);

  res.json({
    userId: requestedUserId,
    total,
    completed,
    completionRate
  });
});

// Only expose whether a secret is configured; never expose secret values.
app.get("/api/config", (req, res) => {
  res.json({
    coachingApiKeyConfigured: Boolean(process.env.COACHING_API_KEY),
    environment: process.env.NODE_ENV || "development"
  });
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    // Avoid logging request bodies or secrets in startup logs.
    console.log(`day12 security review API listening on port ${port}`);
  });
}

module.exports = { app, parsePositiveInt };
