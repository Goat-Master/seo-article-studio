---
title: Swapped the Wrong Token on Solana? What to Do Next
subtitle: A token swap can't be reversed once it lands, but what you do next still matters. How to work out what you actually bought, your options for each situation, and the recovery scams to ignore.
description: Swapped the wrong token on Solana? Swaps can't be reversed, but here's how to check what you bought, when to swap back, what to do with a fake token, and which scams to avoid.
tags: swap token, swapped wrong token, undo crypto swap, swap crypto mistake, solana fake token
type: support
keyword: swapped wrong token
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

You meant to buy one token and ended up with another, or you picked the look-alike with the right logo. A token swap on Solana is final once it lands: no support team, app or validator can reverse it. You may still be able to get most of your value back, though, and the first few minutes are about working out what you hold before you make it worse.

## Step 1: Work Out What You Actually Bought

Before you do anything else, open the transaction in a block explorer such as Solscan and find the token you received. Copy its mint address, then check three things:

- **Is it the real token?** Compare the mint address with the one on the project's official site. If it doesn't match, you bought a copy.
- **Is there liquidity?** Look at the pools trading it and how much they hold.
- **Can it be sold?** Check the mint and freeze authorities and, for Token-2022 tokens, extensions such as a transfer hook or permanent delegate.

## Step 2: Choose Based on What You Find

**It's a real token, just not the one you wanted.** You can swap back or swap on to the token you meant to buy. You'll pay pool fees and network fees again, and the price may have moved, so compare the cost of acting now with the cost of waiting. Neither is automatically right.

**It's a real but thinly traded token.** Get a quote for your whole balance and read the price impact. If it's high, selling in smaller pieces can reduce it, though the price may move while you do. Your slippage limit still applies to every sale.

**It's a fake or copied token.** Get a quote to sell, and try with a small amount first. If the small sale works and the price impact is acceptable, you may be able to recover something. If no route exists or the sale fails every time, the value is probably gone. Don't keep raising slippage to force a trade through, because very high slippage can leave you with almost nothing and invites sandwich bots.

## Step 3: If It Happened on a Fake Site

Swapping through a site you reached from a link or an ad is a different problem, because you may have signed more than a swap. If tokens you didn't trade have left your wallet, or you approved something you didn't recognise, move your remaining funds to a new wallet with a fresh seed phrase. Then review the old wallet's token approvals before using it again.

## Recovery Scams to Ignore

People who have just lost money get targeted. Treat all of these as scams:

- Someone in your replies or DMs offering to "recover" your tokens.
- A "support agent" for a wallet or app who contacts you first.
- Any site or person asking for your seed phrase. No legitimate process ever needs it.
- A tool that asks you to sign a transaction to "unlock" or "refund" a token.

## Cleaning Up Afterwards

Once you've sold a token or written it off, the token account still holds about 0.002 SOL in rent. Closing the empty account returns it, and burning a worthless balance first lets you close that account too. Keep a record of the trades as well, since many tax authorities treat each swap as a disposal.

## How to Avoid a Repeat

- Paste the mint address into the swap app rather than searching by name.
- Read the output token on the wallet's signing prompt, not just the swap screen.
- Open swap apps from a bookmark.
- Try a small swap first with any token you haven't traded before.

The [guide on how to swap tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) goes through each number on the swap screen and what to check before signing.

## Checking the Route Before You Swap Back

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers, Jupiter among them, and shows the route, price impact and minimum received before you confirm. You can see it on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io.

## Key Takeaways

- A token swap on Solana can't be reversed once it lands.
- Check the mint address, liquidity and authorities before deciding what to do.
- Test a small sale with any suspect token, and don't force a trade with extreme slippage.
- If you signed something on a fake site, move your funds to a new wallet.
- Anyone offering to recover your tokens is almost certainly running a scam.

## Frequently Asked Questions

**Can I cancel a swap after confirming it?**
Only if it hasn't landed yet, and you can't count on that: most Solana transactions land within seconds. Once it lands, it's final.

**Can my wallet or the swap app refund me?**
No. They don't hold your funds and can't reverse an on-chain transaction.

**Why can't I sell the token I bought?**
There may be no liquidity, or the token may have features that block sales, such as a transfer hook or a freeze authority.

**Should I swap back straight away?**
Check the quote first. Swapping back costs fees and price impact, so the right choice depends on the amounts and on how liquid the token is.
