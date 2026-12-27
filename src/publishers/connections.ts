import { db } from "../db.js";

/**
 * Stored sign-ins for platforms connected with OAuth (Blogger, Tumblr…), one row per
 * platform in the settings table under "connection:<id>".
 */
export function loadConnection<T>(id: string): T | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(`connection:${id}`) as
    | { value: string }
    | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function saveConnection(id: string, value: unknown): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(`connection:${id}`, JSON.stringify(value));
}

export function deleteConnection(id: string): void {
  db.prepare("DELETE FROM settings WHERE key = ?").run(`connection:${id}`);
}
