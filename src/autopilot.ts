import { db } from "./db.js";
import { generateArticle, suggestTopic } from "./generator.js";
import { optimizeAndSave } from "./optimizer.js";
import { getPublisher } from "./publishers/index.js";
import { nextFromPlan } from "./plan.js";
import { findSimilar } from "./related.js";
import { store, usage } from "./store.js";
import { primaryFirst, requestPublish } from "./syndication.js";
import type { ArticleType } from "./types.js";

export interface AutopilotConfig {
  enabled: boolean;
  intervalMinutes: number;
  type: ArticleType | "rotate";
  targets: string[]; // publisher ids to auto-publish to (empty = generate drafts only)
  lengthWords: number;
}

const DEFAULT: AutopilotConfig = {
  enabled: false,
  intervalMinutes: 720, // 12h
  type: "rotate",
  targets: [],
  lengthWords: 1200,
};

const MIN_INTERVAL = 5;
const MAX_INTERVAL = 60 * 24 * 7; // one week
const ROTATION: ArticleType[] = ["educational", "news", "deep-dive", "opinion"];
const GLOBAL_DAILY_CAP = Number(process.env.GLOBAL_DAILY_CAP || 100);

let timer: NodeJS.Timeout | null = null;
let running = false;
let lastRunAt: string | null = null;
let lastResult: string | null = null;
let nextRunAt: string | null = null;
let rotationIdx = 0;

function loadConfig(): AutopilotConfig {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'autopilot'").get() as
    | { value: string }
    | undefined;
  if (!row) return { ...DEFAULT };
  try {
    return { ...DEFAULT, ...JSON.parse(row.value) };
  } catch {
    return { ...DEFAULT };
  }
}

function persist(cfg: AutopilotConfig): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('autopilot', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(JSON.stringify(cfg));
}

function clamp(n: number): number {
  return Math.max(MIN_INTERVAL, Math.min(MAX_INTERVAL, Math.round(n) || DEFAULT.intervalMinutes));
}

export function getStatus() {
  const cfg = loadConfig();
  return { ...cfg, running, lastRunAt, lastResult, nextRunAt };
}

/** Update config, persist, and (re)schedule the loop. */
export function apply(patch: Partial<AutopilotConfig>): ReturnType<typeof getStatus> {
  const cfg = { ...loadConfig(), ...patch };
  cfg.intervalMinutes = clamp(cfg.intervalMinutes);
  if (!Array.isArray(cfg.targets)) cfg.targets = [];
  persist(cfg);
  reschedule(cfg);
  return getStatus();
}

function stop(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  nextRunAt = null;
}

function reschedule(cfg: AutopilotConfig): void {
  stop();
  if (!cfg.enabled) return;
  const ms = cfg.intervalMinutes * 60 * 1000;
  nextRunAt = new Date(Date.now() + ms).toISOString();
  timer = setTimeout(runCycle, ms);
}

/** Call on server boot to resume a previously-enabled autopilot. */
export function start(): void {
  reschedule(loadConfig());
}

/** Run one cycle immediately (manual "Run now"), then resume the schedule. */
export async function runNow(): Promise<ReturnType<typeof getStatus>> {
  await runCycle();
  return getStatus();
}

async function runCycle(): Promise<void> {
  if (running) return; // never overlap
  running = true;
  const cfg = loadConfig();
  try {
    if (usage.countGlobalToday() >= GLOBAL_DAILY_CAP) {
      lastResult = `Skipped — daily team cap (${GLOBAL_DAILY_CAP}) reached.`;
      return;
    }
    // The content plan comes first: the next uncovered keyword in priority order.
    // Only once the plan is fully covered does the model pick a topic itself.
    const planned = nextFromPlan();
    const type: ArticleType =
      cfg.type !== "rotate" ? cfg.type : planned ? planned.type : ROTATION[rotationIdx++ % ROTATION.length];

    let topic: string;
    if (planned) {
      topic = planned.keyword;
    } else {
      const recent = store.list().slice(0, 25).map((a) => a.title);
      topic = await suggestTopic(recent, type);
      // Overlaps an existing article? Ask once more, listing what it collides with first.
      const clash = findSimilar([topic]);
      if (clash.length) {
        const avoid = [...clash.map((c) => c.article.title), ...store.list().map((a) => a.title)];
        topic = await suggestTopic([...new Set(avoid)], type);
      }
    }

    const article = store.create({
      type,
      topic,
      keywords: planned?.keyword,
      destination: planned?.target,
      lengthWords: cfg.lengthWords,
      status: "generating",
      title: `Generating: ${topic}`,
      tags: [],
      contentMarkdown: "",
      createdBy: "autopilot",
      createdByName: "autopilot",
    });
    usage.record("autopilot");

    const result = await generateArticle({
      type,
      topic,
      keywords: planned?.keyword,
      linkTarget: planned?.target,
      lengthWords: cfg.lengthWords,
    }).catch((err) => {
      // Mark the card failed (with Retry) instead of leaving it on "generating".
      store.update(article.id, { status: "error", error: err instanceof Error ? err.message : String(err) });
      throw err;
    });
    store.update(article.id, {
      status: "optimizing",
      title: result.title,
      subtitle: result.subtitle,
      metaDescription: result.metaDescription,
      tags: result.tags,
      contentMarkdown: result.contentMarkdown,
      model: result.model,
      wordCount: result.wordCount,
    });
    // SEO pass first, so what gets auto-published is the optimized version.
    await optimizeAndSave(article.id);

    // Auto-publish to selected, configured targets.
    const published = [];
    const failures: string[] = [];
    // The original goes first; copies elsewhere get queued behind it (syndication.ts).
    const scheduled: string[] = [];
    // Draft-only clusters (comparisons awaiting sign-off) are written but never published.
    const targets = planned?.draftOnly ? [] : cfg.targets;
    for (const id of primaryFirst(targets)) {
      const pub = getPublisher(id);
      if (!pub || !pub.isConfigured()) {
        if (pub) failures.push(`${pub.name} (not configured)`);
        continue;
      }
      try {
        const outcome = await requestPublish(store.get(article.id)!, pub, "autopilot");
        if (outcome.kind === "published") published.push(outcome.record);
        else scheduled.push(`${pub.name} (${outcome.dueAt.slice(0, 10)})`);
      } catch (e) {
        failures.push(`${pub.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    lastResult =
      `Wrote “${result.title}”` +
      (published.length ? ` → published to ${published.map((p) => p.targetName).join(", ")}` : " (kept as draft)") +
      (scheduled.length ? ` · copies scheduled: ${scheduled.join(", ")}` : "") +
      (failures.length ? ` · issues: ${failures.join("; ")}` : "");
    console.log(`🤖 Autopilot: ${lastResult}`);
  } catch (err) {
    lastResult = `Error: ${err instanceof Error ? err.message : String(err)}`;
    console.error("🤖 Autopilot cycle failed:", lastResult);
  } finally {
    running = false;
    lastRunAt = new Date().toISOString();
    if (loadConfig().enabled) reschedule(loadConfig());
  }
}
