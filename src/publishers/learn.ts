import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL, buildSystemPrompt, client, extractText } from "../generator.js";
import { store } from "../store.js";
import type { Article } from "../types.js";
import type { Publisher, PublishResult } from "./types.js";

/**
 * swap.io /learn: the original home for every guide. /learn is the Astro Starlight site in
 * the swap-io-astro-docs repo (git.kryptonhub.com), and its CLAUDE.md sets the workflow this
 * publisher follows: branch off fresh `develop`, add `src/content/docs/<slug>.md` in the
 * house format (plus a sidebar line in astro.config.mjs for a new guide), `pnpm build`,
 * commit in conventional style, push, open a merge request into `develop`. The team merges
 * it (CI deploys to swapio.dev/learn) and later promotes develop to main (swap.io/learn).
 *
 * Setup: clone the repo to LEARN_REPO_DIR and put a GitLab login in .env (GITLAB_TOKEN, or
 * GITLAB_USERNAME + GITLAB_PASSWORD). LEARN_DRY_RUN=1 does everything except push and MR.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT = join(__dirname, "..", "..");
const REPO_DIR = process.env.LEARN_REPO_DIR || join(PROJECT, "repos", "swap-io-astro-docs");
const GITLAB_URL = (process.env.GITLAB_URL || "https://git.kryptonhub.com").replace(/\/$/, "");
const GITLAB_PROJECT = process.env.GITLAB_PROJECT || "swap.io/swap-io-astro-docs";
const TARGET_BRANCH = process.env.LEARN_TARGET_BRANCH || "develop";
const DRY_RUN = process.env.LEARN_DRY_RUN === "1";
const SKIP_BUILD = process.env.LEARN_SKIP_BUILD === "1";
export const LEARN_BASE = (process.env.LEARN_BASE_URL || "https://swap.io/learn").replace(/\/$/, "");
const STAGING_BASE = (process.env.LEARN_STAGING_URL || "https://swapio.dev/learn").replace(/\/$/, "");
const DOCS_DIR = join(REPO_DIR, "src", "content", "docs");

type Category = "getting-started" | "execution" | "safety" | "comparisons";

// How a content-plan cluster maps onto the site's categories, icons and nav labels.
const CLUSTER_META: Record<string, { category: Category; emoji: string; label: string; difficulty: string }> = {
  "wallet-cleanup": { category: "getting-started", emoji: "🧹", label: "Reclaiming rent", difficulty: "beginner" },
  troubleshooting: { category: "execution", emoji: "🛠️", label: "Failed swaps", difficulty: "beginner" },
  "quote-comparison": { category: "comparisons", emoji: "🔍", label: "Comparing quotes", difficulty: "intermediate" },
  security: { category: "safety", emoji: "🔐", label: "Custody & safety", difficulty: "beginner" },
  "order-types": { category: "execution", emoji: "🎯", label: "Order types", difficulty: "intermediate" },
  "how-to": { category: "getting-started", emoji: "🧭", label: "Basics", difficulty: "beginner" },
};
const CATEGORY_ICON: Record<Category, string> = { "getting-started": "compass", execution: "route", safety: "shield-alert", comparisons: "scale" };
const CATEGORY_KEY: Record<Category, string> = {
  "getting-started": "CATEGORIES['getting-started']",
  execution: "CATEGORIES.execution",
  safety: "CATEGORIES.safety",
  comparisons: "CATEGORIES.comparisons",
};

// Emoji for a ## heading, from its wording (the house style puts one in front of every section).
const HEADING_EMOJI: [RegExp, string][] = [
  [/key takeaways/i, "✅"],
  [/faq|frequently asked/i, "❓"],
  [/checklist|before you (retry|start|confirm)/i, "📋"],
  [/why it matters|matters/i, "💡"],
  [/what (is|are|happens|the|a)\b|explained|mean/i, "📘"],
  [/^ready\b|\bget started\b|\btry it\b|\bnext step\b|\bstart swapping\b/i, "🚀"],
  [/\bstep|how to|how it works|process/i, "🔄"],
  [/fail|fix|troubleshoot|mistake/i, "🛠️"],
  [/risk|safe|secur|custod|phishing|scam|careful/i, "🛡️"],
  [/compar|versus|\bvs\b|which one/i, "⚖️"],
  [/route|routing|aggregator|hop/i, "🗺️"],
  [/slippage|impact|tolerance/i, "🎚️"],
  [/fee|cost|rent|price|quote|rate/i, "💸"],
  [/wallet|account|token/i, "👛"],
  [/change|new|next|watch|future|ahead|2026|2027/i, "🔭"],
  [/trade|trading|swap/i, "🔁"],
];
const FALLBACK_EMOJI = ["🔹", "🔸", "📌", "🧩", "🧭", "📎"];

/** One emoji per ## heading, each used once per page where the wording allows. */
function emojiPicker() {
  const used = new Set<string>();
  return (h: string) => {
    const matches = HEADING_EMOJI.filter(([re]) => re.test(h)).map(([, e]) => e);
    const pick = [...matches, ...FALLBACK_EMOJI].find((e) => !used.has(e)) ?? "🔹";
    used.add(pick);
    return pick;
  };
}
const startsWithEmoji = (s: string) => /^\p{Extended_Pictographic}/u.test(s);

const HOUSE_SCHEMA = {
  type: "object",
  properties: {
    takeaways: { type: "array", items: { type: "string" } },
    faq: {
      type: "array",
      items: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" } }, required: ["question", "answer"], additionalProperties: false },
    },
  },
  required: ["takeaways", "faq"],
  additionalProperties: false,
} as const;

/**
 * Adds "## Key Takeaways" and "## Frequently Asked Questions" when the article has neither,
 * written from the article itself (no new facts), and saves them so every platform matches.
 */
async function ensureHouseBlocks(a: Article): Promise<Article> {
  const hasTakeaways = /^## .*key takeaways/im.test(a.contentMarkdown);
  const hasFaq = /^## .*(faq|frequently asked)/im.test(a.contentMarkdown);
  if (hasTakeaways && hasFaq) return a;
  const res = await client.messages.create(
    {
      model: MODEL,
      max_tokens: 2000,
      system: buildSystemPrompt("json"),
      messages: [
        {
          role: "user",
          content:
            "From this article only (no new facts, figures or claims), write the two closing blocks its site requires:\n" +
            "- takeaways: 4 to 6 one-sentence key takeaways.\n" +
            "- faq: 4 to 6 questions a reader would type into Google about this topic, each answered in one to three plain sentences from the article. " +
            "Questions end with a question mark. No em or en dashes.\n\n" +
            `Title: ${a.title}\n\n${a.contentMarkdown}`,
        },
      ],
      output_config: { format: { type: "json_schema", schema: HOUSE_SCHEMA } },
    },
    { timeout: 5 * 60_000 }
  );
  const out = JSON.parse(extractText(res.content)) as { takeaways: string[]; faq: { question: string; answer: string }[] };
  const blocks = [
    ...(hasTakeaways ? [] : [`## Key Takeaways\n\n${out.takeaways.map((t) => `- ${t.trim()}`).join("\n")}`]),
    ...(hasFaq ? [] : [`## Frequently Asked Questions\n\n${out.faq.map((f) => `### ${f.question.trim()}\n\n${f.answer.trim()}`).join("\n\n")}`]),
  ].join("\n\n");
  // A closing paragraph that links to the product becomes its own section (see below).
  const paras = a.contentMarkdown.trim().split(/\n\s*\n/);
  const last = paras[paras.length - 1];
  const closing = /https?:\/\/(?:www\.)?swap\.io\//i.test(last) && !/^#/.test(last) && !last.includes("/learn/") ? paras.pop()! : undefined;
  // House order: closing call to action (its own ## section), then Key Takeaways, then the FAQ.
  // A bare closing paragraph after the FAQ renders as an FAQ answer (team review of MR !19).
  const cta = closing ? `## Ready to Try It?\n\n${closing}` : undefined;
  const contentMarkdown = [...paras, ...(cta ? [cta] : []), blocks].join("\n\n") + "\n";
  const wordCount = contentMarkdown.split(/\s+/).filter(Boolean).length;
  return store.update(a.id, { contentMarkdown, wordCount }) ?? { ...a, contentMarkdown, wordCount };
}

/** URL slug: the existing path for a refreshed guide, else the title cut at a word boundary. */
export function learnSlug(a: Article): string {
  const existing = a.topic.match(/\/learn\/([a-z0-9-]+)\/?$/i);
  if (existing) return existing[1];
  const s = a.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return s.length <= 60 ? s : s.slice(0, 60).replace(/-[^-]*$/, "");
}

// ── markdown conversion ───────────────────────────────────────────────────────

/** The article body in the repo's house format: emoji headings, relative links, <details> FAQ. */
export function learnBody(md: string): string {
  let body = md.trim();
  // Links to other guides are relative, never absolute (absolute links break the language
  // fallback copies). Pages are served at /learn/<slug>/ with a trailing slash, so the link must
  // climb one level: "../<slug>/". "./<slug>/" resolves to /learn/<this-page>/<slug>/ and 404s
  // (staging check of the How to Swap guide, Oct 2026). A bare "./<slug>/" is rewritten too.
  body = body.replace(/\]\(https?:\/\/(?:www\.)?swap(?:\.io|io\.dev)\/learn\/([a-z0-9-]+)\/?(?:[?#][^)]*)?\)/gi, "](../$1/)");
  body = body.replace(/\]\((?:\.\/|\/learn\/)([a-z0-9-]+)\/?\)/gi, "](../$1/)");
  // Images are site paths (/learn/images/...), never the full URL.
  body = body.replace(/https?:\/\/(?:www\.)?swap\.io(\/learn\/images\/)/gi, "$1");
  // Drop horizontal rules and any syndication footer.
  body = body.replace(/^\s*(?:---|\*\*\*|___)\s*$/gm, "").replace(/\n\*Originally published at[^\n]*\*\s*$/i, "");
  // Emoji in front of every ## heading.
  const pickEmoji = emojiPicker();
  body = body.replace(/^## (.+)$/gm, (_, h: string) => (startsWithEmoji(h.trim()) ? `## ${h.trim()}` : `## ${pickEmoji(h)} ${h.trim()}`));
  body = convertFaq(body);
  body = hoistTrailingCta(body);
  return body.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/**
 * Anything after the last FAQ answer (usually the product call to action) renders as part of
 * the FAQ. It moves into its own closing section before Key Takeaways, which is the house
 * order: closing call to action, Key Takeaways, FAQ (team review of MR !19).
 */
function hoistTrailingCta(body: string): string {
  const faqAt = body.search(/^## [^\n]*(?:faq|frequently asked)/im);
  const lastClose = body.lastIndexOf("</details>");
  if (faqAt < 0 || lastClose < faqAt) return body;
  const cut = lastClose + "</details>".length;
  const trailing = body.slice(cut).trim();
  if (!trailing || /^## /m.test(trailing)) return body;
  const rest = body.slice(0, cut).trimEnd() + "\n";
  const section = `## 🚀 Ready to Try It?\n\n${trailing}\n\n`;
  const takeaways = rest.search(/^## [^\n]*key takeaways/im);
  const at = takeaways >= 0 ? takeaways : faqAt;
  return rest.slice(0, at) + section + rest.slice(at);
}

/** Turn a "## FAQ" section's questions (### or bold lines) into the site's <details> blocks. */
function convertFaq(body: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => /^## .*?(faq|frequently asked)/i.test(l));
  if (start < 0) return body;
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  const section = lines.slice(start + 1, end).join("\n").trim();
  const blocks = section.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const qa: { q: string; a: string[] }[] = [];
  const intro: string[] = [];
  const trailing: string[] = [];
  for (const b of blocks) {
    const q = b.match(/^###\s+(.+?)\s*$/m) || b.match(/^\*\*(.+?\?)\*\*\s*$/m) || b.match(/^\*\*(.+?\?)\*\*\s*\n([\s\S]*)$/);
    if (q) {
      const rest = b.replace(q[0], "").trim();
      qa.push({ q: q[1].trim(), a: rest ? [rest] : [] });
    } else if (qa.length) {
      // A closing call to action after the last answer stays a paragraph after the FAQ.
      if (/https?:\/\/(?:www\.)?swap\.io\//i.test(b) && !/\.\/[a-z0-9-]+\//.test(b) && qa[qa.length - 1].a.length) trailing.push(b);
      else qa[qa.length - 1].a.push(b);
    } else intro.push(b);
  }
  if (!qa.length) return body;
  const details = qa
    .map(
      (x, i) =>
        `<details class="learn-faq"${i === 0 ? " open" : ""}>\n<summary>${x.q.replace(/\*\*/g, "")}</summary>\n\n${x.a.join("\n\n") || "See the guide above."}\n\n</details>`
    )
    .join("\n\n");
  const rebuilt = [lines[start], ...(intro.length ? [intro.join("\n\n")] : []), details, ...trailing].join("\n\n");
  return [...lines.slice(0, start), rebuilt, ...lines.slice(end)].join("\n");
}

// ── frontmatter ───────────────────────────────────────────────────────────────

function parseFrontmatter(file: string): { fm: string; body: string } | undefined {
  const m = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  return m ? { fm: m[1], body: m[2] } : undefined;
}

const yamlString = (s: string) => JSON.stringify(s);

function nextOrder(): number {
  let max = 0;
  for (const f of readdirSync(DOCS_DIR).filter((f) => f.endsWith(".md"))) {
    const fm = parseFrontmatter(join(DOCS_DIR, f))?.fm ?? "";
    const o = Number(fm.match(/^order:\s*(\d+)/m)?.[1]);
    if (o > max) max = o;
  }
  return max + 1;
}

interface LearnMeta {
  cluster?: string; // content-plan cluster id, decides category/emoji/label
}

/** The content-plan cluster this article covers, if any (decides its category on the site). */
async function clusterOf(a: Article): Promise<string | undefined> {
  // Imported lazily: plan.ts -> related.ts -> publishers/index.ts -> this file.
  const { planWithCoverage } = await import("../plan.js");
  return planWithCoverage().find((c) => c.keywords.some((k) => k.coveredBy?.id === a.id))?.id;
}

function buildPage(a: Article, slug: string, meta: LearnMeta): { page: string; isNew: boolean; category?: Category } {
  const description = a.metaDescription || a.subtitle || "";
  const existing = join(DOCS_DIR, `${slug}.md`);
  const body = learnBody(a.contentMarkdown);
  if (existsSync(existing)) {
    // A rewrite keeps the page's frontmatter (date, order, nav, cover); only title and description change.
    const fm = parseFrontmatter(existing)!.fm
      .replace(/^title:.*$/m, `title: ${yamlString(a.title)}`)
      .replace(/^description:.*$/m, `description: ${yamlString(description)}`);
    return { page: `---\n${fm}\n---\n\n${body}`, isNew: false };
  }
  const m = CLUSTER_META[meta.cluster ?? ""] ?? { category: "getting-started" as Category, emoji: "📘", label: shortLabel(a.title), difficulty: "beginner" };
  const fm = [
    `title: ${yamlString(a.title)}`,
    `description: ${yamlString(description)}`,
    `date: ${new Date().toISOString().slice(0, 10)}`,
    `category: ${m.category}`,
    `difficulty: ${m.difficulty}`,
    `order: ${nextOrder()}`,
    `emoji: ${yamlString(m.emoji)}`,
    "sidebar:",
    `  label: ${m.label}`,
    "  attrs:",
    `    data-icon: ${CATEGORY_ICON[m.category]}`,
  ].join("\n");
  return { page: `---\n${fm}\n---\n\n${body}`, isNew: true, category: m.category };
}

const shortLabel = (title: string) => {
  const t = title.split(/[:?(]/)[0].trim();
  return t.length <= 28 ? t : t.slice(0, 28).replace(/\s+\S*$/, "");
};

/** Add `{ slug: '<slug>' }` to the sidebar group of the article's category in astro.config.mjs. */
function addToSidebar(slug: string, category: Category): void {
  const file = join(REPO_DIR, "astro.config.mjs");
  let src = readFileSync(file, "utf8");
  if (src.includes(`slug: '${slug}'`)) return;
  const labelAt = src.indexOf(`label: ${CATEGORY_KEY[category]}`);
  if (labelAt < 0) throw new Error(`Couldn't find the ${category} group in astro.config.mjs`);
  const itemsAt = src.indexOf("items: [", labelAt);
  const open = itemsAt + "items: [".length - 1;
  let depth = 0;
  let close = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "[") depth++;
    else if (src[i] === "]" && --depth === 0) {
      close = i;
      break;
    }
  }
  if (close < 0) throw new Error("Couldn't parse the sidebar items in astro.config.mjs");
  const inner = src.slice(open + 1, close);
  const indent = (src.slice(src.lastIndexOf("\n", itemsAt) + 1).match(/^\s*/) || [""])[0];
  const items = inner
    .split(/,(?![^{]*})/)
    .map((s) => s.trim())
    .filter(Boolean);
  items.push(`{ slug: '${slug}' }`);
  const rebuilt = `[\n${items.map((it) => `${indent}\t${it},`).join("\n")}\n${indent}]`;
  src = src.slice(0, open) + rebuilt + src.slice(close + 1);
  writeFileSync(file, src, "utf8");
}

// ── git and GitLab ────────────────────────────────────────────────────────────

// Windows: spawning "git" without its extension fails, and corepack is a .cmd shim that needs a
// shell, so both binaries are resolved explicitly.
let gitBin: string | undefined;
function findGit(): string {
  if (gitBin) return gitBin;
  const candidates = [process.env.GIT_PATH, "git", "git.exe", "C:\\Program Files\\Git\\cmd\\git.exe", "/usr/bin/git"].filter(Boolean) as string[];
  for (const c of candidates) {
    if (spawnSync(c, ["--version"], { stdio: "ignore" }).status === 0) return (gitBin = c);
  }
  throw new Error("git was not found. Install Git or set GIT_PATH in .env.");
}
// The JS entry of corepack next to the node binary, so pnpm runs without a shell.
const corepackJs = join(dirname(process.execPath), "node_modules", "corepack", "dist", "corepack.js");

const git = (args: string[], opts: { quiet?: boolean } = {}) => {
  try {
    return execFileSync(findGit(), args, { cwd: REPO_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (err: any) {
    if (opts.quiet) return "";
    throw new Error(`git ${args[0]} failed: ${(err.stderr || err.message || "").toString().trim().split("\n").slice(-3).join(" ")}`);
  }
};

function authUrl(): string | undefined {
  const token = process.env.GITLAB_TOKEN?.trim();
  const user = process.env.GITLAB_USERNAME?.trim();
  const pass = process.env.GITLAB_PASSWORD?.trim();
  const host = GITLAB_URL.replace(/^https?:\/\//, "");
  if (token) return `https://oauth2:${encodeURIComponent(token)}@${host}/${GITLAB_PROJECT}.git`;
  if (user && pass) return `https://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}/${GITLAB_PROJECT}.git`;
  return undefined;
}

/** An API token: the personal token if set, else a short-lived OAuth token from the login. */
async function apiToken(): Promise<{ header: Record<string, string> } | undefined> {
  const token = process.env.GITLAB_TOKEN?.trim();
  if (token) return { header: { "PRIVATE-TOKEN": token } };
  const user = process.env.GITLAB_USERNAME?.trim();
  const pass = process.env.GITLAB_PASSWORD?.trim();
  if (!user || !pass) return undefined;
  const res = await fetch(`${GITLAB_URL}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "password", username: user, password: pass }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!json.access_token) throw new Error(`this GitLab doesn't accept a password for its API: ${json.error_description || `HTTP ${res.status}`}`);
  return { header: { Authorization: `Bearer ${json.access_token}` } };
}

async function openMergeRequest(branch: string, title: string, description: string): Promise<string | undefined> {
  const auth = await apiToken();
  if (!auth) return undefined;
  const project = encodeURIComponent(GITLAB_PROJECT);
  const headers = { ...auth.header, "Content-Type": "application/json" };
  const res = await fetch(`${GITLAB_URL}/api/v4/projects/${project}/merge_requests`, {
    method: "POST",
    headers,
    body: JSON.stringify({ source_branch: branch, target_branch: TARGET_BRANCH, title, description, remove_source_branch: true }),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 409) {
    // Already open for this branch (a re-publish): reuse it.
    const list = await fetch(`${GITLAB_URL}/api/v4/projects/${project}/merge_requests?source_branch=${encodeURIComponent(branch)}&state=opened`, {
      headers: auth.header,
      signal: AbortSignal.timeout(30_000),
    });
    const mrs = (await list.json().catch(() => [])) as { web_url?: string }[];
    return mrs[0]?.web_url;
  }
  const json = (await res.json().catch(() => ({}))) as { web_url?: string; message?: unknown };
  if (!res.ok || !json.web_url) throw new Error(`GitLab merge request failed: ${JSON.stringify(json.message || res.status)}`);
  return json.web_url;
}

// ── the publisher ─────────────────────────────────────────────────────────────

export const learnPublisher: Publisher = {
  id: "learn",
  name: "swap.io /learn (merge request)",
  meta: { site: "swap.io /learn", homepage: `${LEARN_BASE}/`, category: "Brand site (original)", cost: "Free", contact: "swap.io team (merge request)" },
  get configHint() {
    if (!existsSync(join(REPO_DIR, ".git"))) return `Clone swap-io-astro-docs to ${REPO_DIR} (or set LEARN_REPO_DIR).`;
    if (!authUrl()) return "Set GITLAB_TOKEN, or GITLAB_USERNAME and GITLAB_PASSWORD, in .env";
    return "Opens a merge request into develop; the team merges it to staging, then production.";
  },
  isConfigured: () => existsSync(join(REPO_DIR, ".git")) && Boolean(authUrl()),
  async publish(article: Article): Promise<PublishResult> {
    const slug = learnSlug(article);
    const meta: LearnMeta = { cluster: await clusterOf(article) };
    // The site's house style ends every guide with Key takeaways and an FAQ; older drafts lack them.
    article = await ensureHouseBlocks(article);
    const isRefresh = /\/learn\//.test(article.topic);
    const branch = `${isRefresh ? "docs--refresh" : "feat--article"}-${slug}`.slice(0, 80);

    // 1. Fresh develop, nothing left over from an earlier run.
    git(["fetch", "origin", TARGET_BRANCH]);
    git(["reset", "--hard"], { quiet: true });
    git(["clean", "-fd", "-e", "node_modules", "src", "astro.config.mjs"], { quiet: true });
    git(["checkout", "-B", branch, `origin/${TARGET_BRANCH}`]);

    // 2. The page, and the nav entry for a new guide.
    const { page, isNew, category } = buildPage(article, slug, meta);
    // Guide links must climb out of this page ("../<slug>/"); anything else 404s on the site.
    // Markdown links and HTML href attributes both (the Q&A blocks use <a class="learn-link" href="...">).
    const GUIDE = String.raw`(\.\/[a-z0-9-]+\/?|\/learn\/[a-z0-9-]+\/?|https?:\/\/(?:www\.)?swap(?:\.io|io\.dev)\/learn\/[a-z0-9-]+\/?)`;
    const badLinks = [...page.matchAll(new RegExp(String.raw`\]\(${GUIDE}\)|href="${GUIDE}"`, "gi"))].map((m) => m[1] || m[2]);
    if (badLinks.length) throw new Error(`Guide links in the wrong form (use ../<slug>/): ${badLinks.join(", ")}`);
    writeFileSync(join(DOCS_DIR, `${slug}.md`), page, "utf8");
    if (isNew && category) addToSidebar(slug, category);

    // 3. pnpm build: it fails on bad frontmatter and broken imports.
    if (!SKIP_BUILD) {
      try {
        const [bin, args] = existsSync(corepackJs) ? [process.execPath, [corepackJs, "pnpm", "build"]] : ["pnpm", ["build"]];
        execFileSync(bin, args, { cwd: REPO_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10 * 60_000 });
      } catch (err: any) {
        const out = `${err.stdout || ""}\n${err.stderr || ""}`.trim().split("\n").slice(-12).join("\n");
        throw new Error(`The /learn site didn't build with this page. Fix the article and try again.\n${out}`);
      }
    }

    // 4. Commit, conventional style.
    const short = article.title.split(/[:?(]/)[0].trim();
    const subject = isRefresh ? `docs: refresh the ${short} guide` : `feat: add the ${short} guide`;
    git(["add", "src/content/docs", "astro.config.mjs"]);
    git(["-c", "user.name=Article Studio", "-c", "user.email=info@swap.io", "commit", "-q", "-m", subject]);

    const staging = `${STAGING_BASE}/${slug}/`;
    const live = `${LEARN_BASE}/${slug}/`;
    const seo = article.seo;
    const description = [
      `${isRefresh ? "Rewrite of" : "New guide:"} ${live}`,
      "",
      `Drafted in Article Studio from the Oct 2026 SEO brief and reviewed there; still needs the team's review (no named author). Source of record: Article Studio${isRefresh ? "" : "; please add it to the Notion \"Swap.io Learn and FAQ pages\" too"}.`,
      "",
      `Primary keyword: ${seo?.cluster?.primary || article.keywords || "n/a"}. SEO pass: ${seo ? `${seo.score}/100` : "n/a"}.`,
      ...(seo?.checks.filter((c) => c.status !== "pass").length
        ? ["", "Open SEO notes:", ...seo!.checks.filter((c) => c.status !== "pass").map((c) => `- ${c.label}: ${c.detail}`)]
        : []),
      "",
      "Checklist from CLAUDE.md:",
      `- [x] pnpm build passes${SKIP_BUILD ? " (skipped locally)" : ""}`,
      `- [${isNew ? "x" : " "}] sidebar entry added (new guides only)`,
      "- [x] relative links to other guides",
      "- [ ] OG image generated (team)",
      `- [ ] after merge, check ${staging}`,
    ].join("\n");

    if (DRY_RUN) {
      return { reference: `Dry run: branch ${branch} committed locally in ${REPO_DIR} (not pushed). Page: src/content/docs/${slug}.md` };
    }

    // 5. Push (credentials from .env, never written to git config) and open the MR.
    const url = authUrl()!;
    // GitLab prints a "create a merge request" link on stderr; keep it as the fallback.
    // Lease against what the remote has right now (pushing to a URL leaves no tracking ref to compare with).
    const remoteSha = git(["ls-remote", url, `refs/heads/${branch}`], { quiet: true }).split(/\s/)[0] || "";
    // GitLab push options create the merge request during the push itself, with git credentials
    // alone (this instance doesn't take a password for its API). Push options can't carry
    // newlines, so the push gets a one-line description; the full one is added via the API when
    // a token is available. GitLab prints the MR's URL on stderr.
    const oneLine = description.split("\n")[0].slice(0, 500);
    const pushArgs = [
      "push",
      `--force-with-lease=refs/heads/${branch}:${remoteSha}`,
      "-o", "merge_request.create",
      "-o", `merge_request.target=${TARGET_BRANCH}`,
      "-o", `merge_request.title=${subject}`,
      "-o", `merge_request.description=${oneLine}`,
      "-o", "merge_request.remove_source_branch",
      url,
      `HEAD:refs/heads/${branch}`,
    ];
    let pushOut = "";
    try {
      const r = spawnSync(findGit(), pushArgs, { cwd: REPO_DIR, encoding: "utf8" });
      pushOut = `${r.stdout || ""}\n${r.stderr || ""}`;
      if (r.status !== 0) throw new Error(pushOut.trim().split("\n").slice(-3).join(" "));
    } catch (err: any) {
      throw new Error(`git push failed: ${err.message}`);
    }
    const createLink = `${GITLAB_URL}/${GITLAB_PROJECT}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}&merge_request%5Btarget_branch%5D=${TARGET_BRANCH}`;
    // The branch is on GitLab now, so from here nothing is allowed to fail the publish.
    let mr = pushOut.match(/https?:\/\/\S+\/-\/merge_requests\/\d+/)?.[0];
    let note = "";
    try {
      // With a token: open it (or find the one the push created) and attach the full description.
      if (process.env.GITLAB_TOKEN?.trim()) mr = (await openMergeRequest(branch, subject, description)) ?? mr;
    } catch (err) {
      note = ` (${err instanceof Error ? err.message : String(err)})`;
    }
    return {
      reference: mr
        ? `Merge request ${mr} for the team's review. Staging after merge: ${staging}. Goes live at ${live} once promoted to production (the app watches for it).`
        : `Branch ${branch} pushed. Open the merge request here: ${createLink}${note}`,
    };
  },
};
