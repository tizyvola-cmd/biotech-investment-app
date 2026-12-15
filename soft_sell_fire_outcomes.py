"""
Soft SELL fire → forward outcome join (logging / research only).

Nightly: for each fire older than 20 sessions, attach stock & XBI returns at
+5/+10/+20d and position outcome from invest_sim_inputs.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger("supernova.soft_sell_fire_outcomes")

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
FIRE_PATH = DATA / "soft_sell_fire_snapshots.jsonl"
OUT_PATH = DATA / "soft_sell_fire_outcomes.jsonl"
INPUTS_PATH = DATA / "invest_sim_inputs.json"
MCS_PATH = DATA / "market_context_snapshot.json"
CHARTS_PATH = DATA / "simulation_charts_snapshot.json"

HORIZONS = (5, 10, 20)


def resolve_xbi_px_now() -> float | None:
    """Last XBI close from MCS snapshot (fire-time enrichment)."""
    if not MCS_PATH.is_file():
        return None
    try:
        doc = json.loads(MCS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    series = (doc.get("series") or {}) if isinstance(doc, dict) else {}
    bars = series.get("XBI") or series.get("^XBI") or []
    closes = [
        float(b["close"])
        for b in bars
        if isinstance(b, dict) and b.get("close") is not None
    ]
    if not closes:
        return None
    last = closes[-1]
    return last if last > 0 else None


def _parse_ts(v: Any) -> datetime | None:
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def _load_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    rows: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(row, dict):
                rows.append(row)
    return rows


def _xbi_closes() -> list[tuple[str, float]]:
    if not MCS_PATH.is_file():
        return []
    try:
        doc = json.loads(MCS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    series = (doc.get("series") or {}) if isinstance(doc, dict) else {}
    bars = series.get("XBI") or series.get("^XBI") or []
    out: list[tuple[str, float]] = []
    for b in bars:
        if not isinstance(b, dict):
            continue
        d = str(b.get("date") or "")[:10]
        try:
            c = float(b.get("close"))
        except (TypeError, ValueError):
            continue
        if d and c > 0:
            out.append((d, c))
    out.sort(key=lambda x: x[0])
    return out


def _ticker_closes(ticker: str) -> list[tuple[str, float]]:
    """Best-effort daily closes from simulation_charts_snapshot series keys."""
    t = ticker.strip().upper()
    if not t or not CHARTS_PATH.is_file():
        return []
    try:
        doc = json.loads(CHARTS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    series = doc.get("series") if isinstance(doc, dict) else None
    if not isinstance(series, dict):
        return []
    # Prefer exact ticker prefix keys.
    candidates = [k for k in series if str(k).upper().startswith(t + "|") or str(k).upper() == t]
    if not candidates:
        return []
    pts = series.get(candidates[0]) or []
    out: list[tuple[str, float]] = []
    for p in pts:
        if not isinstance(p, dict):
            continue
        d = str(p.get("date") or p.get("t") or p.get("ts") or "")[:10]
        try:
            c = float(p.get("close") or p.get("c") or p.get("price") or 0)
        except (TypeError, ValueError):
            continue
        if d and c > 0:
            out.append((d, c))
    out.sort(key=lambda x: x[0])
    return out


def _px_on_or_after(bars: list[tuple[str, float]], day: str) -> float | None:
    for d, c in bars:
        if d >= day:
            return c
    return bars[-1][1] if bars else None


def _return_at(
    bars: list[tuple[str, float]],
    fire_day: str,
    fire_px: float | None,
    sessions: int,
) -> float | None:
    if not bars or fire_px is None or fire_px <= 0:
        return None
    # Index of first bar on/after fire day
    idx = next((i for i, (d, _) in enumerate(bars) if d >= fire_day), None)
    if idx is None:
        return None
    j = idx + sessions
    if j >= len(bars):
        return None
    px = bars[j][1]
    return round((px / fire_px - 1.0) * 100.0, 4)


def _position_outcome(key: str, invested_at: str | None) -> dict[str, Any]:
    if not INPUTS_PATH.is_file():
        return {"status": "no_inputs"}
    try:
        doc = json.loads(INPUTS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"status": "inputs_read_error"}
    inputs = doc.get("inputs") if isinstance(doc, dict) else None
    if not isinstance(inputs, dict):
        return {"status": "no_inputs"}
    e = inputs.get(key)
    if not isinstance(e, dict):
        return {"status": "key_missing"}
    sold = e.get("soldAt")
    ignore = bool(e.get("ignoreSheet"))
    cap = float(e.get("capital") or 0)
    return {
        "status": "closed" if (ignore and (sold or cap <= 0)) else "open",
        "soldAt": sold,
        "exitTriggeredBy": e.get("exitTriggeredBy"),
        "closedPnlEur": e.get("closedPnlEur"),
        "capital": cap,
        "investedAt": e.get("investedAt") or invested_at,
    }


def join_fire_outcomes(*, min_sessions: int = 20) -> dict[str, Any]:
    fires = _load_jsonl(FIRE_PATH)
    done_ids = {
        f"{r.get('key')}::{r.get('investedAt')}::{r.get('ts')}"
        for r in _load_jsonl(OUT_PATH)
    }
    xbi = _xbi_closes()
    written = 0
    skipped_young = 0
    skipped_done = 0
    skipped_test = 0
    DATA.mkdir(parents=True, exist_ok=True)
    today = datetime.now(timezone.utc).date().isoformat()

    with OUT_PATH.open("a", encoding="utf-8") as out:
        for fire in fires:
            if fire.get("test") is True:
                skipped_test += 1
                continue
            key = str(fire.get("key") or "")
            ts = fire.get("ts") or fire.get("logged_at")
            invested = fire.get("investedAt")
            fid = f"{key}::{invested}::{ts}"
            if fid in done_ids:
                skipped_done += 1
                continue
            fire_dt = _parse_ts(ts)
            if fire_dt is None:
                continue
            fire_day = fire_dt.date().isoformat()
            # Rough session age via calendar days (NYSE ≈ trading days; join uses bar index).
            age_days = (datetime.now(timezone.utc).date() - fire_dt.date()).days
            if age_days < min_sessions:
                skipped_young += 1
                continue
            ticker = str(fire.get("ticker") or key.split("|")[0]).upper()
            stock = _ticker_closes(ticker)
            fire_px = fire.get("firePrice") or fire.get("exitPrice")
            try:
                fire_px_f = float(fire_px) if fire_px is not None else None
            except (TypeError, ValueError):
                fire_px_f = None
            xbi_fire = fire.get("xbiPxAtFire")
            try:
                xbi_fire_f = float(xbi_fire) if xbi_fire is not None else None
            except (TypeError, ValueError):
                xbi_fire_f = None
            if xbi_fire_f is None and xbi:
                xbi_fire_f = _px_on_or_after(xbi, fire_day)

            drift: dict[str, Any] = {}
            for h in HORIZONS:
                stock_ret = _return_at(stock, fire_day, fire_px_f, h)
                xbi_ret = _return_at(xbi, fire_day, xbi_fire_f, h)
                excess = (
                    round(stock_ret - xbi_ret, 4)
                    if stock_ret is not None and xbi_ret is not None
                    else None
                )
                drift[f"d{h}"] = {
                    "stock_ret_pct": stock_ret,
                    "xbi_ret_pct": xbi_ret,
                    "excess_vs_xbi_pct": excess,
                }

            row = {
                "key": key,
                "ticker": ticker,
                "investedAt": invested,
                "fire_ts": ts,
                "sellType": fire.get("sellType") or fire.get("exitTriggeredBy"),
                "book": fire.get("book"),
                "firePrice": fire_px_f,
                "xbiPxAtFire": xbi_fire_f,
                "drift": drift,
                "position_outcome": _position_outcome(key, invested if isinstance(invested, str) else None),
                "joined_at": datetime.now(timezone.utc).isoformat(),
                "asof": today,
            }
            out.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")
            written += 1
            done_ids.add(fid)

    summary = {
        "ok": True,
        "fires": len(fires),
        "written": written,
        "skipped_young": skipped_young,
        "skipped_done": skipped_done,
        "skipped_test": skipped_test,
        "out": str(OUT_PATH),
    }
    logger.info("soft_sell_fire_outcomes: %s", summary)
    return summary


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(json.dumps(join_fire_outcomes(), indent=2))
