import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { extractLinks, planGuideTitles, type LinkContext } from "./links.js";
import type { Article } from "./types.js";

/** Map a raw DB row to an Article. */
function rowToArticle(r: any): Article {
  return {
    id: r.id,
    type: r.type,
    topic: r.topic,
    keywords: r.keywords ?? undefined,
    audience: r.audience ?? undefined,
    lengthWords: r.length_words ?? undefined,
    status: r.status,
    title: r.title,
    subtitle: r.subtitle ?? undefined,
    metaDescription: r.meta_description ?? undefined,
    tags: JSON.parse(r.tags || "[]"),
    contentMarkdown: r.content_markdown || "",
    model: r.model ?? undefined,
    wordCount: r.word_count ?? undefined,
    error: r.error ?? undefined,
    seo: r.seo ? JSON.parse(r.seo) : undefined,
    scheduled: JSON.parse(r.scheduled || "[]"),
    links: JSON.parse(r.links || "[]"),
    destination: r.destination ?? undefined,
    createdBy: r.created_by ?? undefined,
    createdByName: r.created_by_name ?? undefined,
    published: JSON.parse(r.published || "[]"),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * What the link classifier needs to know: guide titles on /learn (from the content plan and
 * our own /learn articles) and the live URLs of our own posts on every platform.
 */
function linkContext(): LinkContext {
  const guideTitles = planGuideTitles();
  const ownPosts: Record<string, string> = {};
  const rows = db.prepare("SELECT title, topic, published FROM articles").all() as { title: string; topic: string; published: string }[];
  for (const r of rows) {
    const slug = r.topic.match(/\/learn\/([a-z0-9-]+)\/?$/i)?.[1] || r.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-[^-]*$/, "");
    if (slug && !guideTitles[slug]) guideTitles[slug] = r.title;
    for (const p of JSON.parse(r.published || "[]") as { url?: string; targetName?: string; target?: string }[]) {
      if (p.url) ownPosts[cleanKey(p.url)] = `${r.title} (${(p.targetName || p.target || "").replace(/\s*\(.*\)$/, "")})`;
    }
  }
  return { guideTitles, ownPosts };
}
function cleanKey(u: string): string {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|r$)/.test(k)) x.searchParams.delete(k);
    x.hash = "";
    x.host = x.host.replace(/^www\./, "");
    let s = x.toString();
    if (x.pathname !== "/" && s.endsWith("/")) s = s.slice(0, -1);
    return s;
  } catch {
    return u;
  }
}

class Store {
  list(): Article[] {
    const rows = db
      .prepare("SELECT * FROM articles ORDER BY created_at DESC")
      .all();
    return rows.map(rowToArticle);
  }

  listByStatus(status: Article["status"]): Article[] {
    return db.prepare("SELECT * FROM articles WHERE status = ? ORDER BY created_at").all(status).map(rowToArticle);
  }

  get(id: string): Article | undefined {
    const row = db.prepare("SELECT * FROM articles WHERE id = ?").get(id);
    return row ? rowToArticle(row) : undefined;
  }

  create(
    partial: Omit<Article, "id" | "createdAt" | "updatedAt" | "published">
  ): Article {
    const now = new Date().toISOString();
    const article: Article = {
      ...partial,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      published: [],
      links: partial.contentMarkdown ? extractLinks(partial.contentMarkdown, linkContext()) : [],
    };
    db.prepare(
      `INSERT INTO articles (
        id, type, topic, keywords, audience, length_words, status, title,
        subtitle, meta_description, tags, content_markdown, model, word_count,
        error, created_by, created_by_name, published, created_at, updated_at, links, destination
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      article.id,
      article.type,
      article.topic,
      article.keywords ?? null,
      article.audience ?? null,
      article.lengthWords ?? null,
      article.status,
      article.title,
      article.subtitle ?? null,
      article.metaDescription ?? null,
      JSON.stringify(article.tags ?? []),
      article.contentMarkdown ?? "",
      article.model ?? null,
      article.wordCount ?? null,
      article.error ?? null,
      article.createdBy ?? null,
      article.createdByName ?? null,
      JSON.stringify(article.published ?? []),
      article.createdAt,
      article.updatedAt,
      JSON.stringify(article.links ?? []),
      article.destination ?? null
    );
    return article;
  }

  update(id: string, patch: Partial<Article>): Article | undefined {
    const existing = this.get(id);
    if (!existing) return undefined;
    const merged: Article = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    // Keep the link list in step with the text.
    if (typeof patch.contentMarkdown === "string" && patch.contentMarkdown !== existing.contentMarkdown) {
      merged.links = extractLinks(patch.contentMarkdown, linkContext());
    }
    db.prepare(
      `UPDATE articles SET
        type = ?, topic = ?, keywords = ?, audience = ?, length_words = ?,
        status = ?, title = ?, subtitle = ?, meta_description = ?, tags = ?,
        content_markdown = ?, model = ?, word_count = ?, error = ?,
        created_by = ?, created_by_name = ?, published = ?, seo = ?, scheduled = ?, updated_at = ?, links = ?, destination = ?
      WHERE id = ?`
    ).run(
      merged.type,
      merged.topic,
      merged.keywords ?? null,
      merged.audience ?? null,
      merged.lengthWords ?? null,
      merged.status,
      merged.title,
      merged.subtitle ?? null,
      merged.metaDescription ?? null,
      JSON.stringify(merged.tags ?? []),
      merged.contentMarkdown ?? "",
      merged.model ?? null,
      merged.wordCount ?? null,
      merged.error ?? null,
      merged.createdBy ?? null,
      merged.createdByName ?? null,
      JSON.stringify(merged.published ?? []),
      merged.seo ? JSON.stringify(merged.seo) : null,
      JSON.stringify(merged.scheduled ?? []),
      merged.updatedAt,
      JSON.stringify(merged.links ?? []),
      merged.destination ?? null,
      merged.id
    );
    return merged;
  }

  /** Recompute the link list for every article (backfill, or after the classifier changes). */
  recomputeAllLinks(): number {
    const ctx = linkContext();
    let n = 0;
    for (const a of this.list()) {
      const links = extractLinks(a.contentMarkdown || "", ctx);
      db.prepare("UPDATE articles SET links = ? WHERE id = ?").run(JSON.stringify(links), a.id);
      n++;
    }
    return n;
  }

  remove(id: string): boolean {
    const res = db.prepare("DELETE FROM articles WHERE id = ?").run(id);
    return res.changes > 0;
  }
}

export const store = new Store();

// ── Usage tracking (for spend caps) ─────────────────────────────────────────

function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

export const usage = {
  record(userId: string): void {
    db.prepare(
      "INSERT INTO usage_log (user_id, day, created_at) VALUES (?, ?, ?)"
    ).run(userId, utcDay(), new Date().toISOString());
  },
  countUserToday(userId: string): number {
    const row = db
      .prepare("SELECT COUNT(*) AS n FROM usage_log WHERE user_id = ? AND day = ?")
      .get(userId, utcDay()) as { n: number };
    return row.n;
  },
  countGlobalToday(): number {
    const row = db
      .prepare("SELECT COUNT(*) AS n FROM usage_log WHERE day = ?")
      .get(utcDay()) as { n: number };
    return row.n;
  },
};
