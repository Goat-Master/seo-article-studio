import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRIMARY_PUBLISHER } from "./publishers/index.js";
import { store } from "./store.js";
import type { Article } from "./types.js";

/**
 * Topic comparison between articles: finds overlapping topics (so two articles don't
 * compete for the same search) and related published articles to link to internally.
 */

// Words that say nothing about what an article is about.
const GENERIC = new Set([
  "a", "an", "the", "to", "of", "for", "in", "on", "and", "or", "how", "what", "why", "when", "which", "is", "are",
  "with", "from", "your", "you", "do", "does", "vs", "it", "its", "this", "that", "they", "their", "work", "works",
  "best", "top", "guide", "complete", "ultimate", "explained", "beginner", "beginners", "new", "2024", "2025", "2026", "2027",
]);

export function topicTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/'s\b/g, "")
      .replace(/[^a-z0-9$.]+/g, " ")
      .split(" ")
      .map((w) => w.replace(/^\.+|\.+$/g, ""))
      .filter((w) => w.length > 1 && !GENERIC.has(w))
  );
}

/**
 * Overlap between two topics, 0 to 1. Short topics ("DeFi on Solana") are measured by
 * how much of the shorter one the longer one contains, so a broader title still matches.
 */
export function topicOverlap(a: string, b: string): number {
  const A = topicTokens(a);
  const B = topicTokens(b);
  if (!A.size || !B.size) return 0;
  const shared = [...A].filter((w) => B.has(w)).length;
  const small = Math.min(A.size, B.size);
  const large = Math.max(A.size, B.size);
  // Containment only counts if the shared words are also a fair part of the longer topic;
  // otherwise "DeFi on Solana" would match every article that mentions both words.
  if (small >= 2 && shared / large >= 0.4) return shared / small;
  return shared / new Set([...A, ...B]).size;
}

/** The keyword an article targets: from its SEO pass, else a single-phrase keyword field, else the title. */
export function primaryKeywordOf(a: Article): string {
  if (a.seo?.cluster?.primary) return a.seo.cluster.primary;
  const kw = a.keywords?.trim();
  return kw && !kw.includes(",") ? kw : a.title;
}

const SIMILAR_AT = 0.75;
const comparable = (a: Article) =>
  !["generating", "error"].includes(a.status) && !a.title.startsWith("Generating:") && a.type !== "tool-page";

/** Existing articles whose topic overlaps the given title/keyword enough to compete with it. */
export function findSimilar(
  texts: string[],
  excludeId?: string,
  opts: { includeSecondary?: boolean } = {}
): { article: Article; overlap: number }[] {
  const wanted = texts.map((t) => t.trim()).filter(Boolean);
  if (!wanted.length) return [];
  return store
    .list()
    .filter((a) => a.id !== excludeId && comparable(a))
    .map((a) => {
      // For plan coverage, an article also covers its secondary keywords and multi-word tags
      // ("close empty token accounts" is covered by the reclaim-rent guide).
      const theirs = [
        a.title,
        primaryKeywordOf(a),
        ...(opts.includeSecondary
          ? [...(a.seo?.cluster?.secondary.map((k) => k.keyword) ?? []), ...a.tags.filter((t) => topicTokens(t).size >= 2)]
          : []),
      ];
      const overlap = Math.max(...wanted.flatMap((w) => theirs.map((t) => topicOverlap(w, t))));
      return { article: a, overlap };
    })
    .filter((x) => x.overlap >= SIMILAR_AT)
    .sort((x, y) => y.overlap - x.overlap);
}

/** The public link to use for an article: its original (PRIMARY_PUBLISHER) copy if live, else any live copy. */
export function liveUrl(a: Article): string | undefined {
  const withUrl = a.published.filter((p) => p.url);
  return (withUrl.find((p) => p.target === PRIMARY_PUBLISHER) || withUrl[0])?.url;
}

/** Guides already live on swap.io/learn (content-plan.json), read directly to avoid an import cycle with plan.ts. */
function liveGuides(): { url: string; title: string; keywords: string[] }[] {
  try {
    return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "content-plan.json"), "utf8")).existingGuides ?? [];
  } catch {
    return [];
  }
}

// When /learn holds the originals, internal links stay on /learn: a guide on swap.io
// shouldn't send readers to its own syndicated copies on other sites.
const LEARN_PREFIX = (process.env.LEARN_BASE_URL || "https://swap.io/learn").replace(/\/$/, "") + "/";
const linkable = (url: string) => PRIMARY_PUBLISHER !== "learn" || url.startsWith(LEARN_PREFIX);

/** Every public URL of every article and live /learn guide: links to these count as internal links. */
export function ownUrls(): Set<string> {
  return new Set([
    ...store.list().flatMap((a) => a.published.map((p) => p.url).filter((u): u is string => Boolean(u))),
    ...liveGuides().map((g) => g.url),
  ]);
}

/** Published articles and live /learn guides most related to this one, best first, for internal linking. */
export function linkCandidates(a: Article, keywords: string[], max = 5): { title: string; url: string }[] {
  const mine = [a.title, ...keywords, ...a.tags].join(" ");
  const own = a.topic; // a refreshed guide's own URL
  const articles = store
    .list()
    .filter((x) => x.id !== a.id && x.status === "published")
    .map((x) => ({ title: x.title, url: liveUrl(x), score: topicOverlap(mine, [x.title, primaryKeywordOf(x), ...x.tags].join(" ")) }));
  const guides = liveGuides().map((g) => ({ title: g.title, url: g.url, score: topicOverlap(mine, [g.title, ...g.keywords].join(" ")) }));
  const seen = new Set<string>();
  return [...guides, ...articles]
    .filter((c): c is { title: string; url: string; score: number } => Boolean(c.url) && c.score > 0 && linkable(c.url!) && c.url !== own)
    .sort((p, q) => q.score - p.score)
    .filter((c) => (seen.has(c.url) ? false : (seen.add(c.url), true)))
    .slice(0, max)
    .map(({ title, url }) => ({ title, url }));
}
