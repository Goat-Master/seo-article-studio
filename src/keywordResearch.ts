import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Keyword research collected by hand from free web tools.
 *
 * None of these tools has an API we can use on their free tiers, so Claude runs them through the
 * user's Chrome during a session (Claude in Chrome) and saves each search here as one JSON file in
 * data/keyword-research/. The SEO agent (Agent 1) reads the last few weeks of these files in its
 * weekly run and turns the relevant terms into proposals, which still need to be accepted before
 * they reach the content plan.
 *
 * Sources and what they give:
 *   - ubersuggest:     monthly volume, SEO difficulty, CPC (1 search/day unregistered, 3 with a free account)
 *   - semrush:         monthly volume, keyword difficulty, CPC (10 requests/day with a free account)
 *   - answerthepublic: the questions people ask around a term (rows of kind "question")
 *   - google-trends:   no volumes; relative interest 0-100 between up to 5 compared terms, plus the
 *                      related searches that are rising or top for each term
 *
 * Seeds come from keyword-seeds.json (edit freely). Each source rotates through the list on its own,
 * least recently searched first.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "data", "keyword-research");
const SEEDS_FILE = join(ROOT, "keyword-seeds.json");

export const SOURCES = ["ubersuggest", "semrush", "answerthepublic", "google-trends"] as const;
export type Source = (typeof SOURCES)[number];

export interface KeywordRow {
  keyword: string;
  kind?: "seed" | "idea" | "question" | "rising" | "top"; // rising/top: Google Trends related searches
  volume?: number; // monthly searches (ubersuggest, semrush, answerthepublic when shown)
  sd?: number; // SEO / keyword difficulty, 0-100
  cpc?: number; // USD
  interest?: number; // google-trends: average relative interest 0-100 for a compared seed
  change?: string; // google-trends: "+200%" or "Breakout" for rising searches; score for top
  relatedTo?: string; // google-trends / answerthepublic: the seed this row came from
}

export interface ResearchRun {
  source: Source;
  seed: string; // comma-separated when one search covered several seeds
  location: string;
  language: string;
  period?: string; // google-trends: e.g. "past 3 months"
  collectedAt: string;
  rows: KeywordRow[];
}

const runs = (): ResearchRun[] =>
  existsSync(DIR)
    ? readdirSync(DIR)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as ResearchRun)
    : [];

export function saveResearch(run: ResearchRun): string {
  if (!SOURCES.includes(run.source)) throw new Error(`Unknown source ${run.source}`);
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
  const slug = run.seed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const file = `${run.collectedAt.slice(0, 10)}-${run.source}-${slug}.json`;
  writeFileSync(join(DIR, file), JSON.stringify(run, null, 2) + "\n");
  return file;
}

/** The seeds this source searched least recently (never-searched first), in list order. */
export function nextSeeds(source: Source, n = 3): string[] {
  const seeds: string[] = JSON.parse(readFileSync(SEEDS_FILE, "utf8")).seeds;
  const last = new Map<string, number>();
  for (const r of runs().filter((x) => x.source === source))
    for (const s of r.seed.split(",").map((x) => x.trim()))
      last.set(s, Math.max(last.get(s) ?? 0, new Date(r.collectedAt).getTime()));
  return [...seeds].sort((a, b) => (last.get(a) ?? 0) - (last.get(b) ?? 0)).slice(0, n);
}

type Row = KeywordRow & { source: Source; seed: string; collectedAt: string };

/** Everything collected in the last `days`, split by what the agent can do with it. */
export function recentResearch(days = 35) {
  const since = Date.now() - days * 86_400_000;
  const recent = runs()
    .filter((r) => new Date(r.collectedAt).getTime() >= since)
    .sort((a, b) => a.collectedAt.localeCompare(b.collectedAt));
  const rows: Row[] = recent.flatMap((r) => r.rows.map((row) => ({ ...row, source: r.source, seed: r.seed, collectedAt: r.collectedAt })));
  // Latest figure per keyword and source wins.
  const latest = (list: Row[]) => [...new Map(list.map((r) => [`${r.source}:${r.keyword.toLowerCase()}`, r])).values()];
  return {
    runs: recent.map((r) => `${r.collectedAt.slice(0, 10)} ${r.source} [${r.location}/${r.language}${r.period ? `, ${r.period}` : ""}]: ${r.seed}`),
    volumes: latest(rows.filter((r) => r.source !== "google-trends" && r.kind !== "question" && typeof r.volume === "number")).sort(
      (a, b) => (b.volume ?? 0) - (a.volume ?? 0)
    ),
    questions: latest(rows.filter((r) => r.kind === "question")),
    trends: latest(rows.filter((r) => r.source === "google-trends")),
  };
}
