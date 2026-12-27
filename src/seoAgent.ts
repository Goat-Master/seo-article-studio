import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { client, extractText, MODEL } from "./generator.js";
import { recentResearch } from "./keywordResearch.js";
import { planWithCoverage } from "./plan.js";
import { googleAccessToken } from "./publishers/blogger.js";
import { liveUrl } from "./related.js";
import { BRAND, call, day, SITE } from "./searchConsole.js";
import { store } from "./store.js";

/**
 * Agent 1, the SEO agent: once a week it reads Search Console and the live swap.io pages and
 * writes a report with findings and proposals. Nothing it proposes takes effect until someone
 * accepts it on the dashboard:
 *   - a rule is appended to brand.md, which the writer reads on every article;
 *   - a keyword is added to content-plan.json, which autopilot writes from;
 *   - a change request is saved in change-requests/ for the swap.io team (the site itself is
 *     never edited).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAND_FILE = join(ROOT, "brand.md");
const PLAN_FILE = join(ROOT, "content-plan.json");
const CR_DIR = join(ROOT, "change-requests");
const SETTINGS_KEY = "seo_agent";
const WEEK_MS = 7 * 86_400_000;
const KEEP_REPORTS = 12;
const MAX_PAGES = 80;
const RULES_HEADING = "## Rules from the SEO agent";
const AGENT_CLUSTER = "seo-agent";

export type ProposalKind = "rule" | "keyword" | "change-request";

export interface Proposal {
  id: string;
  kind: ProposalKind;
  title: string;
  why: string;
  rule: string; // kind "rule": the line added to brand.md
  keyword: string; // kind "keyword"
  target: string; // kind "keyword": the /learn page or app screen it should link to
  markdown: string; // kind "change-request": the full request
  status: "open" | "accepted" | "rejected";
  decidedAt?: string;
  decidedBy?: string;
}

export interface SeoAgentReport {
  id: string;
  createdAt: string;
  window: string;
  gscError?: string;
  pagesChecked: number;
  summary: string;
  findings: { title: string; detail: string; severity: "high" | "medium" | "low" }[];
  proposals: Proposal[];
}

interface AgentState {
  lastRunAt?: string;
  lastError?: string;
  reports: SeoAgentReport[];
}

function loadState(): AgentState {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(SETTINGS_KEY) as { value: string } | undefined;
  return row ? { reports: [], ...JSON.parse(row.value) } : { reports: [] };
}

function saveState(s: AgentState): void {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    SETTINGS_KEY,
    JSON.stringify(s)
  );
}

let running: Promise<SeoAgentReport | undefined> | null = null;

export function seoAgentState() {
  const s = loadState();
  const next = s.lastRunAt ? new Date(new Date(s.lastRunAt).getTime() + WEEK_MS).toISOString() : undefined;
  return { ...s, running: !!running, nextRunAt: next };
}

// ── Search Console ─────────────────────────────────────────────────────────

interface QueryRow {
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  position: number;
  prevImpressions: number;
  prevPosition?: number;
}

async function queryPages(token: string, start: string, end: string) {
  const json = await call(token, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
    startDate: start,
    endDate: end,
    dimensions: ["query", "page"],
    rowLimit: 5000,
  });
  return (json.rows ?? []) as { keys: [string, string]; clicks: number; impressions: number; position: number }[];
}

/** Non-brand query/page pairs for the last 28 days, with the 28 days before for comparison. */
async function searchData(): Promise<{ window: string; rows: QueryRow[] }> {
  const token = await googleAccessToken();
  const [cur, prev] = [await queryPages(token, day(30), day(2)), await queryPages(token, day(58), day(31))];
  const prevBy = new Map(prev.map((r) => [r.keys.join("\u0000"), r]));
  const rows = cur
    .filter((r) => !BRAND.test(r.keys[0]))
    .map((r) => {
      const p = prevBy.get(r.keys.join("\u0000"));
      return {
        query: r.keys[0],
        page: r.keys[1],
        clicks: r.clicks,
        impressions: r.impressions,
        position: Math.round(r.position * 10) / 10,
        prevImpressions: p?.impressions ?? 0,
        prevPosition: p ? Math.round(p.position * 10) / 10 : undefined,
      };
    })
    .sort((a, b) => b.impressions - a.impressions);
  return { window: `${day(30)} to ${day(2)}`, rows };
}

// ── Live pages ─────────────────────────────────────────────────────────────

interface PageAudit {
  url: string;
  status: number;
  title?: string;
  description?: string;
  h1: string[];
  canonical?: string;
  robots?: string;
  words: number;
}

const attr = (html: string, re: RegExp) => html.match(re)?.[1]?.replace(/\s+/g, " ").trim();
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function auditPage(url: string): Promise<PageAudit> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": "DeFiArticleStudio-SEO-Agent" }, signal: AbortSignal.timeout(20_000) });
    const html = await res.text();
    const text = html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    const meta = (name: string) =>
      attr(html, new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']*)`, "i")) ??
      attr(html, new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+name=["']${name}["']`, "i"));
    return {
      url,
      status: res.status,
      title: decode(attr(html, /<title[^>]*>([^<]*)<\/title>/i) ?? "") || undefined,
      description: meta("description") && decode(meta("description")!),
      h1: [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, "").trim())),
      canonical: attr(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i),
      robots: meta("robots"),
      words: text.split(" ").filter(Boolean).length,
    };
  } catch (err) {
    return { url, status: 0, h1: [], words: 0, robots: err instanceof Error ? `fetch failed: ${err.message}` : "fetch failed" };
  }
}

/** Every <loc> in a sitemap, following one level of sitemap index. */
async function sitemapUrls(url: string): Promise<string[]> {
  const xml = await fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.text() : ""), () => "");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (!/<sitemapindex/i.test(xml)) return locs;
  return (await Promise.all(locs.map((l) => sitemapUrls(l)))).flat();
}

/** The homepage, every guide in the /learn sitemap, and the plan's and store's /learn pages as a fallback. */
async function pagesToAudit(): Promise<string[]> {
  const plan = JSON.parse(readFileSync(PLAN_FILE, "utf8"));
  const urls = new Set<string>(["https://swap.io/"]);
  for (const u of await sitemapUrls("https://swap.io/learn/sitemap-index.xml")) urls.add(u);
  for (const g of plan.existingGuides ?? []) urls.add(g.url);
  for (const a of store.list()) {
    const u = a.status === "published" ? liveUrl(a) : undefined;
    if (u?.startsWith("https://swap.io/learn/")) urls.add(u);
  }
  return [...urls].slice(0, MAX_PAGES);
}

async function auditSite(): Promise<PageAudit[]> {
  const urls = await pagesToAudit();
  const out: PageAudit[] = [];
  for (let i = 0; i < urls.length; i += 5) out.push(...(await Promise.all(urls.slice(i, i + 5).map(auditPage))));
  return out;
}

// ── The report ─────────────────────────────────────────────────────────────

const REPORT_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          detail: { type: "string" },
          severity: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: ["title", "detail", "severity"],
        additionalProperties: false,
      },
    },
    proposals: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["rule", "keyword", "change-request"] },
          title: { type: "string" },
          why: { type: "string" },
          rule: { type: "string" },
          keyword: { type: "string" },
          target: { type: "string" },
          markdown: { type: "string" },
        },
        required: ["kind", "title", "why", "rule", "keyword", "target", "markdown"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "findings", "proposals"],
  additionalProperties: false,
} as const;

const SYSTEM = `You are the SEO analyst for swap.io, a Solana swap aggregator. Each week you read its Search Console data and its live pages, and you write a short report for the team that runs its content.

What you can propose (each proposal is reviewed by a person before anything happens):
- "rule": one line added to brand.md, the rule book the article writer follows. Use it for patterns, such as a phrasing searchers use, a topic to stop writing, or a link target to favour. Put the line in "rule".
- "keyword": a keyword for the content plan, with the swap.io/learn page or app screen it should link to in "target". Only propose keywords the data supports, and not ones the plan already covers.
- "change-request": a change to swap.io itself (titles, meta descriptions, headings, page copy, internal links, technical fixes). Nobody edits the site directly; the request goes to the developers. Write the full request in "markdown": a "# " title line, then Why (with the numbers), the exact current and proposed text, and how to measure it.
Fill unused fields with an empty string.

House rules every proposal must follow:
- Never claim swap.io has the best, cheapest or lowest rates, prices or quotes, or that it beats anyone on price.
- Never frame swap.io as a "Jupiter alternative" and never rank or declare a winner among aggregators.
- Never list swap.io's routing providers; say "multiple routing providers, Jupiter among them".
- No financial advice, no named author, no dated figures on evergreen pages.
- swap.io/learn holds the original guides; app pages are not indexable, so do not propose content for them.
- Pair pages (swap.io/s/<FROM>-<TO>, e.g. /s/SOL-USDC) may be the destination of support articles about swapping that pair: you may propose pair keywords ("sol to usdc", "swap usdc to usdt") with the pair page as target. Do not propose change requests for pair pages; the team is not taking swap.io changes for now.

What the pages are:
- https://swap.io/ is the swap dashboard (the app itself). Its H1 and body text are a crawler-only block that the app replaces on first render, so users never see them; Google renders JavaScript and mostly indexes the dashboard. Its head tags (title, meta description, Open Graph) and that block can be changed without touching the dashboard. Never propose visible changes to the dashboard; that is a product decision.
- The Search Console connection belongs to Article Studio, not to swap.io. If its data is missing, say so in the summary and nothing more: it is never a finding, a proposal or a change request.
- A change already covered by a drafted change request is not proposed again, even reworded. If the page still shows the problem, it may appear as a finding that names the existing request.

How to judge the data:
- Search Console figures are averages and small numbers are noise. Do not call a trend on fewer than about 30 impressions.
- Prefer queries at positions 8 to 30 with real impressions (close to page one) and queries whose impressions grew against the previous 28 days.
- Brand searches are excluded already; ignore look-alike queries for unrelated products.
- A page with a missing or duplicate title, description or H1, a noindex, a wrong canonical, a non-200 status or very little text is a finding.
- Do not repeat proposals listed as already decided.

How to use the keyword research (collected by hand from Ubersuggest, Semrush, AnswerThePublic and Google Trends, when present):
- Search volumes: Semrush figures are usually more reliable than Ubersuggest's; when both list a term, trust Semrush. Both often under-report Solana-specific terms, so a zero is not proof nobody searches it.
- Questions people ask: good material for support articles and FAQ entries. Propose a question as a "keyword" when a /learn guide could answer it.
- Google Trends: interest is relative within one comparison (100 = the peak of the most-searched term in that comparison), so compare seeds only with others from the same search. Rising related searches show topics gaining attention; use them to time or prioritise a keyword, never as a volume figure. Ignore rising searches about prices, other chains or unrelated products.
- These are search volumes for terms near swap.io's business: a non-custodial meta-aggregator that compares quotes from multiple routing providers for token swaps on Solana. Propose "keyword" items only for terms a swap.io/learn guide could genuinely answer for that audience: swapping, routing and aggregators, slippage and price impact, fees, wallets, stablecoins, token safety, limit orders and recurring buys on Solana.
- Skip terms that are about other products or brands, other chains only, price predictions or investment advice, or that would need a "best", "cheapest" or "alternative to" framing. Never propose a term like "jupiter alternative".
- Prefer terms with meaningful monthly volume and a lower SEO difficulty (sd): a long-tail term with a few hundred searches and low difficulty beats a head term no new page can rank for. Put the volume and difficulty in "why".
- Group close variants into one proposal (the main term in "keyword", variants in "why"), and skip terms the content plan already covers.

When you quote page text, wrap it in single quotes ('like this'), never double quotation marks: double quotes cut the text off in this report format.

Keep the report short: a summary of 2 to 4 complete sentences, at most 8 findings and at most 8 proposals, the most valuable first. Plain, specific language with the numbers that justify each point.`;

function previousDecisions(s: AgentState): string {
  const lines = s.reports
    .flatMap((r) => r.proposals)
    .filter((p) => p.status !== "open")
    .slice(0, 40)
    .map((p) => `- [${p.status}] ${p.kind}: ${p.title}`);
  return lines.length ? lines.join("\n") : "(none yet)";
}

function openChangeRequests(): string {
  if (!existsSync(CR_DIR)) return "(none)";
  const titles = readdirSync(CR_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => readFileSync(join(CR_DIR, f), "utf8").match(/^#\s+(.+)$/m)?.[1] ?? f);
  return titles.length ? titles.map((t) => `- ${t}`).join("\n") : "(none)";
}

function planSummary(): string {
  return planWithCoverage()
    .map(
      (c) =>
        `- ${c.name} [${c.status}]: ` +
        c.keywords.map((k) => `${k.keyword}${k.coveredBy ? " (covered)" : ""}`).join("; ")
    )
    .join("\n");
}

function buildPrompt(gsc: { window: string; rows: QueryRow[] } | undefined, gscError: string | undefined, pages: PageAudit[]): string {
  const table = gsc
    ? [
        "| query | page | clicks | impressions | position | impressions prev 28d | position prev 28d |",
        "|---|---|---|---|---|---|---|",
        ...gsc.rows
          .slice(0, 150)
          .map((r) => `| ${r.query} | ${r.page} | ${r.clicks} | ${r.impressions} | ${r.position} | ${r.prevImpressions} | ${r.prevPosition ?? "-"} |`),
      ].join("\n")
    : `Search Console data is unavailable this week (${gscError}). Base the report on the pages alone and say so in the summary.`;
  const pageLines = pages
    .map(
      (p) =>
        `- ${p.url} | status ${p.status} | title: ${p.title ?? "MISSING"} | description: ${p.description ?? "MISSING"} | ` +
        `h1: ${p.h1.length ? p.h1.join(" / ") : "MISSING"} | canonical: ${p.canonical ?? "none"} | robots: ${p.robots ?? "none"} | ${p.words} words`
    )
    .join("\n");
  const brand = readFileSync(BRAND_FILE, "utf8");
  const kw = recentResearch();
  const research = kw.runs.length
    ? [
        `Searches run:\n${kw.runs.map((r) => `- ${r}`).join("\n")}`,
        kw.volumes.length
          ? [
              "### Search volumes",
              "| keyword | monthly volume | difficulty | cpc (USD) | source |",
              "|---|---|---|---|---|",
              ...kw.volumes.slice(0, 200).map((r) => `| ${r.keyword} | ${r.volume} | ${r.sd ?? "-"} | ${r.cpc ?? "-"} | ${r.source} |`),
            ].join("\n")
          : "",
        kw.questions.length
          ? ["### Questions people ask", ...kw.questions.slice(0, 120).map((r) => `- ${r.keyword}${r.volume ? ` (${r.volume}/mo)` : ""} [seed: ${r.relatedTo ?? r.seed}]`)].join("\n")
          : "",
        kw.trends.length
          ? [
              "### Google Trends (relative interest, no volumes)",
              ...kw.trends
                .slice(0, 120)
                .map((r) =>
                  r.kind === "seed"
                    ? `- seed "${r.keyword}": average interest ${r.interest} (vs the other seeds in the same comparison: ${r.seed})`
                    : `- ${r.kind} search for "${r.relatedTo}": ${r.keyword} (${r.change})`
                ),
            ].join("\n")
          : "",
      ]
        .filter(Boolean)
        .join("\n\n")
    : "No keyword research collected in the last 35 days.";
  return [
    `Today is ${new Date().toISOString().slice(0, 10)}. Search Console property: ${SITE}.`,
    `## Non-brand searches, last 28 days${gsc ? ` (${gsc.window})` : ""}, top 150 query/page pairs by impressions\n\n${table}`,
    `## Live pages\n\n${pageLines}`,
    `## Keyword research (last 35 days)\n\n${research}`,
    `## Content plan (keywords already planned or covered)\n\n${planSummary()}`,
    `## Change requests already drafted\n\n${openChangeRequests()}`,
    `## Already decided (do not propose again)\n\n${previousDecisions(loadState())}`,
    `## The writer's current rule book (brand.md)\n\n${brand}`,
  ].join("\n\n");
}

/** Run the agent now: gather data, ask the model for the report, store it. */
export function runSeoAgent(): Promise<SeoAgentReport | undefined> {
  if (running) return running;
  running = (async () => {
    const state = loadState();
    try {
      let gsc: Awaited<ReturnType<typeof searchData>> | undefined;
      let gscError: string | undefined;
      try {
        gsc = await searchData();
      } catch (err) {
        gscError = err instanceof Error ? err.message : String(err);
      }
      const pages = await auditSite();
      const response = await client.messages.create(
        {
          model: MODEL,
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          system: SYSTEM,
          messages: [{ role: "user", content: buildPrompt(gsc, gscError, pages) }],
          output_config: { format: { type: "json_schema", schema: REPORT_SCHEMA } },
        },
        { timeout: 10 * 60_000 }
      );
      if (response.stop_reason === "refusal") throw new Error("The model declined to write the report.");
      if (response.stop_reason === "max_tokens") throw new Error("The report ran out of room before it finished.");
      const out = JSON.parse(extractText(response.content)) as Omit<SeoAgentReport, "id" | "createdAt" | "window" | "pagesChecked"> & {
        proposals: Omit<Proposal, "id" | "status">[];
      };
      const report: SeoAgentReport = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        window: gsc?.window ?? "no Search Console data",
        gscError,
        pagesChecked: pages.length,
        summary: out.summary,
        findings: out.findings,
        proposals: out.proposals.map((p) => ({ ...p, id: randomUUID(), status: "open" as const })),
      };
      const fresh = loadState();
      saveState({ lastRunAt: report.createdAt, reports: [report, ...fresh.reports].slice(0, KEEP_REPORTS) });
      console.log(`✓ SEO agent: ${report.findings.length} finding(s), ${report.proposals.length} proposal(s)`);
      return report;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      saveState({ ...state, lastRunAt: new Date().toISOString(), lastError: msg });
      console.warn("SEO agent failed:", msg);
      return undefined;
    }
  })().finally(() => (running = null));
  return running;
}

// ── Accepting proposals ────────────────────────────────────────────────────

function addRule(rule: string): void {
  const text = readFileSync(BRAND_FILE, "utf8").trimEnd();
  const line = `- ${rule.replace(/^-\s*/, "").trim()}`;
  writeFileSync(BRAND_FILE, text.includes(RULES_HEADING) ? `${text}\n${line}\n` : `${text}\n\n${RULES_HEADING}\n${line}\n`);
}

function addKeyword(keyword: string, target: string): void {
  const plan = JSON.parse(readFileSync(PLAN_FILE, "utf8"));
  plan.clusters ??= [];
  let cluster = plan.clusters.find((c: { id: string }) => c.id === AGENT_CLUSTER);
  if (!cluster) {
    const order = Math.max(0, ...plan.clusters.map((c: { order?: number }) => c.order ?? 0)) + 1;
    cluster = { id: AGENT_CLUSTER, name: "From the SEO agent", order, status: "active", type: "support", keywords: [] };
    plan.clusters.push(cluster);
  }
  if (!cluster.keywords.some((k: string | { keyword: string }) => (typeof k === "string" ? k : k.keyword) === keyword)) {
    cluster.keywords.push(target ? { keyword, target } : keyword);
  }
  writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 2) + "\n");
}

function saveChangeRequest(p: Proposal): string {
  if (!existsSync(CR_DIR)) mkdirSync(CR_DIR);
  const slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const file = `${new Date().toISOString().slice(0, 10)}-${slug}.md`;
  const md = /^#\s/.test(p.markdown.trim()) ? p.markdown.trim() : `# ${p.title}\n\n${p.markdown.trim()}`;
  writeFileSync(join(CR_DIR, file), md + "\n");
  return file;
}

/** Accept or reject one proposal. Accepting applies it (see the header comment). */
export function decideProposal(reportId: string, proposalId: string, accept: boolean, by: string): Proposal {
  const state = loadState();
  const p = state.reports.find((r) => r.id === reportId)?.proposals.find((x) => x.id === proposalId);
  if (!p) throw new Error("Proposal not found");
  if (p.status !== "open") throw new Error(`Already ${p.status}`);
  if (accept) {
    if (p.kind === "rule") addRule(p.rule || p.title);
    else if (p.kind === "keyword") addKeyword(p.keyword || p.title, p.target);
    else saveChangeRequest(p);
  }
  p.status = accept ? "accepted" : "rejected";
  p.decidedAt = new Date().toISOString();
  p.decidedBy = by;
  saveState(state);
  return p;
}

/** Weekly run, checked hourly; the first check waits a few minutes after start-up. */
export function startSeoAgentTimer(): void {
  const tick = () => {
    const s = loadState();
    if (!running && (!s.lastRunAt || Date.now() - new Date(s.lastRunAt).getTime() >= WEEK_MS)) void runSeoAgent();
  };
  setTimeout(tick, 5 * 60_000).unref();
  setInterval(tick, 3_600_000).unref();
}
