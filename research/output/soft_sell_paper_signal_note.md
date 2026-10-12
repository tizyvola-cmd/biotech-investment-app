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

## Status

Parked with Gen soft gates. Re-open only after Soft SELL is re-enabled in REC (explicit approval).
