import Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { BLOCKED_SOURCES, client, extractText, MODEL } from "./generator.js";
import { publishers } from "./publishers/index.js";
import { googleAccessToken } from "./publishers/blogger.js";
import { seoAgentState } from "./seoAgent.js";

/**
 * Agent 3, the platform agent: once a week it reads the backlink tracker sheet (Santi's bot
 * progress first, then the other tabs) and searches the web for platforms where our support
 * articles can be published. It suggests only platforms we don't publish to yet; Santi's finds
 * can be suggested again when they fit. Each suggestion waits for Approve on the dashboard.
 * Approving never signs up anywhere: the person does that, then the platform gets a publisher.
 */

const SHEET_ID = process.env.BACKLINK_SHEET_ID || "1WE8SyGp2guEFuvB6Vvi4pSTEiJvnB3XJGNMY_yBNskA";
const SANTI_TAB = "Bot Progress (Santi)";
const OTHER_TABS = ["Bot Progress (Bruno)", "backlink sheet"];
const SETTINGS_KEY = "platform_agent";
const WEEK_MS = 7 * 86_400_000;
const AFTER_SEO_AGENT_MS = 86_400_000; // run a day after Agent 1 so its findings are in
const SEARCHES = 8;
const MAX_CANDIDATES = 5;
const MIN_SCORE = 6; // free article platforms: a nofollow link (1/2) can still pass
const KEEP_RUNS = 12;

// Ready-to-paste texts that break the SEO brief: price superiority or the full provider list.
const BRIEF_BREACH = /\bbest (available )?(rate|price|quote)s?\b|jupiter, okx dex, dflow|alternative to jupiter/i;

export interface Scores {
  relevance: number;
  editorial: number;
  audience: number;
  link: number;
  page: number;
}

export interface Candidate {
  id: string;
  name: string;
  homepage: string;
  signupUrl: string;
  samplePostUrl: string;
  type: string;
  posting: "api" | "manual";
  postingNote: string;
  whyFits: string;
  risks: string;
  cost: string;
  fromSanti: string; // Santi's row ID (S0xx) when the platform came from that tab
  scores: Scores;
  score: number;
  linkCheck: string; // what the app saw on the sample post, not what the model said
  status: "open" | "approved" | "rejected";
  decidedAt?: string;
  decidedBy?: string;
}

export interface PlatformRun {
  id: string;
  createdAt: string;
  sheetError?: string;
  summary: string;
  candidates: Candidate[];
  briefFlags: { id: string; site: string; problem: string }[];
  dropped: { name: string; reason: string }[]; // researched but not suggested, and why
}

interface AgentState {
  lastRunAt?: string;
  lastError?: string;
  runs: PlatformRun[];
}

function loadState(): AgentState {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(SETTINGS_KEY) as { value: string } | undefined;
  return row ? { runs: [], ...JSON.parse(row.value) } : { runs: [] };
}

function saveState(s: AgentState): void {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    SETTINGS_KEY,
    JSON.stringify(s)
  );
}

let running: Promise<PlatformRun | undefined> | null = null;

export function platformAgentState() {
  const s = loadState();
  const next = s.lastRunAt ? new Date(new Date(s.lastRunAt).getTime() + WEEK_MS).toISOString() : undefined;
  return { ...s, running: !!running, nextRunAt: next };
}

// ── What we already know ───────────────────────────────────────────────────

const domainOf = (url: string): string => {
  try {
    return new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

/** Domains we already publish to: every platform the app knows. */
function ourDomains(): Set<string> {
  const out = new Set<string>(["swap.io"]);
  for (const p of publishers) {
    for (const u of [p.meta?.homepage, p.meta?.newPostUrl]) if (u) out.add(domainOf(u));
  }
  // Publishers without a homepage in their metadata.
  for (const d of ["substack.com", "blogger.com", "blogspot.com", "tumblr.com", "medium.com", "mirror.xyz", "wordpress.com"]) out.add(d);
  out.delete("");
  return out;
}

async function readTab(token: string, tab: string): Promise<string[][]> {
  const range = encodeURIComponent(`'${tab}'!A1:Z600`);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${range}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as { values?: string[][]; error?: { message?: string } };
  if (!res.ok) {
    const msg = json.error?.message || `HTTP ${res.status}`;
    if (res.status === 403 && /insufficient|scope/i.test(msg)) {
      throw new Error("The Google connection predates sheet access. Disconnect and reconnect Blogger once in the sidebar.");
    }
    throw new Error(`Couldn't read the "${tab}" tab: ${msg}`);
  }
  return json.values ?? [];
}

interface SheetData {
  santi: Record<string, string>[];
  others: string; // the other tabs, flattened for the prompt
}

async function readSheet(): Promise<SheetData> {
  const token = await googleAccessToken();
  const santiRows = await readTab(token, SANTI_TAB);
  const [head, ...rows] = santiRows;
  const santi = rows
    .filter((r) => r.some(Boolean))
    .map((r) => Object.fromEntries((head ?? []).map((h, i) => [h, r[i] ?? ""])));
  const others: string[] = [];
  for (const tab of OTHER_TABS) {
    const values = await readTab(token, tab).catch(() => []);
    others.push(`### ${tab}\n` + values.map((r) => r.slice(0, 6).join(" | ").slice(0, 300)).join("\n"));
  }
  return { santi, others: others.join("\n\n") };
}

function briefFlags(santi: Record<string, string>[]): PlatformRun["briefFlags"] {
  return santi
    .filter((r) => BRIEF_BREACH.test(r["Ready-to-paste text"] ?? "") && !/rejected|parked/i.test(r["Status"] ?? ""))
    .map((r) => {
      const m = (r["Ready-to-paste text"] ?? "").match(BRIEF_BREACH)?.[0] ?? "";
      const problem = /jupiter, okx/i.test(m) ? "lists the routing providers by name" : `says "${m}"`;
      return { id: r["ID"] ?? "", site: r["Site"] ?? "", problem };
    });
}

// ── Research ───────────────────────────────────────────────────────────────

const CRITERIA = `We publish support articles: short educational guides about swapping on Solana (slippage, failed swaps, fees, token safety, stablecoins, MEV). Each article links back to a guide on swap.io/learn. swap.io is a Solana swap aggregator.

A platform fits when:
- we can publish full articles there ourselves, or the editors accept contributed articles (not a directory listing or a profile page);
- real readers interested in crypto, DeFi or Solana are there;
- the link back is followed, or at least on an indexable page; letting us set a canonical link to the original is a plus;
- it is free to publish (paid placements, sponsored posts and "write for us" link sellers never fit);
- its terms allow posting the same topic we cover elsewhere, and it does not require framing swap.io as an alternative to another product.
Avoid content farms, link networks and sites that exist to sell backlinks.

Score each platform with this rubric, 0 to 2 per criterion (10 maximum):
- relevance: how close its audience and topics are to Solana DeFi;
- editorial: whether anything is reviewed before it goes live;
- audience: how many real readers it has;
- link: followed (2), nofollow but indexable (1), none or redirect (0);
- page: a full article page of ours (2), a short post (1), a profile or listing (0).
Only platforms scoring ${MIN_SCORE} or more are worth suggesting.`;

async function research(sheet: SheetData | undefined, sheetError: string | undefined, ours: Set<string>, rejected: string[]): Promise<string> {
  const santiTable = sheet
    ? sheet.santi
        .map((r) =>
          [r["ID"], r["Site"], r["Submit / source URL"], r["Type"], r["Status"], r["Score 0-10"], r["Links to swap.io?"], (r["Notes"] ?? "").slice(0, 400)].join(" | ")
        )
        .join("\n")
    : `(unavailable: ${sheetError})`;
  const seo = seoAgentState().reports[0];
  const keywords = seo
    ? seo.proposals.filter((p) => p.kind === "keyword" && p.status !== "rejected").map((p) => p.keyword).join(", ")
    : "";
  const system =
    "You research publishing platforms for a crypto content team. Use web_search to find and check platforms, then " +
    "write research notes. Do not write marketing copy. Check facts on each platform's own pages where possible " +
    "(posting rules, terms, pricing, an example post with an outbound link).";
  const user = [
    CRITERIA,
    `## Step 1: Santi's tab\n\nSanti's bot tracks sites for swap.io listings (ID | site | URL | type | status | score | links to swap.io | notes). Go through it first: any site where we could publish articles, not just list the product, is a candidate even if Santi already found it. The notes also name competitors (Titan, DFlow, Jupiter and others) whose backlinks led to finds; use them as leads.\n\n${santiTable}`,
    `## Other tabs (platforms the team already uses or tried)\n\n${sheet?.others ?? "(unavailable)"}`,
    `## Step 2: the web\n\nThen use your ${SEARCHES} searches to find more platforms: where Solana and DeFi projects publish guides, crypto publications that accept contributed articles, and community platforms with an article format.${keywords ? ` Topics we are writing about next: ${keywords}.` : ""}`,
    `## Never suggest\n\nPlatforms we already publish to: ${[...ours].sort().join(", ")}.${rejected.length ? `\nPlatforms the team rejected before: ${rejected.join(", ")}.` : ""}`,
    `## Notes to return\n\nFor up to ${MAX_CANDIDATES + 3} candidates: name, homepage, sign-up or submission URL, the URL of one existing post on the platform that contains an outbound link (so the link type can be checked), how posting works (API or manual), cost, who reads it, why it fits, risks, the Santi ID if it came from that tab, and your score per criterion with a reason.\n\nEvidence rules: every URL must be one you saw in a search result or on a page you opened; never construct or guess a URL. State the cost as "Free" only when the platform's own pages say publishing is free; otherwise say what you found. Leave out platforms where you found no way for an outside writer to publish.`,
  ].join("\n\n");

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: user }];
  const notes: string[] = [];
  for (let guard = 0; ; guard++) {
    const res = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 8000,
        system,
        tools: [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: SEARCHES, blocked_domains: BLOCKED_SOURCES.filter((d) => !ours.has(d)) }],
        messages,
      },
      { timeout: 10 * 60_000 }
    );
    notes.push(extractText(res.content));
    if (res.stop_reason === "refusal") throw new Error("The model declined the platform research.");
    if (res.stop_reason !== "pause_turn" || guard >= 3) break;
    messages.push({ role: "assistant", content: res.content });
  }
  const text = notes.filter(Boolean).join("\n\n").trim();
  if (!text) throw new Error("The platform research came back empty.");
  return text;
}

const SCORE = { type: "integer", enum: [0, 1, 2] } as const;

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          homepage: { type: "string" },
          signupUrl: { type: "string" },
          samplePostUrl: { type: "string" },
          type: { type: "string" },
          posting: { type: "string", enum: ["api", "manual"] },
          postingNote: { type: "string" },
          whyFits: { type: "string" },
          risks: { type: "string" },
          cost: { type: "string" },
          fromSanti: { type: "string" },
          scores: {
            type: "object",
            properties: { relevance: SCORE, editorial: SCORE, audience: SCORE, link: SCORE, page: SCORE },
            required: ["relevance", "editorial", "audience", "link", "page"],
            additionalProperties: false,
          },
        },
        required: ["name", "homepage", "signupUrl", "samplePostUrl", "type", "posting", "postingNote", "whyFits", "risks", "cost", "fromSanti", "scores"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "candidates"],
  additionalProperties: false,
} as const;

async function structure(notes: string): Promise<{ summary: string; candidates: Omit<Candidate, "id" | "score" | "linkCheck" | "status">[] }> {
  const res = await client.messages.create(
    {
      model: MODEL,
      max_tokens: 8000,
      system:
        "Turn platform research notes into a structured list. Keep only platforms the notes support with evidence. " +
        "Use an empty string for anything the notes don't state. The summary is 2 or 3 complete sentences on what was found. " +
        "Quote with single quotes ('like this'), never double quotation marks: they cut the text off in this format.",
      messages: [{ role: "user", content: `${CRITERIA}\n\n## Research notes\n\n${notes}` }],
      output_config: { format: { type: "json_schema", schema: RESULT_SCHEMA } },
    },
    { timeout: 5 * 60_000 }
  );
  if (res.stop_reason === "max_tokens") throw new Error("The platform list ran out of room before it finished.");
  return JSON.parse(extractText(res.content));
}

// ── Checks the app makes itself ────────────────────────────────────────────

/** Opens the sample post and reports how its outbound links are marked. */
async function checkLinks(sampleUrl: string, homepage: string): Promise<{ text: string; followed?: boolean }> {
  if (!/^https?:\/\//.test(sampleUrl)) return { text: "not checked (no sample post)" };
  try {
    const res = await fetch(sampleUrl, { headers: { "User-Agent": "DeFiArticleStudio-Platform-Agent" }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return { text: `not checked (sample post returned ${res.status})` };
    const html = await res.text();
    if (/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)) return { text: "sample post is noindex", followed: false };
    const own = domainOf(homepage) || domainOf(sampleUrl);
    const links = [...html.matchAll(/<a\s[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>/gi)]
      .map((m) => ({ tag: m[0], host: domainOf(m[1]) }))
      .filter((l) => l.host && !l.host.endsWith(own) && !own.endsWith(l.host));
    if (!links.length) return { text: "no outbound links in the sample post (may be added by script)" };
    const nofollow = links.filter((l) => /rel=["'][^"']*(nofollow|ugc|sponsored)/i.test(l.tag)).length;
    if (nofollow === links.length) return { text: `nofollow (${links.length} outbound links checked)`, followed: false };
    if (nofollow === 0) return { text: `followed (${links.length} outbound links checked)`, followed: true };
    return { text: `mixed: ${links.length - nofollow} followed, ${nofollow} nofollow`, followed: true };
  } catch (err) {
    return { text: `not checked (${err instanceof Error ? err.message : "fetch failed"})` };
  }
}

/** False only for pages that are clearly gone; bot walls (401/403/429) count as reachable. */
async function reachable(url: string): Promise<boolean> {
  if (!/^https?:\/\//.test(url)) return false;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "DeFiArticleStudio-Platform-Agent" }, signal: AbortSignal.timeout(20_000) });
    return res.status !== 404 && res.status !== 410;
  } catch {
    return false;
  }
}

const total = (s: Scores) => s.relevance + s.editorial + s.audience + s.link + s.page;

/** Run the agent now: sheet, then web, then the app's own checks. */
export function runPlatformAgent(): Promise<PlatformRun | undefined> {
  if (running) return running;
  running = (async () => {
    const state = loadState();
    try {
      let sheet: SheetData | undefined;
      let sheetError: string | undefined;
      try {
        sheet = await readSheet();
      } catch (err) {
        sheetError = err instanceof Error ? err.message : String(err);
      }
      const ours = ourDomains();
      const decided = state.runs.flatMap((r) => r.candidates).filter((c) => c.status !== "open");
      const rejected = decided.filter((c) => c.status === "rejected").map((c) => domainOf(c.homepage));
      const skip = new Set([...ours, ...decided.map((c) => domainOf(c.homepage))]);

      const notes = await research(sheet, sheetError, ours, rejected);
      const out = await structure(notes);

      const candidates: Candidate[] = [];
      const dropped: PlatformRun["dropped"] = [];
      for (const c of out.candidates) {
        const d = domainOf(c.homepage);
        if (!d) continue;
        if (skip.has(d) || [...ours].some((o) => d.endsWith(`.${o}`))) {
          dropped.push({ name: c.name, reason: ours.has(d) ? "we already publish there" : "already decided in an earlier run" });
          continue;
        }
        // Only platforms confirmed free to publish on; "unconfirmed" often means sponsored posts.
        // "Free, sponsored posts cost extra" still counts: the article route itself is free.
        if (!/^free\b/i.test(c.cost.trim()) || /unconfirm|not confirmed|unknown|verify/i.test(c.cost)) {
          dropped.push({ name: c.name, reason: `cost not confirmed free (${c.cost || "not stated"})` });
          continue;
        }
        if (!(await reachable(c.signupUrl || c.homepage))) {
          dropped.push({ name: c.name, reason: "sign-up page not found" });
          continue;
        }
        const link = await checkLinks(c.samplePostUrl, c.homepage);
        // The app's own check decides the link score: followed 2, nofollow or unverified at most 1.
        const scores = { ...c.scores };
        scores.link = link.followed === true ? 2 : Math.min(scores.link, 1);
        const score = total(scores);
        if (score < MIN_SCORE) {
          dropped.push({ name: c.name, reason: `scored ${score}/10 after the link check (${link.text})` });
          continue;
        }
        candidates.push({ ...c, id: randomUUID(), scores, score, linkCheck: link.text, status: "open" });
        skip.add(d);
      }
      candidates.sort((a, b) => b.score - a.score);

      const run: PlatformRun = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        sheetError,
        summary: out.summary,
        candidates: candidates.slice(0, MAX_CANDIDATES),
        briefFlags: sheet ? briefFlags(sheet.santi) : [],
        dropped,
      };
      const fresh = loadState();
      saveState({ lastRunAt: run.createdAt, runs: [run, ...fresh.runs].slice(0, KEEP_RUNS) });
      console.log(`✓ Platform agent: ${run.candidates.length} candidate(s)`);
      return run;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      saveState({ ...state, lastRunAt: new Date().toISOString(), lastError: msg });
      console.warn("Platform agent failed:", msg);
      return undefined;
    }
  })().finally(() => (running = null));
  return running;
}

/** Approve or reject a suggestion. Approving only records the decision; sign-up is done by a person. */
export function decideCandidate(runId: string, candidateId: string, approve: boolean, by: string): Candidate {
  const state = loadState();
  const c = state.runs.find((r) => r.id === runId)?.candidates.find((x) => x.id === candidateId);
  if (!c) throw new Error("Suggestion not found");
  if (c.status !== "open") throw new Error(`Already ${c.status}`);
  c.status = approve ? "approved" : "rejected";
  c.decidedAt = new Date().toISOString();
  c.decidedBy = by;
  saveState(state);
  return c;
}

/** Weekly, a day after the SEO agent's run; checked hourly. */
export function startPlatformAgentTimer(): void {
  const tick = () => {
    if (running) return;
    const s = loadState();
    const seoLast = seoAgentState().lastRunAt;
    const due = !s.lastRunAt || Date.now() - new Date(s.lastRunAt).getTime() >= WEEK_MS;
    const seoSettled = !seoLast || Date.now() - new Date(seoLast).getTime() >= AFTER_SEO_AGENT_MS;
    if (due && seoSettled) void runPlatformAgent();
  };
  setTimeout(tick, 10 * 60_000).unref();
  setInterval(tick, 3_600_000).unref();
}
