import { db } from "./db.js";
import { bloggerBlogUrl, googleAccessToken } from "./publishers/blogger.js";
import { liveUrl } from "./related.js";
import { store } from "./store.js";

/**
 * Google Search Console: whether each published article is indexed, and its clicks and
 * impressions, shown on the dashboard so you can see what works. Uses the Blogger Google
 * sign-in (read-only Search Console scope) and the property in GSC_SITE_URL, which must be
 * verified in Search Console by the same Google account. Results are cached in the settings
 * table and refreshed daily or on demand.
 */

// Property as Search Console names it: "https://swapio.blogspot.com/" or "sc-domain:swap.io".
// Defaults to the swap.io domain property once /learn holds the originals.
export const SITE = (
  process.env.GSC_SITE_URL ||
  ((process.env.PRIMARY_PUBLISHER || "").trim().toLowerCase() === "learn" ? "sc-domain:swap.io" : bloggerBlogUrl()) ||
  ""
).trim();
const SETTINGS_KEY = "search_console";

export interface PageStats {
  verdict?: string; // PASS | NEUTRAL | FAIL | ...
  coverage?: string; // "Submitted and indexed", "Discovered - currently not indexed", ...
  lastCrawl?: string;
  clicks28: number;
  impressions28: number;
  position28?: number;
  clicks90: number;
  impressions90: number;
}

export interface SearchConsoleState {
  site: string;
  updatedAt?: string;
  attemptedAt?: string; // last refresh attempt, successful or not
  error?: string;
  pages: Record<string, PageStats>;
  report?: SeoReportSnapshot;
}

/**
 * Baseline from the SEO brief (Search Console export, Jul 14 to Oct 13, 2026, web search),
 * and the date the 30/60/90-day review clock starts (brief T1 and T10).
 */
export const BASELINE = {
  period: "2026-07-14 to 2026-10-13",
  days: 92,
  clicks: 358,
  impressions: 14657,
  brandClicks: 232,
  brandImpressions: 8016,
  nonBrandClicks: 6,
  nonBrandImpressions: 2958,
  indexedPages: 52,
  knownPages: 265,
  startDate: "2026-10-16",
};

// Brand searches, matching the brief's approach ("swap io", "swapio", "swap.io").
export const BRAND = /\bswap\s*\.?\s*io\b|\bswapio\b/i;

export interface SeoReportSnapshot {
  day: number; // days since BASELINE.startDate
  window: string; // last 28 days of data
  brandClicks: number;
  brandImpressions: number;
  nonBrandClicks: number;
  nonBrandImpressions: number;
  // The baseline scaled to 28 days, for a like-for-like comparison.
  baseline28: { nonBrandClicks: number; nonBrandImpressions: number; brandClicks: number; brandImpressions: number };
  topNonBrand: { query: string; clicks: number; impressions: number; position: number }[];
  verdict: string;
}

function loadState(): SearchConsoleState {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(SETTINGS_KEY) as { value: string } | undefined;
  return row ? JSON.parse(row.value) : { site: SITE, pages: {} };
}

function saveState(s: SearchConsoleState): void {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    SETTINGS_KEY,
    JSON.stringify(s)
  );
}

export const searchConsoleState = (): SearchConsoleState & { baseline: typeof BASELINE } => ({
  ...loadState(),
  site: SITE,
  baseline: BASELINE,
});

export async function call(token: string, url: string, body: unknown): Promise<any> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 403 && /insufficient|scope/i.test(msg)) {
      throw new Error("The Blogger connection predates Search Console access. Disconnect and reconnect Blogger once in the sidebar.");
    }
    if (res.status === 403) throw new Error(`Search Console refused (${msg}). Is ${SITE} verified in Search Console with this Google account?`);
    throw new Error(`Search Console: ${msg}`);
  }
  return json;
}

export const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

/** Clicks/impressions per page over the last N days (Search Console data lags ~2 days). */
async function analytics(token: string, days: number): Promise<Map<string, { clicks: number; impressions: number; position: number }>> {
  const json = await call(token, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
    startDate: day(days + 2),
    endDate: day(2),
    dimensions: ["page"],
    rowLimit: 1000,
  });
  const out = new Map<string, { clicks: number; impressions: number; position: number }>();
  for (const r of json.rows ?? []) out.set(r.keys[0], { clicks: r.clicks, impressions: r.impressions, position: r.position });
  return out;
}

/** Brand vs non-brand searches over the last 28 days, against the baseline and the 90-day gate. */
async function buildReport(token: string): Promise<SeoReportSnapshot> {
  const json = await call(token, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
    startDate: day(30),
    endDate: day(2),
    dimensions: ["query"],
    rowLimit: 5000,
  });
  const rows = (json.rows ?? []) as { keys: string[]; clicks: number; impressions: number; position: number }[];
  const brand = rows.filter((r) => BRAND.test(r.keys[0]));
  const non = rows.filter((r) => !BRAND.test(r.keys[0]));
  const sum = (list: typeof rows, k: "clicks" | "impressions") => list.reduce((t, r) => t + r[k], 0);
  const scale = (n: number) => Math.round((n * 28) / BASELINE.days);
  const baseline28 = {
    nonBrandClicks: scale(BASELINE.nonBrandClicks),
    nonBrandImpressions: scale(BASELINE.nonBrandImpressions),
    brandClicks: scale(BASELINE.brandClicks),
    brandImpressions: scale(BASELINE.brandImpressions),
  };
  const dayN = Math.floor((Date.now() - new Date(BASELINE.startDate).getTime()) / 86_400_000);
  const nbImp = sum(non, "impressions");
  const growth = baseline28.nonBrandImpressions ? nbImp / baseline28.nonBrandImpressions : 0;
  // The brief's gate: no growth in non-brand impressions 90 days in means pause and revisit.
  const verdict =
    dayN >= 90
      ? growth > 1
        ? `Day ${dayN}: non-brand impressions are up ${Math.round((growth - 1) * 100)}% on the baseline. Keep going; scale only if organic visitors connect wallets.`
        : `Day ${dayN}: no growth in non-brand impressions after 90 days. The brief says pause content expansion and revisit.`
      : `Day ${dayN} of 90: non-brand impressions are at ${Math.round(growth * 100)}% of the baseline rate. Next checkpoint: day ${[30, 60, 90].find((d) => d > dayN)}.`;
  return {
    day: dayN,
    window: `${day(30)} to ${day(2)}`,
    brandClicks: sum(brand, "clicks"),
    brandImpressions: sum(brand, "impressions"),
    nonBrandClicks: sum(non, "clicks"),
    nonBrandImpressions: nbImp,
    baseline28,
    topNonBrand: non
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 10)
      .map((r) => ({ query: r.keys[0], clicks: r.clicks, impressions: r.impressions, position: Math.round(r.position * 10) / 10 })),
    verdict,
  };
}

let running: Promise<SearchConsoleState> | null = null;

/** Re-read index status and performance for every published article. */
export function refreshSearchConsole(): Promise<SearchConsoleState> {
  if (running) return running;
  running = (async () => {
    const prev = loadState();
    try {
      if (!SITE) throw new Error("Set GSC_SITE_URL in .env to the Search Console property (for example https://swapio.blogspot.com/).");
      const token = await googleAccessToken();
      const [d28, d90] = [await analytics(token, 28), await analytics(token, 90)];
      const pages: Record<string, PageStats> = {};
      const host = SITE.startsWith("sc-domain:") ? SITE.slice(10) : new URL(SITE).host;
      for (const a of store.list().filter((x) => x.status === "published")) {
        const url = liveUrl(a);
        if (!url || !new URL(url).host.endsWith(host)) continue; // only pages inside the property
        const insp = await call(token, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
          inspectionUrl: url,
          siteUrl: SITE,
        });
        const idx = insp.inspectionResult?.indexStatusResult ?? {};
        pages[url] = {
          verdict: idx.verdict,
          coverage: idx.coverageState,
          lastCrawl: idx.lastCrawlTime,
          clicks28: d28.get(url)?.clicks ?? 0,
          impressions28: d28.get(url)?.impressions ?? 0,
          position28: d28.get(url)?.position,
          clicks90: d90.get(url)?.clicks ?? 0,
          impressions90: d90.get(url)?.impressions ?? 0,
        };
      }
      const report = await buildReport(token);
      const now = new Date().toISOString();
      const state: SearchConsoleState = { site: SITE, updatedAt: now, attemptedAt: now, pages, report };
      saveState(state);
      console.log(`✓ Search Console: ${Object.keys(pages).length} page(s) checked`);
      return state;
    } catch (err) {
      const state: SearchConsoleState = {
        ...prev,
        site: SITE,
        attemptedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
      saveState(state);
      console.warn("Search Console refresh failed:", state.error);
      return state;
    }
  })().finally(() => (running = null));
  return running;
}

/** Daily refresh, only once the Blogger connection exists. */
export function startSearchConsoleTimer(): void {
  const tick = () => {
    const s = loadState();
    const stale = !s.attemptedAt || Date.now() - new Date(s.attemptedAt).getTime() > 86_400_000;
    if (stale) void googleAccessToken().then(() => refreshSearchConsole(), () => undefined);
  };
  setTimeout(tick, 30_000).unref();
  setInterval(tick, 3_600_000).unref();
}
