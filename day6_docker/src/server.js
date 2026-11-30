
const express = require("express");
const { Pool } = require("pg");
require("dotenv").config();

const app = express();

app.use(express.json());

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS documents (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      version INTEGER DEFAULT 1,
      status TEXT DEFAULT 'PENDING',
      created_by TEXT NOT NULL
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS document_versions (
      id SERIAL PRIMARY KEY,
      document_id INTEGER REFERENCES documents(id),
      version INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS approvals (
      id SERIAL PRIMARY KEY,
      document_id INTEGER REFERENCES documents(id),
      approver TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING'
    );
  `);

  console.log("Database tables initialized");
}

app.get("/", (req, res) => {
  res.json({
    message: "Document Approval Workflow API",
    features: ["Version History", "Approval Permissions"],
  });
});

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "healthy", database: "connected" });
  } catch (error) {
    res.status(503).json({ status: "unhealthy" });
  }
});

app.post("/documents", async (req, res) => {
  const { title, content, created_by } = req.body;

  if (!title || !content || !created_by) {
    return res.status(400).json({
      error: "title, content and created_by are required",
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO documents (title, content, created_by)
       VALUES ($1, $2, $3) RETURNING *`,
      [title, content, created_by]
    );

    const document = result.rows[0];

    await pool.query(
      `INSERT INTO document_versions (document_id, version, content)
       VALUES ($1, $2, $3)`,
      [document.id, document.version, content]
    );

    res.status(201).json(document);
  } catch (error) {
    res.status(500).json({ error: "Could not create document" });
  }
});

app.post("/documents/:id/approve", async (req, res) => {
  const { approver, role } = req.body;
  const documentId = req.params.id;

  if (role !== "approver") {
    return res.status(403).json({
      error: "Only an approver can approve documents",
    });
  }

  try {
    const result = await pool.query(
      `UPDATE documents SET status = 'APPROVED'
       WHERE id = $1 RETURNING *`,
      [documentId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Document not found" });
    }

    await pool.query(
      `INSERT INTO approvals (document_id, approver, status)
       VALUES ($1, $2, 'APPROVED')`,
      [documentId, approver]
    );

    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: "Approval failed" });
  }
});

app.get("/documents", async (req, res) => {
  const result = await pool.query("SELECT * FROM documents ORDER BY id");
  res.json(result.rows);
});

app.get("/documents/:id/versions", async (req, res) => {
  const result = await pool.query(
    `SELECT * FROM document_versions
     WHERE document_id = $1 ORDER BY version`,
    [req.params.id]
  );

  res.json(result.rows);
});

const PORT = process.env.PORT || 3000;

initializeDatabase()
  .then(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`App running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Database initialization failed:", error);
    process.exit(1);
  });
