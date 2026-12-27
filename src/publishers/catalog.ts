import type { PlatformMeta, Publisher } from "./types.js";

/**
 * Article platforms from the SEO placement sheet that don't have a working
 * integration yet.
 *
 * (Blogger and Tumblr are real publishers now: see blogger.ts and tumblr.ts.)
 *
 *  - "api" platforms have a public posting API. They stay "not configured" until
 *    the credentials below are in .env AND the integration is written and tested
 *    against a real account (each API needs its own OAuth/app setup).
 *  - "manual" platforms have no public posting API that we know of, so the team
 *    posts by hand. They're listed for reference and never offered as targets.
 *
 * Profile/directory listings from the sheet (CoinMarketCap, Crunchbase, F6S,
 * Brownbook, Cryptwerk, CryptoIndustry, Indiegogo, Wakelet, Quora, Pinterest)
 * are one-off placements rather than per-article targets, so they're not here.
 */
interface PendingPlatform {
  id: string;
  name: string;
  meta: PlatformMeta;
  /** Env vars the integration will need. Omit for manual-only platforms. */
  apiEnv?: string[];
  note?: string;
}

function pending(p: PendingPlatform): Publisher {
  const kind = p.apiEnv ? "api" : "manual";
  const configHint = p.apiEnv
    ? `API available — needs ${p.apiEnv.join(", ")}${p.note ? `. ${p.note}` : ""}`
    : `No public posting API — posted manually${p.note ? ` (${p.note})` : ""}`;
  return {
    id: p.id,
    name: p.name,
    kind,
    meta: p.meta,
    configHint,
    isConfigured: () => false,
    async publish() {
      throw new Error(
        kind === "api"
          ? `${p.name} isn't connected yet. Get ${p.apiEnv!.join(", ")} and the integration can be finished and tested.`
          : `${p.name} has no posting API. Export the article (Markdown) and post it by hand.`
      );
    },
  };
}

const free = { cost: "Free" };

export const catalogPublishers: Publisher[] = [
  // ── Public posting API available ────────────────────────────────────────────
  pending({
    id: "reddit",
    name: "Reddit",
    meta: { site: "Reddit — r/solana, r/defi", homepage: "https://reddit.com/r/solana", category: "Community Platform", contact: "Self-post", ...free },
    apiEnv: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET", "REDDIT_USERNAME", "REDDIT_PASSWORD"],
    note: "Script app at reddit.com/prefs/apps; mind each subreddit's self-promo rules",
  }),
  pending({
    id: "livejournal",
    name: "LiveJournal",
    meta: { site: "LiveJournal", homepage: "https://www.livejournal.com/", category: "Blogging Platform", contact: "Self-post", ...free },
    apiEnv: ["LIVEJOURNAL_USERNAME", "LIVEJOURNAL_PASSWORD"],
    note: "Legacy XML-RPC posting API",
  }),

  // ── Manual only (no public posting API) ─────────────────────────────────────
  pending({ id: "hackernoon", name: "HackerNoon", meta: { site: "HackerNoon", homepage: "https://hackernoon.com/", category: "Blog", cost: "Free / Editorial", contact: "Pitch / Submit" }, note: "editorial review" }),
  pending({ id: "vocal", name: "Vocal", meta: { site: "Vocal", homepage: "https://vocal.media/", category: "Publishing Platform", contact: "Self-post", ...free } }),
  pending({ id: "coinmarketcap", name: "CoinMarketCap Community", meta: { site: "CoinMarketCap Community", homepage: "https://coinmarketcap.com/community/profile/swap1io/", newPostUrl: "https://coinmarketcap.com/community/", category: "Crypto community feed", contact: "Self-post", ...free }, note: "read-only API; Post manually copies the article and opens the feed, then log the post link" }),
  pending({ id: "writeupcafe", name: "WriteUpCafe", meta: { site: "WriteUpCafe", homepage: "https://writeupcafe.com/", newPostUrl: "https://writeupcafe.com/post-writeup", category: "Article Submission", contact: "Self-post", ...free }, note: "no API; Post manually opens its editor" }),
  pending({ id: "theomnibuzz", name: "The OmniBuzz", meta: { site: "The OmniBuzz", homepage: "https://theomnibuzz.com/", newPostUrl: "https://theomnibuzz.com/submit", category: "Article Submission", contact: "Self-post / Contact Editor", ...free }, note: "no API; editorial review + AI screening (auto-rejects >70% AI text); Post manually opens its editor" }),
  pending({ id: "calameo", name: "Calameo", meta: { site: "Calameo", homepage: "https://www.calameo.com/", newPostUrl: "https://www.calameo.com/upload", category: "Document Sharing", contact: "Self-post", ...free }, note: "no API for posting; upload the article as a PDF/document, Post manually opens the upload page" }),
  pending({ id: "livepositively", name: "LivePositively", meta: { site: "livepositively", homepage: "https://livepositively.com/", category: "Article Post", contact: "Platform", ...free } }),
  pending({ id: "differblog", name: "Differ.blog", meta: { site: "Differ.blog", homepage: "https://differ.blog/", category: "Blog", contact: "Self-post", ...free } }),
  pending({ id: "articlescad", name: "ArticlesCAD", meta: { site: "ArticlesCAD", homepage: "https://articlescad.com/", category: "Blog", contact: "Self-post", ...free } }),
  pending({ id: "logcla", name: "Logcla", meta: { site: "Logcla", homepage: "https://logcla.com/", category: "Blog / Profile", contact: "Self-post", ...free } }),
  pending({ id: "contrank", name: "Contrank", meta: { site: "Contrank", homepage: "https://contrank.com/", category: "Blog", contact: "Self-post", ...free } }),
  pending({ id: "realblogwriter", name: "RealBlogWriter", meta: { site: "blogwritter", homepage: "https://realblogwriter.com/", category: "Blog", contact: "Self-post", ...free }, note: "posts need approval" }),
  pending({ id: "writexo", name: "Writexo", meta: { site: "Writexo", homepage: "https://writexo.com/", category: "Guest Post", cost: "Free / Contributor", contact: "Outreach" }, note: "outreach" }),
  pending({ id: "guestcountry", name: "GuestCountry", meta: { site: "gustcountry", homepage: "https://guestcountry.com/", category: "Guest Post", cost: "Free / Contributor", contact: "Outreach" }, note: "outreach" }),
  pending({ id: "prepostr", name: "Prepostr (RetreatPool)", meta: { site: "prepostr", homepage: "http://www.retreatpool.com/", category: "Guest Post", cost: "Free / Contributor", contact: "Outreach" }, note: "outreach" }),
];
