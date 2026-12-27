---
title: Solana Swap Fees Explained: What You Actually Pay
subtitle: Network fees, priority fees, pool fees, rent and wallet fees: what each one is, which ones come back, and where to see them before you sign.
description: Solana swap fees explained: the network fee, optional priority fee, pool fees in the route, refundable rent and wallet fees, and where each appears in a quote.
tags: solana swap fees, solana transaction fee, priority fee, token account rent, swap tokens solana
type: support
keyword: solana swap fees
destination: https://swap.io/learn/how-to-swap-tokens-on-solana/
---

Solana has a reputation for cheap transactions, and the network fee really is tiny. But Solana swap fees are more than the network fee. A typical swap can involve up to five different costs, and only some of them show up as a separate line. Knowing which is which explains why the SOL in your wallet sometimes drops more than you expected, and why some of it comes back later.

## The Five Solana Swap Fees

**1. The network fee.** Every Solana transaction pays a [base fee](https://solana.com/docs/core/fees) of 5,000 lamports per signature, which is 0.000005 SOL. A normal swap needs one signature, so this part is a fraction of a cent.

**2. The priority fee.** When the network is busy, transactions compete for space. A priority fee is an optional extra, priced per unit of compute, that moves your swap up the queue. Most interfaces set it automatically or let you pick a speed. It is usually small, but on very busy days it can be the largest part of what you pay in SOL.

**3. Pool fees in the route.** Every liquidity pool your swap passes through charges its own fee, which goes to the liquidity providers and sometimes the protocol. These are not a separate charge: they are already built into the quote. A route through three pools pays three pool fees, which is why a longer route only makes sense when it reaches deeper liquidity.

**4. Rent for new token accounts.** The first time you receive a token, Solana creates a token account for it, which locks a rent deposit of roughly 0.002 SOL. This is the item that surprises people, because it is about 400 times the network fee. The good news: it is a deposit, not a fee, and it comes back when the account is closed.

**5. App or wallet fees.** Some wallets and swap apps add their own fee on top. In-wallet swaps in particular can carry a percentage fee that is easy to miss. Check the app's fee page or the quote details.

## Where to See Them Before You Sign

The quote screen and your wallet's approval screen show most of this. The network and priority fees appear as the SOL cost of the transaction. Pool fees are inside the quoted output, so compare the expected amount, not a fee line. A new token account shows as an extra SOL amount the first time you swap into a token. The guide on [how to swap tokens on Solana](https://swap.io/learn/how-to-swap-tokens-on-solana/) walks through each screen step by step.

## How to Keep Swap Costs Down

- **Don't pay for urgency you don't need.** Use a normal priority setting unless the network is busy or the swap keeps failing.
- **Watch price impact, not just fees.** On thin tokens, the cost of your own order moving the price is far larger than any fee. The guide on [slippage, price impact and minimum received](https://swap.io/learn/slippage-price-impact-minimum-received/) explains how to read it.
- **Get your rent back.** Every token you have sold down to zero still has an account holding its deposit. Closing empty accounts returns that SOL.

## Getting the Rent Back

Closing empty accounts one by one is slow. swap.io, a Solana swap aggregator, has a [Dust Sweeper](https://swap.io/dust-sweeper) that finds empty token accounts and closes them in one pass, returning the rent to your wallet. It is worth running after a stretch of active trading on swap.io or anywhere else.

## Key Takeaways

- The Solana network fee is 0.000005 SOL per signature, a fraction of a cent per swap.
- Priority fees are optional and rise when the network is busy.
- Pool fees are built into the quote; longer routes pay more of them.
- Rent of about 0.002 SOL per new token account is a refundable deposit, not a fee.
- Some wallets and apps add their own fee, so check the quote details.

## Frequently Asked Questions

**Why did my swap cost more SOL than the network fee?**
Most often because it created a new token account, which locks about 0.002 SOL of rent. A priority fee or an app fee can add to it.

**Do I get the rent back?**
Yes, when the token account is closed. Selling a token to zero does not close the account by itself.

**Are pool fees shown separately?**
Usually not. They are already included in the quoted output.

**Should I always add a priority fee?**
No. Use it when the network is busy or a swap keeps failing. Otherwise the default setting is enough.
