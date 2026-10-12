# Changelog — decision regime markers

## 2026-10-12 (Soft REC live)
- **decision logic = gen-wip-softgates (Soft BUY/SELL)** — Soft gates re-enabled in `deriveSuggestedAction` / REC (G1 / G1w / G1v / G1d / G1c Soft BUY; Soft SELL giveback / G1 / G2 / deep floor). Rec column + Deep Dive share the same Soft arbiter via `enhanceCtx`.
- Prior **fa1ca8e** freeze parked; `npm run test:rec-parity` skips while CHANGELOG declares non-fa1ca8e.

## Earlier same day
- **Brief 1** — catalyst desk daily snapshot store, desk hygiene, ExitReason logging, G2_URGENT via `executePortfolioSell`, UNATTRIBUTED rename, optional journal reason.
- Soft SELL paper-signal research: durable fire log `POST /api/research/soft-sell-fire` (+ `xbiPxAtFire`); nightly join after desk snapshot.
- Decision REC history durable JSONL `POST/GET /api/research/decision-rec-history`.
- Desk snapshot wiring: `vol_avg_20d` / `rr_illiquid` / `si_asof`.
- `deploy_vps_update.ps1`: `git archive HEAD` only; refuse dirty/untracked source.
