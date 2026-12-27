import {
  ARTICLE_SCHEMA,
  BANNED_PHRASES,
  BLOCKED_SOURCES,
  MODEL,
  SITE_NAME,
  SITE_URL,
  buildSystemPrompt,
  client,
  extractText,
} from "./generator.js";
import { findSimilar, linkCandidates, ownUrls } from "./related.js";
import { store } from "./store.js";
import type { Article, KeywordCluster, SeoCheck, SeoReport } from "./types.js";

/**
 * SEO pass every article goes through after it's written and before it shows up as a
 * draft (status "optimizing" → "draft"). Modelled on the SearchFit SEO plugin's
 * keyword-cluster, seo-check and generate-schema commands:
 *
 *   1. Keyword cluster: the model maps the primary keyword to secondary and supporting
 *      keywords; coverage in the article is then measured in code.
 *   2. SEO check: deterministic checks (SearchFit's checklist plus the house rules). If
 *      anything fails, one model call makes minimal fixes, kept only if it scores better.
 *   3. Schema: JSON-LD built in code from the final text, so it never contains invented values.
 *
 * Model failures never block an article: it still becomes a draft, with the report
 * saying which step was skipped.
 */

const BRAND_HOST = new URL(SITE_URL).host.replace(/^www\./, "");

// Sources a finance guide can cite without a second look: primary docs, data and established news.
// Anything else isn't necessarily wrong, but the SEO check flags it for a human to look at.
const VETTED_SOURCES = [
  "solana.com", "solana-program.com", "docs.solana.com", "github.com", "arxiv.org",
  "defillama.com", "dune.com", "coingecko.com", "coinmarketcap.com", "rwa.xyz", "app.rwa.xyz", "messari.io", "artemis.xyz",
  "coindesk.com", "theblock.co", "blockworks.co", "cointelegraph.com", "decrypt.co", "cryptobriefing.com", "dlnews.com",
  "reuters.com", "bloomberg.com", "sec.gov",
  "jup.ag", "raydium.io", "orca.so", "meteora.ag", "jito.network", "marinade.finance", "kamino.finance", "drift.trade",
  "phantom.com", "phantom.app", "solflare.com", "backpack.app", "circle.com", "tether.to", "helius.dev",
  "wormhole.com", "debridge.finance", "soliduslabs.com", "chainalysis.com", "certik.com",
];

// ── text helpers ──────────────────────────────────────────────────────────────

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9$.%' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Plain text of a markdown body: link text kept, URLs and markup dropped. */
function plainText(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|]/g, " ");
}

const STOP = new Set(["a", "an", "the", "to", "of", "for", "in", "on", "and", "or", "how", "what", "is", "are", "with", "from", "your", "you", "do", "does", "vs"]);

/** A keyword counts as present if the exact phrase appears, or every meaningful word does. */
function contains(text: string, keyword: string): boolean {
  const t = norm(text);
  const k = norm(keyword);
  if (!k) return false;
  if (t.includes(k)) return true;
  const words = k.split(" ").filter((w) => w.length > 2 && !STOP.has(w));
  return words.length > 0 && words.every((w) => new RegExp(`\\b${w.replace(/[.$]/g, "\\$&")}`).test(t));
}

const countWords = (md: string) => md.split(/\s+/).filter(Boolean).length;

function headings(md: string): { level: number; text: string }[] {
  return md
    .split(/\r?\n/)
    .map((l) => l.match(/^(#{1,6})\s+(.+?)\s*#*$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ level: m[1].length, text: m[2] }));
}

function links(md: string): { text: string; url: string }[] {
  return [...md.matchAll(/(?<!!)\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ text: m[1], url: m[2] }));
}

const isBrandLink = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "") === BRAND_HOST;
  } catch {
    return false;
  }
};

// ── step 1: keyword cluster ───────────────────────────────────────────────────

const CLUSTER_SCHEMA = {
  type: "object",
  properties: {
    primary: { type: "string" },
    intent: { type: "string", enum: ["informational", "commercial", "transactional", "navigational"] },
    secondary: { type: "array", items: { type: "string" } },
    supporting: { type: "array", items: { type: "string" } },
  },
  required: ["primary", "intent", "secondary", "supporting"],
  additionalProperties: false,
} as const;

async function clusterKeywords(a: Article, knownPrimary: string | undefined): Promise<KeywordCluster> {
  const outline = headings(a.contentMarkdown).map((h) => `${"#".repeat(h.level)} ${h.text}`).join("\n");
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 1500,
    system:
      "You are an SEO strategist clustering keywords for one article. Group keywords by semantic similarity and shared search intent, " +
      "the way a keyword-clustering tool maps one cluster to one page. Use phrases people actually type into Google, in lowercase. " +
      "Don't repeat the primary keyword in the other lists, and don't include brand names unless the topic is about that brand.",
    messages: [
      {
        role: "user",
        content:
          `Article title: ${a.title}\nMeta description: ${a.metaDescription || "(none)"}\nTags: ${a.tags.join(", ")}\n` +
          (knownPrimary
            ? `Primary keyword (fixed, use it as given): ${knownPrimary}\n`
            : `Primary keyword: pick the one this article targets.${a.keywords ? ` The writer's keyword list: ${a.keywords}` : ""}\n`) +
          `\nOutline:\n${outline}\n\n` +
          "Return the keyword cluster this article should own: the primary keyword, its search intent, 4 to 6 secondary keywords " +
          "(close variants and sub-topics a page ranking for the primary should also rank for), and 4 to 6 supporting keywords " +
          "(long-tail phrases and the questions searchers ask).",
      },
    ],
    output_config: { format: { type: "json_schema", schema: CLUSTER_SCHEMA } },
  });
  const raw = JSON.parse(extractText(res.content)) as { primary: string; intent: string; secondary: string[]; supporting: string[] };
  const text = `${a.title}\n${a.contentMarkdown}`;
  const mark = (list: string[]) =>
    list
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((keyword) => ({ keyword, covered: contains(plainText(text), keyword) }));
  return {
    primary: (knownPrimary || raw.primary).trim(),
    intent: raw.intent,
    secondary: mark(raw.secondary),
    supporting: mark(raw.supporting),
  };
}

// ── step 2: SEO check ─────────────────────────────────────────────────────────

interface Draft {
  title: string;
  subtitle?: string;
  metaDescription?: string;
  tags: string[];
  contentMarkdown: string;
}

/** What the checks need to know about the rest of the site. */
interface SiteContext {
  own: Set<string>; // every public URL of our articles
  candidates: { title: string; url: string }[]; // related published articles to link to
  similar: string[]; // titles of existing articles on an overlapping topic
  original?: OriginalPage; // the live /learn page a refresh rewrites: its figures and FAQ must survive
  learnGuide: boolean; // destined for /learn, so the house order applies (closing section before Key Takeaways)
}

// ── what a rewrite of a live /learn guide must keep ───────────────────────────
// Team review of MR !19: the rewrite had dropped the page's three figures, two FAQ questions
// and the closing call to action. The live page is read again and anything missing goes back.

interface OriginalPage {
  markdown: string;
  figures: string[];
  faq: { question: string; answer: string }[];
}
const pageSummary = (p: OriginalPage): OriginalPage => ({ markdown: p.markdown, figures: p.figures, faq: p.faq });

const figureSrc = (fig: string) => (fig.match(/<img[^>]*\ssrc="([^"]+)"/i)?.[1] || "").replace(/^https?:\/\/[^/]+/, "");
const figureSrcs = (md: string) => [...md.matchAll(/<figure[\s\S]*?<\/figure>/gi)].map((m) => figureSrc(m[0])).filter(Boolean);
const normQ = (q: string) => q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const sameQuestion = (x: string, y: string) => {
  const a = new Set(normQ(x).split(" "));
  const b = new Set(normQ(y).split(" "));
  const shared = [...a].filter((w) => w.length > 2 && b.has(w)).length;
  return normQ(x) === normQ(y) || shared / Math.max(1, Math.min(a.size, b.size)) >= 0.6;
};
/** Questions under the FAQ heading, written as "### Q" or "**Q?**" lines. */
function faqQuestions(md: string): string[] {
  const m = md.match(/^## [^\n]*(?:faq|frequently asked)[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/im);
  if (!m) return [];
  return [...m[1].matchAll(/^(?:###\s+(.+?)\s*|\*\*(.+?\?)\*\*\s*)$/gm)].map((x) => (x[1] || x[2]).trim());
}
/** The live page's FAQ questions the draft no longer has. */
const missingFaq = (md: string, original: OriginalPage) => {
  const have = faqQuestions(md);
  return original.faq.filter((f) => !have.some((q) => sameQuestion(q, f.question)));
};
/** The draft heading that best matches the section an original figure sits under. */
function sectionFor(fig: string, original: OriginalPage, draft: string): string | undefined {
  const at = original.markdown.indexOf(figureSrc(fig));
  const before = at >= 0 ? original.markdown.slice(0, at) : "";
  const origHeading = [...before.matchAll(/^#{2,3} (.+)$/gm)].pop()?.[1] ?? "";
  const words = new Set(normQ(origHeading).split(" ").filter((w) => w.length > 2));
  const step = origHeading.match(/step\s*(\d+)/i)?.[1];
  let best: { h: string; score: number } | undefined;
  for (const m of draft.matchAll(/^#{2,3} (.+)$/gm)) {
    const h = m[1];
    let score = normQ(h).split(" ").filter((w) => words.has(w)).length;
    if (step && new RegExp(`step\\s*${step}\\b`, "i").test(h)) score += 3;
    if (!best || score > best.score) best = { h, score };
  }
  return best && best.score > 0 ? best.h : undefined;
}
/**
 * Puts back what a rewrite dropped from the live page: each missing figure goes under the
 * matching section (after its first paragraph), each missing FAQ entry is appended to the FAQ.
 */
function keepOriginalBlocks(md: string, original: OriginalPage): string {
  let out = md;
  const have = new Set(figureSrcs(out));
  for (const fig of original.figures) {
    if (have.has(figureSrc(fig))) continue;
    const heading = sectionFor(fig, original, out);
    const lines = out.split("\n");
    let at = heading ? lines.findIndex((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, "") === heading) : -1;
    if (at < 0) at = lines.findIndex((l) => /^## /.test(l)); // no match: the first section
    if (at < 0) {
      out = out.trimEnd() + "\n\n" + fig + "\n";
      continue;
    }
    // After the first paragraph of that section (right after the heading when it opens with a list or a figure).
    let i = at + 1;
    while (i < lines.length && lines[i].trim() === "") i++;
    if (i < lines.length && !/^(#{1,6} |[-*] |\d+\. |<)/.test(lines[i])) {
      while (i < lines.length && lines[i].trim() !== "") i++;
    } else i = at + 1;
    lines.splice(i, 0, "", fig, "");
    out = lines.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  const missing = missingFaq(out, original);
  if (missing.length) {
    const entries = missing.map((f) => `**${f.question.replace(/\*\*/g, "")}**\n${f.answer.trim()}`).join("\n\n");
    const m = out.match(/^## [^\n]*(?:faq|frequently asked)[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/im);
    if (m) {
      const end = m.index! + m[0].length;
      out = out.slice(0, end).trimEnd() + "\n\n" + entries + "\n\n" + out.slice(end);
    } else out = out.trimEnd() + "\n\n## Frequently Asked Questions\n\n" + entries + "\n";
  }
  return out.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

function checkArticle(d: Draft, a: Article, primary: string, cluster: KeywordCluster | undefined, site: SiteContext): SeoCheck[] {
  const checks: SeoCheck[] = [];
  const add = (label: string, status: SeoCheck["status"], detail: string) => checks.push({ label, status, detail });
  const body = d.contentMarkdown;
  const text = plainText(body);
  const hs = headings(body);
  const h2s = hs.filter((h) => h.level === 2);
  const meta = d.metaDescription || "";
  const tool = a.type === "tool-page"; // copy for swap.io's own page: no blog-specific checks
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/);

  // Title
  const tl = d.title.length;
  add("Title length", tl > 60 ? "fail" : tl >= 40 ? "pass" : "warn", `${tl} characters (aim for 40 to 60)`);
  add("Keyword in title", contains(d.title, primary) ? "pass" : "warn", contains(d.title, primary) ? `"${primary}"` : `"${primary}" not in the title`);

  // Meta description
  const ml = meta.length;
  add(
    "Meta description length",
    !ml ? "fail" : ml >= 150 && ml <= 160 ? "pass" : ml >= 120 && ml <= 170 ? "warn" : "fail",
    ml ? `${ml} characters (aim for 150 to 160)` : "missing"
  );
  add("Keyword in meta description", contains(meta, primary) ? "pass" : "fail", contains(meta, primary) ? "present" : "missing");

  // Keyword placement
  const first100 = text.split(/\s+/).filter(Boolean).slice(0, 100).join(" ");
  add("Keyword in first 100 words", contains(first100, primary) ? "pass" : "fail", contains(first100, primary) ? "present" : "missing");
  const h2Hit = h2s.find((h) => contains(h.text, primary));
  add("Keyword in an H2", h2Hit ? "pass" : "fail", h2Hit ? `"${h2Hit.text}"` : "no H2 contains it");

  // Headings
  const h1s = hs.filter((h) => h.level === 1);
  add("Single H1 (the title)", h1s.length ? "fail" : "pass", h1s.length ? `body has ${h1s.length} extra H1 heading(s)` : "body uses H2 and below");
  let skipped = "";
  let prev = 1;
  for (const h of hs.filter((x) => x.level > 1)) {
    if (h.level > prev + 1) {
      skipped = `"${h.text}" jumps to H${h.level}`;
      break;
    }
    prev = h.level;
  }
  add("Heading hierarchy", skipped ? "warn" : h2s.length >= 3 ? "pass" : "warn", skipped || `${h2s.length} H2 sections`);

  // Links
  const all = links(body);
  // /learn guides are internal links, not links to the product.
  const brand = all.filter((l) => isBrandLink(l.url) && !new URL(l.url).pathname.startsWith("/learn/"));
  const internal = all.filter((l) => site.own.has(l.url));
  const external = all.filter((l) => !isBrandLink(l.url) && !site.own.has(l.url));
  if (!tool) {
    add(
      `Links to ${SITE_NAME}`,
      brand.length === 0 ? "fail" : brand.length <= 2 ? "pass" : "warn",
      `${brand.length} link(s) (aim for 1 or 2)`
    );
    // Links should land on the matching tool page (Dust Sweeper, limit orders, a pair page), not just the homepage.
    const homeOnly = brand.length > 0 && brand.every((l) => ["", "/"].includes(new URL(l.url).pathname));
    add(
      `Links to a ${SITE_NAME} tool page`,
      homeOnly ? "warn" : "pass",
      homeOnly
        ? "only the homepage is linked; link the page that matches the topic"
        : brand.map((l) => new URL(l.url).pathname).join(", ") || "no links"
    );
    const anchors = brand.map((l) => l.text.trim().toLowerCase());
    const badAnchor = anchors.find((t) => /^(click here|here|this|link|read more)$/.test(t));
    add(
      "Descriptive anchor text",
      badAnchor || new Set(anchors).size < anchors.length ? "warn" : "pass",
      badAnchor ? `vague anchor "${badAnchor}"` : new Set(anchors).size < anchors.length ? "same anchor used twice" : "anchors are descriptive and distinct"
    );
    const needsSources = a.type === "news" || a.type === "deep-dive";
    // A support article's sources are the /learn guides it sends readers to.
    const sources = a.type === "support" ? external.length + internal.length : external.length;
    add(
      "Cited sources",
      sources >= (needsSources ? 3 : 1) ? "pass" : needsSources ? "fail" : "warn",
      `${sources} ${a.type === "support" ? "source link(s), guides included" : "outbound source link(s)"}${needsSources ? " (news and deep-dives need at least 3)" : ""}`
    );
    // Links to SEO listicles and marketing blogs undermine a finance site's credibility.
    // Blocklisted hosts are called out as weak; anything not on the vetted list is flagged for a check.
    const hosts = [...new Set(external.map((l) => new URL(l.url).host.replace(/^www\./, "")))];
    const onList = (h: string, list: string[]) => list.some((b) => h === b || h.endsWith(`.${b}`));
    const weak = hosts.filter((h) => onList(h, BLOCKED_SOURCES));
    const unvetted = hosts.filter((h) => !onList(h, BLOCKED_SOURCES) && !onList(h, VETTED_SOURCES));
    add(
      "Source quality",
      weak.length || unvetted.length ? "warn" : "pass",
      [weak.length && `weak, replace or remove: ${weak.join(", ")}`, unvetted.length && `unvetted, check before publishing: ${unvetted.join(", ")}`]
        .filter(Boolean)
        .join("; ") || "all sources are on the vetted list"
    );

    // Brand voice
    const mentions = (body.replace(/https?:\/\/\S+/g, "").match(new RegExp(SITE_NAME.replace(/\./g, "\\."), "gi")) || []).length;
    add(`${SITE_NAME} mentions`, mentions >= 2 && mentions <= 3 ? "pass" : "warn", `${mentions} mention(s) (aim for 2 or 3)`);
    // Case-aware so "US" (the country, "Binance.US") doesn't count.
    const weOur = (text.match(/\b(we|We|our|Our|us|Us)\b/g) || []).length;
    add("Independent voice", weOur ? "warn" : "pass", weOur ? `"we/our/us" used ${weOur} time(s)` : "no company voice");
    // Other products are called Swaps.io, Oswap.io, MultiSwap.io: the first mention needs the Solana context.
    // The brand as a name, not as part of a URL or path ("swap.io/learn").
    const brandName = new RegExp(SITE_NAME.replace(/\./g, "\\.") + "(?![\\/\\w])", "i");
    const first = sentences.find((x) => brandName.test(x));
    add(
      `${SITE_NAME} named with Solana`,
      !first || /solana/i.test(first) ? "pass" : "warn",
      !first ? "not mentioned" : /solana/i.test(first) ? "first mention says it's on Solana" : "first mention doesn't say it's a Solana app"
    );
  }

  // Claims: an unproven price edge is a liability on a finance site (SEO audit, Oct 2026).
  const CLAIM =
    /\b(best|better|cheapest|lowest|top)[- ](?:available |possible )?(rates?|prices?|quotes?|deals?|execution)\b|\bbeats? (?:jupiter|other aggregators)|jupiter alternative/i;
  const claims = sentences.filter(
    (x) => CLAIM.test(x) && (tool || x.toLowerCase().includes(SITE_NAME.toLowerCase()) || /jupiter alternative/i.test(x))
  );
  add(
    "No price claims",
    claims.length ? "fail" : "pass",
    claims.length ? `"${claims[0].slice(0, 120)}${claims[0].length > 120 ? "…" : ""}"` : `no "best rate" or "Jupiter alternative" claims`
  );
  // Education, not advice (SEO brief, rule 2).
  const ADVICE =
    /\byou should (?:buy|sell|hold|invest|ape)\b|\b(?:buy|sell) (?:it |them )?(?:now|today|before it'?s too late)\b|\bguaranteed (?:returns?|profits?|gains?)\b|\brisk[- ]free\b|\b(?:will|is going to) (?:moon|10x|100x)\b|\bcan'?t lose\b/i;
  const advice = sentences.filter((x) => ADVICE.test(x));
  add(
    "No financial advice",
    advice.length ? "fail" : "pass",
    advice.length ? `"${advice[0].slice(0, 120)}${advice[0].length > 120 ? "…" : ""}"` : "explains, doesn't advise"
  );
  // Comparisons may explain how the aggregators work, never rank them or declare a winner
  // (swap.io routes through all four, and a verdict is an unprovable price claim).
  const AGG = /\b(jupiter|okx(?: dex)?|dflow|hashflow)\b/gi;
  const VERDICT = /\b(best|better|worse|worst|cheaper|cheapest|beats?|wins?|outperform\w*|tighter spreads?|superior|ahead of)\b/i;
  const verdicts = sentences.filter((x) => (x.match(AGG) || []).map((m) => m.toLowerCase()).filter((v, i, arr) => arr.indexOf(v) === i).length >= 2 && VERDICT.test(x));
  add(
    "No aggregator verdict",
    verdicts.length ? "fail" : "pass",
    verdicts.length ? `"${verdicts[0].slice(0, 120)}${verdicts[0].length > 120 ? "…" : ""}"` : "aggregators described, not ranked"
  );

  // Durable claims (team review of MR !19): evergreen pages don't pin figures to dates, another
  // company's numbers are attributed, reposts aren't sources, and the product's provider list
  // isn't spelled out (it changes).
  if (!tool) {
    if (a.type !== "news") {
      const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
      const dated = new RegExp(`\\b${MONTH} \\d{1,2},? \\d{4}\\b|\\b(?:days|weeks|months) ending\\b|\\bas of ${MONTH} \\d{4}\\b`, "i");
      const quantity = /\$\s?\d|\d[\d,.]*\s?(?:billion|million|thousand|bn)\b|\d+(?:\.\d+)?\s?(?:%|percent)/i;
      const pinned = sentences.filter((x) => dated.test(x) && quantity.test(x));
      add("No dated figures", pinned.length ? "warn" : "pass", pinned.length ? `"${pinned[0].slice(0, 120)}${pinned[0].length > 120 ? "…" : ""}"` : "no figure pinned to a date");
    }
    const vendorNumber = /\b\d+(?:\.\d+)?x\b(?! (?:leverage|leveraged))|\b\d+(?:\.\d+)?\s?%\s+(?:better|faster|cheaper|lower|higher|more|less|fewer)\b/i;
    const attributed = /\b(?:says?|said|claims?|according to|reports?|announced|states?|estimates?|its own|their own|per)\b/i;
    const unattributed = sentences.filter((x) => vendorNumber.test(x) && !attributed.test(x));
    add(
      "Vendor claims attributed",
      unattributed.length ? "warn" : "pass",
      unattributed.length ? `"${unattributed[0].slice(0, 120)}${unattributed[0].length > 120 ? "…" : ""}"` : "performance numbers are attributed or absent"
    );
    const PROVIDERS = /\b(jupiter|okx(?: dex)?|dflow|hashflow)\b/gi;
    const listed = sentences.filter(
      (x) => x.toLowerCase().includes(SITE_NAME.toLowerCase()) && new Set((x.match(PROVIDERS) || []).map((m) => m.toLowerCase().replace(/ dex$/, ""))).size >= 3
    );
    add(
      "Provider list",
      listed.length ? "warn" : "pass",
      listed.length ? `lists ${SITE_NAME}'s routing providers; say "multiple routing providers (Jupiter among them)", the list changes` : "no provider list"
    );
    const REPOST = [/tradingview\.com\/news\//i, /finance\.yahoo\.com/i, /markets\.businessinsider\.com/i, /marketscreener\.com/i, /investing\.com\/news/i, /benzinga\.com/i];
    const reposts = external.filter((l) => REPOST.some((re) => re.test(l.url)));
    add(
      "Primary sources",
      reposts.length ? "warn" : "pass",
      reposts.length ? `repost linked: ${reposts.map((l) => new URL(l.url).host).join(", ")}; link the original announcement instead` : "no reposts linked"
    );
  }

  // Style rules
  const full = `${d.title}\n${d.subtitle || ""}\n${meta}\n${body}`;
  const dashes = (full.match(/[—–]/g) || []).length;
  add("No em or en dashes", dashes ? "fail" : "pass", dashes ? `${dashes} found` : "none");
  const lower = full.toLowerCase();
  const banned = BANNED_PHRASES.filter((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(lower));
  add("No banned phrases", banned.length ? "fail" : "pass", banned.length ? banned.join(", ") : "none");

  // Length
  const wc = countWords(body);
  if (tool) {
    add("Length", wc >= 300 && wc <= 600 ? "pass" : wc >= 250 && wc <= 700 ? "warn" : "fail", `${wc} words (aim for 300 to 600)`);
    const faq = faqEntries(body).length;
    add("FAQ section", faq >= 4 && faq <= 6 ? "pass" : faq ? "warn" : "fail", `${faq} question(s) under an FAQ heading (aim for 4 to 6)`);
    // Product details the writer couldn't verify are marked [CONFIRM: ...] for the developers.
    const confirms = (body.match(/\[CONFIRM:/g) || []).length;
    add(
      "Details to confirm",
      confirms ? "warn" : "pass",
      confirms ? `${confirms} [CONFIRM] note(s) for the developers to check and remove before shipping` : "none marked"
    );
  } else {
    const target = a.lengthWords && a.lengthWords > 0 ? a.lengthWords : a.type === "support" ? 650 : 1200;
    // The Key Takeaways and FAQ blocks are required house style, not part of the target.
    const main = countWords(body.replace(/^## [^\n]*(key takeaways|faq|frequently asked)[\s\S]*?(?=^## |(?![\s\S]))/gim, ""));
    const off = Math.abs(main - target) / target;
    add("Length", off <= 0.1 ? "pass" : off <= 0.25 ? "warn" : "fail", `${main} words excluding takeaways and FAQ (target ${target}); ${wc} in total`);
  }

  // Keyword coverage
  if (cluster) {
    const sec = cluster.secondary;
    const covered = sec.filter((k) => k.covered).length;
    add(
      "Secondary keyword coverage",
      !sec.length || covered / sec.length >= 0.5 ? "pass" : "warn",
      `${covered}/${sec.length} secondary keywords used`
    );
  }

  if (tool) return checks;

  // The page the article was commissioned to send readers to must actually be linked.
  if (a.destination) {
    const dest = a.destination.replace(/\/+$/, "").toLowerCase();
    const linked = all.some((l) => l.url.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase() === dest);
    add("Links to its destination", linked ? "pass" : "fail", linked ? a.destination : `no link to ${a.destination}`);
  }

  // /learn house order (team review of MR !19): a closing call to action in its own section
  // before Key Takeaways, and for a rewrite the live page's figures and FAQ questions kept.
  if (site.learnGuide) {
    const secs = [...body.matchAll(/^## (.+)$/gm)].map((m) => ({ title: m[1], at: m.index! }));
    const isBlock = (t: string) => /key takeaways|faq|frequently asked/i.test(t);
    const firstBlock = secs.findIndex((s) => isBlock(s.title));
    const closingSec = firstBlock > 0 ? secs[firstBlock - 1] : firstBlock < 0 ? secs[secs.length - 1] : undefined;
    const closingText = closingSec ? body.slice(closingSec.at, firstBlock > 0 ? secs[firstBlock].at : undefined) : "";
    const appLink = (l: { url: string }) => isBrandLink(l.url) && !new URL(l.url).pathname.startsWith("/learn/");
    const hasCta = Boolean(closingSec) && links(closingText).some(appLink);
    const faqSec = secs.find((s) => /faq|frequently asked/i.test(s.title));
    const afterFaq = faqSec ? body.slice(faqSec.at) : "";
    const lastEntry = Math.max(afterFaq.lastIndexOf("\n### "), afterFaq.lastIndexOf("\n**"));
    const entryOn = lastEntry >= 0 ? afterFaq.slice(lastEntry) : "";
    const tail = entryOn.split(/\n\s*\n/).slice(entryOn.startsWith("\n### ") ? 2 : 1).join("\n\n");
    const productInFaq = links(tail).some(appLink);
    add(
      "Closing call to action",
      productInFaq ? "fail" : hasCta ? "pass" : "warn",
      productInFaq
        ? "the product mention sits inside the FAQ; move it into a closing section before Key Takeaways"
        : hasCta
          ? `"${closingSec!.title}" links the app before Key Takeaways`
          : "no closing section with a link to the app before Key Takeaways"
    );
  }
  if (site.original) {
    const have = new Set(figureSrcs(body));
    const lost = site.original.figures.map(figureSrc).filter((s) => !have.has(s));
    add("Figures kept", lost.length ? "fail" : "pass", lost.length ? `missing: ${lost.join(", ")}` : `${site.original.figures.length} figure(s) from the live page kept`);
    const gone = missingFaq(body, site.original);
    add(
      "FAQ questions kept",
      gone.length ? "fail" : "pass",
      gone.length ? `missing: ${gone.map((f) => `"${f.question}"`).join(", ")}` : `${site.original.faq.length} question(s) from the live page kept`
    );
  }

  // Site structure
  add(
    "Internal links",
    !site.candidates.length ? "pass" : internal.length >= 2 ? "pass" : internal.length === 1 ? "warn" : "fail",
    site.candidates.length
      ? `${internal.length} link(s) to your other articles (aim for 2 or 3)`
      : "no related published articles to link to yet"
  );
  // Support articles exist to point at the guides, so overlapping with them is the point.
  if (a.type !== "support") add(
    "Unique topic",
    site.similar.length ? "warn" : "pass",
    site.similar.length ? `overlaps with: ${site.similar.slice(0, 3).map((t) => `"${t}"`).join(", ")}` : "no other article targets this topic"
  );
  return checks;
}

const score = (checks: SeoCheck[]) =>
  Math.max(0, 100 - checks.reduce((s, c) => s + (c.status === "fail" ? 10 : c.status === "warn" ? 4 : 0), 0));

// Checks the fix step is allowed to act on. Titles stay as written (they may have been set by hand).
const FIXABLE = new Set([
  "Meta description length",
  "Keyword in meta description",
  "Keyword in first 100 words",
  "Keyword in an H2",
  "Single H1 (the title)",
  "Heading hierarchy",
  "Descriptive anchor text",
  `${SITE_NAME} mentions`,
  "Independent voice",
  "No em or en dashes",
  "No banned phrases",
  "Secondary keyword coverage",
  "Internal links",
  "Links to its destination",
  `Links to a ${SITE_NAME} tool page`,
  `${SITE_NAME} named with Solana`,
  "No price claims",
  "No financial advice",
  "No aggregator verdict",
  "FAQ section",
  "Closing call to action",
  "No dated figures",
  "Vendor claims attributed",
  "Provider list",
]);

async function fixArticle(
  d: Draft,
  primary: string,
  issues: SeoCheck[],
  missing: string[],
  candidates: { title: string; url: string }[],
  kind: "article" | "tool-page"
): Promise<Draft> {
  const needsLinks = issues.some((c) => c.label === "Internal links");
  const dest = issues.find((c) => c.label === "Links to its destination")?.detail.replace(/^no link to /, "");
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 32000,
    system: buildSystemPrompt("json", kind),
    messages: [
      {
        role: "user",
        content:
          "An SEO check found problems with this article. Edit it to fix them, making the smallest changes that work.\n\n" +
          `Primary keyword: ${primary}\n\nProblems:\n${issues.map((c) => `- ${c.label}: ${c.detail}`).join("\n")}\n` +
          (missing.length
            ? `\nSecondary keywords the article doesn't use yet (work in only those that fit naturally, for example in a subheading or a sentence; skip any that would read forced): ${missing.join(", ")}\n`
            : "") +
          (needsLinks && candidates.length
            ? "\nRelated articles from the same site. Add links to 2 or 3 of them where they genuinely help the reader, inside existing " +
              "sentences or with one short new sentence, using descriptive anchor text and the URLs exactly as given:\n" +
              candidates.map((c) => `- ${c.title}: ${c.url}`).join("\n") +
              "\n"
            : "") +
          (dest ? `\nThis article must link to ${dest} at least once, in the body, with descriptive anchor text, as the main place to go deeper on the topic.\n` : "") +
          (issues.some((c) => c.label === "Closing call to action")
            ? "\nAdd a short closing section right before Key Takeaways: a ## heading in the style of \"Ready to Make Your First Swap?\" and two or three sentences that end with a link to the swap.io page this article supports (reuse a swap.io URL already in the article). If a product paragraph sits after the FAQ, move it into this section.\n"
            : "") +
          (issues.some((c) => c.label === "No dated figures")
            ? "\nReword any figure pinned to a date into durable wording (for example \"tens of billions of dollars in DEX volume every month\"), keeping its source link. This is the one place you may change a figure.\n"
            : "") +
          (issues.some((c) => c.label === "Vendor claims attributed")
            ? "\nAttribute every performance number to the company that published it (\"Jupiter says ...\") and make clear it is the company's own figure.\n"
            : "") +
          (issues.some((c) => c.label === "Provider list")
            ? `\nReplace the list of ${SITE_NAME}'s routing providers with "multiple routing providers (Jupiter among them)".\n`
            : "") +
          "\nRules:\n" +
          `- Keep the title exactly as it is: "${d.title}".\n` +
          "- Keep every fact, figure, date, quote and link as written (the rewordings asked for above are the only exceptions). Don't add new facts, figures or sources, and don't add links other than the related articles listed above.\n" +
          "- Keep the structure, voice and length. Don't rewrite paragraphs that have no problem.\n" +
          "- The meta description must be 150 to 160 characters and include the primary keyword.\n\n" +
          `Article:\n${JSON.stringify({
            title: d.title,
            subtitle: d.subtitle || "",
            description: d.metaDescription || "",
            tags: d.tags,
            body: d.contentMarkdown,
          })}`,
      },
    ],
    output_config: { format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
  }, { timeout: 10 * 60_000 }); // explicit timeout: see generator.ts
  if (res.stop_reason === "max_tokens") throw new Error("the fix ran out of room");
  const out = JSON.parse(extractText(res.content)) as { subtitle: string; description: string; tags: string[]; body: string };
  return {
    title: d.title,
    subtitle: out.subtitle.trim() || d.subtitle,
    metaDescription: out.description.trim() || d.metaDescription,
    tags: out.tags.map((t) => t.trim()).filter(Boolean).length ? out.tags.map((t) => t.trim()).filter(Boolean) : d.tags,
    contentMarkdown: out.body.trim(),
  };
}

/**
 * Models count characters badly, so a meta description that's still off after the fix
 * gets its own short retries, each measured in code.
 */
async function fixMeta(d: Draft, primary: string): Promise<string | undefined> {
  let last = d.metaDescription || "";
  for (let i = 0; i < 3; i++) {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 300,
      system:
        "You write meta descriptions for search results. Plain text only, no quotes. Never use em or en dashes. " +
        `Avoid these words: ${BANNED_PHRASES.join(", ")}.`,
      messages: [
        {
          role: "user",
          content:
            `Article title: ${d.title}\nPrimary keyword: ${primary}\nCurrent description (${last.length} characters): ${last || "(none)"}\n\n` +
            "Write a meta description of 150 to 160 characters (count them) that includes the primary keyword and reads " +
            "like a person wrote it. Reply with the description only.",
        },
      ],
    });
    const meta = extractText(res.content).replace(/^["']|["']$/g, "").trim();
    if (meta.length >= 150 && meta.length <= 160 && contains(meta, primary) && !/[—–]/.test(meta)) return meta;
    if (meta) last = meta;
  }
  return undefined;
}

// ── step 3: schema ────────────────────────────────────────────────────────────

/** FAQ entries from an explicit FAQ section: H3 questions under an H2 that says FAQ. */
function faqEntries(md: string): { q: string; a: string }[] {
  const lines = md.split(/\r?\n/);
  const out: { q: string; a: string }[] = [];
  let inFaq = false;
  let current: { q: string; a: string[] } | null = null;
  const flush = () => {
    if (current && current.a.join(" ").trim()) out.push({ q: current.q, a: plainText(current.a.join(" ")).replace(/\s+/g, " ").trim() });
    current = null;
  };
  for (const line of lines) {
    const h = line.match(/^(#{2,3})\s+(.+)$/);
    if (h && h[1] === "##") {
      flush();
      inFaq = /\bfaqs?\b|frequently asked/i.test(h[2]);
      continue;
    }
    if (!inFaq) continue;
    if (h && h[1] === "###") {
      flush();
      if (h[2].trim().endsWith("?")) current = { q: h[2].trim(), a: [] };
      continue;
    }
    if (current) current.a.push(line);
  }
  flush();
  return out;
}

function buildSchema(d: Draft, a: Article, cluster?: KeywordCluster): Record<string, unknown>[] {
  const org = { "@type": "Organization", name: SITE_NAME, url: SITE_URL };
  const keywords = cluster ? [cluster.primary, ...cluster.secondary.map((k) => k.keyword)] : d.tags;
  const faq = faqEntries(d.contentMarkdown);
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };

  // Tool page copy: the page is the app itself. FAQ markup is for clarity; Google limits FAQ rich results.
  if (a.type === "tool-page") {
    const path = a.topic.startsWith("/") ? a.topic : "";
    return [
      {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: d.title,
        url: `${SITE_URL}${path}`,
        ...(d.metaDescription ? { description: d.metaDescription } : {}),
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        publisher: org,
      },
      ...(faq.length >= 2 ? [faqSchema] : []),
    ];
  }

  const article: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": a.type === "news" ? "NewsArticle" : "BlogPosting",
    headline: d.title.slice(0, 110),
    ...(d.metaDescription ? { description: d.metaDescription } : {}),
    keywords: [...new Set(keywords)].join(", "),
    articleSection: a.type === "deep-dive" ? "Protocol deep-dive" : a.type[0].toUpperCase() + a.type.slice(1),
    wordCount: countWords(d.contentMarkdown),
    inLanguage: "en",
    datePublished: a.createdAt,
    dateModified: new Date().toISOString(),
    author: org,
    publisher: org,
  };
  return faq.length >= 2 ? [article, faqSchema] : [article];
}

// ── the pass ──────────────────────────────────────────────────────────────────

export async function optimizeArticle(a: Article): Promise<Draft & { wordCount: number; seo: SeoReport }> {
  const notes: string[] = [];
  // A single keyword phrase is a fixed target; a comma list is only a hint for the cluster step.
  const knownPrimary = a.keywords?.trim() && !a.keywords.includes(",") ? a.keywords.trim() : undefined;

  // 1. Keyword cluster
  let cluster: KeywordCluster | undefined;
  try {
    cluster = await clusterKeywords(a, knownPrimary);
  } catch (err) {
    notes.push(`Keyword cluster skipped: ${err instanceof Error ? err.message : String(err)}`);
  }
  const primary = cluster?.primary || knownPrimary || a.tags[0] || a.title;

  // 2. SEO check, with one fix attempt if anything fixable fails
  let draft: Draft = {
    title: a.title,
    subtitle: a.subtitle,
    metaDescription: a.metaDescription,
    tags: a.tags,
    contentMarkdown: a.contentMarkdown,
  };
  // A rewrite of a live /learn guide must keep that page's figures and FAQ entries; the page is read again here.
  const isRefresh = /\/learn\//.test(a.topic);
  const original = isRefresh ? await (await import("./refresh.js")).fetchLearnPage(a.topic).then(pageSummary).catch(() => undefined) : undefined;
  const learnGuide = isRefresh || (process.env.PRIMARY_PUBLISHER === "learn" && (a.type === "educational" || a.type === "deep-dive"));
  if (original) draft.contentMarkdown = keepOriginalBlocks(draft.contentMarkdown, original);
  const site: SiteContext = {
    own: ownUrls(),
    candidates: linkCandidates(a, cluster ? [cluster.primary, ...cluster.secondary.map((k) => k.keyword)] : [primary]),
    similar: findSimilar([a.title, primary], a.id).map((s) => s.article.title),
    original,
    learnGuide,
  };
  let checks = checkArticle(draft, a, primary, cluster, site);
  let revised = false;
  const issues = checks.filter((c) => FIXABLE.has(c.label) && (c.status === "fail" || (c.status === "warn" && c.label !== "Heading hierarchy")));
  const missing = cluster?.secondary.filter((k) => !k.covered).map((k) => k.keyword) ?? [];
  if (issues.length) {
    try {
      const fixed = await fixArticle(draft, primary, issues, missing, site.candidates, a.type === "tool-page" ? "tool-page" : "article");
      // Re-measure coverage on the fixed text, then keep the fix only if it scores better
      // and didn't shrink or bloat the article.
      const fixedCluster = cluster && {
        ...cluster,
        secondary: cluster.secondary.map((k) => ({ ...k, covered: contains(plainText(`${fixed.title}\n${fixed.contentMarkdown}`), k.keyword) })),
        supporting: cluster.supporting.map((k) => ({ ...k, covered: contains(plainText(`${fixed.title}\n${fixed.contentMarkdown}`), k.keyword) })),
      };
      if (original) fixed.contentMarkdown = keepOriginalBlocks(fixed.contentMarkdown, original);
      const fixedChecks = checkArticle(fixed, a, primary, fixedCluster, site);
      const sizeChange = Math.abs(countWords(fixed.contentMarkdown) - countWords(draft.contentMarkdown)) / countWords(draft.contentMarkdown);
      if (score(fixedChecks) > score(checks) && sizeChange <= 0.15) {
        draft = fixed;
        checks = fixedChecks;
        cluster = fixedCluster;
        revised = true;
        notes.push(`Fixed: ${issues.map((c) => c.label).join(", ")}.`);
      } else {
        notes.push("A fix was attempted but didn't improve the article, so the original was kept.");
      }
    } catch (err) {
      notes.push(`Fix step skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const metaCheck = checks.find((c) => c.label === "Meta description length");
  if (metaCheck && metaCheck.status !== "pass") {
    try {
      const meta = await fixMeta(draft, primary);
      if (meta) {
        draft = { ...draft, metaDescription: meta };
        checks = checkArticle(draft, a, primary, cluster, site);
        revised = true;
        notes.push("Rewrote the meta description to 150 to 160 characters.");
      } else {
        notes.push("Couldn't get the meta description to 150 to 160 characters; adjust it by hand.");
      }
    } catch (err) {
      notes.push(`Meta description fix skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Schema, from the final text
  const schema = buildSchema(draft, a, cluster);
  checks.push({
    label: "Structured data (JSON-LD)",
    status: "pass",
    detail: schema.map((s) => s["@type"]).join(" + "),
  });
  notes.push("Canonical and Open Graph tags are set by each publishing platform, not the article.");

  return {
    ...draft,
    wordCount: countWords(draft.contentMarkdown),
    seo: { score: score(checks), checks, cluster, schema, revised, notes, optimizedAt: new Date().toISOString() },
  };
}

// ── queue ─────────────────────────────────────────────────────────────────────

const inFlight = new Map<string, Promise<Article | undefined>>();

/** Run the SEO pass on a stored article and save it as a draft. Safe to call twice. */
export function optimizeAndSave(id: string): Promise<Article | undefined> {
  const running = inFlight.get(id);
  if (running) return running;
  const job = (async () => {
    const a = store.get(id);
    if (!a || a.status !== "optimizing") return a;
    try {
      const r = await optimizeArticle(a);
      console.log(`✓ SEO pass: ${r.title} (${r.seo.score}/100${r.seo.revised ? ", revised" : ""})`);
      return store.update(id, { ...r, status: "draft" });
    } catch (err) {
      // Never strand an article: show it as a draft and say the pass failed.
      const message = err instanceof Error ? err.message : String(err);
      console.error(`✗ SEO pass failed for ${id}:`, message);
      return store.update(id, {
        status: "draft",
        seo: { score: 0, checks: [], schema: [], revised: false, notes: [`SEO pass failed: ${message}`], optimizedAt: new Date().toISOString() },
      });
    }
  })().finally(() => inFlight.delete(id));
  inFlight.set(id, job);
  return job;
}

/**
 * Picks up articles waiting for the SEO pass: ones imported by the /article command
 * (scripts/import-article.mjs) and ones cut off by a restart.
 */
export function startOptimizerSweep(intervalMs = 10_000): void {
  const sweep = () => {
    for (const a of store.listByStatus("optimizing")) void optimizeAndSave(a.id);
  };
  sweep();
  setInterval(sweep, intervalMs).unref();
}
