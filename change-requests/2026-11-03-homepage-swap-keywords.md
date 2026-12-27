# Homepage meta tags: target "swap", "swap crypto" and "swap tokens"

**Page:** https://swap.io/ (the swap dashboard) · **Scope:** `<head>` meta tags only. No visible change to the dashboard and no app logic. · **Status:** draft for team review

## Why

Search Console, Aug 1 – Oct 31 2026: Google has started showing the homepage for generic swap searches, but too low on the page to get clicks.

| Query | Impressions | Avg. position | Clicks |
|---|---|---|---|
| swap | 767 | 44.6 | 6 |
| swap crypto | 135 | 86.5 | 1 |
| swap solana | 41 | 69.9 | 0 |
| swap token | 41 | 91.9 | 0 |
| swap coin | 37 | 82.5 | 0 |

The title is the strongest on-page signal the homepage has, and it never says "swap crypto" or "swap tokens". The current tags also:
- claim "best swap rates" and "best price", which the SEO brief rules out;
- name all four routing providers, which breaks the team rule (MR !19) to write "multiple routing providers, Jupiter among them".

The new text also covers tokenized stocks. The app swaps them, and "crypto tokens" alone would undersell it.

## Changes

| Tag | Current | New |
|---|---|---|
| `<title>` | Swap.io \| Best Swap Rates on Solana from Top DEX Aggregators | Swap.io \| Swap Crypto and Tokenized Stocks on Solana |
| `og:title` | same as title | same as new title |
| `twitter:title` | same as title | same as new title |
| `meta description` | Swap Solana tokens at the best price. Swap.io compares quotes from Jupiter, OKX DEX, DFlow and Hashflow in real time. Non-custodial, with gasless trading. | Swap tokens on Solana: crypto, stablecoins and tokenized stocks. Swap.io compares quotes from multiple routing providers, Jupiter among them. |
| `og:description` | same as description | same as new description |
| `twitter:description` | same as description | same as new description |

**Lengths:** the title is 52 characters (Google shows about 60), so it isn't cut off. The description is 141 characters (Google shows about 155).

**Keyword coverage:**
- "Swap" opens the title and the description.
- "swap crypto" is in the title.
- "swap tokens" opens the description.
- "Solana" is in both.

The brand stays first in the title because most clicks today come from brand searches ("swap io", "swapio").

**Leave unchanged:** og:url, og:type, og:image, twitter:card, twitter:site, twitter:creator, twitter:image, twitter:url and the canonical tag.

## For the team to confirm

Tokenized stocks are restricted in some regions; xStocks, for example, aren't offered to US persons. Confirm you're comfortable naming them in the title. If not, use this instead and keep the description:

- Title: `Swap.io | Swap Crypto Tokens on Solana` (38 characters)

## How we'll measure it

Compare the 28 days before the deploy with the 28 days after it, for "swap", "swap crypto", "swap token", "swap tokens", "swap coin" and "swap solana". Track impressions, average position and CTR for https://swap.io/. Google usually picks up a new title within one to two weeks of recrawling.
