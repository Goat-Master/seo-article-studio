import { PRIMARY_PUBLISHER, getPublisher, publishArticle } from "./publishers/index.js";
import type { Publisher } from "./publishers/types.js";
import { draftOnlyReason } from "./plan.js";
import { learnSlug } from "./publishers/learn.js";
import { store } from "./store.js";
import { logPublication, updatePublicationLinks } from "./tracker.js";
import type { Article, PublishRecord } from "./types.js";

/**
 * Syndication order: the original goes to PRIMARY_PUBLISHER first, and copies on other
 * platforms go out SYNDICATION_DELAY_DAYS later, so Google sees and indexes the original
 * before the duplicates. Publishing a copy early queues it; a timer sends it when due.
 */

const DELAY_DAYS = Math.max(0, Number(process.env.SYNDICATION_DELAY_DAYS ?? 3) || 0);
// Local file exports, not public copies.
const EXEMPT = new Set(["markdown", "mirror"]);
const MAX_ATTEMPTS = 3;

// Spacing between publications on outside platforms, across ALL articles, so accounts never
// post in bursts (several posts within minutes reads as spam). Each publication takes the next
// free slot: PUBLISH_SPACING_MINUTES after the previous one, plus up to PUBLISH_JITTER_MINUTES
// of random extra so the rhythm doesn't look automated. /learn and local exports aren't spaced.
const SPACING_MS = Math.max(0, Number(process.env.PUBLISH_SPACING_MINUTES ?? 45) || 0) * 60_000;
const JITTER_MS = Math.max(0, Number(process.env.PUBLISH_JITTER_MINUTES ?? 20) || 0) * 60_000;
const UNSPACED = new Set([...EXEMPT, "learn"]);
const jitter = () => Math.floor(Math.random() * JITTER_MS);

/** Latest outside publication that has happened (any article). */
function lastPublished(): number {
  let last = 0;
  for (const a of store.list()) for (const p of a.published) if (!UNSPACED.has(p.target)) last = Math.max(last, new Date(p.publishedAt).getTime());
  return last;
}

/** The next free slot: after the latest outside publication or booked slot, whichever is later. */
function nextSlot(): number {
  let last = lastPublished();
  for (const a of store.list()) for (const s of a.scheduled ?? []) if (!UNSPACED.has(s.target)) last = Math.max(last, new Date(s.dueAt).getTime());
  return last ? last + SPACING_MS + jitter() : 0;
}

export type PublishOutcome =
  | { kind: "published"; article: Article; record: PublishRecord }
  | { kind: "scheduled"; article: Article; dueAt: string };

const primaryName = () => getPublisher(PRIMARY_PUBLISHER)?.meta?.site || getPublisher(PRIMARY_PUBLISHER)?.name || PRIMARY_PUBLISHER;

/** When this platform may get the article: now, a later time, or not until the original is live. */
function gate(a: Article, publisherId: string): { now: true } | { dueAt: string } | { blocked: string } {
  if (!PRIMARY_PUBLISHER || publisherId === PRIMARY_PUBLISHER || EXEMPT.has(publisherId)) return { now: true };
  // Support articles are written for outside platforms and link into /learn; they have no original there.
  if (a.type === "support") return { now: true };
  const original = a.published.find((p) => p.target === PRIMARY_PUBLISHER && p.url);
  if (!original) {
    return {
      blocked:
        `Publish to ${primaryName()} first. It holds the original, and copies go out ` +
        `${DELAY_DAYS ? `${DELAY_DAYS} day(s) later` : "after it"} so Google indexes the original.`,
    };
  }
  const due = new Date(new Date(original.publishedAt).getTime() + DELAY_DAYS * 86_400_000);
  return due.getTime() <= Date.now() ? { now: true } : { dueAt: due.toISOString() };
}

/** Publish right away and record it (no gating). */
async function publishNow(a: Article, publisher: Publisher, trigger: string): Promise<{ article: Article; record: PublishRecord }> {
  const result = await publishArticle(publisher, a);
  const record: PublishRecord = {
    target: publisher.id,
    targetName: publisher.name,
    publishedAt: new Date().toISOString(),
    url: result.url,
    reference: result.reference,
  };
  const fresh = store.get(a.id) ?? a;
  const article = store.update(a.id, {
    status: "published",
    published: [...fresh.published.filter((p) => p.target !== publisher.id), record],
    scheduled: (fresh.scheduled ?? []).filter((s) => s.target !== publisher.id),
  })!;
  // A re-publish to the same platform (a second merge request for a rewrite, for example)
  // updates the row already in the sheet instead of adding a duplicate.
  if (fresh.published.some((p) => p.target === publisher.id)) {
    void updatePublicationLinks(article, record).then((r) => (r.ok && r.updated ? undefined : logPublication(article, record, trigger)));
  } else {
    void logPublication(article, record, trigger);
  }
  return { article, record };
}

/**
 * Publish to a platform, respecting the syndication order. Throws if the original isn't
 * live yet; returns "scheduled" if the copy has to wait.
 */
export async function requestPublish(a: Article, publisher: Publisher, trigger: string): Promise<PublishOutcome> {
  // Tool page copy belongs on swap.io itself: it can only be exported for the developers.
  if (a.type === "tool-page" && publisher.id !== "markdown") {
    throw new Error("This is copy for a swap.io app page, not a blog post. Export it as markdown for the developers.");
  }
  // Comparisons naming competitors etc. stay drafts until signed off (SEO brief, Q10).
  const draftOnly = publisher.id === "markdown" ? undefined : draftOnlyReason(a);
  if (draftOnly) throw new Error(draftOnly);
  // Sending to /learn is the review request itself: the merge request is where the team
  // reviews it (SEO brief, Q11), so the article counts as reviewed from here on.
  if (publisher.id === "learn" && a.type === "support") {
    throw new Error("Support articles are written for outside platforms and link to /learn; they don't go on /learn themselves.");
  }
  if (publisher.id === "learn" && a.status === "draft") a = store.update(a.id, { status: "reviewed" }) ?? a;
  const g = gate(a, publisher.id);
  if ("blocked" in g) throw new Error(g.blocked);
  let dueAt = "dueAt" in g ? g.dueAt : undefined;
  if (SPACING_MS && !UNSPACED.has(publisher.id)) {
    // A re-request replaces this article's own earlier slot on this platform.
    store.update(a.id, { scheduled: (a.scheduled ?? []).filter((s) => s.target !== publisher.id) });
    const slot = nextSlot();
    const base = dueAt ? new Date(dueAt).getTime() : Date.now();
    if (slot > base) dueAt = new Date(slot).toISOString();
  }
  if (dueAt) {
    const fresh = store.get(a.id) ?? a;
    const article = store.update(a.id, {
      scheduled: [
        ...(fresh.scheduled ?? []).filter((s) => s.target !== publisher.id),
        { target: publisher.id, targetName: publisher.name, dueAt, trigger, attempts: 0 },
      ],
    })!;
    return { kind: "scheduled", article, dueAt };
  }
  return { kind: "published", ...(await publishNow(a, publisher, trigger)) };
}

export function cancelScheduled(id: string, target: string): Article | undefined {
  const a = store.get(id);
  if (!a) return undefined;
  return store.update(id, { scheduled: (a.scheduled ?? []).filter((s) => s.target !== target) });
}

/** Order platforms so the original goes first (autopilot publishes to several at once). */
export function primaryFirst(ids: string[]): string[] {
  return [...ids].sort((x, y) => Number(y === PRIMARY_PUBLISHER) - Number(x === PRIMARY_PUBLISHER));
}

const inFlight = new Set<string>();

async function sendDue(): Promise<void> {
  for (const a of store.list()) {
    for (const s of a.scheduled ?? []) {
      const key = `${a.id}:${s.target}`;
      if (inFlight.has(key) || s.attempts >= MAX_ATTEMPTS || new Date(s.dueAt).getTime() > Date.now()) continue;
      const publisher = getPublisher(s.target);
      // Never two outside posts closer than the spacing, even when several fell due together
      // (the server was off, or slots were booked before the spacing existed): push it back.
      if (SPACING_MS && !UNSPACED.has(s.target) && lastPublished() + SPACING_MS > Date.now()) {
        const fresh = store.get(a.id);
        const later = new Date(lastPublished() + SPACING_MS + jitter()).toISOString();
        if (fresh) store.update(a.id, { scheduled: (fresh.scheduled ?? []).map((x) => (x.target === s.target ? { ...x, dueAt: later } : x)) });
        continue;
      }
      inFlight.add(key);
      try {
        if (!publisher?.isConfigured()) throw new Error(`${s.targetName} is not configured`);
        const { record } = await publishNow(store.get(a.id)!, publisher, `${s.trigger} (scheduled)`);
        console.log(`✓ Scheduled copy sent: ${a.title} → ${record.targetName}`);
      } catch (err) {
        // Retry an hour later, up to MAX_ATTEMPTS, then leave the error showing on the card.
        const message = err instanceof Error ? err.message : String(err);
        const fresh = store.get(a.id);
        if (fresh) {
          store.update(a.id, {
            scheduled: (fresh.scheduled ?? []).map((x) =>
              x.target === s.target
                ? { ...x, attempts: x.attempts + 1, error: message, dueAt: new Date(Date.now() + 3_600_000).toISOString() }
                : x
            ),
          });
        }
        console.error(`✗ Scheduled copy failed: ${a.title} → ${s.targetName}:`, message);
      } finally {
        inFlight.delete(key);
      }
    }
  }
}

export function startSyndicationTimer(intervalMs = 60_000): void {
  void sendDue();
  setInterval(() => void sendDue(), intervalMs).unref();
  void watchLearn();
  setInterval(() => void watchLearn(), 30 * 60_000).unref();
}

/**
 * Articles sent to /learn have no live URL until the team promotes them to production. This
 * checks staging and production for each one and records the live URL itself, which starts
 * the syndication delay for the copies. Nothing else has to be logged by hand.
 */
const LEARN_LIVE = (process.env.LEARN_BASE_URL || "https://swap.io/learn").replace(/\/$/, "");
const LEARN_STAGING = (process.env.LEARN_STAGING_URL || "https://swapio.dev/learn").replace(/\/$/, "");

/**
 * Is this article's version of the page up at the URL? A new guide: the page exists. A
 * rewrite of an existing guide: the URL already answers before the merge, so the page
 * counts only once its description or title matches the article's (the rewrite changes them).
 */
async function pageIsUp(url: string, a: Article): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 ArticleStudio" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return false;
    const html = await res.text();
    if (/name="robots"[^>]*noindex/i.test(html) || !/<title>/i.test(html)) return false;
    if (!/\/learn\//.test(a.topic)) return true;
    const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&");
    const desc = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || "").trim();
    const title = decode(html.match(/<title>([^<|]*)/)?.[1] || "").trim();
    const want = (a.metaDescription || "").trim();
    return (want.length > 0 && desc === want) || (title.length > 0 && title === a.title.trim());
  } catch {
    return false;
  }
}

export async function watchLearn(): Promise<void> {
  for (const a of store.list()) {
    const rec = (a.published ?? []).find((p) => p.target === "learn" && !p.url);
    if (!rec) continue;
    const slug = learnSlug(a);
    const live = `${LEARN_LIVE}/${slug}/`;
    if (await pageIsUp(live, a)) {
      const fresh = store.get(a.id)!;
      store.update(a.id, {
        published: fresh.published.map((p) =>
          p.target === "learn" ? { ...p, url: live, publishedAt: new Date().toISOString(), reference: `Live on swap.io/learn (merge request: ${p.reference?.match(/merge_requests\/\d+/)?.[0] ?? "see GitLab"})` } : p
        ),
      });
      console.log(`✓ Live on /learn: ${a.title} → ${live}`);
      continue;
    }
    const staging = `${LEARN_STAGING}/${slug}/`;
    if (!rec.reference?.includes("On staging") && (await pageIsUp(staging, a))) {
      const fresh = store.get(a.id)!;
      store.update(a.id, {
        published: fresh.published.map((p) => (p.target === "learn" ? { ...p, reference: `On staging: ${staging} (merged; waiting for production). ${p.reference ?? ""}` } : p)),
      });
      console.log(`· On staging: ${a.title} → ${staging}`);
    }
  }
}

export const syndicationInfo = () => ({ primary: PRIMARY_PUBLISHER || null, delayDays: DELAY_DAYS });
