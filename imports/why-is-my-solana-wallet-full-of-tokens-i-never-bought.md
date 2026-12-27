---
title: Solana Wallet Spam Tokens: Why They Appear and How to Clean Up
subtitle: Spam tokens and empty accounts pile up in almost every active Solana wallet. What they are, which ones are dangerous, and how to clean up safely.
description: Solana wallet spam tokens explained: why airdropped tokens appear, why you should never click or swap them, and how closing empty accounts returns your SOL.
tags: solana wallet spam tokens, solana airdrop scam, empty token accounts, reclaim sol rent, wallet hygiene
type: support
keyword: solana wallet spam tokens
destination: https://swap.io/dust-sweeper
---

You open your wallet and find tokens you never bought: a coin with a website in its name, an NFT promising a reward, a balance of something worth "$4,000" that you have never heard of. Solana wallet spam tokens are normal, and almost every active address collects them. Sending a token to any address costs almost nothing, so scammers drop them into thousands of wallets at once and wait for someone to click.

The good news is that a token sitting in your wallet can't do anything on its own. The rest of this piece covers why they show up, which ones are traps, and how to clear them out, including getting back the SOL that old token accounts keep locked.

## Why Solana Wallet Spam Tokens Keep Appearing

On Solana, anyone can create a token account for your address and send tokens into it. You don't approve incoming transfers, so there is nothing to block. Active wallets, especially ones that have traded memecoins or claimed airdrops, are visible on chain and get targeted the most.

Most of these tokens want one thing: for you to visit a site and connect your wallet to "claim" something. Some are cruder and just hope you'll try to sell a balance that looks valuable.

## Which Ones Are Dangerous

The token itself can't drain anything. The danger starts when you interact with it.

- **Claim links.** A token or NFT whose name or description points to a website is almost always a wallet drainer. Connecting and signing there can hand over approval to move your funds.
- **Fake value.** A spam token can show a big dollar value because someone created a tiny pool at an absurd price. Trying to sell it often fails, or routes you to a malicious site.
- **Lookalike tickers.** Fake USDC or JUP tokens copy names and logos. The mint address is the only reliable identifier, as the guide on [trading new and low-liquidity tokens safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) explains.

The safe rule: never visit a link from a token you didn't buy, and never try to swap it. If you do want to swap something real, the guide on [how to swap tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) shows how to confirm you have the right mint first.

## Hide, Burn or Close

You have three options for clutter, and they do different things.

**Hide** it in your wallet app. Phantom and Solflare both let you hide tokens and mark them as spam. Nothing happens on chain, and the token stays where it is.

**Burn** the tokens to remove them. This needs a transaction, so use your wallet's own burn feature, never a site the token points to.

**Close** the empty accounts. Every token you have held, spam included, sits in its own token account, and each one locks a small rent deposit of roughly 0.002 SOL. After you sell, burn or receive zero of a token, the empty account keeps that SOL until you close it. After months of trading, dozens of empty accounts can add up to a noticeable amount, and closing them is the only one of the three options that pays you back.

## Cleaning Up in One Pass

Closing accounts one at a time is slow, and each close is its own transaction. swap.io, a Solana swap aggregator, has a [Dust Sweeper](https://swap.io/dust-sweeper) that scans your wallet, lists empty token accounts and closes them in one go, returning the rent deposits to your wallet as SOL.

A simple routine works well: hide anything suspicious as soon as it appears, and run a sweep after a busy trading week. Doing it on swap.io also gives you a moment to look at what is left in the wallet and decide what you still want to hold.

## Key Takeaways

- Spam tokens appear because anyone can send tokens to any Solana address at almost no cost.
- The token itself is harmless until you visit its link, connect your wallet or try to swap it.
- Hide spam in your wallet app, burn it only through the wallet's own feature, and never use claim sites.
- Every token account locks about 0.002 SOL of rent, which comes back when the account is closed.
- Closing empty accounts in bulk recovers SOL left behind by past trades.

## Frequently Asked Questions

**Can a spam token steal my funds just by being in my wallet?**
No. The risk comes from signing a transaction on a site the token points you to. Leave it alone and it can't do anything.

**Should I try to sell a spam token that shows a high value?**
No. The value is usually fake, and the sale tends to fail or lead you to a malicious site.

**How much SOL can I get back by closing empty accounts?**
About 0.002 SOL per empty token account. The total depends on how many tokens you have traded.

**Does hiding a token remove it?**
No. Hiding only changes what your wallet app shows. The token and its account stay on chain until burned or closed.
