import { bloggerPublisher } from "./blogger.js";
import { learnPublisher } from "./learn.js";
import { catalogPublishers } from "./catalog.js";
import { tumblrPublisher } from "./tumblr.js";
import { devtoPublisher } from "./devto.js";
import { markdownPublisher } from "./markdown.js";
import { wordpressPublisher } from "./wordpress.js";
import { mediumPublisher } from "./medium.js";
import { mirrorPublisher } from "./mirror.js";
import { substackPublisher } from "./substack.js";
import type { Article } from "../types.js";
import { variantFor } from "../variants.js";
import type { Publisher, PublishResult } from "./types.js";

export const publishers: Publisher[] = [
  learnPublisher,
  markdownPublisher,
  wordpressPublisher,
  mediumPublisher,
  mirrorPublisher,
  substackPublisher,
  bloggerPublisher,
  tumblrPublisher,
  devtoPublisher,
  ...catalogPublishers,
];

export function getPublisher(id: string): Publisher | undefined {
  return publishers.find((p) => p.id === id);
}

// The platform that holds the original copy of each article (e.g. "blogger"), so search
// engines index that one. Copies published elsewhere afterwards link back to it.
export const PRIMARY_PUBLISHER = (process.env.PRIMARY_PUBLISHER || "").trim().toLowerCase();
// Local file exports aren't public copies, so they don't get the link back. The /learn
// hand-off is the original itself, and its links to swap.io are internal: no tracking tags.
const NO_LINK_BACK = new Set(["markdown", "learn"]);

/**
 * Publish an article to one platform. Once the article is live on PRIMARY_PUBLISHER, other
 * platforms get an "Originally published at" line pointing to it, and the URL is passed as
 * canonicalUrl for platforms whose API accepts one (Medium).
 */
export async function publishArticle(publisher: Publisher, source: Article): Promise<PublishResult> {
  // Each outside platform gets its own variation of the text (variants.ts); the original stays on /learn.
  const article = await variantFor(source, publisher.id);
  const tagged = NO_LINK_BACK.has(publisher.id) || article.type === "tool-page"
    ? article.contentMarkdown
    : tagBrandLinks(article.contentMarkdown, publisher.id, slugify(source.title)); // campaign name stays the same across platforms
  // Figures are written with site paths (/learn/images/...); a copy on another platform needs the full URL.
  const site = (process.env.SITE_URL || "https://swap.io").replace(/\/$/, "");
  const body = publisher.id === "learn" ? tagged : tagged.replace(/(src="|\]\()(\/learn\/images\/)/g, `$1${site}$2`);
  const original =
    PRIMARY_PUBLISHER && publisher.id !== PRIMARY_PUBLISHER && !NO_LINK_BACK.has(publisher.id)
      ? article.published.find((p) => p.target === PRIMARY_PUBLISHER && p.url)?.url
      : undefined;
  if (!original) return publisher.publish({ ...article, contentMarkdown: body });
  const contentMarkdown = `${body.trim()}\n\n*Originally published at [${article.title}](${original}).*`;
  return publisher.publish({ ...article, contentMarkdown }, { canonicalUrl: original });
}

// Tracking tags on links to the brand's site, so its analytics can tie a visit (and a wallet
// connect) to the article and platform it came from. UTM_TAGS=off turns this off.
const SITE_HOST = (() => {
  try {
    return new URL(process.env.SITE_URL || "https://swap.io").host.replace(/^www\./, "");
  } catch {
    return "swap.io";
  }
})();
const UTM_ON = (process.env.UTM_TAGS || "on").toLowerCase() !== "off";

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export function tagBrandLinks(md: string, source: string, campaign: string): string {
  if (!UTM_ON) return md;
  return md.replace(/\]\((https?:\/\/[^)\s]+)\)/g, (whole, href: string) => {
    try {
      const u = new URL(href);
      if (u.host.replace(/^www\./, "") !== SITE_HOST || u.searchParams.has("utm_source")) return whole;
      u.searchParams.set("utm_source", source);
      u.searchParams.set("utm_medium", "article");
      u.searchParams.set("utm_campaign", campaign);
      return `](${u.toString()})`;
    } catch {
      return whole;
    }
  });
}

/** Serialisable summary for the dashboard. */
export function publisherSummaries() {
  return publishers.map((p) => {
    const configured = p.isConfigured();
    return {
      id: p.id,
      name: p.name,
      configured,
      // ready: can publish now · setup: posting API exists, needs credentials · manual: team posts by hand
      status: configured ? "ready" : p.kind === "manual" ? "manual" : "setup",
      hint: p.configHint,
      homepage: p.meta?.homepage,
      postUrl: p.meta?.newPostUrl || p.meta?.homepage,
      // One-time sign-in platforms: offer Connect once configured, Disconnect once connected.
      connectUrl: p.oauth?.ready() && !p.oauth.connected() ? `/auth/${p.id}/connect` : undefined,
      canDisconnect: Boolean(p.oauth?.connected()),
      isPrimary: p.id === PRIMARY_PUBLISHER, // holds the original; other platforms get delayed copies
    };
  });
}
