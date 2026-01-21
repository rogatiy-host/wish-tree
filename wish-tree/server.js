// server.js
// npm i express better-sqlite3 helmet rate-limit cors
// node server.js

import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

const app = express();
const PORT = process.env.PORT || 3000;

// ⚠️ Поменяй на свой секрет (и НЕ храни в публичном репозитории)
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "CHANGE_ME_ADMIN_TOKEN_123";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: "200kb" }));

app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 30, // 30 запросов/мин на IP
    standardHeaders: true,
    legacyHeaders: false,
  })
);

const db = new Database(path.join(__dirname, "wishes.db"));
db.pragma("journal_mode = WAL");

db.exec( `
  CREATE TABLE IF NOT EXISTS wishes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_to TEXT NOT NULL,
    wish_text TEXT NOT NULL,
    from_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    approved_at TEXT,
    rejected_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_wishes_status_created ON wishes(status, created_at);
`);

function isAdmin(req) {
  const token = req.headers["x-admin-token"] || "";
  return token === ADMIN_TOKEN;
}

function sanitize(s) {
  // Очень простая защита от пустых и слишком длинных значений
  if (typeof s !== "string") return "";
  return s.trim().replace(/\s+/g, " ").slice(0, 500);
}

// Отдать одобренные пожелания (для дерева + списка)
app.get("/api/wishes", (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || "200", 10), 500);
  const offset = Math.max(parseInt(req.query.offset || "0", 10), 0);

  const rows = db
    .prepare(
      `
      SELECT id, actor_to, wish_text, from_name, created_at, approved_at
      FROM wishes
      WHERE status='approved'
      ORDER BY datetime(approved_at) DESC, id DESC
      LIMIT ? OFFSET ?
     `
    )
    .all(limit, offset);

  const total = db
    .prepare(`SELECT COUNT(*) AS c FROM wishes WHERE status='approved'`)
    .get().c;

  res.json({ total, items: rows });
});

// Создать пожелание (всегда pending)
app.post("/api/wishes", (req, res) => {
  const actor_to = sanitize(req.body.actor_to);
  const wish_text = sanitize(req.body.wish_text);
  const from_name = sanitize(req.body.from_name);

  if (!actor_to || !wish_text || !from_name) {
    return res.status(400).json({ error: "Заполни поля: кому, пожелание, от кого." });
  }
  if (actor_to.length < 2 || wish_text.length < 5 || from_name.length < 2) {
    return res.status(400).json({ error: "Слишком коротко. Сделай чуть подробнее." });
  }

  const info = db
    .prepare(
      `INSERT INTO wishes(actor_to, wish_text, from_name, status)
       VALUES(?, ?, ?, 'pending')`
    )
    .run(actor_to, wish_text, from_name);

  res.json({ ok: true, id: info.lastInsertRowid });
});

// Админ: список ожидающих модерации
app.get("/api/admin/pending", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Unauthorized" });

  const rows = db
    .prepare(
      `
      SELECT id, actor_to, wish_text, from_name, created_at, status
      FROM wishes
      WHERE status='pending'
      ORDER BY datetime(created_at) ASC, id ASC
      LIMIT 500
    `
    )
    .all();

  res.json({ items: rows });
});

// Админ: approve
app.post("/api/admin/approve/:id", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Unauthorized" });

  const id = parseInt(req.params.id, 10);
  const row = db.prepare(`SELECT id, status FROM wishes WHERE id=?`).get(id);
  if (!row) return res.status(404).json({ error: "Not found" });
  if (row.status !== "pending") return res.status(400).json({ error: "Not pending" });

  db.prepare(
   ` UPDATE wishes
     SET status='approved', approved_at=datetime('now')
     WHERE id=? `
  ).run(id);

  res.json({ ok: true });
});

// Админ: reject
app.post("/api/admin/reject/:id", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Unauthorized" });

  const id = parseInt(req.params.id, 10);
  const row = db.prepare(`SELECT id, status FROM wishes WHERE id=?`).get(id);
  if (!row) return res.status(404).json({ error: "Not found" });
  if (row.status !== "pending") return res.status(400).json({ error: "Not pending" });

  db.prepare(
   ` UPDATE wishes
     SET status='rejected', rejected_at=datetime('now')
     WHERE id=? `
  ).run(id); 

  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, "public")));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Wish Tree running: http://localhost:${PORT}`);
  console.log(`Admin token set: ${ADMIN_TOKEN === "skindarrythos34560" ? "⚠️ CHANGE IT" : "OK"}`);
});