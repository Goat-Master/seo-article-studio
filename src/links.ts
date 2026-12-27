import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Where an article links to. Every link to a swap.io property or to one of our own
 * published articles is recorded by name (a guide, a tool page, an article on a
 * platform), so the dashboard and the tracking sheet say exactly what each piece
 * links back to. Other domains are kept as "source" links.
 */

export type LinkKind = "guide" | "hub" | "tool" | "docs" | "article" | "source";

export interface LinkTarget {
  kind: LinkKind;
  label: string; // "Guide: How to Swap Tokens on Solana", "Tool: Dust Sweeper", "Article: … (Blogger)"
  url: string; // without tracking parameters
  anchor?: string; // the link text
}

export interface LinkContext {
  /** Guides live on /learn: slug → title (from content-plan.json and our own /learn articles). */
  guideTitles: Record<string, string>;
  /** Our own published posts: clean URL → "Title (Platform)". */
  ownPosts: Record<string, string>;
}

const SITE_HOST = (() => {
  try {
    return new URL(process.env.SITE_URL || "https://swap.io").host.replace(/^www\./, "");
  } catch {
    return "swap.io";
  }
})();
const LEARN_HOSTS = new Set([SITE_HOST, "swapio.dev"]);

// Product pages, named the way brand.md names them.
const TOOL_NAMES: [RegExp, string][] = [
  [/^\/?$/, "Homepage"],
  [/^\/dust-sweeper/, "Dust Sweeper"],
  [/^\/s\/([A-Za-z0-9]+)-([A-Za-z0-9]+)/, "Swap $1 to $2"],
  [/^\/l\//, "Limit orders"],
  [/^\/r\//, "Recurring orders (DCA)"],
  [/^\/transfer/, "Transfer"],
  [/^\/privacy-vault/, "Privacy Vault"],
  [/^\/portfolio/, "Portfolio"],
  [/^\/add-funds/, "Add funds"],
  [/^\/challenges|^\/seasonzero|^\/achievements/, "Trading challenges"],
  [/^\/referrals/, "Referrals"],
  [/^\/about/, "About"],
];

const TRACKING = /^(utm_|ref$|r$|fbclid|gclid)/;

/** The URL as written, minus tracking parameters and fragments (the exact address is what gets logged). */
export function cleanUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.hash = "";
    u.host = u.host.replace(/^www\./, "");
    return u.toString();
  } catch {
    return raw;
  }
}

/** Matching key: the clean URL without a trailing slash, so /learn/x and /learn/x/ are one link. */
export const urlKey = (raw: string) => cleanUrl(raw).replace(/\/+$/, "");

const slugTitle = (slug: string) => slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function classify(url: string, anchor: string | undefined, ctx: LinkContext): LinkTarget {
  const clean = cleanUrl(url);
  let u: URL;
  try {
    u = new URL(clean);
  } catch {
    return { kind: "source", label: `Source: ${url}`, url, anchor };
  }
  const host = u.host.replace(/^www\./, "");
  const path = u.pathname.replace(/\/+$/, "") || "/";
  // Our own posts on other platforms count as "article" links; on swap.io itself a page is a
  // guide or a tool page whoever wrote it.
  const own = ctx.ownPosts[urlKey(clean)];
  if (own && host !== SITE_HOST && host !== `docs.${SITE_HOST}`) return { kind: "article", label: `Article: ${own}`, url: clean, anchor };
  if (host === `docs.${SITE_HOST}`) return { kind: "docs", label: `Docs: ${path === "/" ? "home" : path}`, url: clean, anchor };
  if (LEARN_HOSTS.has(host) && /^\/learn(\/|$)/.test(path)) {
    const slug = path.split("/")[2];
    const staging = host !== SITE_HOST ? " (staging)" : "";
    if (!slug || slug === "index") return { kind: "hub", label: `Guide hub: swap.io/learn${staging}`, url: clean, anchor };
    if (slug === "faq") return { kind: "guide", label: `Guide: Q&A page${staging}`, url: clean, anchor };
    return { kind: "guide", label: `Guide: ${ctx.guideTitles[slug] || slugTitle(slug)}${staging}`, url: clean, anchor };
  }
  if (host === SITE_HOST) {
    const hit = TOOL_NAMES.find(([re]) => re.test(path));
    // Only the pair pattern carries captures ("Swap $1 to $2"); the rest are plain names.
    const name = hit ? (hit[1].includes("$") ? path.match(hit[0])![0].replace(hit[0], hit[1]) : hit[1]) : `swap.io${path}`;
    return { kind: "tool", label: `Tool: ${name}`, url: clean, anchor };
  }
  return { kind: "source", label: `Source: ${host}`, url: clean, anchor };
}

/** Every link in the markdown, classified and de-duplicated by URL. */
export function extractLinks(markdown: string, ctx: LinkContext): LinkTarget[] {
  const out = new Map<string, LinkTarget>();
  const md = markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  for (const m of md.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
    const t = classify(m[2], m[1].trim(), ctx);
    if (!out.has(urlKey(t.url))) out.set(urlKey(t.url), t);
  }
  // Bare URLs (plain-text posts, e.g. CMC) count too.
  const stripped = md.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, " ");
  for (const m of stripped.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)) {
    const t = classify(m[0].replace(/[.,;:!?]+$/, ""), undefined, ctx);
    if (!out.has(urlKey(t.url))) out.set(urlKey(t.url), t);
  }
  const order: LinkKind[] = ["guide", "hub", "tool", "docs", "article", "source"];
  return [...out.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/**
 * The page an article sends readers to: the destination set when it was commissioned, else
 * the first guide it links to, else the first tool page, else the site. This is what the
 * sheet's "Rec. Destination URL" column shows, so it is never just the homepage by default.
 */
export function destinationOf(a: { destination?: string; links?: LinkTarget[] }, siteUrl = process.env.SITE_URL || "https://swap.io"): string {
  if (a.destination) return a.destination;
  const links = a.links ?? [];
  return links.find((l) => l.kind === "guide")?.url || links.find((l) => l.kind === "tool" && !/^Tool: Homepage$/.test(l.label))?.url || links.find((l) => l.kind === "hub")?.url || siteUrl;
}

/** The links that count as backlinks: pages on swap.io (guides, the /learn hub, tool pages, docs). */
export function siteLinks(links: LinkTarget[]): LinkTarget[] {
  return links.filter((l) => l.kind !== "source" && l.kind !== "article");
}

/** One line for the sheet's description: every swap.io backlink by name WITH its exact URL. Sources are not logged. */
export function describeLinks(links: LinkTarget[]): string {
  const back = siteLinks(links).map((l) => `${l.label} (${l.url})`);
  return back.length ? `Links to: ${back.join("; ")}` : "No swap.io links";
}

/** The sheet's "Links to" column: one swap.io link per line, exact URL on every line. Sources are not logged. */
export function linksToField(links: LinkTarget[]): string {
  const back = siteLinks(links);
  if (!back.length) return "no swap.io links";
  return back.map((l) => `${l.label}: ${l.url}`).join("\n");
}

/** Guide titles from content-plan.json's existingGuides (our own /learn articles are added by the store). */
export function planGuideTitles(): Record<string, string> {
  try {
    const plan = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "content-plan.json"), "utf8"));
    const out: Record<string, string> = {};
    for (const g of plan.existingGuides ?? []) {
      const slug = String(g.url).match(/\/learn\/([a-z0-9-]+)\/?$/i)?.[1];
      if (slug) out[slug] = g.title;
    }
    return out;
  } catch {
    return {};
  }
}
