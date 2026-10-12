# Soft SELL paper-signal research (pending → parked)

**Date:** 2026-10-12  
**Regime:** decision logic = fa1ca8e (Gen Soft SELL **not** in `deriveSuggestedAction`).

## Scope

Soft SELL grades (`evaluateSoftSellGrade1`, giveback, deep floor) remain available for:

- ExitReason **logging** (Brief 1)
- Flash / gate-strength UI
- Branch `gen-wip-softgates` decision stack

They do **not** change production REC while fa1ca8e regime is active.

## Paper-signal research ask (still open for gen-wip)

On `gen-wip-softgates`, measure Soft SELL paper signals vs subsequent returns:

1. Universe: paper + real book sells where Soft SELL G1 / deep / giveback fired.
2. Horizons: T+1 / T+5 / T+20 session returns (stock and vs XBI).
3. Split: before Gen3 (2026-08-05) / Gen3–Gen4 / on-or-after Gen4 (2026-08-09).
4. Compare to fa1ca8e REC=`sell` (precovery / exitDecision only).

Deliverable: hit-rate table + whether Soft SELL adds lift over fa1ca8e sells.

## Why parked (missing data)

Cannot run drift +5/+10/+20d / excess-vs-XBI / by-sell-type vs actual position outcome **now**:

| Required field | Status |
|---|---|
| Durable Soft SELL **fire** timestamp + key + investedAt | Was **localStorage-only** (`supernova.softSell.fireSnapshots.v1`); no VPS JSONL history |
| `sellType` (G1 / deep / giveback / G2 / ExitReason code) | Partial in local snap; now logged durably |
| `firePrice` at signal | Partial (`exitPrice`); now logged as `firePrice` |
| `xbiPxAtFire` | **Missing** — must be logged (or joined from XBI tape by fire ts) |
| Forward prices at +5/+10/+20 sessions | **Not stored** at fire; must join from chart/history later |
| What actually happened to the position (soldAt, exitTriggeredBy, closedPnlEur) | In `invest_sim_inputs` but not joined to Soft fire events historically |
| Paper vs real book flag | Was missing; now logged as `book` |

**No durable fire snapshots exist on VPS** (`data/soft_sell_fire_snapshots.jsonl` absent). Research is blocked until fires accumulate.

## Logging added (logging only — no REC change)

- `POST /api/research/soft-sell-fire` → append `data/soft_sell_fire_snapshots.jsonl`
- Desktop `recordSoftSellFireOnce` also POSTs first-write snap (fire-and-forget)
- Fields: key, ticker, investedAt, ts, pnlPct, pplan, riskV2, reg, sessionsElapsed, deepFloor, g1Hit, g2, sellType, book, firePrice, xbiPxAtFire (null until tape wired), exitTriggeredBy, exitReasonInputs

Still needed from now on for a complete study:

1. Populate `xbiPxAtFire` (spot XBI at fire) — logging gap remaining.
2. Nightly/job: for each fire row older than 20 sessions, attach stock return + XBI return at +5/+10/+20d and final position outcome from `invest_sim_inputs`.

## Status

Parked for missing durable fire→outcome history. Re-open after JSONL accumulates ≥~30 Soft fires with joinable tape, or when Soft SELL is re-enabled in REC (explicit approval).
