const express = require("express");
const fs = require("fs");
const multer = require("multer");
const {
  ensureStorage,
  sanitizeOriginalName,
  generateStoredName,
  resolveStoragePath
} = require("./storage");

const app = express();
app.use(express.json({ limit: "32kb" }));

ensureStorage();

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/png", "image/jpeg"]);

const metadataStore = new Map();
let nextId = 1;

const TOKENS = {
  "token-ops": { role: "ops" },
  "token-viewer": { role: "viewer" }
};

function auth(req, res, next) {
  const token = req.get("x-auth-token");
  const principal = TOKENS[token];
  if (!principal) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  req.principal = principal;
  next();
}

function requireOps(req, res, next) {
  if (req.principal.role !== "ops") {
    return res.status(403).json({ error: "Forbidden" });
  }
  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE }
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/disruptions/upload", auth, requireOps, upload.single("noticeFile"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "noticeFile is required" });
  }

  if (!ALLOWED_MIME.has(req.file.mimetype)) {
    return res.status(400).json({
      error: "Invalid file type",
      allowed: Array.from(ALLOWED_MIME)
    });
  }

  const originalName = sanitizeOriginalName(req.file.originalname);
  const storedName = generateStoredName(originalName);
  const absolutePath = resolveStoragePath(storedName);

  try {
    fs.writeFileSync(absolutePath, req.file.buffer, { flag: "wx" });

    const id = String(nextId++);
    metadataStore.set(id, {
      id,
      originalName,
      storedName,
      mimeType: req.file.mimetype,
      size: req.file.size,
      uploadedAt: new Date().toISOString()
    });

    return res.status(201).json({
      id,
      originalName,
      size: req.file.size,
      mimeType: req.file.mimetype,
      message: "Disruption notice file uploaded safely"
    });
  } catch (err) {
    if (fs.existsSync(absolutePath)) {
      fs.unlinkSync(absolutePath);
    }

    return res.status(500).json({
      error: "Upload failed",
      details: "Storage write was rolled back"
    });
  }
});

app.get("/api/disruptions/files/:id", auth, requireOps, (req, res) => {
  const meta = metadataStore.get(req.params.id);
  if (!meta) {
    return res.status(404).json({ error: "File not found" });
  }

  const absolutePath = resolveStoragePath(meta.storedName);
  if (!fs.existsSync(absolutePath)) {
    return res.status(410).json({ error: "Stored file missing" });
  }

  res.setHeader("Content-Type", meta.mimeType);
  res.setHeader("Content-Disposition", `attachment; filename=\"${meta.originalName}\"`);
  return res.status(200).send(fs.readFileSync(absolutePath));
});

app.use((err, _req, res, _next) => {
  if (err && err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      error: "File too large",
      maxBytes: MAX_FILE_SIZE
    });
  }

  return res.status(500).json({
    error: "Unhandled upload error"
  });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3014);
  app.listen(port, () => {
    console.log(`day14 upload server listening on ${port}`);
  });
}

module.exports = {
  app,
  MAX_FILE_SIZE,
  ALLOWED_MIME,
  metadataStore
};
