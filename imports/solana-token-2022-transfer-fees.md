---
title: Solana Token-2022 Transfer Fees: Why Some Swaps Return Less
subtitle: Some Solana tokens take a cut every time they move, and some carry extensions that let the issuer freeze or move your balance. How Token-2022 works and what to check before swapping.
description: Solana Token-2022 transfer fees explained: why some tokens return less than quoted, which token extensions to watch for, and how to check a token before you swap.
tags: token-2022 transfer fee, solana token extensions, token-2022, transfer hook solana, permanent delegate
type: support
keyword: token-2022 transfer fee
destination: https://swap.io/learn/trading-new-low-liquidity-tokens-safely/
---

You swap into a token, check your wallet, and the balance is a few percent lower than the swap screen promised. Or you try to sell later and the amount that arrives is short again. If the token runs on Solana's newer token program, a Token-2022 transfer fee is a likely cause. This piece explains how Token-2022 works, which of its features change what you receive, and what to check before swapping.

## Two Token Programs on Solana

Most Solana tokens, including USDC and the majority of memecoins, use the original SPL Token program. Solana later added a second program, Token-2022, also called Token Extensions. It works the same way for basic transfers but lets issuers switch on optional features when they create a token.

Many of those extensions are harmless or useful. PayPal's PYUSD, for example, uses Token-2022 for compliance features. Others change how a token behaves in ways that matter to anyone swapping it.

## How a Token-2022 Transfer Fee Works

The transfer fee extension charges a percentage on every transfer, set by the issuer in basis points, sometimes with a maximum per transfer. The fee is withheld from the amount that arrives and later collected by whoever holds the withdraw authority.

For swaps this has a few effects:

- **You receive less than the pool output.** If a token charges 3%, the amount landing in your wallet is 3% lower than what left the pool.
- **Selling pays it too.** Moving the token into a pool is a transfer, so the fee applies on the way out as well.
- **Multi-hop routes can pay it more than once.** A route that moves the token through two pools may trigger the fee twice.
- **The fee can change.** Issuers with the right authority can raise the fee, usually with a delay before the new rate applies.

Good swap apps account for transfer fees in the quote, but not every interface shows the fee clearly, so check the minimum received before confirming.

## Other Extensions Worth Checking

- **Permanent delegate.** Gives an address the power to transfer or burn tokens from any holder's account. Legitimate for regulated assets; a serious red flag on a memecoin.
- **Transfer hook.** Runs a custom program on every transfer. It can enforce rules, including blocking sells.
- **Default frozen accounts.** New token accounts start frozen until the issuer approves them.
- **Non-transferable.** The token can't be moved or sold at all once you hold it.

None of these are visible from a token's name or logo. The [guide to trading new and low-liquidity tokens more safely](https://swap.io/learn/trading-new-low-liquidity-tokens-safely/) covers the wider set of checks, from liquidity depth to mint and freeze authorities, that apply alongside these.

## How to Check a Token Before Swapping

1. Open the token's mint address in a Solana explorer such as Solscan or Solana Explorer.
2. Look at which token program owns it. Token-2022 tokens are labelled as such.
3. Read the list of extensions. Note any transfer fee rate and maximum, and whether a permanent delegate or transfer hook is set.
4. Check who holds the authorities that can change the fee or freeze accounts.
5. Compare the swap screen's minimum received with the amount you expect after the fee.

## Swapping Tokens With Transfer Fees

swap.io, a Solana swap aggregator, compares quotes from multiple routing providers and shows the route and minimum received before you confirm. You can see how that looks on the [SOL to USDC swap screen](https://swap.io/s/SOL-USDC) on swap.io, then apply the checks above before swapping into any less familiar token.

## Key Takeaways

- Token-2022 is Solana's newer token program with optional extensions.
- A transfer fee cuts every transfer, including buys, sells and each hop in a route.
- Permanent delegate, transfer hook and frozen-by-default extensions can limit what you can do with a token.
- An explorer shows a token's program, extensions and fee settings in a minute.
- Check minimum received against the amount you expect after fees.

## Frequently Asked Questions

**Why did I receive fewer tokens than the swap showed?**
If the token has a transfer fee, part of the output is withheld on arrival. Price movement within your slippage limit can also lower the final amount.

**Are all Token-2022 tokens risky?**
No. Many use extensions for legitimate reasons, such as compliance on regulated stablecoins. The risk depends on which extensions are switched on and who controls them.

**Can a transfer fee be increased after I buy?**
If the issuer holds the fee authority, yes. Changes usually take effect after a delay, and an explorer shows any pending new rate.

**Can a transfer hook stop me from selling?**
It can. A hook runs custom code on every transfer, and a malicious one can reject sells.
