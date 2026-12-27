import type { Article } from "../types.js";
import type { Publisher, PublishResult } from "./types.js";

/**
 * WordPress publisher. Creates the post as a DRAFT via the REST API so nothing
 * goes live without a final click inside WordPress. Requires an Application
 * Password (Users → Profile → Application Passwords in wp-admin).
 */
export const wordpressPublisher: Publisher = {
  id: "wordpress",
  name: "WordPress (draft)",
  meta: { site: "WordPress", category: "Blog Publishing Platform", contact: "Self-post" },
  configHint: "Set WORDPRESS_URL, WORDPRESS_USERNAME, WORDPRESS_APP_PASSWORD in .env",
  isConfigured: () =>
    Boolean(
      process.env.WORDPRESS_URL &&
        process.env.WORDPRESS_USERNAME &&
        process.env.WORDPRESS_APP_PASSWORD
    ),
  async publish(article: Article): Promise<PublishResult> {
    const base = process.env.WORDPRESS_URL!.replace(/\/$/, "");
    const auth = Buffer.from(
      `${process.env.WORDPRESS_USERNAME}:${process.env.WORDPRESS_APP_PASSWORD}`
    ).toString("base64");

    const res = await fetch(`${base}/wp-json/wp/v2/posts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        title: article.title,
        // WordPress stores this as post content; markdown renders fine in most
        // block/markdown-enabled themes. Adjust to HTML conversion if needed.
        content: article.contentMarkdown,
        excerpt: article.metaDescription || article.subtitle || "",
        status: "draft",
      }),
    });

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`WordPress API error ${res.status}: ${detail.slice(0, 300)}`);
    }
    const json = (await res.json()) as { id: number; link: string };
    return { reference: String(json.id), url: json.link };
  },
};
