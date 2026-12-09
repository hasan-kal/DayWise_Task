const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PRIVATE_ROOT = path.join(__dirname, "..", "storage", "private", "disruption-docs");

function ensureStorage() {
  fs.mkdirSync(PRIVATE_ROOT, { recursive: true });
}

function sanitizeOriginalName(originalName) {
  return String(originalName || "upload.bin")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 120);
}

function generateStoredName(originalName) {
  const safeOriginal = sanitizeOriginalName(originalName);
  const ext = path.extname(safeOriginal).toLowerCase();
  const randomPart = crypto.randomBytes(12).toString("hex");
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `${datePart}_${randomPart}${ext}`;
}

function resolveStoragePath(storedName) {
  const target = path.join(PRIVATE_ROOT, storedName);
  const normalizedRoot = path.resolve(PRIVATE_ROOT);
  const normalizedTarget = path.resolve(target);
  if (!normalizedTarget.startsWith(normalizedRoot)) {
    throw new Error("Unsafe storage path");
  }
  return normalizedTarget;
}

module.exports = {
  PRIVATE_ROOT,
  ensureStorage,
  sanitizeOriginalName,
  generateStoredName,
  resolveStoragePath
};
