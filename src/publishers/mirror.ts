import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Article } from "../types.js";
import type { Publisher, PublishResult } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXPORT_DIR = join(__dirname, "..", "..", "exports", "mirror");

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "post";
}

/**
 * Mirror publishes on-chain (entries stored on Arweave, signed by your Ethereum
 * wallet). There is no server API key and we won't hold your private key, so this
 * can't auto-publish. Instead it writes a clean, paste-ready file you drop into
 * Mirror's editor. (Want real crypto-native auto-publish? Paragraph has an API —
 * ask and I'll build a Paragraph publisher.)
 */
export const mirrorPublisher: Publisher = {
  id: "mirror",
  name: "Mirror",
  meta: { site: "Mirror", homepage: "https://mirror.xyz/", newPostUrl: "https://mirror.xyz/dashboard", category: "Blog Publishing Platform", cost: "Free", contact: "Self-post" },
  configHint: "Mirror needs on-chain wallet signing — this exports a paste-ready file instead.",
  isConfigured: () => true,
  async publish(article: Article): Promise<PublishResult> {
    if (!existsSync(EXPORT_DIR)) mkdirSync(EXPORT_DIR, { recursive: true });
    const body = `# ${article.title}\n\n${article.subtitle ? `_${article.subtitle}_\n\n` : ""}${article.contentMarkdown}\n`;
    const file = join(EXPORT_DIR, `${slugify(article.title)}.md`);
    writeFileSync(file, body, "utf-8");
    return { reference: `paste-ready file → ${file}` };
  },
};
