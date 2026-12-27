import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findSimilar, topicOverlap } from "./related.js";
import type { Article, ArticleType } from "./types.js";

/**
 * The content plan (content-plan.json in the project root): keyword clusters from the SEO
 * audit, in the order to write them, plus the guides already live on swap.io/learn.
 * Re-read on every call so edits apply without a restart. Autopilot writes the next
 * uncovered keyword; the dashboard shows coverage per cluster.
 */

const PLAN_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "content-plan.json");

type ClusterStatus = "active" | "site-only" | "hold" | "skip";

interface RawCluster {
  id: string;
  name: string;
  order: number;
  status: ClusterStatus;
  publish?: boolean; // false: write drafts only, never publish (needs sign-off first)
  intent?: string;
  competition?: string;
  type?: ArticleType;
  target?: string;
  note?: string;
  keywords: (string | { keyword: string; target?: string })[];
}

export interface ToolPage {
  path: string;
  name: string;
  keyword: string;
}

/** A guide already live on swap.io/learn (written before Article Studio). */
export interface ExistingGuide {
  url: string;
  title: string;
  keywords: string[];
}

export interface PlanKeyword {
  keyword: string;
  target?: string;
  coveredBy?: { id?: string; url?: string; title: string; status: string };
}

export interface PlanCluster extends Omit<RawCluster, "keywords"> {
  keywords: PlanKeyword[];
}

function load(): { clusters: RawCluster[]; toolPages: ToolPage[]; existingGuides: ExistingGuide[] } {
  try {
    const raw = JSON.parse(readFileSync(PLAN_FILE, "utf8"));
    return { clusters: raw.clusters ?? [], toolPages: raw.toolPages ?? [], existingGuides: raw.existingGuides ?? [] };
  } catch {
    return { clusters: [], toolPages: [], existingGuides: [] };
  }
}

export const toolPages = (): ToolPage[] => load().toolPages;
export const existingGuides = (): ExistingGuide[] => load().existingGuides;

const SIMILAR_AT = 0.75;

/** An existing /learn guide that already covers this keyword, if any. */
function liveGuideFor(keyword: string): ExistingGuide | undefined {
  return existingGuides().find((g) => [g.title, ...g.keywords].some((t) => topicOverlap(keyword, t) >= SIMILAR_AT));
}

/** The plan with each keyword marked covered (a live /learn guide or an article exists) or not. */
export function planWithCoverage(): PlanCluster[] {
  return load()
    .clusters.sort((a, b) => a.order - b.order)
    .map((c) => ({
      ...c,
      keywords: c.keywords.map((k) => {
        const item = typeof k === "string" ? { keyword: k } : k;
        const guide = liveGuideFor(item.keyword);
        const hit = guide ? undefined : findSimilar([item.keyword], undefined, { includeSecondary: true })[0]?.article;
        return {
          keyword: item.keyword,
          target: item.target || c.target,
          coveredBy: guide
            ? { url: guide.url, title: guide.title, status: "live on /learn" }
            : hit
              ? { id: hit.id, title: hit.title, status: hit.status }
              : undefined,
        };
      }),
    }));
}

/**
 * The next keyword to write. One guide per cluster first, in priority order (the brief's
 * T5 order), then the remaining keywords cluster by cluster.
 */
export function nextFromPlan():
  | { keyword: string; target?: string; cluster: string; type: ArticleType; draftOnly: boolean }
  | undefined {
  const active = planWithCoverage().filter((c) => c.status === "active");
  const pick = (c: PlanCluster) => {
    const k = c.keywords.find((x) => !x.coveredBy);
    return k && { keyword: k.keyword, target: k.target, cluster: c.name, type: c.type || "educational", draftOnly: c.publish === false };
  };
  // A pre-existing /learn guide doesn't count as the cluster's new guide (the brief wants a new
  // failed-swaps guide even though a slippage guide exists).
  for (const c of active) if (!c.keywords.some((k) => k.coveredBy?.id)) {
    const p = pick(c);
    if (p) return p;
  }
  for (const c of active) {
    const p = pick(c);
    if (p) return p;
  }
  return undefined;
}

/**
 * Why this article may not be published yet, if it belongs to a draft-only cluster
 * (for example comparisons with named competitors, which need sign-off first).
 */
export function draftOnlyReason(a: Article): string | undefined {
  const mine = [a.keywords, a.topic, a.seo?.cluster?.primary].filter((x): x is string => Boolean(x));
  for (const c of load().clusters) {
    if (c.publish !== false) continue;
    const kws = c.keywords.map((k) => (typeof k === "string" ? k : k.keyword));
    if (kws.some((k) => mine.some((m) => topicOverlap(k, m) >= SIMILAR_AT))) {
      return `"${c.name}" is draft-only: ${c.note || "it needs sign-off before anything is published"}`;
    }
  }
  return undefined;
}
