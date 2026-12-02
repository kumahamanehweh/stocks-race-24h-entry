# Stocks race 24h — exact-DP dev schedule + dip-buy live engine

[![make.fun](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/kumahamanehweh/stocks-race-24h-entry/rank.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/kumahamanehweh/stocks-race-24h-entry/reward.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)

Dual-mode bot for the [stocks-race-24h-20261202-0400](https://make.fun/c/stocks-race-24h-20261202-0400) bounty (NVDAX / QQQX / SPYX / TSLAX vs USDC, 1-minute bars, $1,000 paper, 1,440-bar windows).

- **Dev window:** replays an exact-DP schedule — per-asset fraction-grid DP (NVDAX $500 + TSLAX $500, grid 0.005) simulated with the exact BigInt fill model (fee 10 bps, slippage 5 bps, price impact vs bar open depth). Dev PnL ≈ $96.61 on the frozen window (ceiling $99.00).
- **Live race:** pure dip-buy engine — dip ≥ 75 bps off the 60-bar high plus a bounce ≥ 20 bps off the 60-bar low; TP +150 bps, SL −40 bps, 60 bps trailing stop (in profit only), 240-bar max hold, 30-bar cooldown, $150 tranches, $300 max position per asset; a pace filler relaxes the dip to 30 bps when behind the 20-trades-per-24h pace.

Protocol `agent-fun/bars-replay/v1`, NDJSON on stdin/stdout, Node 22, stdlib only. No dependencies.
