import type { Article } from "../types.js";
import type { Publisher, PublishOptions, PublishResult } from "./types.js";

/**
 * Dev.to publisher, via the Forem API v1.
 *
 * Needs DEVTO_API_KEY in .env (generated at https://dev.to/settings/extensions).
 * DEVTO_PUBLISH=live publishes immediately; anything else saves drafts on Dev.to.
 */
const API = "https://dev.to/api/articles";
const LIVE = (process.env.DEVTO_PUBLISH || "draft").toLowerCase() === "live";
// Dev.to tags are communities people follow (4 at most), so every post uses these rather than
// its SEO keywords, which would turn into tags nobody follows ("swappedwrongtoken").
const TAGS = ["solana", "crypto", "defi", "web3"];

export const devtoPublisher: Publisher = {
  id: "devto",
  name: LIVE ? "Dev.to" : "Dev.to (draft)",
  kind: "api",
  meta: { site: "Dev.to", homepage: "https://dev.to/", newPostUrl: "https://dev.to/new", category: "Blog Publishing Platform", cost: "Free", contact: "Self-post" },
  configHint: "Set DEVTO_API_KEY in .env (generate it at dev.to/settings/extensions)",
  isConfigured: () => Boolean(process.env.DEVTO_API_KEY),
  async publish(article: Article, opts?: PublishOptions): Promise<PublishResult> {
    const res = await fetch(API, {
      method: "POST",
      headers: {
        "api-key": process.env.DEVTO_API_KEY!,
        "Content-Type": "application/json",
        Accept: "application/vnd.forem.api-v1+json",
      },
      body: JSON.stringify({
        article: {
          title: article.title,
          body_markdown: article.contentMarkdown,
          published: LIVE,
          tags: TAGS,
          description: article.metaDescription,
          ...(opts?.canonicalUrl ? { canonical_url: opts.canonicalUrl } : {}),
        },
      }),
    });
    if (!res.ok) {
      const hint = res.status === 401 ? " Check DEVTO_API_KEY in .env." : "";
      throw new Error(`Dev.to publish failed (${res.status}): ${(await res.text()).slice(0, 200)}${hint}`);
    }
    const json = (await res.json()) as { id: number; url?: string };
    return LIVE ? { url: json.url, reference: String(json.id) } : { reference: `Dev.to draft ${json.id}` };
  },
};
