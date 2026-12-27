import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * SQLite via Node's built-in driver (no native compile — works the same on
 * Windows dev and the Linux host). In production point DB_PATH at a file on a
 * persistent volume so data survives redeploys.
 */
const DB_PATH =
  process.env.DB_PATH || join(__dirname, "..", "data", "studio.db");

const dir = dirname(DB_PATH);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,      -- X user id
    username      TEXT NOT NULL,         -- X handle
    name          TEXT,
    avatar_url    TEXT,
    status        TEXT NOT NULL DEFAULT 'pending', -- pending | approved | revoked
    is_admin      INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT,                  -- set only for email+password accounts
    created_at    TEXT NOT NULL,
    approved_at   TEXT
  );

  CREATE TABLE IF NOT EXISTS articles (
    id                TEXT PRIMARY KEY,
    type              TEXT NOT NULL,
    topic             TEXT NOT NULL,
    keywords          TEXT,
    audience          TEXT,
    length_words      INTEGER,
    status            TEXT NOT NULL,
    title             TEXT NOT NULL,
    subtitle          TEXT,
    meta_description  TEXT,
    tags              TEXT NOT NULL DEFAULT '[]',   -- JSON array
    content_markdown  TEXT NOT NULL DEFAULT '',
    model             TEXT,
    word_count        INTEGER,
    error             TEXT,
    created_by        TEXT,                         -- user id
    created_by_name   TEXT,
    published         TEXT NOT NULL DEFAULT '[]',   -- JSON array
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS usage_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT,
    day         TEXT NOT NULL,   -- YYYY-MM-DD (UTC)
    created_at  TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_usage_day ON usage_log (day);
  CREATE INDEX IF NOT EXISTS idx_usage_user_day ON usage_log (user_id, day);

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL   -- JSON
  );
`);

// Migration: add password_hash to pre-existing databases.
const userCols = (db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map(
  (c) => c.name
);
if (!userCols.includes("password_hash")) {
  db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
}

// Migration: SEO pass results (JSON), added with the optimizer.
const articleCols = (db.prepare("PRAGMA table_info(articles)").all() as { name: string }[]).map((c) => c.name);
if (!articleCols.includes("seo")) {
  db.exec("ALTER TABLE articles ADD COLUMN seo TEXT");
}
// Migration: copies scheduled for after the syndication delay (JSON array).
if (!articleCols.includes("scheduled")) {
  db.exec("ALTER TABLE articles ADD COLUMN scheduled TEXT NOT NULL DEFAULT '[]'");
}
// Migration: where each article links to (JSON array of LinkTarget), computed from the text.
if (!articleCols.includes("links")) {
  db.exec("ALTER TABLE articles ADD COLUMN links TEXT NOT NULL DEFAULT '[]'");
}
// Migration: the page each article exists to send readers to (its backlink destination).
if (!articleCols.includes("destination")) {
  db.exec("ALTER TABLE articles ADD COLUMN destination TEXT");
}
