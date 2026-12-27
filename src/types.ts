// "tool-page": copy for one of swap.io's own app pages, handed to its developers (not a blog post).
// "support": a short piece for outside platforms (Blogger, Substack, CMC Community) whose job is to
// link readers into swap.io/learn guides; it has no /learn original, so it skips the syndication delay.
import type { LinkTarget } from "./links.js";

export type ArticleType = "educational" | "news" | "deep-dive" | "opinion" | "tool-page" | "support";

export type ArticleStatus =
  | "generating"
  | "optimizing" // written; going through the SEO pass (optimizer.ts) before it becomes a draft
  | "draft"
  | "reviewed"
  | "published"
  | "error";

export interface SeoCheck {
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface ClusterKeyword {
  keyword: string;
  covered: boolean; // appears in the article text
}

export interface KeywordCluster {
  primary: string;
  intent: string; // informational | commercial | transactional | navigational
  secondary: ClusterKeyword[];
  supporting: ClusterKeyword[]; // long-tail phrases and questions
}

/** The SEO pass every article goes through before it's shown as a draft. */
export interface SeoReport {
  score: number; // 0-100
  checks: SeoCheck[];
  cluster?: KeywordCluster;
  schema: Record<string, unknown>[]; // JSON-LD objects
  revised: boolean; // the fix step rewrote parts of the article
  notes: string[];
  optimizedAt: string;
}

export interface PublishRecord {
  target: string; // publisher id, e.g. "markdown", "wordpress"
  targetName: string;
  publishedAt: string;
  url?: string;
  reference?: string; // remote id / file path
}

/** A copy queued to go out once the original has been live for the syndication delay. */
export interface ScheduledPublish {
  target: string;
  targetName: string;
  dueAt: string;
  trigger: string; // who asked, for the tracking sheet
  attempts: number;
  error?: string; // last failure, if any
}

export interface Article {
  id: string;
  type: ArticleType;
  topic: string;
  keywords?: string;
  audience?: string;
  lengthWords?: number;

  status: ArticleStatus;
  title: string;
  subtitle?: string;
  metaDescription?: string;
  tags: string[];
  contentMarkdown: string;

  model?: string;
  wordCount?: number;
  error?: string;
  seo?: SeoReport; // result of the last SEO pass
  links?: LinkTarget[]; // where the article links to (guides, tool pages, our own posts, sources), kept in step with the text
  destination?: string; // the swap.io page this article exists to send readers to (a /learn guide or a tool page); the sheet's "Rec. Destination URL"
  scheduled?: ScheduledPublish[]; // copies waiting for the syndication delay (syndication.ts)

  createdBy?: string; // user id
  createdByName?: string; // display handle/name

  createdAt: string;
  updatedAt: string;
  published: PublishRecord[];
}

export type UserStatus = "pending" | "approved" | "revoked";

export interface User {
  id: string; // X user id
  username: string; // X handle
  name?: string;
  avatarUrl?: string;
  status: UserStatus;
  isAdmin: boolean;
  createdAt: string;
  approvedAt?: string;
}

export interface GenerateRequest {
  type: ArticleType;
  topic?: string; // subject / what it's about
  title?: string; // optional exact title to write to
  keywords?: string;
  audience?: string;
  lengthWords?: number;
  linkTarget?: string; // swap.io page the article should send readers to (from the content plan)
  refresh?: { url: string; title: string; markdown: string; figures?: string[]; faq?: { question: string; answer: string }[] }; // rewrite this existing /learn guide in place, keeping its figures and FAQ
}
