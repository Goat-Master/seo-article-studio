/**
 * Live quote snapshots from Jupiter's public API, so pair guides and slippage/price-impact
 * articles can show real numbers instead of made-up examples. Single source, one moment in
 * time: the notes say so, and the writer is told never to turn them into a price claim.
 */

const API = "https://lite-api.jup.ag";
const TIMEOUT = 15_000;

interface Token {
  id: string; // mint
  symbol: string;
  decimals: number;
  usdPrice?: number;
  liquidity?: number;
}

// Fast path for the common ones; anything else goes through the token search.
const KNOWN: Record<string, Token> = {
  SOL: { id: "So11111111111111111111111111111111111111112", symbol: "SOL", decimals: 9 },
  USDC: { id: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", decimals: 6 },
  USDT: { id: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", decimals: 6 },
};

const NOT_TOKENS = new Set(["how", "to", "for", "the", "a", "an", "on", "solana", "swap", "buy", "sell", "convert", "with", "your", "my", "into", "best", "cheap", "dex"]);

// The free tier rate-limits hard, so requests go out one at a time, about a second apart,
// and a 429 waits and retries.
let lastCall = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<any> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 429 || res.status >= 500) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`Jupiter API HTTP ${res.status}`);
    return res.json();
  }
  throw new Error("Jupiter API rate limit");
}

const resolved = new Map<string, { token: Token | undefined; at: number }>();

/** Resolve a symbol to a token: exact symbol match with the deepest liquidity. Cached 10 minutes. */
async function resolve(symbol: string): Promise<Token | undefined> {
  const s = symbol.toUpperCase();
  const hit = resolved.get(s);
  if (hit && Date.now() - hit.at < 600_000) return hit.token;
  const token = await lookup(s);
  resolved.set(s, { token, at: Date.now() });
  return token;
}

async function lookup(symbol: string): Promise<Token | undefined> {
  const s = symbol.toUpperCase();
  const results = (await getJson(`${API}/tokens/v2/search?query=${encodeURIComponent(symbol)}`)) as Token[];
  const exact = results.filter((t) => t.symbol?.toUpperCase() === s).sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0));
  const pick = exact[0];
  if (!pick) return KNOWN[s];
  return { ...pick, ...(KNOWN[s] ? { id: KNOWN[s].id, decimals: KNOWN[s].decimals } : {}) };
}

/** Find a token pair in a title/keyword: "swap SOL to JUP", "USDC for SOL", "buy JitoSOL" (from SOL). */
async function detectPair(text: string): Promise<[Token, Token] | undefined> {
  const t = text.replace(/[^\w\s$]/g, " ");
  const m = t.match(/\b([A-Za-z][A-Za-z0-9]{1,9})\s+(?:to|for|into|→)\s+([A-Za-z][A-Za-z0-9]{1,9})\b/i);
  const buy = t.match(/\b(?:buy|get)\s+([A-Za-z][A-Za-z0-9]{1,9})\b/i);
  const [from, to] = m ? [m[1], m[2]] : buy ? ["SOL", buy[1]] : [];
  if (!from || !to || NOT_TOKENS.has(from.toLowerCase()) || NOT_TOKENS.has(to.toLowerCase())) return undefined;
  const a = await resolve(from);
  const b = await resolve(to);
  return a && b && a.id !== b.id ? [a, b] : undefined;
}

const fmt = (n: number, max = 4) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 2 : max });

/** Quotes for $100 to $100k of the input token, showing how price impact grows with size. */
async function snapshot(from: Token, to: Token): Promise<string> {
  const price = from.usdPrice ?? (await resolve(from.symbol))?.usdPrice;
  if (!price) throw new Error(`no USD price for ${from.symbol}`);
  const lines: string[] = [];
  for (const usd of [100, 1_000, 10_000, 100_000]) {
    const amountIn = usd / price;
    const raw = BigInt(Math.round(amountIn * 10 ** from.decimals));
    const q = await getJson(
      `${API}/swap/v1/quote?inputMint=${from.id}&outputMint=${to.id}&amount=${raw}&slippageBps=50&restrictIntermediateTokens=true`
    );
    const out = Number(q.outAmount) / 10 ** to.decimals;
    const impact = Number(q.priceImpactPct) * 100;
    const venues = [...new Set((q.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean))];
    lines.push(
      `- About $${fmt(usd)} (${fmt(amountIn)} ${from.symbol}) → ${fmt(out)} ${to.symbol}, ` +
        `rate ${fmt(out / amountIn, 6)} ${to.symbol} per ${from.symbol}, price impact ${impact.toFixed(3)}%, ` +
        `route: ${venues.join(" → ") || "unknown"} (${(q.routePlan ?? []).length} hop(s))`
    );
  }
  return lines.join("\n");
}

/**
 * Research notes with a live snapshot when the brief is about a token pair or about
 * slippage/price impact/quotes (SOL to USDC then). Returns undefined when not relevant or
 * when the API can't be reached; articles never fail because of this.
 */
export async function quoteNotes(brief: string): Promise<string | undefined> {
  try {
    let pair = await detectPair(brief);
    if (!pair && /slippage|price impact|aggregator|quote|swap fail|failed swap|swap fee|compare/i.test(brief)) {
      pair = [KNOWN.SOL, KNOWN.USDC];
    }
    if (!pair) return undefined;
    const [from, to] = pair;
    const when = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
    return (
      `## Live quote snapshot: ${from.symbol} to ${to.symbol}\n` +
      `Fetched ${when} from Jupiter's public quote API (source to cite: [Jupiter](https://jup.ag)), slippage tolerance 0.5%.\n` +
      (await snapshot(from, to)) +
      "\n\nHow to use this: it's one aggregator at one moment, and prices move every block. Use it to show readers what a real " +
      "quote looks like and how price impact grows with trade size, say when it was taken, and never present it as a " +
      "comparison between aggregators or as evidence that any app gets a better price."
    );
  } catch (err) {
    console.warn("Quote snapshot skipped:", err instanceof Error ? err.message : String(err));
    return undefined;
  }
}
