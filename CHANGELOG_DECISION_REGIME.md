# Changelog — decision regime markers

## 2026-10-12
- **decision logic = fa1ca8e (Gen 4)** — Soft BUY/SELL gates reverted out of `deriveSuggestedAction` / REC; production REC matches fa1ca8e (53/53).
- **Brief 1 deployed** — catalyst desk daily snapshot store, desk hygiene, ExitReason logging, G2_URGENT via `executePortfolioSell`, UNATTRIBUTED rename, optional journal reason.
- **gen-wip-softgates parked** — Gen Soft BUY/SELL decision hunks + `softSignalGrades` / soft-buy helpers preserved on branch `gen-wip-softgates` (commit 677da50+).

## Follow-ups (same day)
- Reliability-window tests: explicit `reliability_pct` bypasses calendar NON AFFIDABILE gate.
- Era dates corrected to **2026-08-05 / 2026-08-09**.
- `SYNC_CAPITAL_ZERO` ExitReason code reserved for sync/hydrate capital wipe.
- Soft SELL paper-signal research parked: `research/output/soft_sell_paper_signal_note.md`.
