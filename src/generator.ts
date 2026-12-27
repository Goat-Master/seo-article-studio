import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { quoteNotes } from "./quotes.js";
import type { ArticleType, GenerateRequest } from "./types.js";

export const client = new Anthropic(); // reads ANTHROPIC_API_KEY from env
export const MODEL = process.env.MODEL || "claude-opus-4-8";
// Hard limit for one article (research + writing). News research alone can take ~10 minutes,
// and refreshing a long /learn guide (research + a rewrite of ~1,500 words) can take longer.
const GENERATION_TIMEOUT_MS = 25 * 60_000;
// Low-quality domains the research step must not use as sources (SEO listicles, marketing blogs).
export const BLOCKED_SOURCES = [
  "managernest.com", "bolttx.io", "openliquid.io", "coinspot.io", "financefeeds.com", "eco.com", "madeonsol.com",
  "swapspace.co", "walletmaster.tools", "blockchainreporter.net", "stablecoininsider.org", "datawallet.com",
  "coinlaw.io", "pumpparade.com", "phemex.com", "mexc.com", "kucoin.com", "bitget.com", "memeburn.com",
  "spendnode.io", "onebullex.com", "captainaltcoin.com", "vocal.media",
];
// Web searches allowed per article's research step.
const RESEARCH_SEARCHES = 4;

// Brand + content focus (override via .env if this ever changes).
export const SITE_NAME = process.env.SITE_NAME || "swap.io";
export const SITE_URL = process.env.SITE_URL || "https://swap.io";
const CONTENT_FOCUS = process.env.CONTENT_FOCUS || "the Solana ecosystem and Solana DeFi";

// AI-tell words the style rules ban; the SEO check (optimizer.ts) flags them too.
export const BANNED_PHRASES = [
  "delve", "landscape", "realm", "testament", "navigating", "tapestry", "unlock", "harness", "leverage",
  "in the ever-evolving world of", "in today's fast-paced", "it is important to note", "it is worth noting",
  "that being said", "in conclusion", "moreover", "furthermore", "seamless", "robust", "game-changer", "revolutionize",
];

// Facts about the brand the writer may use (brand.md in the project root). Read on every
// call so edits apply to the next article without a restart.
const BRAND_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "brand.md");
function brandBrief(): string {
  try {
    return readFileSync(BRAND_FILE, "utf8").trim();
  } catch {
    return "";
  }
}

interface TypeSpec {
  label: string;
  guidance: string;
  useWeb: boolean;
}

const TYPE_SPECS: Record<ArticleType, TypeSpec> = {
  educational: {
    label: "Educational explainer",
    guidance:
      "Write an evergreen explainer that teaches the concept from first principles. " +
      "Assume an intelligent reader who is new to this specific topic. Define jargon on first use, " +
      "use concrete analogies, and include a short 'why it matters' section. Prioritise clarity and accuracy over hype.",
    useWeb: false,
  },
  news: {
    label: "News / market analysis",
    guidance:
      "Write timely analysis grounded in current, verifiable facts from the research notes (TVL, volumes, prices, dates, " +
      "protocol events, exploits). Attribute concrete figures and cite their sources inline as markdown links. Separate " +
      "reporting from interpretation and add your own analysis of what the numbers mean. Never invent numbers: if a figure " +
      "isn't in the research, leave it out or say it's unconfirmed.",
    useWeb: true,
  },
  "deep-dive": {
    label: "Protocol deep-dive",
    guidance:
      "Write an in-depth breakdown of the protocol: what it does, how the mechanism works, tokenomics, " +
      "revenue/fee model, key risks (smart-contract, economic, governance, regulatory), and how it compares to alternatives. " +
      "Use the research notes for current parameters and recent developments, citing sources inline. Be rigorous and " +
      "balanced, and cover risks honestly.",
    useWeb: true,
  },
  opinion: {
    label: "Opinion / thought leadership",
    guidance:
      "Write a sharp, opinionated take with a clear thesis stated up front. Make a real argument and defend it, " +
      "acknowledge the strongest counterpoint, and end with a concrete prediction or call to action. " +
      "Confident and distinctive voice, but every claim must still be defensible.",
    useWeb: false,
  },
  support: {
    label: "support article for outside platforms",
    guidance:
      "Write a short, self-contained piece (500 to 800 words) for a third-party platform such as a blog or a crypto community feed. " +
      "Its job is to send readers into the swap.io/learn guides: pick a fresh angle (a checklist, a set of questions answered, a myth " +
      "list, a timely hook), say something useful in its own right, and link to two to four of the live guides as the place to go deeper, " +
      "with descriptive anchor text and a one-line reason for each. Do not restate a guide at length. Plain, direct, no hype.",
    useWeb: false,
  },
  "tool-page": {
    label: `page copy for ${SITE_NAME}'s own app page`,
    guidance:
      "Write the on-page copy for this page of the app, 300 to 600 words, to be added below the tool by the developers. " +
      "Structure: a page-specific H1 as the title, a 2 to 3 sentence intro saying what the tool does, ## How it works (numbered steps), " +
      "## Things to know (limits, costs the user pays such as network fees, and risks), and ## FAQ with 4 to 6 questions as ### headings " +
      "followed by short direct answers. Describe only features in the brand brief. Plain, helpful product copy: no hype. " +
      "You can't see the app, so don't invent interface details, steps, limits, fees or behaviour the brand brief doesn't state. " +
      "Where the copy needs such a detail, write the likely wording and mark it inline as [CONFIRM: what the developers must check], " +
      "so nothing unverified ships as fact. General Solana facts (for example that token accounts hold a refundable rent deposit) are fine; " +
      "don't quote rent amounts, since Solana is cutting rent in stages during 2026.",
    useWeb: false,
  },
};

/**
 * Pick a fresh, timely DeFi topic for hands-free (autopilot) generation.
 * Passes recent titles so it doesn't repeat itself; uses web search for currency.
 */
export async function suggestTopic(recentTitles: string[], type: ArticleType): Promise<string> {
  const spec = TYPE_SPECS[type];
  const avoid = recentTitles.length
    ? `\n\nDo NOT repeat or closely overlap these recently covered topics:\n- ${recentTitles.slice(0, 25).join("\n- ")}`
    : "";
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 1000,
    tools: [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: 2 }],
    system:
      `You are a DeFi content editor for ${SITE_NAME}, a Solana token swap platform. Your focus is ${CONTENT_FOCUS}. ` +
      "Pick ONE specific, compelling, currently-relevant topic with real search demand (people should be Googling it). " +
      "Favor topics where a Solana swap app is genuinely useful to the reader (wallet hygiene like reclaiming rent, why swaps fail, slippage " +
      "and routing, limit orders and DCA, self-custody), without making the brand itself the topic. Prefer specific long-tail searches: " +
      "head terms like 'solana swap' or 'solana dex' are owned by Jupiter, Raydium and the big wallets. " +
      "Reply with ONLY the topic as a single line: no numbering, no quotes, no explanation, no dashes.",
    messages: [
      {
        role: "user",
        content: `Suggest one strong topic for a ${spec.label} focused on ${CONTENT_FOCUS} and token swapping, aimed at a crypto-native audience. Prefer something timely or an evergreen keyword that is underserved.${avoid}`,
      },
    ],
  });
  const text = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join(" ")
    .trim();
  // Take the last non-empty line (models sometimes prepend search notes).
  const line = text.split("\n").map((l) => l.trim()).filter(Boolean).pop() || text;
  return line.replace(/^["'#\-\d.\s]+/, "").replace(/["']$/, "").trim() || "The state of DeFi this week";
}

export interface GeneratedArticle {
  title: string;
  subtitle?: string;
  metaDescription?: string;
  tags: string[];
  contentMarkdown: string;
  model: string;
  wordCount: number;
}

/**
 * House style for every article. `format` only changes the OUTPUT FORMAT section:
 * "json" is used by the app (structured output, so nothing but the article can come
 * back), "markdown" is the frontmatter document the Claude Code /article command writes.
 */
export function buildSystemPrompt(format: "json" | "markdown" = "markdown", kind: "article" | "tool-page" = "article"): string {
  const output =
    format === "json"
      ? [
          "OUTPUT FORMAT: fill the JSON fields:",
          "- title: the article title",
          "- subtitle: one-sentence deck that expands on the title",
          "- description: a 150-160 character meta description",
          "- tags: 3 to 5 tags, primary keyword first",
          "- body: the COMPLETE article in markdown, from the intro to the closing call to action. No frontmatter, and don't repeat the title as an H1.",
          "",
          "Body rules: use ## and ### headings, short paragraphs, and bullet lists where useful. Start the body with the intro or the first ## section.",
          ...(kind === "article"
            ? [
                "End with, in this order: a '## Key Takeaways' section (4 to 6 one-sentence bullets), a '## Frequently Asked Questions' section (4 to 6 questions a reader would type into Google, each as a '### Question?' heading followed by a one-to-three-sentence answer), then the one-sentence closing call to action as the final paragraph.",
              ]
            : []),
        ]
      : [
          "OUTPUT FORMAT: return the article as a single markdown document that begins with a YAML frontmatter block, exactly like this:",
          "---",
          "title: The article title",
          "subtitle: One-sentence deck that expands on the title",
          "description: A 150-160 character meta description",
          "tags: primary-keyword, tag-two, tag-three",
          "---",
          "",
          "# Then the article body in markdown",
          "",
          "Body rules: use ## and ### headings, short paragraphs, and bullet lists where useful. Do not repeat the title as an H1 if it is already in frontmatter. Start the body with the intro or the first ## section.",
        ];
  return [
    "You are a senior DeFi writer and editor producing publication-ready, SEO-optimized articles for a crypto-native audience.",
    `Your focus is ${CONTENT_FOCUS}. Favor Solana-native protocols, tokens, and mechanics (Jupiter, Raydium, Orca, marinade, Kamino, Jito, SPL tokens, etc.) unless the topic is explicitly cross-chain.`,
    "You understand DeFi deeply: AMMs, DEXs, token swaps, lending markets, liquid staking, restaking, perps, stablecoins, MEV, bridges, governance, and tokenomics.",
    "",
    "VOICE AND STYLE (write like a sharp human, not an AI):",
    "- Never use em dashes or en dashes ( — or – ). Use commas, periods, or parentheses instead. Keep hyphens only inside compound words like 'long-term' or 'smart-contract'.",
    `- Ban these AI-tell words and phrases: ${BANNED_PHRASES.map((p) => (p.includes(" ") ? `'${p}'` : p)).join(", ")} (leverage as a verb).`,
    "- Vary sentence length. Mix short, punchy sentences with longer ones. Do not start consecutive sentences the same way, and do not overuse tricolons (lists of three).",
    "- Be direct and concrete. Prefer specific numbers, protocol names, and real examples over vague claims. Cut hedging and filler.",
    "- Contractions are fine. Write the way a knowledgeable person actually talks. No breathless hype, no empty 'in the world of' intros. Earn the first sentence.",
    "",
    "ACCURACY: Do not fabricate statistics, dates, or protocol details. Whenever a fact or figure comes from research, cite its source as an inline markdown link.",
    "- Evergreen pages (guides, explainers, how-tos) never pin a figure to a date (\"$72.26 billion in the 30 days ending October 6, 2026\"); write durable wording (\"tens of billions of dollars in DEX volume every month\") and keep the source link. Exact dated figures belong in news articles and labelled snapshots.",
    "- A company's own performance number (\"34x better sandwich protection\", \"2x faster\") is a claim, not a fact: attribute it (\"Jupiter says\") and link the company's own announcement or docs, never a repost on a news aggregator (TradingView news, Yahoo Finance).",
    "",
    "NO ADVICE: This is education, not financial or legal advice. Explain how things work and state the risks plainly. Never tell readers what to buy, sell or hold, never predict prices as fact, and never promise returns or say anything is risk-free.",
    "",
    "SEO:",
    "- Pick one primary keyword phrase for the topic. Use it naturally in the title, the first 100 words, at least one H2 heading, and the meta description. Do not keyword-stuff.",
    "- Title: specific and compelling, ideally under 60 characters, with the keyword near the front. No clickbait.",
    "- Meta description: 150 to 160 characters, includes the keyword, reads like a human wrote it.",
    "- Use descriptive H2/H3 subheadings phrased the way a searcher would type them. Short paragraphs. Add a bulleted list where it aids scanning.",
    `- Favor specific, long-tail search intent relevant to ${CONTENT_FOCUS} and token swapping (how to swap a specific pair, why a swap failed, reclaiming rent, limit orders and DCA). Head terms like "solana swap" are owned by Jupiter, Raydium and the big wallets.`,
    "",
    ...(kind === "tool-page"
      ? [
          `BRAND (${SITE_NAME}): this is ${SITE_NAME}'s own page, so write as the product, addressing the reader as "you".`,
          `- Use ONLY the facts in the brand brief below. Never invent fees, numbers, rankings, partnerships, audits, supported tokens or features.`,
          `- No superlatives and no price claims: never "best rate", "best price", "cheapest", "#1" or "safest".`,
          `- Mention ${SITE_NAME} and Solana together early (other products have similar names). No links are needed.`,
        ]
      : [
          `BRAND (${SITE_NAME}): these articles support ${SITE_NAME}. Give it a genuine place in the article without it reading like an ad.`,
          `- Use ONLY the facts in the brand brief below about ${SITE_NAME}. Never invent fees, numbers, rankings, partnerships, audits, supported tokens or features.`,
          "- Where the topic allows, angle the article toward the practical decisions a Solana trader makes (wallet hygiene, why swaps fail, slippage, order types, self-custody). Lead with what a reader can try in one click (the Dust Sweeper, gasless trading, limit and recurring orders), not with price.",
          `- On the first mention, call it a Solana swap aggregator (for example "${SITE_NAME}, a Solana swap aggregator"): other products have similar names.`,
          `- Mention ${SITE_NAME} 2 to 3 times: at least once INSIDE the body as a concrete, practical example (a how-to step, a fair comparison of tools, a "what to look for" checklist, a worked example), then a one-sentence low-key call to action at the end. If the topic is far from trading, one natural bridge mention plus the closing line is enough.`,
          `- Link to ${SITE_NAME} once or twice, to the page in the brand brief that matches the topic (Dust Sweeper, limit orders, a pair page) rather than the homepage, with descriptive anchor text that varies. Never "click here", never the same anchor twice.`,
          `- Never claim ${SITE_NAME} gets the "best rate", "best price" or a better price than anything else, and never call it a Jupiter alternative (it routes through Jupiter). Describe the mechanism: it compares quotes from several aggregators and routes to the highest one it finds.`,
          `- Its routing providers change: say it compares quotes from multiple routing providers (Jupiter among them). Never list the full provider set.`,
          "- When comparing aggregators (Jupiter, OKX DEX, DFlow, Hashflow), explain how each sources liquidity and show dated quote snapshots from one named source, labelled as a snapshot. Never rank them, say one is cheaper or better, or declare a winner.",
          `- Write as an independent, knowledgeable writer, not the company: no "we" or "our", no superlatives about ${SITE_NAME} (best, #1, ultimate, revolutionary, game-changing), no urgency, no hard sell. Describe what it does and let the reader decide. When comparing tools, treat the others fairly and accurately.`,
        ]),
    ...(brandBrief() ? ["", "BRAND BRIEF (the only facts you may state about the brand):", "<brand>", brandBrief(), "</brand>"] : []),
    "",
    ...output,
  ].join("\n");
}

function buildUserPrompt(req: GenerateRequest, spec: TypeSpec, researchNotes?: string): string {
  const parts: string[] = [];
  const title = req.title?.trim();
  const topic = req.topic?.trim();
  const keywords = req.keywords?.trim();

  if (req.refresh) {
    // Refresh: rewrite an existing swap.io/learn guide in place (same URL, same search intent).
    parts.push(`Rewrite and improve this existing ${SITE_NAME}/learn guide, which stays at ${req.refresh.url}.`);
    parts.push(
      "Keep its topic and search intent and everything in it that is accurate and useful. Improve it the way the SEO brief asks: " +
        "add concrete figures and worked examples (from the research notes, cited inline as markdown links), cut promotional or vague copy " +
        "and filler one-line paragraphs, fix anything outdated, and link to the app screen this guide supports. Keep useful links to other " +
        "/learn guides. You may sharpen the title, but keep its main keyword and meaning."
    );
    // What a refresh must not lose (team review of MR !19: figures, FAQ entries and the closing section had been dropped).
    parts.push(
      [
        "KEEP WHAT THE PAGE ALREADY HAS:",
        req.refresh.figures?.length
          ? `- Every <figure> block in the current guide stays in the article exactly as written (raw HTML inside the markdown), under the step or section it illustrates. There are ${req.refresh.figures.length}.`
          : "- Any <figure> block stays exactly as written, under the section it illustrates.",
        req.refresh.faq?.length
          ? `- Every existing FAQ question stays (update the answers, add questions, never remove one): ${req.refresh.faq.map((f) => `"${f.question}"`).join(", ")}.`
          : "- Every existing FAQ question stays; update answers and add questions, never remove one.",
        '- End the body with a closing call-to-action section (a ## heading such as "Ready to Make Your First Swap?", two or three sentences, linking the app screen this guide supports), placed BEFORE Key Takeaways. Product mentions go there, never inside the FAQ.',
        '- This is an evergreen page: no figure pinned to a date. Write durable wording ("tens of billions of dollars in DEX volume every month") and keep the source link.',
      ].join("\n")
    );
    parts.push(`\nCurrent title: ${req.refresh.title}\n\n<current_guide>\n${req.refresh.markdown}\n</current_guide>`);
  } else if (title && topic) {
    // Both: write to the given title, on the given subject.
    parts.push(`Write a ${spec.label} with this exact title: "${title}".`);
    parts.push(`The article is about: ${topic}. Make sure the content fully delivers on that title.`);
  } else if (title) {
    // Title only: write to the title, covering its subject completely.
    parts.push(`Write a ${spec.label} with this exact title: "${title}".`);
    parts.push("Write a complete, accurate article that fully delivers on that title.");
  } else {
    // Standard: topic and/or keywords drive it.
    parts.push(`Write a ${spec.label} about: ${topic || keywords}`);
  }

  parts.push("");
  parts.push(spec.guidance);

  if (title && !req.refresh) {
    parts.push(`\nUse the title essentially as given ("${title}") as the article title. You may make only minor tweaks for clarity; do not change its meaning.`);
  }
  if (req.audience) parts.push(`\nTarget audience: ${req.audience}`);
  if (keywords) {
    parts.push(`\nPrimary SEO keyword(s) to target: ${keywords}. Build the article around this search intent and use it naturally in the ${title ? "opening, a heading, and the meta description" : "title, opening, a heading, and the meta description"}.`);
  } else if (!title) {
    parts.push(`\nChoose one primary SEO keyword relevant to ${CONTENT_FOCUS} and token swapping, and optimize the article around it.`);
  } else {
    parts.push(`\nChoose a primary SEO keyword that fits the title and ${CONTENT_FOCUS}, and weave it in naturally.`);
  }

  const words = req.lengthWords && req.lengthWords > 0 ? req.lengthWords : req.type === "tool-page" ? 450 : 1200;
  parts.push(`\nTarget length: roughly ${words} words${req.type === "tool-page" ? "" : ", not counting the Key Takeaways and FAQ sections"}.`);
  if (req.type === "tool-page") {
    parts.push(`\nThis copy goes on ${SITE_URL}${topic?.startsWith("/") ? topic : ""}.`);
  } else if (req.linkTarget) {
    parts.push(
      /\/learn\//.test(req.linkTarget)
        ? `\nBACKLINK TARGET: this article exists to send readers to the guide at ${req.linkTarget}. Link it at least once in the body with descriptive anchor text, as the main place to go deeper on the topic (not in a footnote), and link up to three other related guides where they help.`
        : `\nBACKLINK TARGET: the ${SITE_NAME} page this article should send readers to is ${req.linkTarget}. Link it with descriptive anchor text where it fits the topic.`
    );
  }

  if (researchNotes) {
    parts.push(
      "\nRESEARCH NOTES (gathered just now from the web and live APIs). Base the article's facts, figures and recent developments on these, " +
        "cite their sources inline as markdown links, and add your own analysis on top. Don't pad with anything the notes " +
        "don't support, and don't mention the notes themselves.\n\n<research>\n" + researchNotes + "\n</research>"
    );
  }
  parts.push("\nWrite the complete article now. Do not add commentary before or after it.");
  return parts.join("\n");
}

/**
 * Research step for news / deep-dive articles: web search for current, verifiable
 * facts on the brief (title, topic, keywords). Returns the notes as markdown.
 * Collects the text from every response, since web search can split one answer
 * across several pause_turn continuations.
 */
async function research(req: GenerateRequest, spec: TypeSpec, signal?: AbortSignal): Promise<string> {
  const brief = [
    req.title && `Article title: "${req.title}"`,
    req.topic && `Topic: ${req.topic}`,
    req.keywords && `Target SEO keywords: ${req.keywords}`,
    req.audience && `Audience: ${req.audience}`,
  ]
    .filter(Boolean)
    .join("\n");
  const today = new Date().toISOString().slice(0, 10);

  // Kept lean for speed and cost: the basic search tool (the 20260209 version filters results by
  // running code, which is slower and token-heavy), a few searches, no thinking, short notes.
  const tools = [
    {
      type: "web_search_20250305" as const,
      name: "web_search" as const,
      max_uses: RESEARCH_SEARCHES,
      // SEO content farms and exchange marketing blogs that kept turning up as "sources".
      blocked_domains: BLOCKED_SOURCES,
    },
  ];
  const system =
    `You are a research assistant for a DeFi writer at ${SITE_NAME}, focused on ${CONTENT_FOCUS}. ` +
    `Use web_search to gather current, verifiable facts for the article brief. Do NOT write the article. ` +
    `You have at most ${RESEARCH_SEARCHES} searches: make each one count (broad first, then the gaps), then stop. ` +
    "Keep the notes under 500 words: facts and links only, no padding. " +
    "Only cite primary or established sources: protocol docs and official blogs, Solana docs, DefiLlama, Dune, CoinGecko, " +
    "and established crypto news (CoinDesk, The Block, Blockworks, Cointelegraph, Decrypt, Crypto Briefing). " +
    "Never cite review or 'best of' listicles, wallet or exchange marketing blogs, or sites that summarise other sites. " +
    "A figure you can only find on such a site goes under Unconfirmed, without the link.";
  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content:
        `Today is ${today}. Research this ${spec.label} brief:\n\n${brief}\n\n` +
        "Return research notes in markdown with these sections:\n" +
        "## Key facts: specific figures and dates, each with its source as a markdown link\n" +
        "## Recent developments: what changed lately and why it matters\n" +
        "## Angles worth covering: what searchers for these keywords want answered\n" +
        "## Unconfirmed or conflicting: anything you couldn't verify\n\n" +
        "Prefer primary and reputable sources (protocol docs and blogs, DefiLlama, Dune, established crypto news).",
    },
  ];

  const notes: string[] = [];
  let response: Anthropic.Message;
  let guard = 0;
  for (;;) {
    response = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 3000,
        system,
        tools,
        messages,
      },
      { signal }
    );
    notes.push(extractText(response.content));
    if (response.stop_reason !== "pause_turn" || ++guard >= 3) break;
    // Server-side tool loop paused: send the turn back so it resumes where it stopped.
    messages.push({ role: "assistant", content: response.content });
  }
  if (response.stop_reason === "refusal") {
    throw new Error("The model declined to research this topic (safety refusal).");
  }
  const text = notes.filter(Boolean).join("\n\n").trim();
  if (!text) throw new Error("Research came back empty. Try again or rephrase the topic.");
  return text;
}

// Structured output for the writing step: the article can only come back as these fields.
export const ARTICLE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    description: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    body: { type: "string" },
  },
  required: ["title", "subtitle", "description", "tags", "body"],
  additionalProperties: false,
} as const;

/** Pull the plain text out of a response's content blocks. */
export function extractText(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/**
 * Generate a full article. News and deep-dive articles first research the brief on
 * the web (research()), then a separate writing call with no tools turns the notes,
 * title and keywords into the article. The writing call uses structured output, so
 * the result is always the article itself, never a summary or a note about it.
 */
export async function generateArticle(req: GenerateRequest): Promise<GeneratedArticle> {
  // One deadline for research + writing, so a stalled run fails (and can be retried)
  // instead of leaving the article stuck on "generating".
  const signal = AbortSignal.timeout(GENERATION_TIMEOUT_MS);
  try {
    return await writeArticle(req, signal);
  } catch (err) {
    if (signal.aborted) {
      throw new Error(`Took longer than ${GENERATION_TIMEOUT_MS / 60_000} minutes and was stopped. Click Retry.`);
    }
    throw err;
  }
}

async function writeArticle(req: GenerateRequest, signal: AbortSignal): Promise<GeneratedArticle> {
  const spec = TYPE_SPECS[req.type];
  // Refreshes always research: the point is to add current figures and sources.
  const web = spec.useWeb || req.refresh ? await research(req, spec, signal) : undefined;
  // Pair guides and slippage/price-impact topics get a live Jupiter quote snapshot as data.
  const quotes = req.type === "tool-page" ? undefined : await quoteNotes([req.title, req.topic, req.keywords].filter(Boolean).join(" "));
  const notes = [web, quotes].filter(Boolean).join("\n\n") || undefined;

  const response = await client.messages.create(
    {
      model: MODEL,
      // Room for adaptive thinking plus a long article (refreshes of 1,500-word guides need it).
      max_tokens: 32000,
      thinking: { type: "adaptive" },
      system: buildSystemPrompt("json", req.type === "tool-page" ? "tool-page" : "article"),
      messages: [{ role: "user", content: buildUserPrompt(req, spec, notes) }],
      output_config: { format: { type: "json_schema", schema: ARTICLE_SCHEMA } },
    },
    // Explicit timeout: the SDK otherwise refuses non-streaming calls with this many max_tokens.
    { signal, timeout: 20 * 60_000 }
  );

  if (response.stop_reason === "refusal") {
    throw new Error("The model declined to write this article (safety refusal).");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("The article ran out of room before it finished. Try a shorter target length.");
  }

  let article: { title: string; subtitle: string; description: string; tags: string[]; body: string };
  try {
    article = JSON.parse(extractText(response.content));
  } catch {
    throw new Error("The article came back in an unexpected format. Try generating it again.");
  }

  // Drop a leading H1 that just repeats the title.
  let body = article.body.trim();
  const h1 = body.match(/^#\s+(.+)\r?\n+/);
  if (h1 && h1[1].trim().toLowerCase() === article.title.trim().toLowerCase()) body = body.slice(h1[0].length).trim();

  const wordCount = body.split(/\s+/).filter(Boolean).length;
  if (wordCount < 150) {
    throw new Error(`The article came back too short (${wordCount} words). Try generating it again.`);
  }

  return {
    title: article.title.trim() || req.title || req.topic || req.keywords || "Untitled",
    subtitle: article.subtitle.trim() || undefined,
    metaDescription: article.description.trim() || undefined,
    tags: article.tags.map((t) => t.trim()).filter(Boolean),
    contentMarkdown: body,
    model: MODEL,
    wordCount,
  };
}
