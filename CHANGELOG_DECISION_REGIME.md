# Changelog — decision regime markers

## 2026-10-12
- **decision logic = fa1ca8e (Gen 4)** — Soft BUY/SELL gates reverted out of `deriveSuggestedAction` / REC; production REC matches fa1ca8e (53/53).
- **Brief 1 deployed** — catalyst desk daily snapshot store, desk hygiene, ExitReason logging, G2_URGENT via `executePortfolioSell`, UNATTRIBUTED rename, optional journal reason.
- **gen-wip-softgates parked** — Gen Soft BUY/SELL decision hunks + `softSignalGrades` / soft-buy helpers preserved on branch `gen-wip-softgates` (commit 677da50+).

## Follow-ups (same day)
- Reliability-window tests: explicit `reliability_pct` bypasses calendar NON AFFIDABILE gate (`prediction/sds_investment_decision.py` ~147–153).
- Era dates corrected to **2026-08-05 / 2026-08-09**.
- `SYNC_CAPITAL_ZERO` wired into merge/hydrate (`investSimKeys.stampSyncCapitalZero` + `sanitizeInvestSimEntry` ignoreSheet wipe without `soldAt`).
- Soft SELL paper-signal research: durable fire log `POST /api/research/soft-sell-fire` (+ `xbiPxAtFire`); nightly join `soft_sell_fire_outcomes.py` after desk snapshot.
- Decision REC history durable JSONL `POST/GET /api/research/decision-rec-history` (localStorage v2 + server hydrate).
- REC parity CI: `desktop-ui` fixtures + `npm run test:rec-parity` (skip if CHANGELOG declares non-fa1ca8e regime).
- `deploy_vps_update.ps1`: `git archive HEAD` only; refuse dirty/untracked source.
