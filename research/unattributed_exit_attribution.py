#!/usr/bin/env python3
"""
Part 2: attribute historical UNATTRIBUTED / capital_removed exits to concrete paths.

Does not change decision outputs. Reads investment_decision_log + exit_quality rows.
Gen 3 Soft BUY/SELL go-live ≈ 2026-08-05; Gen 4 ≈ 2026-08-09 (desk chronology).
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import date, datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from prediction.sds_investment_decision import sell_decision  # noqa: E402

GEN3 = date(2026, 8, 5)
GEN4 = date(2026, 8, 9)

LOG_PATH = ROOT / "data" / "investment_decision_log.json"
ROWS_CSV = ROOT / "research" / "output" / "exit_quality_rows.csv"
OUT_MD = ROOT / "research" / "output" / "unattributed_exit_attribution.md"


def _parse_day(s: Any) -> date | None:
    if not s:
        return None
    t = str(s)[:10]
    try:
        return date.fromisoformat(t)
    except ValueError:
        return None


def _num(v: Any) -> float | None:
    if v is None or v == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def _era(d: date | None) -> str:
    if d is None:
        return "unknown_date"
    if d < GEN3:
        return "before_gen3"
    if d < GEN4:
        return "gen3_pre_gen4"
    return "on_or_after_gen4"


def _path_from_last_open(exit_snap: dict[str, Any], last_open: dict[str, Any] | None) -> str:
    """
    Infer which registered Python rule *would* have fired on the last open mark,
    or why the close is unattributable.
    """
    lo = last_open or {}
    pnl = _num(exit_snap.get("pnl_pct_at_event"))
    if pnl is None:
        pnl = _num(lo.get("pnl_pct"))
    sds = _num(exit_snap.get("sds_live_at_event"))
    if sds is None:
        sds = _num(lo.get("sds_live"))
    days = exit_snap.get("days_to_cd_at_event")
    if days is None:
        days = lo.get("days_to_cd")
    try:
        days_i = int(days) if days is not None else None
    except (TypeError, ValueError):
        days_i = None

    decision = sell_decision(pnl_pct=pnl, sds_live=sds, days_to_cd=days_i)
    if decision:
        # Log said capital_removed but last mark actually met a rule → logging lag / race.
        return f"python_rule_would_fire:{decision['exit_reason']}"

    # Heuristics on last-open conditions (no registered rule).
    if pnl is not None and pnl <= -15:
        return "deep_loss_no_python_rule"  # Soft/TS territory; Python stop is -15 legacy OTHER
    if sds is not None and sds < 40:
        return "sds_lt_40_missing_on_classify"  # should have been PRECOVERY; data gap
    if days_i is not None and 1 <= days_i <= 3:
        return "pre_cd_window_no_trigger"
    if pnl is not None and -2.5 >= pnl > -15:
        return "soft_loss_band_ts_only"  # Soft SELL G1-ish; not in Python sell_decision
    if pnl is not None and pnl >= 0:
        return "green_or_flat_close_no_rule"
    if pnl is None and sds is None:
        return "missing_last_open_marks"
    return "no_rule_residual"


def collect_from_log() -> list[dict[str, Any]]:
    if not LOG_PATH.is_file():
        return []
    doc = json.loads(LOG_PATH.read_text(encoding="utf-8"))
    entries = doc.get("entries") if isinstance(doc, dict) else {}
    out: list[dict[str, Any]] = []
    for key, ent in (entries or {}).items():
        if not isinstance(ent, dict):
            continue
        for cy in ent.get("cycles") or []:
            if not isinstance(cy, dict):
                continue
            ex = cy.get("exit")
            if not isinstance(ex, dict):
                continue
            reason = str(ex.get("exit_reason") or "")
            if reason not in ("capital_removed", "CAPITAL_REALLOCATION", "UNATTRIBUTED"):
                continue
            last_open = None
            # Prefer exit-linked open snapshot if present.
            for cand in (cy.get("open"), cy.get("last_open"), ent.get("last_open")):
                if isinstance(cand, dict):
                    last_open = cand
                    break
            marks = cy.get("marks") if isinstance(cy.get("marks"), list) else []
            if marks and isinstance(marks[-1], dict):
                last_open = marks[-1]
            day = _parse_day(ex.get("ts") or ex.get("date") or cy.get("exit_ts"))
            path = _path_from_last_open(ex, last_open)
            out.append(
                {
                    "key": key,
                    "exit_day": day.isoformat() if day else None,
                    "era": _era(day),
                    "path": path,
                    "pnl_pct": _num(ex.get("pnl_pct_at_event")),
                    "sds": _num(ex.get("sds_live_at_event")),
                    "days_to_cd": ex.get("days_to_cd_at_event"),
                    "raw_reason": reason,
                }
            )
    return out


def main() -> int:
    rows = collect_from_log()
    by_path = Counter(r["path"] for r in rows)
    by_era = Counter(r["era"] for r in rows)
    by_era_path = Counter((r["era"], r["path"]) for r in rows)

    lines = [
        "# Unattributed exit attribution (Part 2)",
        "",
        f"Source: `{LOG_PATH.relative_to(ROOT)}`",
        f"n_unattributed_exits: **{len(rows)}**",
        "",
        "## Era splits (Gen3=2026-08-05, Gen4=2026-08-09)",
        "",
        "| Era | n |",
        "|---|---:|",
    ]
    for era, n in sorted(by_era.items()):
        lines.append(f"| {era} | {n} |")
    lines += [
        "",
        "## Counts by inferred path (last-open conditions)",
        "",
        "| Path | n |",
        "|---|---:|",
    ]
    for path, n in by_path.most_common():
        lines.append(f"| `{path}` | {n} |")
    remainder = by_path.get("no_rule_residual", 0) + by_path.get("missing_last_open_marks", 0)
    lines += [
        "",
        f"Unattributable remainder (no_rule_residual + missing marks): **{remainder}**",
        "",
        "## Era × path",
        "",
        "| Era | Path | n |",
        "|---|---|---:|",
    ]
    for (era, path), n in sorted(by_era_path.items(), key=lambda x: (-x[1], x[0][0], x[0][1])):
        lines.append(f"| {era} | `{path}` | {n} |")

    lines += [
        "",
        "## Sim book: which paths close capital *today*",
        "",
        "Desktop sim book (`invest_sim_inputs`) capital → 0 only via:",
        "",
        "1. **G2 auto-sell** — `useUrgentSellG2AutoExecute` → `executePortfolioSell` with "
        "`exitTriggeredBy=G2_URGENT` (after follow-up fix; previously mislabeled MANUAL).",
        "2. **Manual UI sell** — `PortfolioSellButton` / Investment Simulation Sell → "
        "`executePortfolioSell` with `triggered_by=MANUAL` (+ optional journal reason).",
        "",
        "Soft SELL / giveback / precovery / P(cont) grades **recommend** REC=`sell` but do "
        "**not** auto-close capital in the sim book. Python `sell_decision` / "
        "`investment_decision_log` EXIT detection observes capital already gone; it does not "
        "itself write `invest_sim_inputs`.",
        "",
        "Other capital collapse (sheet sync / hydrate capital=0 without Sell button) still "
        "lands as UNATTRIBUTED in the Python log when no rule matches the last open mark. "
        "Brief follow-up labels that path **SYNC_CAPITAL_ZERO** when the TS book can "
        "prove a sync wipe (vs MANUAL / G2_URGENT).",
        "",
    ]
    OUT_MD.parent.mkdir(parents=True, exist_ok=True)
    OUT_MD.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    print(f"\nWrote {OUT_MD}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
