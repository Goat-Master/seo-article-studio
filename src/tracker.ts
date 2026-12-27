import { getPublisher } from "./publishers/index.js";
import { describeLinks, destinationOf, linksToField } from "./links.js";
import type { Article, PublishRecord } from "./types.js";

const WEBHOOK_URL = process.env.SHEET_WEBHOOK_URL || "";
const WEBHOOK_TOKEN = process.env.SHEET_WEBHOOK_TOKEN || "";
// Which spreadsheet/tab to write to. Lets the sheet change without redeploying the script.
const SPREADSHEET_ID = process.env.SHEET_SPREADSHEET_ID || "";
const SHEET_TAB = process.env.SHEET_TAB || "";
const SITE_URL = process.env.SITE_URL || "https://swap.io";

export function sheetTrackingOn(): boolean {
  return Boolean(WEBHOOK_URL);
}

/**
 * Append one row per publication to the tracking Google Sheet, via the Apps Script
 * web app in scripts/google-sheet-webhook.gs. The script puts each value under the
 * sheet's matching header, so the columns here only need to exist if the sheet has
 * them. Never throws: a sheet hiccup must not fail the publish itself.
 */
export async function logPublication(
  article: Article,
  rec: PublishRecord,
  trigger: string
): Promise<boolean> {
  if (!WEBHOOK_URL) return false;

  const meta = getPublisher(rec.target)?.meta;
  const candidate = rec.url || rec.reference || "";
  const liveLink = /^https?:\/\//i.test(candidate) ? candidate : "";
  const keyword = article.keywords || article.tags[0] || "";
  const linksTo = describeLinks(article.links ?? []);
  const description =
    `"${article.title}" (${article.type}${keyword ? `, keyword: ${keyword}` : ""}). ${linksTo}` +
    (liveLink ? "" : ". Not live yet: add the live link once it's posted.");

  try {
    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: WEBHOOK_TOKEN,
        spreadsheetId: SPREADSHEET_ID,
        sheetName: SHEET_TAB,
        publishedAt: rec.publishedAt,
        title: article.title,
        platform: meta?.site || rec.targetName,
        platformUrl: meta?.homepage || "",
        link: liveLink,
        category: meta?.category || "",
        cost: meta?.cost || "",
        contact: meta?.contact || "",
        description,
        destination: destinationOf(article, SITE_URL),
        type: article.type,
        keyword,
        words: article.wordCount ?? "",
        author: article.createdByName || "",
        trigger,
        linksTo: linksToField(article.links ?? []),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !body?.ok) throw new Error(body?.error || `HTTP ${res.status}`);
    return true;
  } catch (err) {
    console.warn(`⚠ Google Sheet log failed for "${article.title}":`, err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Rewrite the "Links to" and description cells of rows already in the sheet (matched by
 * title and platform), for example after the link list of a published article changes.
 * Needs version 4 of scripts/google-sheet-webhook.gs deployed. Never throws.
 */
let scriptVersion: number | undefined;
/** The deployed sheet script's version (an older one would treat an update as a new row). */
export async function sheetScriptVersion(): Promise<number> {
  if (scriptVersion) return scriptVersion;
  const res = await fetch(WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ping" }), signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as { version?: number };
  return (scriptVersion = Number(body.version) || 0);
}

export async function updatePublicationLinks(article: Article, rec: PublishRecord): Promise<{ ok: boolean; updated?: number; error?: string }> {
  if (!WEBHOOK_URL) return { ok: false, error: "sheet tracking is off" };
  const v = await sheetScriptVersion().catch(() => 0);
  if (v < 4) return { ok: false, error: `the deployed sheet script is v${v || "?"}; deploy v4 of scripts/google-sheet-webhook.gs first (it would add duplicate rows otherwise)` };
  const meta = getPublisher(rec.target)?.meta;
  const keyword = article.keywords || article.tags[0] || "";
  const liveLink = /^https?:\/\//i.test(rec.url || "") ? rec.url : "";
  try {
    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: WEBHOOK_TOKEN,
        action: "update",
        spreadsheetId: SPREADSHEET_ID,
        sheetName: SHEET_TAB,
        title: article.title,
        platform: meta?.site || rec.targetName,
        link: liveLink,
        description:
          `"${article.title}" (${article.type}${keyword ? `, keyword: ${keyword}` : ""}). ${describeLinks(article.links ?? [])}` +
          (liveLink ? "" : ". Not live yet: add the live link once it's posted."),
        linksTo: linksToField(article.links ?? []),
        destination: destinationOf(article, SITE_URL),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; updated?: number; error?: string } | null;
    if (!res.ok || !body?.ok) return { ok: false, error: body?.error || `HTTP ${res.status}` };
    return { ok: true, updated: body.updated };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
