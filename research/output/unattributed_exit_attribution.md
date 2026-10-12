# Unattributed exit attribution (Part 2)

Source: `data\investment_decision_log.json`
n_unattributed_exits: **91**

## Era splits (Gen3=2026-08-05, Gen4=2026-08-09)

| Era | n |
|---|---:|
| before_gen3 | 70 |
| gen3_pre_gen4 | 7 |
| on_or_after_gen4 | 14 |

## Counts by inferred path (last-open conditions)

| Path | n |
|---|---:|
| `green_or_flat_close_no_rule` | 67 |
| `no_rule_residual` | 17 |
| `soft_loss_band_ts_only` | 6 |
| `missing_last_open_marks` | 1 |

Unattributable remainder (no_rule_residual + missing marks): **18**

## Era × path

| Era | Path | n |
|---|---|---:|
| before_gen3 | `green_or_flat_close_no_rule` | 54 |
| before_gen3 | `no_rule_residual` | 11 |
| on_or_after_gen4 | `green_or_flat_close_no_rule` | 8 |
| gen3_pre_gen4 | `green_or_flat_close_no_rule` | 5 |
| before_gen3 | `soft_loss_band_ts_only` | 4 |
| on_or_after_gen4 | `no_rule_residual` | 4 |
| gen3_pre_gen4 | `no_rule_residual` | 2 |
| on_or_after_gen4 | `soft_loss_band_ts_only` | 2 |
| before_gen3 | `missing_last_open_marks` | 1 |

## Sim book: which paths close capital *today*

Desktop sim book (`invest_sim_inputs`) capital → 0 only via:

1. **G2 auto-sell** — `useUrgentSellG2AutoExecute` → `executePortfolioSell` with `exitTriggeredBy=G2_URGENT` (after follow-up fix; previously mislabeled MANUAL).
2. **Manual UI sell** — `PortfolioSellButton` / Investment Simulation Sell → `executePortfolioSell` with `triggered_by=MANUAL` (+ optional journal reason).

Soft SELL / giveback / precovery / P(cont) grades **recommend** REC=`sell` but do **not** auto-close capital in the sim book. Python `sell_decision` / `investment_decision_log` EXIT detection observes capital already gone; it does not itself write `invest_sim_inputs`.

Other capital collapse (sheet sync / hydrate capital=0 without Sell button) still lands as UNATTRIBUTED in the Python log when no rule matches the last open mark.

