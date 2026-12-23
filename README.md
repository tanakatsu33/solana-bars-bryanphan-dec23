[![make.fun · u-bryanphan-solana-1h-bar-paper-fa2d5333](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/tanakatsu33/solana-bars-bryanphan-dec23/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/tanakatsu33/solana-bars-bryanphan-dec23/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)

# Confirmed momentum, hourly Solana paper bars

A deterministic, offline `bars-replay/v1` entry. Run with Node 22.18+: `node main.ts`. No dependencies, environment secrets, or network calls. The only vendored runtime source is the byte-identical competition SDK.

## Winning variables

Rank is forward Net PnL, not a capped tie. The objectives are beating buy-and-hold on the unseen 72-hour window, at least eight filled trades, drawdown at most 25%, controlling 10 bps fees plus 5 bps slippage and pool impact, and avoiding dependence on one symbol. Cash alone cannot beat a rising market.

## Policy

- Close above EMA12 above EMA26, six-hour return above 0.3%, two consecutive confirmations. EMAs start at the first close; require 26 contiguous observations.
- Rank by six-hour return, hold at most three symbols, target at most 22% each and 88% of the advertised weight cap. Enforce position/order caps, minimum notional and available cash from hello/account.
- Bound estimated entry impact to 40 bps over all pool hops; skip zero-depth pools. Orders allow 300 bps total adverse move. Future depth and prices remain unknown.
- Exit below EMA12, 7% trailing stop, or 6% below entry. Retry exit intentions until filled; wait two full bars after an exit before re-entry.
- From scored bar 48, if fewer than eight fills, relax positive-return threshold to 0.05% and one confirmation, refreshing positions aged six bars. Still requires bullish EMA alignment.
- At an 18% equity drawdown, latch a permanent entry halt and request exits. No new entries from scored bar 70; the harness flattens at the end.
- Missing, duplicate, invalid, or noncontiguous bars reset signal history and latch exits for held symbols, retried on the next valid observation. Warmup updates indicators but always returns no orders.

Stops are close-based decisions executed at the next open; they cannot guarantee the drawdown guardrail. A quiet/downward market may produce fewer than eight trades. See RESULTS.md for dev-only evidence, not a forward performance claim.

## Local reproduction

From the supplied kit directory:

`~/workspace/tools/node22/bin/node cli/makefun.mjs grade-local --kit . --bot /absolute/path/to/this/repo --driver process`

Compare with `--bot baselines/buy-and-hold`. Each grading run performs two executions and checks byte-identical action logs. No submission to make.fun is performed by this repository.
