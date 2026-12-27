// Log a manually posted article: saves the live link on the article and appends a row to
// the tracking sheet, same as the dashboard's "Log it" button.
// Usage: npx tsx scripts/log-manual.ts <article-id-prefix> <platform-id> <url>
import "dotenv/config";
import { store } from "../src/store.js";
import { getPublisher } from "../src/publishers/index.js";
import { logPublication } from "../src/tracker.js";

const [idPrefix, target, url] = process.argv.slice(2);
const article = store.list().find((a) => a.id.startsWith(idPrefix || "-"));
const publisher = getPublisher(target || "");
if (!article || !publisher || !/^https?:\/\/\S+$/i.test(url || "")) {
  console.error("Usage: npx tsx scripts/log-manual.ts <article-id-prefix> <platform-id> <url>");
  process.exit(1);
}
const record = {
  target: publisher.id,
  targetName: publisher.meta?.site || publisher.name,
  publishedAt: new Date().toISOString(),
  url: url!,
  reference: "posted manually",
};
const published = [...article.published.filter((p) => p.target !== publisher.id), record];
const updated = store.update(article.id, { status: "published", published })!;
const ok = await logPublication(updated, record, "manual post (@bsousap93)");
console.log(`Saved on "${updated.title}" (${record.targetName}). Sheet log: ${ok ? "OK" : "FAILED"}`);
