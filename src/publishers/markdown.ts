import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Article } from "../types.js";
import type { Publisher, PublishResult } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPORT_DIR = join(__dirname, "..", "..", "exports");

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "article";
}

/** Always-available export: writes the article as a .md file with frontmatter. */
export const markdownPublisher: Publisher = {
  id: "markdown",
  name: "Markdown file",
  meta: { site: "Markdown export", category: "Local file" },
  configHint: "Always available — exports to the /exports folder.",
  isConfigured: () => true,
  async publish(article: Article): Promise<PublishResult> {
    if (!existsSync(EXPORT_DIR)) mkdirSync(EXPORT_DIR, { recursive: true });
    const frontmatter = [
      "---",
      `title: ${JSON.stringify(article.title)}`,
      article.subtitle ? `subtitle: ${JSON.stringify(article.subtitle)}` : "",
      article.metaDescription ? `description: ${JSON.stringify(article.metaDescription)}` : "",
      `tags: ${article.tags.join(", ")}`,
      `type: ${article.type}`,
      `date: ${new Date().toISOString()}`,
      "---",
      "",
    ]
      .filter(Boolean)
      .join("\n");
    const file = join(EXPORT_DIR, `${slugify(article.title)}.md`);
    writeFileSync(file, frontmatter + "\n" + article.contentMarkdown + "\n", "utf-8");
    return { reference: file };
  },
};
