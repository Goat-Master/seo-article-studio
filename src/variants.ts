import { db } from "./db.js";
import { ARTICLE_SCHEMA, BANNED_PHRASES, MODEL, buildSystemPrompt, client, extractText } from "./generator.js";
import type { Article } from "./types.js";

/**
 * Each outside platform gets its own variation of an article instead of an identical copy, so
 * the same text doesn't appear word for word on Blogger, Substack, Tumblr and the rest (which
 * reads as spam to the platforms and as duplicate content to search engines). Same facts,
 * same points, same links; new title, opening, closing, headings and sentence wording.
 *
 * Variants are written once per article and platform and stored, so a retry or a re-publish
 * sends the same version. If a variant can't be produced safely (links lost, banned phrases,
 * too close to the original), the original is used and the log says so.
 * Off with SYNDICATION_VARIANTS=0.
 */

db.exec(`CREATE TABLE IF NOT EXISTS variants (
  article_id TEXT NOT NULL,
  target TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT,
  meta_description TEXT,
  content_markdown TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (article_id, target)
)`);

const ON = process.env.SYNDICATION_VARIANTS !== "0";
// The original and local exports are never varied.
const KEEP_ORIGINAL = new Set(["learn", "markdown", "mirror"]);

const PLATFORM_STYLE: Record<string, string> = {
  blogger: "a blog post: a plain, practical opening that states the problem, standard paragraphs.",
  substack:
    "a newsletter issue: open by speaking to the reader directly about the situation they are in, a slightly more conversational tone, and a short sign-off line before Key Takeaways.",
  tumblr: "a Tumblr text post: shorter paragraphs, a punchier opening line, a little more casual, same depth.",
  devto: "a Dev.to post: a direct, technical opening that states the problem, short paragraphs, and precise terms for what happens on-chain.",
  medium: "a Medium story: a narrative opening built on a concrete example, then the same points.",
  wordpress: "a blog post with a question-led opening.",
};

type Row = { title: string; subtitle: string | null; meta_description: string | null; content_markdown: string };

const urlsOf = (md: string) => [...md.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
const words = (md: string) => md.split(/\s+/).filter(Boolean).length;
const sentencesOf = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*>`_-]/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim().toLowerCase())
    .filter((s) => s.split(" ").length >= 8);

/**
 * Plain replacements for banned words the writer reaches for on crypto topics anyway
 * ("unlocked liquidity" is the usual one), applied before the checks.
 */
const UNBAN: [RegExp, string][] = [
  [/\bunlocked liquidity\b/gi, "liquidity that is not locked"],
  [/\bunlocked\b/gi, "not locked"],
  [/\bunlocks\b/gi, "opens up"],
  [/\bunlock\b/gi, "open up"],
];
const unban = (s: string) => UNBAN.reduce((t, [re, to]) => t.replace(re, (m) => (m[0] === m[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)), s);

/** Why a candidate variant isn't safe to publish, or undefined when it is. */
function problem(a: Article, v: { title: string; body: string }, taken: string[]): string | undefined {
  const missing = [...new Set(urlsOf(a.contentMarkdown))].filter((u) => !v.body.includes(u));
  if (missing.length) return `links lost: ${missing.join(", ")}`;
  if (/[—–]/.test(`${v.title}\n${v.body}`)) return "em or en dash";
  const lower = `${v.title}\n${v.body}`.toLowerCase();
  const banned = BANNED_PHRASES.filter((p) => lower.includes(p.toLowerCase()) && !a.contentMarkdown.toLowerCase().includes(p.toLowerCase()));
  if (banned.length) return `banned phrase: ${banned.join(", ")}`;
  const ratio = words(v.body) / Math.max(1, words(a.contentMarkdown));
  if (ratio < 0.8 || ratio > 1.35) return `length changed too much (${Math.round(ratio * 100)}%)`;
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if ([a.title, ...taken].some((t) => norm(t) === norm(v.title))) return "title not changed";
  const orig = new Set(sentencesOf(a.contentMarkdown));
  const copied = sentencesOf(v.body).filter((s) => orig.has(s)).length;
  if (orig.size && copied / orig.size > 0.3) return `${copied} of ${orig.size} sentences copied word for word`;
  return undefined;
}

async function writeVariant(a: Article, target: string, taken: string[], retryNote = ""): Promise<{ title: string; subtitle: string; description: string; body: string }> {
  const kw = a.keywords?.split(",")[0].trim();
  const res = await client.messages.create(
    {
      model: MODEL,
      max_tokens: 16000,
      system: buildSystemPrompt("json"),
      messages: [
        {
          role: "user",
          content:
            `Write a distinct version of this article for ${target}, written as ${PLATFORM_STYLE[target] || "a blog post with its own opening."}\n\n` +
            "It must not read as a copy of the original, which is already published elsewhere. Rules:\n" +
            `- New title${kw ? ` that still contains "${kw}"` : ""}. It must differ from: ${[a.title, ...taken].map((t) => `"${t}"`).join(", ")}.\n` +
            "- New subtitle, and a new meta description of 150 to 160 characters" + (kw ? ` that contains "${kw}"` : "") + ".\n" +
            "- Rewrite the opening and closing paragraphs completely. Reword every ## heading. Rephrase the sentences throughout; do not copy sentences word for word.\n" +
            "- Same facts, figures, points and order of points. Do not add facts, figures, sources, claims or product features. Keep every number exactly.\n" +
            "- Keep every markdown link with its exact URL (anchor text may change). Do not add links.\n" +
            "- Keep the Key Takeaways and FAQ sections with the same number of items, reworded.\n" +
            `- About ${words(a.contentMarkdown)} words in the body (between ${Math.round(words(a.contentMarkdown) * 0.9)} and ${Math.round(words(a.contentMarkdown) * 1.2)}). Do not pad.\n` +
            `- Never use these words or any form of them (for example "unlocked" counts as "unlock"; write "not locked"): ${BANNED_PHRASES.join(", ")}.\n` +
            retryNote +
            `\nOriginal:\n${JSON.stringify({ title: a.title, subtitle: a.subtitle || "", description: a.metaDescription || "", tags: a.tags, body: a.contentMarkdown })}`,
        },
      ],
      output_config: { format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
    },
    { timeout: 10 * 60_000 }
  );
  if (res.stop_reason === "max_tokens") throw new Error("ran out of room");
  return JSON.parse(extractText(res.content));
}

/** The version of this article to publish on this platform (the original where variants don't apply). */
export async function variantFor(a: Article, target: string): Promise<Article> {
  if (!ON || KEEP_ORIGINAL.has(target) || a.type === "tool-page") return a;
  const row = db.prepare("SELECT title, subtitle, meta_description, content_markdown FROM variants WHERE article_id = ? AND target = ?").get(a.id, target) as
    | Row
    | undefined;
  const apply = (r: Row): Article => ({
    ...a,
    title: r.title,
    subtitle: r.subtitle ?? a.subtitle,
    metaDescription: r.meta_description ?? a.metaDescription,
    contentMarkdown: r.content_markdown,
  });
  if (row) return apply(row);

  const taken = (db.prepare("SELECT title FROM variants WHERE article_id = ?").all(a.id) as { title: string }[]).map((r) => r.title);
  let note = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const out = await writeVariant(a, target, taken, note);
      const v = { title: unban(out.title.trim()), body: unban(out.body.trim()) + "\n" };
      const why = problem(a, v, taken);
      if (why) {
        console.warn(`⚠ Variant for ${target} rejected (attempt ${attempt + 1}): ${why}`);
        note = `\nA previous attempt was rejected (${why}). Fix that.\n`;
        continue;
      }
      const r: Row = { title: v.title, subtitle: out.subtitle.trim() || null, meta_description: out.description.trim() || null, content_markdown: v.body };
      db.prepare(
        "INSERT OR REPLACE INTO variants (article_id, target, title, subtitle, meta_description, content_markdown, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(a.id, target, r.title, r.subtitle, r.meta_description, r.content_markdown, new Date().toISOString());
      console.log(`✎ Variant for ${target}: "${r.title}"`);
      return apply(r);
    } catch (err) {
      note = "";
      console.warn(`⚠ Variant for ${target} failed: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.warn(`⚠ No safe variant of "${a.title}" for ${target}; publishing the original text.`);
  return a;
}
