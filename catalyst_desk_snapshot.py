"""
Append-only daily Catalyst desk snapshot store.

Persistence: same JSON-on-disk pattern as ``event_vol_index`` history
(``data/cache/...``), not invest_sim_history (client book time series).

Grain: one row per (snapshot_date, ticker, event_key) after US close.
Idempotent upsert for the same date; never overwrites past dates.
Display / research only — Soft BUY/SELL decision stack does not read this.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger("supernova.catalyst_desk_snapshot")

_CACHE_DIR = Path("data") / "cache" / "catalyst_desk_snapshot"
_EVENT_VOL_HISTORY = Path("data") / "cache" / "event_vol_index" / "history"

# Snapshot window: after regular US close (16:00 ET).
_SNAPSHOT_AFTER_ET = time(16, 5)


def _now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat()


def _read_json(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        return doc if isinstance(doc, dict) else None
    except (OSError, json.JSONDecodeError, TypeError, ValueError):
        return None


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def snapshot_day_path(snapshot_date: str | date) -> Path:
    day = snapshot_date if isinstance(snapshot_date, str) else snapshot_date.isoformat()
    return _CACHE_DIR / f"{day[:10]}.json"


def ny_session_date(ref: datetime | None = None) -> date:
    from zoneinfo import ZoneInfo

    from us_equity_session import ny_now

    return ny_now(ref).date()


# Fallback: run snapshot even if upstream packs are stale (log which).
_SNAPSHOT_TIMEOUT_ET = time(18, 0, 0)


def _desk_pack_freshness(day: str) -> dict[str, Any]:
    """Inspect morning/hourly packs the snapshot reads; report readiness + stale keys."""
    morning = _read_json(Path("data") / "cache" / "catalyst_desk_morning.json") or {}
    hourly = _read_json(Path("data") / "cache" / "catalyst_desk_hourly.json") or {}
    morning_day = str(morning.get("asof") or morning.get("session_date") or "")[:10]
    hourly_day = str(hourly.get("asof") or hourly.get("session_date") or "")[:10]
    vol = hourly.get("vol") if isinstance(hourly.get("vol"), dict) else {}
    evi = hourly.get("event_vol") if isinstance(hourly.get("event_vol"), dict) else {}
    trends = morning.get("trends") if isinstance(morning.get("trends"), dict) else {}
    n_vol = len(vol)
    n_vol_avg = sum(
        1
        for r in vol.values()
        if isinstance(r, dict) and r.get("vol_avg_20d") is not None
    )
    n_evi = len(evi)
    n_rr_illiq = sum(
        1
        for r in evi.values()
        if isinstance(r, dict) and r.get("rr_illiquid") is not None
    )
    n_trends = len(trends)
    stale: list[str] = []
    if not morning or (morning_day and morning_day != day):
        stale.append("morning_pack")
    if not trends:
        stale.append("search_interest/trends")
    if not hourly or (hourly_day and hourly_day != day):
        stale.append("hourly_pack")
    if n_vol == 0:
        stale.append("volume")
    elif n_vol_avg == 0:
        stale.append("vol_avg_20d")
    if n_evi == 0:
        stale.append("event_vol")
    elif n_rr_illiq == 0:
        stale.append("rr_illiquid")
    ready = len(stale) == 0
    return {
        "ready": ready,
        "stale": stale,
        "morning_day": morning_day or None,
        "hourly_day": hourly_day or None,
        "n_vol": n_vol,
        "n_vol_avg_20d": n_vol_avg,
        "n_event_vol": n_evi,
        "n_rr_illiquid": n_rr_illiq,
        "n_trends": n_trends,
    }


def due_for_daily_desk_snapshot(
    now: datetime | None = None,
    *,
    last_date: str | None = None,
) -> bool:
    """True once per NYSE day after close once refresh packs are ready (or timeout)."""
    from us_equity_session import is_nyse_trading_day, ny_now

    ny = ny_now(now)
    ok, _ = is_nyse_trading_day(ny.date())
    if not ok:
        return False
    wall = time(ny.hour, ny.minute, ny.second)
    if wall < _SNAPSHOT_AFTER_ET:
        return False
    day = ny.date().isoformat()
    if last_date == day:
        return False
    # Already persisted for today → skip (idempotent across restarts).
    if snapshot_day_path(day).is_file():
        return False

    fresh = _desk_pack_freshness(day)
    if fresh["ready"]:
        return True
    if wall >= _SNAPSHOT_TIMEOUT_ET:
        logger.warning(
            "Catalyst desk snapshot due via timeout (%s ET); stale inputs: %s",
            _SNAPSHOT_TIMEOUT_ET.strftime("%H:%M"),
            fresh["stale"] or ["unknown"],
        )
        return True
    logger.info(
        "Catalyst desk snapshot waiting on refresh packs (stale=%s); retry until %s ET",
        fresh["stale"],
        _SNAPSHOT_TIMEOUT_ET.strftime("%H:%M"),
    )
    return False


def event_key_for(ticker: str, event_date: str, event_type: str = "", product: str = "") -> str:
    """Align with desktop ``deskCatalystOutcomeKey`` (ticker|iso|et|prod)."""
    tk = (ticker or "").strip().upper()
    iso = str(event_date or "")[:10]
    et = (
        str(event_type or "")
        .strip()
        .lower()
        .replace(" ", "_")[:40]
    )
    prod = (
        str(product or "")
        .strip()
        .lower()
        .replace(" ", "_")[:40]
    )
    return f"{tk}|{iso}|{et}|{prod}".rstrip("|")


def _finite(v: Any) -> float | None:
    if v is None:
        return None
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    if n != n:
        return None
    return n


def _accum_cluster_flag(accum: dict[str, Any]) -> bool | None:
    if "cluster_flag" in accum:
        return bool(accum.get("cluster_flag"))
    if "cluster_buy" in accum:
        return bool(accum.get("cluster_buy"))
    return None


def _accum_13d_flag(accum: dict[str, Any], *, kind: str) -> bool | None:
    """Map accumulation pack → activist (13D) / institutional 5% (13G) flags."""
    alias = "activist_13d_flag" if kind == "13D" else "inst_5pct_flag"
    if alias in accum:
        return bool(accum.get(alias))
    if "filing_13d" not in accum and "form_13d" not in accum:
        return None
    if not accum.get("filing_13d"):
        return False
    form = str(accum.get("form_13d") or "").upper()
    return kind in form


def _field_ts(row: dict[str, Any] | None, *keys: str) -> str | None:
    if not isinstance(row, dict):
        return None
    desk = row.get("_desk") if isinstance(row.get("_desk"), dict) else {}
    fields = desk.get("fields") if isinstance(desk.get("fields"), dict) else {}
    for k in keys:
        meta = fields.get(k)
        if isinstance(meta, dict) and meta.get("asof"):
            return str(meta["asof"])
    if desk.get("asof"):
        return str(desk["asof"])
    for k in ("updated_at", "asof", "asof_et"):
        if row.get(k):
            return str(row[k])
    return None


def _assemble_row(
    *,
    snapshot_date: str,
    event: dict[str, Any],
    morning: dict[str, Any],
    hourly: dict[str, Any],
    backfilled: bool = False,
) -> dict[str, Any]:
    tk = str(event.get("ticker") or "").strip().upper()
    ev_date = str(event.get("event_date") or "")[:10]
    ev_type = str(event.get("event_type") or "")
    ev_name = str(event.get("event_name") or "")
    ekey = event_key_for(tk, ev_date, ev_type, ev_name)

    vol = (hourly.get("vol") or {}).get(tk) or {}
    evi = (hourly.get("event_vol") or {}).get(f"{tk}|{ev_date}") or (
        hourly.get("event_vol") or {}
    ).get(tk) or {}
    # event_vol is keyed ticker|date
    if not evi and isinstance(hourly.get("event_vol"), dict):
        prefix = f"{tk}|"
        for k, row in hourly["event_vol"].items():
            if str(k).startswith(prefix) and isinstance(row, dict):
                evi = row
                break
    pre = (hourly.get("pre_mkt") or {}).get(tk) or {}
    si = (hourly.get("short_interest") or {}).get(tk) or {}
    vs = (hourly.get("vs_xbi") or {}).get(tk) or {}
    trends = (morning.get("trends") or {}).get(tk) or {}
    accum = (morning.get("accumulation") or {}).get(tk) or {}
    fda = (morning.get("fda_brief") or {}).get(tk)

    close = _finite(vol.get("last_close"))
    prev_close = _finite(vol.get("prev_close"))
    delta_24h = None
    if close is not None and prev_close is not None and prev_close > 0:
        delta_24h = round((close / prev_close - 1.0) * 100.0, 4)

    today_vol = _finite(vol.get("volume"))
    prior_vol = _finite(vol.get("prev_volume"))
    pct_prev = _finite(vol.get("pct_of_prev"))
    vol_avg_20d = _finite(vol.get("vol_avg_20d"))
    pct_20d = _finite(vol.get("pct_of_20d"))

    interest = _finite(trends.get("interest_score"))
    interest_prev = _finite(trends.get("prev_interest_score"))
    interest_delta = _finite(trends.get("interest_delta_pct"))
    low_signal = bool(trends.get("low_signal")) if "low_signal" in trends else None

    row: dict[str, Any] = {
        "snapshot_date": snapshot_date,
        "ticker": tk,
        "event_key": ekey,
        "backfilled": bool(backfilled),
        "event_type": ev_type or None,
        "event_date": ev_date or None,
        "days_to_event": event.get("days_until"),
        "sim_cd": ev_date if ev_type == "cd" else None,
        # Daily Score components (not always on desk packs — leave null if absent)
        "score_clin": _finite(event.get("score_clin") or accum.get("score_clin")),
        "score_fin": _finite(event.get("score_fin") or accum.get("score_fin")),
        "score_corp": _finite(event.get("score_corp") or accum.get("score_corp")),
        "score_access": _finite(event.get("score_access") or accum.get("score_access")),
        "close": close,
        "prev_close": prev_close,
        "delta_24h_pct": delta_24h,
        "today_vol": round(today_vol) if today_vol is not None else None,
        "prior_session_vol": round(prior_vol) if prior_vol is not None else None,
        "pct_of_prev": pct_prev,
        "vol_avg_20d": round(vol_avg_20d) if vol_avg_20d is not None else None,
        "pct_of_20d": pct_20d,
        "price_dir": (
            1 if (delta_24h or 0) > 0 else -1 if (delta_24h or 0) < 0 else 0
            if delta_24h is not None
            else None
        ),
        "vol_dir": (
            1
            if pct_prev is not None and pct_prev > 100
            else -1
            if pct_prev is not None and pct_prev < 100
            else 0
            if pct_prev is not None
            else None
        ),
        "conviction_kind": pre.get("conviction"),
        "obv_divergence_flag": vol.get("obv_divergence_flag"),
        "bias_score": None,  # filled client-side historically; raw components below
        "bias_rr": _finite(evi.get("rr10")),
        "bias_rr_sign": None,
        "bias_rr_illiquid": bool(evi.get("rr_illiquid")) if evi.get("rr_illiquid") is not None else None,
        "bias_pv_kind": pre.get("conviction") or vol.get("price_vol_kind"),
        "bias_insider_net_30d": _finite(accum.get("insider_net_buy_30d")),
        "bias_vs_xbi": _finite(vs.get("relative_move")),
        "interest_score": interest,
        "interest_prev": interest_prev,
        "interest_delta_pct": interest_delta,
        "rolling_baseline_20d": _finite(trends.get("rolling_baseline_20d")),
        "low_signal": low_signal,
        "em_straddle_pct": _finite(evi.get("em_straddle")),
        "ivr": _finite(evi.get("ivr")),
        "ivr_slope_5d": _finite(evi.get("ivr_slope_5d")),
        "iv_call_10": _finite(evi.get("iv_call_10")),
        "iv_put_10": _finite(evi.get("iv_put_10")),
        "rr10": _finite(evi.get("rr10")),
        "pcr": _finite(evi.get("pcr_vol")),
        "call_oi_leg": _finite(evi.get("call_oi_leg") or evi.get("rr_call_oi")),
        "put_oi_leg": _finite(evi.get("put_oi_leg") or evi.get("rr_put_oi")),
        "call_vol_leg": _finite(evi.get("call_vol_leg") or evi.get("rr_call_vol")),
        "put_vol_leg": _finite(evi.get("put_vol_leg") or evi.get("rr_put_vol")),
        "rr_illiquid": bool(evi.get("rr_illiquid")) if evi.get("rr_illiquid") is not None else None,
        "si": _finite(si.get("si_shares") or si.get("short_interest")),
        "si_delta_pct": _finite(si.get("si_delta_pct")),
        "dtc": _finite(si.get("days_to_cover")),
        "si_print_date": (
            si.get("si_asof")
            or si.get("asof")
            or si.get("date")
            or si.get("print_date")
        ),
        "r_stock_5d": _finite(vs.get("stock_return") or vs.get("r_stock_5d")),
        "r_xbi_5d": _finite(vs.get("xbi_return") or vs.get("r_xbi_5d")),
        "relative_move": _finite(vs.get("relative_move")),
        "net_buys_30d": _finite(accum.get("insider_net_buy_30d")),
        # Morning pack keys from catalyst_accumulation (not desktop aliases).
        "cluster_flag": _accum_cluster_flag(accum),
        "activist_13d_flag": _accum_13d_flag(accum, kind="13D"),
        "inst_5pct_flag": _accum_13d_flag(accum, kind="13G"),
        "exec_event_type": (
            accum.get("exec_event_type")
            or accum.get("gov_label")
            or ("officer_departure" if accum.get("officer_departure") else None)
        ),
        "exec_role": accum.get("exec_role") or accum.get("lead_role"),
        "exec_filing_date": (
            accum.get("exec_filing_date")
            or accum.get("gov_date")
            or accum.get("lead_date")
        ),
        "fda_brief_flag": bool(fda) if fda is not None else None,
        "rec_label": event.get("rec_label") or event.get("suggested_action"),
        "source_ts": {
            "vol": _field_ts(vol if isinstance(vol, dict) else None, "pct_of_prev", "last_close"),
            "event_vol": _field_ts(evi if isinstance(evi, dict) else None, "rr10", "ivr"),
            "pre_mkt": _field_ts(pre if isinstance(pre, dict) else None, "conviction"),
            "trends": _field_ts(trends if isinstance(trends, dict) else None, "interest_score"),
            "short": _field_ts(si if isinstance(si, dict) else None, "si_delta_pct"),
            "vs_xbi": _field_ts(vs if isinstance(vs, dict) else None, "relative_move"),
            "accumulation": _field_ts(accum if isinstance(accum, dict) else None, "insider_net_buy_30d"),
        },
        "captured_at": _now_iso(),
    }
    # Bias RR sign (raw; illiquid → 0 at display layer, stored raw + flag)
    rr = row["bias_rr"]
    if rr is None:
        row["bias_rr_sign"] = None
    elif abs(rr) < 0.05:
        row["bias_rr_sign"] = 0
    else:
        row["bias_rr_sign"] = 1 if rr > 0 else -1
    return row


def load_day(snapshot_date: str | date) -> dict[str, Any]:
    path = snapshot_day_path(snapshot_date)
    doc = _read_json(path)
    if doc and isinstance(doc.get("rows"), dict):
        return doc
    day = snapshot_date if isinstance(snapshot_date, str) else snapshot_date.isoformat()
    return {"snapshot_date": day[:10], "updated_at": None, "rows": {}}


def upsert_rows(
    snapshot_date: str,
    rows: list[dict[str, Any]],
    *,
    allow_overwrite_same_day: bool = True,
) -> dict[str, Any]:
    """Idempotent upsert for ``snapshot_date``. Refuses to write other dates' files."""
    day = snapshot_date[:10]
    path = snapshot_day_path(day)
    doc = load_day(day)
    existing = doc.get("rows") if isinstance(doc.get("rows"), dict) else {}
    out_rows = dict(existing)
    for row in rows:
        if not isinstance(row, dict):
            continue
        tk = str(row.get("ticker") or "").strip().upper()
        ekey = str(row.get("event_key") or "")
        if not tk or not ekey:
            continue
        if str(row.get("snapshot_date") or day)[:10] != day:
            continue
        key = ekey if ekey.startswith(f"{tk}|") else f"{tk}|{ekey}"
        prev = out_rows.get(key)
        if prev and not allow_overwrite_same_day:
            continue
        # Same-day upsert replaces; never touches other day files.
        out_rows[key] = dict(row)
        out_rows[key]["snapshot_date"] = day
        out_rows[key]["event_key"] = key if "|" in key else ekey
    doc = {
        "snapshot_date": day,
        "updated_at": _now_iso(),
        "row_count": len(out_rows),
        "rows": out_rows,
    }
    _write_json(path, doc)
    return doc


def backfill_from_event_vol_history(*, force: bool = False) -> dict[str, Any]:
    """Import event_vol_index/history prints into snapshot store (options fields only)."""
    if not _EVENT_VOL_HISTORY.is_dir():
        return {"ok": False, "imported": 0, "error": "no event_vol history dir"}
    imported = 0
    days_touched: set[str] = set()
    for path in sorted(_EVENT_VOL_HISTORY.glob("*.json")):
        hist = _read_json(path)
        if not hist:
            continue
        # Filename: TICKER_YYYY-MM-DD.json → event date; prints have asof
        stem = path.stem
        parts = stem.rsplit("_", 1)
        ticker = parts[0].upper() if len(parts) == 2 else stem.upper()
        event_date = parts[1][:10] if len(parts) == 2 else ""
        prints = [p for p in (hist.get("prints") or []) if isinstance(p, dict)]
        for p in prints[-32:]:
            asof = str(p.get("asof") or "")[:10]
            if len(asof) < 10:
                continue
            ekey = event_key_for(ticker, event_date or asof, "cd", "")
            row = {
                "snapshot_date": asof,
                "ticker": ticker,
                "event_key": ekey,
                "backfilled": True,
                "event_date": event_date or None,
                "em_straddle_pct": _finite(p.get("em_straddle")),
                "ivr": _finite(p.get("ivr")),
                "rr10": _finite(p.get("rr10")),
                "pcr": _finite(p.get("pcr_vol")),
                "captured_at": _now_iso(),
            }
            # Only fill options fields if day row missing those, or create shell.
            day_doc = load_day(asof)
            prev = (day_doc.get("rows") or {}).get(ekey)
            if prev and prev.get("backfilled") and not force:
                # Keep first backfill; idempotent.
                if prev.get("ivr") is not None or prev.get("rr10") is not None:
                    continue
            if prev and not prev.get("backfilled") and not force:
                # Live snapshot wins — only fill null options fields.
                merged = dict(prev)
                for k in ("em_straddle_pct", "ivr", "rr10", "pcr"):
                    if merged.get(k) is None and row.get(k) is not None:
                        merged[k] = row[k]
                        merged["backfilled_fields"] = list(
                            set(list(merged.get("backfilled_fields") or []) + [k])
                        )
                upsert_rows(asof, [merged])
            else:
                upsert_rows(asof, [row])
            imported += 1
            days_touched.add(asof)
    return {
        "ok": True,
        "imported": imported,
        "days": len(days_touched),
        "updated_at": _now_iso(),
    }


def run_catalyst_desk_daily_snapshot(
    *,
    force: bool = False,
    snapshot_date: str | None = None,
) -> dict[str, Any]:
    """Build today's desk snapshot from morning+hourly packs after US close."""
    from us_equity_session import is_nyse_trading_day

    day = snapshot_date or ny_session_date().isoformat()
    ok, reason = is_nyse_trading_day(date.fromisoformat(day[:10]))
    if not ok and not force:
        return {
            "ok": False,
            "skipped": True,
            "reason": f"non-trading-day ({reason})",
            "snapshot_date": day,
            "row_count": 0,
        }

    fresh = _desk_pack_freshness(day[:10])
    if fresh["stale"]:
        logger.warning(
            "Catalyst desk snapshot inputs stale/missing: %s (morning_day=%s hourly_day=%s)",
            fresh["stale"],
            fresh.get("morning_day"),
            fresh.get("hourly_day"),
        )

    morning = _read_json(Path("data") / "cache" / "catalyst_desk_morning.json") or {}
    hourly = _read_json(Path("data") / "cache" / "catalyst_desk_hourly.json") or {}
    events = [e for e in (morning.get("events") or []) if isinstance(e, dict)]
    if not events:
        try:
            from catalyst_desk_cache import desk_hot_pairs

            for tk, iso in desk_hot_pairs():
                events.append(
                    {
                        "ticker": tk,
                        "event_date": iso,
                        "event_type": "cd",
                        "event_name": "",
                        "days_until": None,
                    }
                )
        except Exception as exc:
            logger.warning("snapshot hot pairs failed: %s", exc)

    rows = [
        _assemble_row(
            snapshot_date=day[:10],
            event=ev,
            morning=morning,
            hourly=hourly,
            backfilled=False,
        )
        for ev in events
        if str(ev.get("ticker") or "").strip()
    ]
    doc = upsert_rows(day[:10], rows, allow_overwrite_same_day=True)
    null_stats = _null_pct(doc.get("rows") or {})
    logger.info(
        "Catalyst desk daily snapshot: date=%s rows=%s stale=%s",
        day[:10],
        doc.get("row_count"),
        fresh.get("stale") or [],
    )
    return {
        "ok": True,
        "snapshot_date": day[:10],
        "row_count": doc.get("row_count") or 0,
        "null_pct": null_stats,
        "stale_inputs": fresh.get("stale") or [],
        "pack_freshness": fresh,
        "updated_at": doc.get("updated_at"),
        "path": str(snapshot_day_path(day[:10])),
    }


def _null_pct(rows: dict[str, Any]) -> dict[str, float]:
    if not rows:
        return {}
    keys = [
        "close",
        "delta_24h_pct",
        "pct_of_prev",
        "vol_avg_20d",
        "pct_of_20d",
        "interest_score",
        "interest_delta_pct",
        "rr10",
        "ivr",
        "em_straddle_pct",
        "si_delta_pct",
        "relative_move",
        "net_buys_30d",
        "conviction_kind",
        "rr_illiquid",
        "low_signal",
    ]
    n = len(rows)
    out: dict[str, float] = {}
    for k in keys:
        nulls = sum(1 for r in rows.values() if isinstance(r, dict) and r.get(k) is None)
        out[k] = round(100.0 * nulls / n, 1)
    return out
