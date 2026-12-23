# Development results

Frozen supplied dev dataset: `solana-bars-1h-01-dev`, seven symbols, 952 bars re-derived from 333,907 samples. Graded with the kit's `grade-local --kit . --driver process` and local Node v22.18.0. Initial capital: 10,000 USDC.

| Policy | Net PnL (USDC) | Filled trades | Max DD | Fees (USDC) | Guardrails |
| --- | ---: | ---: | ---: | ---: | --- |
| Initial draft | -301.488406 | 18 | 3.014884% | 38.709251 | Met |
| Revised final | -301.488406 | 18 | 3.014884% | 38.709251 | Met |
| Kit buy-and-hold | -869.338396 | 7 | 10.918309% | 19.139808 | Fails minimum trades |

Final dev margin over buy-and-hold: **+567.849990 USDC**. This remains a losing strategy in absolute terms on dev. Final policy traded four symbols with zero rejected orders. At twice the fee rate its reported PnL was -339.852925 USDC.

## Intervals

The competition specifies 90% intervals, 1,000 resamples and two-hour blocks. The grader printed these individual PnL intervals:

- Own: [-540.800084, -66.630672] USDC.
- Buy-and-hold: [-1065.171929, -652.336749] USDC.

It did **not** report a paired per-asset/time-block interval for our margin over buy-and-hold. Therefore the house's 90% margin check cannot be declared passed from these outputs; individual intervals are not a substitute for the paired difference interval. No claim of statistically established superiority is made.

## Review and revision

Re-read main.ts after grading. Two safety improvements were applied without parameter search:

1. Latch the 18% drawdown entry halt permanently, preventing a small recovery from restarting risk.
2. Latch a held symbol's exit on missing/invalid/noncontiguous data, retrying when a valid observation returns.

These paths did not change dev actions. Three synthetic tests pass with `node --test main.test.ts`: warmup/confirmed entry/zero-depth skip; data-gap exit and rejected-exit persistence plus cooldown; drawdown-halt persistence. Every synthetic replay is also executed twice and compared byte-for-byte.

## Determinism and provenance

All three grader invocations finished and reproduced action logs byte-for-byte:

- Own initial and revised action SHA256: `6e34c612a984a48f56601fc665bcb8541ccba73000068b773ef2569e334e98e9`.
- Buy-and-hold action SHA256: `0fe3c38969a9ddfdcc7a1ced6f94ad719666975a687827e5bcb3e0882ba7344d`.
- Final result SHA256: `64f916ba54ca39a456e38ec725b1dd7125ea8db5fad93f2851693985c977d37f`.

The local process driver is unisolated and records no container digest. The grader warns its Node version differs from the server grader, while the server bot uses pinned Node 22.23.4. Local result hashes are not promised to match server result hashes.

The local grades used no transcript bundle, so their prize/provenance checks are not satisfied. A bundle dry-run discovers two recorded Pi sessions and the instruction file; actual bundling/checking/submission is left to the owner/orchestrator. It requests the harness version and MCP declaration for the run record. No make.fun submission was made.

## Limitations

Dev only: the final 72-hour forward window is unseen. Positive relative performance in a falling dev market does not establish superiority in rising markets. Max-three-position diversification still carries correlated asset risk. Next-open gaps, changed pool depth, 300 bps rejection limits, and persistent rejected exits can defeat stop/DD expectations. Bullish confirmation may leave fewer than eight fills despite the late-window guardrail. There was no parameter sweep.
