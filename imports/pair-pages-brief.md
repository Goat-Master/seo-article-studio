# Pair pages: brief and copy (/s/ pages)

Status: ready, not sent. On hold until the team takes swap.io changes again.

## Why

Since Nov 16, Google has been showing the /s/ pair pages for searches like "1 usdt to sol". SOL-USDC alone has 279 impressions, at positions 55 to 70. Google is testing these pages, but the server sends an empty app shell with no text, so there is nothing for it to rank.

## What to build

1. **Server-rendered text on each pair page.** Put it in the HTML response, so it shows without JavaScript. It can sit below the swap widget. The copy for each page is below.
2. **Title tag, meta description and H1 per pair,** as written below. The current /s/USDC-USDT title says "Best Rate". Replace it, because the brand rules ban superlatives about rates in titles and metas.
3. **Sitemap.** Add the /s/ pages. Today the sitemap only lists /l/ and /r/.
4. **Internal links.** Link the top pairs from the homepage and from the /learn guides. A short "Popular pairs" row is enough.
5. **FAQ schema (optional).** Mark up the FAQ block as FAQPage JSON-LD.

## Copy rules (from brand.md)

- No "best", "cheapest", "lowest" or other superlatives about rates or quotes.
- Don't name routing providers. If routing comes up, write "multiple routing providers, Jupiter among them".
- No price predictions and no financial advice.

---

## /s/SOL-USDC

- **Title tag:** Swap SOL to USDC on Solana | swap.io
- **Meta description:** Swap SOL to USDC from your own Solana wallet. Compare quotes from multiple routing providers, check the minimum received, and keep SOL for fees.
- **H1:** Swap SOL to USDC

SOL is Solana's native token. USDC is a dollar-backed stablecoin issued on Solana. Swapping SOL to USDC is a common way to lock in a dollar value without leaving the Solana network.

**How to swap SOL to USDC**
1. Connect your Solana wallet.
2. Choose SOL to pay and USDC to receive.
3. Enter an amount and review the quote, the route and the minimum received.
4. Approve the transaction in your wallet. USDC arrives in the same wallet in seconds.

**Before you swap**
- Keep a little SOL in your wallet. Every Solana transaction pays its fee in SOL.
- Check that the USDC is the verified token. Fake tokens copy the name and logo.

**FAQ**
- *What is the minimum received?* It's the least USDC the swap will accept if the price moves before it executes. If the price moves further, the swap fails instead of filling at a worse price.
- *What fees apply?* The quote already includes pool fees and price impact. The Solana network fee is separate and usually a fraction of a cent.
- *Can I sell SOL at a set price?* Yes. A limit order fills only when your price is reached.

## /s/USDC-SOL

- **Title tag:** Swap USDC to SOL on Solana | swap.io
- **Meta description:** Swap USDC to SOL from your own Solana wallet. See the route and minimum received before you confirm, even with no SOL for fees.
- **H1:** Swap USDC to SOL

Swapping USDC to SOL turns dollar-backed USDC into SOL, the token Solana uses for every transaction fee.

**How to swap USDC to SOL**
1. Connect your Solana wallet.
2. Choose USDC to pay and SOL to receive.
3. Review the quote and the minimum received.
4. Approve. SOL arrives in the same wallet.

**No SOL for fees?** You need SOL to pay the fee for the swap that gets you SOL. To get around this, withdraw a small amount of SOL from your exchange along with the USDC, or use a gasless swap if one is offered.

**FAQ**
- *What is WSOL?* Wrapped SOL, the token version of SOL that programs trade. Most wallets unwrap it for you automatically.
- *Can I buy SOL gradually?* Yes. Recurring buys (DCA) or a limit order let you control the timing instead of buying all at once.

## /s/SOL-USDT

- **Title tag:** Swap SOL to USDT on Solana | swap.io
- **Meta description:** Swap SOL to USDT from your own Solana wallet. Check the network before sending USDT to an exchange, and review the minimum received.
- **H1:** Swap SOL to USDT

USDT is a dollar-backed stablecoin that exists on several blockchains. Swapping SOL to USDT here gives you USDT on Solana.

**How to swap SOL to USDT**
1. Connect your Solana wallet.
2. Choose SOL to pay and USDT to receive.
3. Review the quote, the route and the minimum received.
4. Approve the transaction.

**Sending USDT to an exchange afterwards?**
- USDT on Solana can only be sent to a Solana address. It is not interchangeable with USDT on Tron or Ethereum.
- On the exchange's deposit page, choose the Solana network. If the exchange doesn't support USDT on Solana, don't send it.
- When sending to a new address, try a small test amount first.

**FAQ**
- *USDT appeared in my wallet without me sending it. Is it real?* Usually not. Uninvited tokens are often spam or bait.

## /s/USDT-SOL

- **Title tag:** Swap USDT to SOL on Solana | swap.io
- **Meta description:** Swap USDT to SOL from your own Solana wallet. Confirm your USDT is on the Solana network, sort out fees, then swap.
- **H1:** Swap USDT to SOL

Many people withdraw USDT from an exchange to a Solana wallet, then swap some of it to SOL.

**How to swap USDT to SOL**
1. Confirm the USDT is on Solana. If you withdrew on Tron or Ethereum, it won't appear in a Solana wallet.
2. Make sure you can pay the fee: hold a little SOL, or use a gasless swap.
3. Choose USDT to pay and SOL to receive, then review the minimum received.
4. Approve. SOL arrives in the same wallet.

**FAQ**
- *My USDT isn't showing in my Solana wallet.* It was probably withdrawn on another network. Check the network on your exchange's withdrawal record.
- *How much SOL will I get?* That depends on the SOL price when the swap executes, pool fees and price impact. All of these are reflected in the quote.

## /s/USDC-USDT

- **Title tag:** Swap USDC to USDT on Solana | swap.io
- **Meta description:** Swap USDC to USDT on Solana from your own wallet. Stablecoin-to-stablecoin swaps with the route and minimum received shown before you confirm.
- **H1:** Swap USDC to USDT

USDC and USDT are both dollar-backed stablecoins on Solana. People swap between them because an exchange or app accepts only one of the two.

**How to swap USDC to USDT**
1. Connect your Solana wallet.
2. Choose USDC to pay and USDT to receive.
3. Use a tight slippage setting. Stablecoin pairs usually move very little.
4. Review the minimum received and approve.

**FAQ**
- *Why don't I get exactly 1:1?* The two stablecoins can trade a fraction of a cent apart, and pool fees apply.
- *Do I need SOL?* Yes, a small amount for the network fee, unless you use a gasless swap.

## /s/USDT-USDC

- **Title tag:** Swap USDT to USDC on Solana | swap.io
- **Meta description:** Swap USDT to USDC on Solana from your own wallet. See the route and minimum received before you confirm.
- **H1:** Swap USDT to USDC

This swap moves funds from USDT to USDC without leaving the Solana network.

**How to swap USDT to USDC**
1. Connect your Solana wallet.
2. Choose USDT to pay and USDC to receive.
3. Use a tight slippage setting and review the minimum received.
4. Approve the transaction.

**FAQ**
- *Is the rate always one to one?* Not exactly. Small price differences between the two stablecoins and pool fees show up in the amount you receive.
- *Which USDC should I receive?* Only the verified USDC token. Ignore lookalikes with the same name.
