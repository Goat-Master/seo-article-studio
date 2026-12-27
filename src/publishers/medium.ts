import type { Article } from "../types.js";
import type { Publisher, PublishOptions, PublishResult } from "./types.js";

/**
 * Medium publisher — creates the post as a DRAFT via Medium's Integration API.
 *
 * Caveat: Medium largely stopped issuing new integration tokens around 2023, so
 * this only works if your account already has (or can obtain) a MEDIUM_TOKEN
 * from https://medium.com/me/settings → "Integration tokens". The code is
 * correct regardless; it will surface a clear error if the token is rejected.
 */
export const mediumPublisher: Publisher = {
  id: "medium",
  name: "Medium (draft)",
  // Without a token Medium can only be posted to by hand ("Post manually" in the article view).
  kind: process.env.MEDIUM_TOKEN ? "api" : "manual",
  meta: { site: "Medium", homepage: "https://medium.com/", newPostUrl: "https://medium.com/new-story", category: "Blog Publishing Platform", cost: "Free", contact: "Self-post" },
  configHint: "No integration token on this account (Medium stopped issuing them). Use Post manually in the article view.",
  isConfigured: () => Boolean(process.env.MEDIUM_TOKEN),
  async publish(article: Article, opts?: PublishOptions): Promise<PublishResult> {
    const token = process.env.MEDIUM_TOKEN!;
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    // 1. Resolve the author id.
    const meRes = await fetch("https://api.medium.com/v1/me", { headers });
    if (!meRes.ok) {
      throw new Error(
        `Medium auth failed (${meRes.status}). Your MEDIUM_TOKEN may be invalid or the API is disabled for your account.`
      );
    }
    const me = (await meRes.json()) as { data: { id: string } };

    // 2. Create the post as a draft.
    const res = await fetch(`https://api.medium.com/v1/users/${me.data.id}/posts`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: article.title,
        contentFormat: "markdown",
        content: `# ${article.title}\n\n${article.contentMarkdown}`,
        tags: article.tags.slice(0, 3), // Medium keeps only the first 3
        publishStatus: "draft",
        ...(opts?.canonicalUrl ? { canonicalUrl: opts.canonicalUrl } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Medium publish failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    const json = (await res.json()) as { data: { id: string; url: string } };
    return { url: json.data.url, reference: json.data.id };
  },
};
