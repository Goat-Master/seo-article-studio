// Re-run generation for an article from the command line (same as the dashboard's Retry),
// printing how long it took. Usage: npx tsx scripts/regenerate.ts <article-id-prefix> ["Exact title"]
import "dotenv/config";
import { store } from "../src/store.js";
import { generateArticle } from "../src/generator.js";

const a = store.list().find((x) => x.id.startsWith(process.argv[2] || "-"));
if (!a) {
  console.error("Usage: npx tsx scripts/regenerate.ts <article-id-prefix>");
  process.exit(1);
}
store.update(a.id, { status: "generating", error: undefined });
const started = Date.now();
try {
  const r = await generateArticle({
    type: a.type,
    title: process.argv[3], // optional exact title
    topic: a.topic,
    keywords: a.keywords,
    audience: a.audience,
    lengthWords: a.lengthWords,
  });
  store.update(a.id, {
    status: "draft",
    title: r.title,
    subtitle: r.subtitle,
    metaDescription: r.metaDescription,
    tags: r.tags,
    contentMarkdown: r.contentMarkdown,
    model: r.model,
    wordCount: r.wordCount,
  });
  console.log(`Done in ${((Date.now() - started) / 60_000).toFixed(1)} min: "${r.title}" (${r.wordCount} words)`);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  store.update(a.id, { status: "error", error: message });
  console.log(`Failed after ${((Date.now() - started) / 60_000).toFixed(1)} min: ${message}`);
}
