#!/usr/bin/env node
// Import a markdown article (YAML frontmatter + body) into the dashboard as a draft.
// Used by the Claude Code /article command, which writes on your Claude subscription
// instead of API credits.
//
//   node --no-warnings scripts/import-article.mjs <article.md> [--type=news]

import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const projectDir = join(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(projectDir, ".env") });

const VALID_TYPES = ["educational", "news", "deep-dive", "opinion", "tool-page", "support"];

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const typeArg = args.find((a) => a.startsWith("--type="))?.slice("--type=".length);
if (!file) fail("Usage: node scripts/import-article.mjs <article.md> [--type=educational|news|deep-dive|opinion]");
if (!existsSync(resolve(file))) fail(`File not found: ${file}`);

const raw = readFileSync(resolve(file), "utf-8");
const match = raw.match(/^\s*---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);
if (!match) fail("No YAML frontmatter found (expected the file to start with ---).");

const strip = (s) => (s ? s.trim().replace(/^["']|["']$/g, "").trim() || undefined : undefined);
const fields = {};
for (const line of match[1].split(/\r?\n/)) {
  const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
  if (kv) fields[kv[1].toLowerCase()] = kv[2];
}

const title = strip(fields.title);
if (!title) fail("Frontmatter is missing a title.");

// Drop a leading H1 that just repeats the title.
let body = match[2].trim();
const h1 = body.match(/^#\s+(.+)\r?\n+/);
if (h1 && h1[1].trim().toLowerCase() === title.toLowerCase()) body = body.slice(h1[0].length).trim();

const type = VALID_TYPES.includes(typeArg)
  ? typeArg
  : VALID_TYPES.includes(strip(fields.type))
    ? strip(fields.type)
    : "educational";
const tags = (fields.tags || "")
  .split(",")
  .map((t) => t.trim().replace(/^["']|["']$/g, ""))
  .filter(Boolean);
const wordCount = body.split(/\s+/).filter(Boolean).length;

// Same database the app uses (DB_PATH is resolved relative to the project, like `npm run dev`).
const envPath = process.env.DB_PATH;
const dbPath = envPath ? (isAbsolute(envPath) ? envPath : join(projectDir, envPath)) : join(projectDir, "data", "studio.db");
if (!existsSync(dirname(dbPath))) mkdirSync(dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
// Mirrors src/db.ts so the import also works before the app has ever been started.
db.exec(`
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
    tags              TEXT NOT NULL DEFAULT '[]',
    content_markdown  TEXT NOT NULL DEFAULT '',
    model             TEXT,
    word_count        INTEGER,
    error             TEXT,
    created_by        TEXT,
    created_by_name   TEXT,
    published         TEXT NOT NULL DEFAULT '[]',
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    seo               TEXT
  );
`);

const now = new Date().toISOString();
db.prepare(
  `INSERT INTO articles (
    id, type, topic, keywords, length_words, status, title, subtitle, meta_description, tags,
    content_markdown, model, word_count, created_by, created_by_name, published,
    created_at, updated_at, destination
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
).run(
  randomUUID(),
  type,
  strip(fields.topic) || title,
  strip(fields.keyword) || null,
  Number(strip(fields.length)) || null,
  // The running app picks this up, runs the SEO pass (src/optimizer.ts), then shows it as a draft.
  "optimizing",
  title,
  strip(fields.subtitle) || null,
  strip(fields.description) || null,
  JSON.stringify(tags),
  body,
  "claude-code (subscription)",
  wordCount,
  "claude-code",
  "claude-code",
  "[]",
  now,
  now,
  strip(fields.destination) || null
);
db.close();

console.log(
  `✓ Imported "${title}" (${type}, ${wordCount} words). It's going through the SEO pass and shows up as a draft ` +
    `at http://localhost:4000 in a minute or so (the app must be running).`
);
