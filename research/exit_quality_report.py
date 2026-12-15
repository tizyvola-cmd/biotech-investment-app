#!/usr/bin/env python3
"""
Exit quality research — read-only.

Measures past exits: MFE/MAE, capture ratio, post-exit drift (+5/+10/+20d),
XBI-excess drift, ExitReason (Brief 1 enum via regex), days-to-catalyst,
and counterfactual hold-to-event returns for pre-catalyst exits.

Inputs (local data/ only; no decision-stack changes):
  - data/investment_sim_outcomes.json
  - data/investment_decision_log.json
  - data/invest_sim_inputs.json
  - Yahoo daily OHLCV (auto_adjust) via prediction.market_context_fetcher

Outputs:
  research/output/exit_quality_rows.csv
  research/output/exit_quality_summary.md
"""
from __future__ import annotations

import csv
import json
import math
import re
import statistics
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, fields
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

DATA = ROOT / "data"
OUT_DIR = ROOT / "research" / "output"
CACHE_DIR = ROOT / "research" / "_ohlcv_cache"

BENCHMARK_TICKER = "XBI"

# ---------------------------------------------------------------------------
# ExitReason enum (+ UNATTRIBUTED for legacy capital_removed / CAPITAL_REALLOCATION)
# ---------------------------------------------------------------------------
EXIT_REASONS = (
    "G2_URGENT",
    "GIVEBACK_25",
    "SOFT_SELL_DEEP",
    "SOFT_SELL_G1",
    "SOFT_SELL_NEWS",
    "PRECOVERY_SELL",
    "PRECOVERY_TRIM",
    "PCONT_EDGE",
    "COOLDOWN_RELATED",
    "UNATTRIBUTED",
    "MANUAL",
    "OTHER",
    "UNPARSED",
)

# First match wins. Listed again in the Markdown report.
EXIT_REASON_REGEX: list[tuple[str, re.Pattern[str]]] = [
    ("G2_URGENT", re.compile(r"G2_URGENT|urgent\s*G2|urgent_sell_g2|book budget", re.I)),
    ("GIVEBACK_25", re.compile(r"GIVEBACK_25|giveback\s*≥|soft_sell_giveback|giveback≥", re.I)),
    ("SOFT_SELL_DEEP", re.compile(r"SOFT_SELL_DEEP|deep loss|pnl\s*≤\s*-?12", re.I)),
    (
        "SOFT_SELL_NEWS",
        re.compile(
            r"SOFT_SELL_NEWS|catalyst.*bearish|bearish.*news|news.*boost|Σ\s*<\s*0",
            re.I,
        ),
    ),
    (
        "SOFT_SELL_G1",
        re.compile(
            r"SOFT_SELL_G1|soft_sell_g1|pnl\s*≤\s*-?2\.5|riskV2\s*≥|reg\s*≥",
            re.I,
        ),
    ),
    (
        "PRECOVERY_SELL",
        re.compile(
            r"PRECOVERY_SELL|exitDecision\s*[:=]\s*exit|\bprecovery\b|P\(recovery\).*sell|"
            r"sds_below_40|sds\s*<\s*40",
            re.I,
        ),
    ),
    ("PRECOVERY_TRIM", re.compile(r"PRECOVERY_TRIM|\btrim\b", re.I)),
    (
        "PCONT_EDGE",
        re.compile(
            r"PCONT_EDGE|P\(cont\).*exhaust|continuation.*exhaust|exhausted.?sell",
            re.I,
        ),
    ),
    ("COOLDOWN_RELATED", re.compile(r"COOLDOWN_RELATED|\bcooldown\b", re.I)),
    # Legacy capital_removed / CAPITAL_REALLOCATION = unclassified close when
    # capital hit 0 without a registered rule — NOT a user/manual UI sell.
    (
        "UNATTRIBUTED",
        re.compile(r"capital_removed|CAPITAL_REALLOCATION|UNATTRIBUTED", re.I),
    ),
    (
        "MANUAL",
        re.compile(
            r"\bMANUAL\b|portfolio.?sell|user.?sell|manual.?sell|journal_reason",
            re.I,
        ),
    ),
    ("OTHER", re.compile(r"\bOTHER\b|stop_loss|target_hit|capital_zeroed|pre_cd_exit", re.I)),
]

KNOWN_REVERSE_SPLITS: dict[str, dict[str, Any]] = {
    "BDSX": {"ratio": 20, "effective": "2025-09-16"},
    "CNSP": {"ratio": 12, "effective": "2024-11-01"},
}

DRIFT_HORIZONS = (5, 10, 20)
MIN_BUCKET_N = 10

# Counterfactual hold targets relative to catalyst event_date (trading days).
CF_TARGETS: list[tuple[str, str, int]] = [
    # (field_prefix, label, n) — before: negative n means N sessions before event
    ("cf_tm3", "T−3", -3),
    ("cf_tm1", "T−1", -1),
    ("cf_tp1", "T+1", 1),
    ("cf_tp5", "T+5", 5),
]


def _load_json(path: Path) -> Any:
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, TypeError, ValueError):
        return None


def _parse_iso_date(raw: Any) -> date | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if len(s) >= 10 and s[4] == "-" and s[7] == "-":
        try:
            return date.fromisoformat(s[:10])
        except ValueError:
            return None
    if len(s) >= 10 and s[2] == "/" and s[5] == "/":
        try:
            d, m, y = s[:10].split("/")
            return date(int(y), int(m), int(d))
        except (ValueError, TypeError):
            return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _finite(v: Any) -> float | None:
    if v is None or v == "":
        return None
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(n):
        return None
    return n


def parse_exit_reason(evaluation_text: str) -> tuple[str, str | None]:
    text = (evaluation_text or "").strip()
    if not text:
        return "UNPARSED", None
    for code, pat in EXIT_REASON_REGEX:
        m = pat.search(text)
        if m:
            return code, pat.pattern
    return "UNPARSED", None


# ---------------------------------------------------------------------------
# OHLCV
# ---------------------------------------------------------------------------
@dataclass
class Bar:
    d: date
    open: float | None
    high: float | None
    low: float | None
    close: float
    volume: float | None


def _is_trading_day(d: date) -> bool:
    try:
        from us_equity_session import is_nyse_trading_day

        ok, _ = is_nyse_trading_day(d)
        return ok
    except Exception:
        return d.weekday() < 5


def _bar_stale(bar: Bar) -> bool:
    if not _is_trading_day(bar.d):
        return True
    if bar.volume is not None and bar.volume <= 0:
        return True
    return False


def fetch_ohlcv(ticker: str, *, period: str = "2y") -> list[Bar]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"{ticker.upper()}.json"
    if cache_path.is_file():
        age_h = (datetime.now(timezone.utc).timestamp() - cache_path.stat().st_mtime) / 3600
        if age_h < 18:
            doc = _load_json(cache_path)
            if isinstance(doc, list) and doc:
                out: list[Bar] = []
                for r in doc:
                    d = _parse_iso_date(r.get("date"))
                    c = _finite(r.get("close"))
                    if d is None or c is None or c <= 0:
                        continue
                    out.append(
                        Bar(
                            d=d,
                            open=_finite(r.get("open")),
                            high=_finite(r.get("high")),
                            low=_finite(r.get("low")),
                            close=c,
                            volume=_finite(r.get("volume")),
                        )
                    )
                if out:
                    return out

    try:
        from prediction.market_context_fetcher import fetch_ticker_ohlcv
    except ImportError:
        fetch_ticker_ohlcv = None  # type: ignore

    raw: list[dict[str, Any]] | None = None
    if fetch_ticker_ohlcv is not None:
        raw = fetch_ticker_ohlcv(ticker, period=period, interval="1d", max_retries=2)
    if not raw:
        try:
            import yfinance as yf

            df = yf.download(
                ticker,
                period=period,
                interval="1d",
                auto_adjust=True,
                progress=False,
                threads=False,
            )
            raw = []
            if df is not None and not df.empty:
                for idx, row in df.iterrows():
                    try:
                        c = float(row["Close"])
                    except Exception:
                        continue
                    if not math.isfinite(c) or c <= 0:
                        continue
                    raw.append(
                        {
                            "date": str(idx.date()) if hasattr(idx, "date") else str(idx)[:10],
                            "open": float(row["Open"]) if "Open" in row else None,
                            "high": float(row["High"]) if "High" in row else None,
                            "low": float(row["Low"]) if "Low" in row else None,
                            "close": c,
                            "volume": float(row["Volume"]) if "Volume" in row else None,
                        }
                    )
        except Exception:
            raw = None

    bars: list[Bar] = []
    serializable: list[dict[str, Any]] = []
    for r in raw or []:
        d = _parse_iso_date(r.get("date"))
        c = _finite(r.get("close"))
        if d is None or c is None or c <= 0:
            continue
        bar = Bar(
            d=d,
            open=_finite(r.get("open")),
            high=_finite(r.get("high")),
            low=_finite(r.get("low")),
            close=c,
            volume=_finite(r.get("volume")),
        )
        if _bar_stale(bar):
            continue
        bars.append(bar)
        serializable.append(
            {
                "date": d.isoformat(),
                "open": bar.open,
                "high": bar.high,
                "low": bar.low,
                "close": bar.close,
                "volume": bar.volume,
            }
        )
    if serializable:
        cache_path.write_text(json.dumps(serializable), encoding="utf-8")
    return bars


def _close_on_or_before(bars: list[Bar], day: date) -> tuple[date, float] | None:
    best: tuple[date, float] | None = None
    for b in bars:
        if b.d <= day:
            best = (b.d, b.close)
        else:
            break
    return best


def _bars_in_range(bars: list[Bar], start: date, end: date) -> list[Bar]:
    return [b for b in bars if start <= b.d <= end]


def _nth_trading_close_after(
    bars: list[Bar], day: date, n: int
) -> tuple[date, float] | None:
    after = [b for b in bars if b.d > day]
    if len(after) < n:
        return None
    b = after[n - 1]
    return b.d, b.close


def _nth_trading_close_before(
    bars: list[Bar], day: date, n: int
) -> tuple[date, float] | None:
    before = [b for b in bars if b.d < day]
    if len(before) < n:
        return None
    b = before[-n]
    return b.d, b.close


def _cf_close(
    bars: list[Bar], event_date: date, offset: int
) -> tuple[date, float] | None:
    """offset < 0 → N trading days before event; > 0 → N after."""
    if offset < 0:
        return _nth_trading_close_before(bars, event_date, -offset)
    if offset > 0:
        return _nth_trading_close_after(bars, event_date, offset)
    return _close_on_or_before(bars, event_date)


# ---------------------------------------------------------------------------
# Split hygiene
# ---------------------------------------------------------------------------
def detect_split_scale(
    ticker: str,
    entry_day: date | None,
    book_entry_px: float | None,
    yahoo_entry_px: float | None,
) -> tuple[float, str]:
    tk = ticker.upper()
    spec = KNOWN_REVERSE_SPLITS.get(tk)
    if not spec or book_entry_px is None or yahoo_entry_px is None:
        return 1.0, ""
    if book_entry_px <= 0 or yahoo_entry_px <= 0:
        return 1.0, ""
    ratio = float(spec["ratio"])
    eff = _parse_iso_date(spec["effective"])
    rel = book_entry_px / yahoo_entry_px
    target = 1.0 / ratio
    if 0.5 * target <= rel <= 1.5 * target:
        return ratio, f"{tk} 1:{int(ratio)} reverse — book×{int(ratio)} to match adj close"
    if eff and entry_day and entry_day < eff and rel < 0.15:
        return ratio, f"{tk} 1:{int(ratio)} reverse (pre-effective) — book×{int(ratio)}"
    return 1.0, ""


# ---------------------------------------------------------------------------
# Closed-position corpus
# ---------------------------------------------------------------------------
@dataclass
class ClosedPos:
    row_key: str
    ticker: str
    catalyst_date: date | None
    entry_ts: str | None
    exit_ts: str | None
    entry_day: date | None
    exit_day: date | None
    entry_price: float | None
    exit_price: float | None
    pnl_pct: float | None
    pnl_eur: float | None
    capital_eur: float | None
    evaluation_text: str
    source: str
    exit_reason_raw: str | None = None


def _eval_text(*parts: Any) -> str:
    bits = [str(p).strip() for p in parts if p is not None and str(p).strip()]
    seen: set[str] = set()
    out: list[str] = []
    for b in bits:
        if b not in seen:
            seen.add(b)
            out.append(b)
    return " | ".join(out)


def load_closed_positions() -> list[ClosedPos]:
    by_key: dict[str, ClosedPos] = {}

    outcomes = _load_json(DATA / "investment_sim_outcomes.json")
    rows: list[Any] = []
    if isinstance(outcomes, dict):
        rows = outcomes.get("rows") or []
        if isinstance(rows, dict):
            rows = rows.get("rows") or []
    if isinstance(rows, list):
        for r in rows:
            if not isinstance(r, dict):
                continue
            if r.get("exit_ts") is None and r.get("exit_current_price_usd") is None:
                continue
            if r.get("sell_signal_result") == "not_applicable" and not r.get("exit_ts"):
                continue
            rk = str(r.get("row_key") or f"{r.get('ticker')}|{r.get('completion_date')}")
            entry_ts = r.get("entry_ts")
            exit_ts = r.get("exit_ts")
            by_key[rk] = ClosedPos(
                row_key=rk,
                ticker=str(r.get("ticker") or rk.split("|")[0]).upper(),
                catalyst_date=_parse_iso_date(r.get("completion_date")),
                entry_ts=str(entry_ts) if entry_ts else None,
                exit_ts=str(exit_ts) if exit_ts else None,
                entry_day=_parse_iso_date(entry_ts),
                exit_day=_parse_iso_date(exit_ts),
                entry_price=_finite(r.get("entry_buy_price_usd") or r.get("buy_price_usd")),
                exit_price=_finite(r.get("exit_current_price_usd")),
                pnl_pct=_finite(r.get("pnl_pct")),
                pnl_eur=_finite(r.get("pnl_eur")),
                capital_eur=_finite(r.get("capital_eur")),
                evaluation_text=_eval_text(
                    r.get("exit_reason"),
                    r.get("sell_signal_note"),
                    r.get("buy_signal_note"),
                    r.get("sell_signal_suggested"),
                    r.get("outcome_label"),
                ),
                source="investment_sim_outcomes",
                exit_reason_raw=str(r.get("exit_reason")) if r.get("exit_reason") else None,
            )

    dlog = _load_json(DATA / "investment_decision_log.json")
    entries = (dlog or {}).get("entries") if isinstance(dlog, dict) else None
    if isinstance(entries, dict):
        for key, ent in entries.items():
            cycles = (ent or {}).get("cycles") if isinstance(ent, dict) else None
            if not isinstance(cycles, list):
                continue
            tk = str(key).split("|")[0].upper()
            cat = _parse_iso_date(str(key).split("|")[1]) if "|" in str(key) else None
            for i, c in enumerate(cycles):
                if not isinstance(c, dict) or not c.get("exit"):
                    continue
                entry = c.get("entry") or {}
                exit_ = c.get("exit") or {}
                rk = f"{key}#cycle{i + 1}"
                existing = by_key.get(rk)
                eval_t = _eval_text(
                    exit_.get("exit_reason"),
                    exit_.get("reason"),
                    (existing.evaluation_text if existing else None),
                )
                by_key[rk] = ClosedPos(
                    row_key=rk,
                    ticker=tk,
                    catalyst_date=cat,
                    entry_ts=str(entry.get("ts")) if entry.get("ts") else None,
                    exit_ts=str(exit_.get("ts")) if exit_.get("ts") else None,
                    entry_day=_parse_iso_date(entry.get("ts")),
                    exit_day=_parse_iso_date(exit_.get("ts")),
                    entry_price=_finite(entry.get("buy_price_usd")),
                    exit_price=_finite(exit_.get("current_price_usd")),
                    pnl_pct=_finite(
                        exit_.get("pnl_pct_at_event")
                        or (existing.pnl_pct if existing else None)
                    ),
                    pnl_eur=_finite(
                        exit_.get("pnl_eur_at_event")
                        or (existing.pnl_eur if existing else None)
                    ),
                    capital_eur=_finite(entry.get("capital_eur")),
                    evaluation_text=eval_t,
                    source="investment_decision_log"
                    + ("+outcomes" if existing else ""),
                    exit_reason_raw=str(exit_.get("exit_reason"))
                    if exit_.get("exit_reason")
                    else (existing.exit_reason_raw if existing else None),
                )

    inp = _load_json(DATA / "invest_sim_inputs.json")
    inputs = (inp or {}).get("inputs", inp) if isinstance(inp, dict) else {}
    if isinstance(inputs, dict):
        for key, e in inputs.items():
            if not isinstance(e, dict) or not e.get("soldAt"):
                continue
            tk = str(key).split("|")[0].upper()
            cat = _parse_iso_date(str(key).split("|")[1]) if "|" in str(key) else None
            prefix = str(key).split("#")[0]
            matched = next(
                (p for k, p in by_key.items() if k.startswith(prefix + "#") or k == prefix),
                None,
            )
            if matched:
                matched.evaluation_text = _eval_text(
                    e.get("exitTriggeredBy"),
                    e.get("journalReason"),
                    matched.evaluation_text,
                )
                continue
            cap = _finite(e.get("closedCapital"))
            val = _finite(e.get("closedValue"))
            buy = _finite(e.get("buyPrice"))
            exit_px = None
            if buy and buy > 0 and cap and val and cap > 0:
                exit_px = buy * (val / cap)
            elif e.get("exitPrice") is not None:
                exit_px = _finite(e.get("exitPrice"))
            rk = f"{key}#inputs"
            by_key[rk] = ClosedPos(
                row_key=rk,
                ticker=tk,
                catalyst_date=cat,
                entry_ts=str(e.get("investedAt")) if e.get("investedAt") else None,
                exit_ts=str(e.get("soldAt")) if e.get("soldAt") else None,
                entry_day=_parse_iso_date(e.get("purchaseDate") or e.get("investedAt")),
                exit_day=_parse_iso_date(e.get("soldAt")),
                entry_price=buy if buy and buy > 0 else None,
                exit_price=exit_px,
                pnl_pct=(
                    (_finite(e.get("closedPnlEur")) / cap * 100)
                    if cap and cap > 0 and _finite(e.get("closedPnlEur")) is not None
                    else None
                ),
                pnl_eur=_finite(e.get("closedPnlEur")),
                capital_eur=cap,
                evaluation_text=_eval_text(
                    e.get("exitTriggeredBy"),
                    e.get("journalReason"),
                    "invest_sim_inputs_sold",
                ),
                source="invest_sim_inputs",
                exit_reason_raw=str(e.get("exitTriggeredBy"))
                if e.get("exitTriggeredBy")
                else None,
            )

    out = [p for p in by_key.values() if p.exit_day is not None or p.exit_ts is not None]
    out.sort(key=lambda p: (p.exit_day or date.min, p.ticker, p.row_key))
    return out


# ---------------------------------------------------------------------------
# Per-position metrics
# ---------------------------------------------------------------------------
@dataclass
class RowMetrics:
    row_key: str
    ticker: str
    source: str
    entry_date: str
    exit_date: str
    holding_days: int | None
    entry_price: float | None
    exit_price: float | None
    realized_return_pct: float | None
    pnl_eur: float | None
    mfe_pct: float | None
    mae_pct: float | None
    capture_ratio: float | None
    drift_5d_pct: float | None
    drift_10d_pct: float | None
    drift_20d_pct: float | None
    xbi_drift_5d_pct: float | None
    xbi_drift_10d_pct: float | None
    xbi_drift_20d_pct: float | None
    excess_drift_5d_pct: float | None
    excess_drift_10d_pct: float | None
    excess_drift_20d_pct: float | None
    exit_reason: str
    exit_reason_raw: str | None
    evaluation_text: str
    matched_pattern: str | None
    catalyst_date: str | None
    days_to_catalyst_at_exit: int | None
    days_to_catalyst_bucket: str | None
    catalyst_timing: str | None
    split_note: str
    post_exit_incomplete: str
    price_data_flag: str
    # Counterfactual (pre-catalyst only; null otherwise)
    cf_eligible: bool
    cf_tm3_return_pct: float | None
    cf_tm3_diff_pct: float | None
    cf_tm1_return_pct: float | None
    cf_tm1_diff_pct: float | None
    cf_tp1_return_pct: float | None
    cf_tp1_diff_pct: float | None
    cf_tp5_return_pct: float | None
    cf_tp5_diff_pct: float | None
    cf_incomplete: str


def _dtc_bucket(dtc: int | None, timing: str | None) -> str | None:
    if timing != "before" or dtc is None or dtc <= 0:
        return None
    if dtc > 20:
        return ">20d"
    if dtc >= 10:
        return "10–20d"
    return "<10d"


def compute_row(
    pos: ClosedPos,
    bars: list[Bar],
    xbi_bars: list[Bar],
) -> RowMetrics:
    entry_day = pos.entry_day
    exit_day = pos.exit_day or _parse_iso_date(pos.exit_ts)
    entry_px = pos.entry_price
    exit_px = pos.exit_price

    yahoo_entry = _close_on_or_before(bars, entry_day) if entry_day and bars else None
    yahoo_exit = _close_on_or_before(bars, exit_day) if exit_day and bars else None

    scale, split_note = detect_split_scale(
        pos.ticker,
        entry_day,
        entry_px,
        yahoo_entry[1] if yahoo_entry else None,
    )
    if scale != 1.0:
        if entry_px is not None:
            entry_px = entry_px * scale
        if exit_px is not None:
            exit_px = exit_px * scale

    price_flag = ""
    if entry_px is None and yahoo_entry:
        entry_px = yahoo_entry[1]
        price_flag = "entry_from_yahoo"
    if exit_px is None and yahoo_exit:
        exit_px = yahoo_exit[1]
        price_flag = (price_flag + "+exit_from_yahoo") if price_flag else "exit_from_yahoo"
    if not bars:
        price_flag = (price_flag + "+no_ohlcv") if price_flag else "no_ohlcv"

    realized = None
    if pos.pnl_pct is not None:
        realized = pos.pnl_pct
    elif entry_px and exit_px and entry_px > 0:
        realized = (exit_px / entry_px - 1.0) * 100.0

    holding = None
    if entry_day and exit_day:
        holding = (exit_day - entry_day).days

    mfe = mae = capture = None
    if entry_day and exit_day and entry_px and entry_px > 0 and bars:
        window = _bars_in_range(bars, entry_day, exit_day)
        if window:
            highs = [b.high if b.high is not None else b.close for b in window]
            lows = [b.low if b.low is not None else b.close for b in window]
            mfe = (max(highs) / entry_px - 1.0) * 100.0
            mae = (min(lows) / entry_px - 1.0) * 100.0
            if mfe is not None and mfe > 0 and realized is not None:
                capture = realized / mfe

    drifts: dict[int, float | None] = {h: None for h in DRIFT_HORIZONS}
    xbi_drifts: dict[int, float | None] = {h: None for h in DRIFT_HORIZONS}
    excess: dict[int, float | None] = {h: None for h in DRIFT_HORIZONS}
    incomplete: list[str] = []

    xbi_exit = _close_on_or_before(xbi_bars, exit_day) if exit_day and xbi_bars else None

    if exit_day and exit_px and exit_px > 0 and bars:
        for h in DRIFT_HORIZONS:
            hit = _nth_trading_close_after(bars, exit_day, h)
            if hit is None:
                incomplete.append(str(h))
            else:
                drifts[h] = (hit[1] / exit_px - 1.0) * 100.0
            if xbi_exit and xbi_bars:
                xhit = _nth_trading_close_after(xbi_bars, exit_day, h)
                if xhit is not None and xbi_exit[1] > 0:
                    xbi_drifts[h] = (xhit[1] / xbi_exit[1] - 1.0) * 100.0
            if drifts[h] is not None and xbi_drifts[h] is not None:
                excess[h] = drifts[h] - xbi_drifts[h]
    elif exit_day:
        incomplete = [str(h) for h in DRIFT_HORIZONS]

    reason, matched = parse_exit_reason(pos.evaluation_text)

    dtc = None
    timing = None
    if pos.catalyst_date and exit_day:
        dtc = (pos.catalyst_date - exit_day).days
        timing = "before" if dtc > 0 else "after" if dtc < 0 else "on_event"
    else:
        timing = "unknown"

    # Counterfactual: pre-catalyst exits with recoverable event date + entry px
    cf: dict[str, float | None] = {}
    cf_incomplete: list[str] = []
    cf_eligible = bool(
        timing == "before"
        and pos.catalyst_date
        and entry_px
        and entry_px > 0
        and bars
        and realized is not None
    )
    if cf_eligible and pos.catalyst_date is not None:
        for prefix, _label, offset in CF_TARGETS:
            hit = _cf_close(bars, pos.catalyst_date, offset)
            if hit is None:
                cf[f"{prefix}_return_pct"] = None
                cf[f"{prefix}_diff_pct"] = None
                cf_incomplete.append(_label)
            else:
                ret = (hit[1] / entry_px - 1.0) * 100.0
                cf[f"{prefix}_return_pct"] = ret
                cf[f"{prefix}_diff_pct"] = ret - realized
    else:
        for prefix, _, _ in CF_TARGETS:
            cf[f"{prefix}_return_pct"] = None
            cf[f"{prefix}_diff_pct"] = None

    def _r(v: float | None, nd: int = 4) -> float | None:
        return round(v, nd) if v is not None else None

    return RowMetrics(
        row_key=pos.row_key,
        ticker=pos.ticker,
        source=pos.source,
        entry_date=entry_day.isoformat() if entry_day else "",
        exit_date=exit_day.isoformat() if exit_day else "",
        holding_days=holding,
        entry_price=_r(entry_px, 6),
        exit_price=_r(exit_px, 6),
        realized_return_pct=_r(realized),
        pnl_eur=round(pos.pnl_eur, 2) if pos.pnl_eur is not None else None,
        mfe_pct=_r(mfe),
        mae_pct=_r(mae),
        capture_ratio=_r(capture),
        drift_5d_pct=_r(drifts[5]),
        drift_10d_pct=_r(drifts[10]),
        drift_20d_pct=_r(drifts[20]),
        xbi_drift_5d_pct=_r(xbi_drifts[5]),
        xbi_drift_10d_pct=_r(xbi_drifts[10]),
        xbi_drift_20d_pct=_r(xbi_drifts[20]),
        excess_drift_5d_pct=_r(excess[5]),
        excess_drift_10d_pct=_r(excess[10]),
        excess_drift_20d_pct=_r(excess[20]),
        exit_reason=reason,
        exit_reason_raw=pos.exit_reason_raw,
        evaluation_text=pos.evaluation_text[:500],
        matched_pattern=matched,
        catalyst_date=pos.catalyst_date.isoformat() if pos.catalyst_date else None,
        days_to_catalyst_at_exit=dtc,
        days_to_catalyst_bucket=_dtc_bucket(dtc, timing),
        catalyst_timing=timing,
        split_note=split_note,
        post_exit_incomplete=",".join(incomplete),
        price_data_flag=price_flag,
        cf_eligible=cf_eligible,
        cf_tm3_return_pct=_r(cf.get("cf_tm3_return_pct")),
        cf_tm3_diff_pct=_r(cf.get("cf_tm3_diff_pct")),
        cf_tm1_return_pct=_r(cf.get("cf_tm1_return_pct")),
        cf_tm1_diff_pct=_r(cf.get("cf_tm1_diff_pct")),
        cf_tp1_return_pct=_r(cf.get("cf_tp1_return_pct")),
        cf_tp1_diff_pct=_r(cf.get("cf_tp1_diff_pct")),
        cf_tp5_return_pct=_r(cf.get("cf_tp5_return_pct")),
        cf_tp5_diff_pct=_r(cf.get("cf_tp5_diff_pct")),
        cf_incomplete=",".join(cf_incomplete),
    )


# ---------------------------------------------------------------------------
# Aggregation + report
# ---------------------------------------------------------------------------
def _median(xs: list[float]) -> float | None:
    if not xs:
        return None
    return float(statistics.median(xs))


def _mean(xs: list[float]) -> float | None:
    if not xs:
        return None
    return float(statistics.fmean(xs))


def _pctile(xs: list[float], p: float) -> float | None:
    if not xs:
        return None
    xs = sorted(xs)
    if len(xs) == 1:
        return xs[0]
    k = (len(xs) - 1) * (p / 100.0)
    f = int(math.floor(k))
    c = int(math.ceil(k))
    if f == c:
        return xs[f]
    return xs[f] * (c - k) + xs[c] * (k - f)


def _agg_block(rows: list[RowMetrics]) -> dict[str, Any]:
    n = len(rows)
    d5 = [r.drift_5d_pct for r in rows if r.drift_5d_pct is not None]
    d10 = [r.drift_10d_pct for r in rows if r.drift_10d_pct is not None]
    d20 = [r.drift_20d_pct for r in rows if r.drift_20d_pct is not None]
    e5 = [r.excess_drift_5d_pct for r in rows if r.excess_drift_5d_pct is not None]
    e10 = [r.excess_drift_10d_pct for r in rows if r.excess_drift_10d_pct is not None]
    e20 = [r.excess_drift_20d_pct for r in rows if r.excess_drift_20d_pct is not None]
    x5 = [r.xbi_drift_5d_pct for r in rows if r.xbi_drift_5d_pct is not None]
    x10 = [r.xbi_drift_10d_pct for r in rows if r.xbi_drift_10d_pct is not None]
    x20 = [r.xbi_drift_20d_pct for r in rows if r.xbi_drift_20d_pct is not None]
    cap = [r.capture_ratio for r in rows if r.capture_ratio is not None]
    mae = [r.mae_pct for r in rows if r.mae_pct is not None]
    return {
        "n": n,
        "median_drift_5d": _median(d5),
        "mean_drift_5d": _mean(d5),
        "median_drift_10d": _median(d10),
        "mean_drift_10d": _mean(d10),
        "median_drift_20d": _median(d20),
        "mean_drift_20d": _mean(d20),
        "pct_positive_10d": (100.0 * sum(1 for x in d10 if x > 0) / len(d10)) if d10 else None,
        "median_excess_5d": _median(e5),
        "median_excess_10d": _median(e10),
        "median_excess_20d": _median(e20),
        "pct_positive_excess_5d": (100.0 * sum(1 for x in e5 if x > 0) / len(e5)) if e5 else None,
        "pct_positive_excess_10d": (100.0 * sum(1 for x in e10 if x > 0) / len(e10)) if e10 else None,
        "pct_positive_excess_20d": (100.0 * sum(1 for x in e20 if x > 0) / len(e20)) if e20 else None,
        "pct_positive_xbi_5d": (100.0 * sum(1 for x in x5 if x > 0) / len(x5)) if x5 else None,
        "pct_positive_xbi_10d": (100.0 * sum(1 for x in x10 if x > 0) / len(x10)) if x10 else None,
        "pct_positive_xbi_20d": (100.0 * sum(1 for x in x20 if x > 0) / len(x20)) if x20 else None,
        "median_capture": _median(cap),
        "median_mae": _median(mae),
        "n_incomplete_post_exit": sum(1 for r in rows if r.post_exit_incomplete),
    }


def _fmt(v: float | None, decimals: int = 2) -> str:
    if v is None:
        return "n/a"
    return f"{v:.{decimals}f}"


def _cf_agg(rows: list[RowMetrics], diff_attr: str) -> dict[str, Any]:
    diffs = [getattr(r, diff_attr) for r in rows if getattr(r, diff_attr) is not None]
    n = len(diffs)
    if not n:
        return {
            "n": 0,
            "median_diff": None,
            "pct_improved": None,
            "p5": None,
            "p95": None,
        }
    return {
        "n": n,
        "median_diff": _median(diffs),
        "pct_improved": 100.0 * sum(1 for d in diffs if d > 0) / n,
        "p5": _pctile(diffs, 5),
        "p95": _pctile(diffs, 95),
    }


def write_csv(rows: list[RowMetrics], path: Path) -> None:
    fieldnames = [f.name for f in fields(RowMetrics)]
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for r in rows:
            w.writerow({k: getattr(r, k) for k in fieldnames})


def write_markdown(
    rows: list[RowMetrics],
    path: Path,
    *,
    reason_counts: Counter[str],
) -> None:
    lines: list[str] = []
    lines.append("# Exit quality report")
    lines.append("")
    lines.append(f"Generated: {datetime.now(timezone.utc).isoformat()}")
    lines.append(f"Closed positions analyzed: **{len(rows)}**")
    lines.append("")
    lines.append("## Data sources")
    lines.append("")
    lines.append(
        "- `data/investment_sim_outcomes.json` + `data/investment_decision_log.json` "
        "(closed cycles with prices / `exit_reason`)"
    )
    lines.append(
        "- `data/invest_sim_inputs.json` (real-book `soldAt` rows; enrich / orphans)"
    )
    lines.append(
        "- Daily OHLCV: Yahoo `auto_adjust=True` (stock + **XBI** benchmark); "
        "holiday/zero-volume bars excluded"
    )
    lines.append("")

    # --- capital_removed clarification ---
    lines.append(
        "## Clarification: `capital_removed` → `CAPITAL_REALLOCATION` → `UNATTRIBUTED`"
    )
    lines.append("")
    lines.append(
        "**Verdict: (c) other — unclassified close / capital hit zero without a "
        "rule-based SELL trigger.** Not a user/manual UI action, and not the piggy-bank "
        "allocator."
    )
    lines.append("")
    lines.append("Evidence:")
    lines.append("")
    lines.append(
        "1. `prediction/sds_investment_decision.py` — `classify_exit_reason()` "
        "returns `UNATTRIBUTED` when `sell_decision()` is `None` (no stop-loss, "
        "no SDS&lt;40, no pre-CD T−3…T−1 trigger)."
    )
    lines.append(
        "2. `prediction/investment_decision_log.py` — EXIT detection fires when "
        "a log entry was `current_open` but the row is no longer in `pos_by_key` "
        "(*capital=0 / row gone*). The exit snapshot then calls "
        "`classify_exit_reason(...)`; if no rule held on the last open mark → "
        "`UNATTRIBUTED`."
    )
    lines.append(
        "3. UI label in `desktop-ui/src/components/ChannelImpactPanels.tsx` maps "
        "`capital_removed` → *«exit (CD/close)»* — generic close, not «manual»."
    )
    lines.append("")
    lines.append(
        "Mapping note (old → new): `capital_removed` → interim "
        "`CAPITAL_REALLOCATION` → **`UNATTRIBUTED`**. "
        "`MANUAL` is reserved for Phase-1 `MANUAL` / journal / portfolio-sell strings."
    )
    lines.append("")

    lines.append("## ExitReason regex mapping (Brief 1 + UNATTRIBUTED)")
    lines.append("")
    lines.append("First match wins. Unmatched → `UNPARSED`.")
    lines.append("")
    lines.append("| Code | Pattern |")
    lines.append("|---|---|")
    for code, pat in EXIT_REASON_REGEX:
        lines.append(f"| `{code}` | `{pat.pattern}` |")
    lines.append("| `UNPARSED` | *(no pattern matched)* |")
    lines.append("")
    lines.append("### Observed reason counts")
    lines.append("")
    for code in EXIT_REASONS:
        lines.append(f"- `{code}`: {reason_counts.get(code, 0)}")
    lines.append("")

    lines.append("## Known reverse-split adjustments")
    lines.append("")
    for tk, spec in KNOWN_REVERSE_SPLITS.items():
        lines.append(
            f"- **{tk}** 1:{spec['ratio']} (effective {spec['effective']}) — "
            "applied only when book entry vs Yahoo adj-close ratio ≈ 1/N"
        )
    n_split = sum(1 for r in rows if r.split_note)
    lines.append(f"- Rows with split scale applied this run: **{n_split}**")
    lines.append("")

    # XBI base rate (all rows with XBI drift)
    x5 = [r.xbi_drift_5d_pct for r in rows if r.xbi_drift_5d_pct is not None]
    x10 = [r.xbi_drift_10d_pct for r in rows if r.xbi_drift_10d_pct is not None]
    x20 = [r.xbi_drift_20d_pct for r in rows if r.xbi_drift_20d_pct is not None]
    lines.append("## XBI base rate (same post-exit windows)")
    lines.append("")
    lines.append(
        "Raw XBI % positive over the calendar windows matching each stock exit "
        "(not a single calendar cohort — one XBI path per exit date)."
    )
    lines.append("")
    lines.append(
        f"| Horizon | n | % XBI positive | median XBI Δ |"
    )
    lines.append("|---|---:|---:|---:|")
    for label, xs in (("+5d", x5), ("+10d", x10), ("+20d", x20)):
        pct = (100.0 * sum(1 for v in xs if v > 0) / len(xs)) if xs else None
        lines.append(
            f"| {label} | {len(xs)} | {_fmt(pct, 1)} | {_fmt(_median(xs))} |"
        )
    lines.append("")

    def emit_raw_table(title: str, groups: dict[str, list[RowMetrics]]) -> None:
        lines.append(f"## {title}")
        lines.append("")
        lines.append(
            "| Bucket | n | med Δ5d | med Δ10d | % +10d raw | med Δ20d | "
            "med capture | med MAE | warn |"
        )
        lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---|")
        for name in sorted(groups, key=lambda k: (-len(groups[k]), k)):
            a = _agg_block(groups[name])
            warn = "n<10" if a["n"] < MIN_BUCKET_N else ""
            lines.append(
                f"| {name} | {a['n']} | {_fmt(a['median_drift_5d'])} | "
                f"{_fmt(a['median_drift_10d'])} | {_fmt(a['pct_positive_10d'], 1)} | "
                f"{_fmt(a['median_drift_20d'])} | {_fmt(a['median_capture'], 3)} | "
                f"{_fmt(a['median_mae'])} | {warn} |"
            )
        lines.append("")

    def emit_excess_table(title: str, groups: dict[str, list[RowMetrics]]) -> None:
        lines.append(f"## {title}")
        lines.append("")
        lines.append(
            "Excess = stock post-exit drift − XBI drift over the same window."
        )
        lines.append("")
        lines.append(
            "| Bucket | n | med excess 5d | % +excess 5d | med excess 10d | "
            "% +excess 10d | med excess 20d | % +excess 20d | warn |"
        )
        lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---|")
        for name in sorted(groups, key=lambda k: (-len(groups[k]), k)):
            a = _agg_block(groups[name])
            warn = "n<10" if a["n"] < MIN_BUCKET_N else ""
            lines.append(
                f"| {name} | {a['n']} | {_fmt(a['median_excess_5d'])} | "
                f"{_fmt(a['pct_positive_excess_5d'], 1)} | "
                f"{_fmt(a['median_excess_10d'])} | "
                f"{_fmt(a['pct_positive_excess_10d'], 1)} | "
                f"{_fmt(a['median_excess_20d'])} | "
                f"{_fmt(a['pct_positive_excess_20d'], 1)} | {warn} |"
            )
        lines.append("")

    by_reason: dict[str, list[RowMetrics]] = defaultdict(list)
    by_timing: dict[str, list[RowMetrics]] = defaultdict(list)
    cross: dict[str, list[RowMetrics]] = defaultdict(list)
    for r in rows:
        by_reason[r.exit_reason].append(r)
        by_timing[r.catalyst_timing or "unknown"].append(r)
        cross[f"{r.exit_reason} × {r.catalyst_timing or 'unknown'}"].append(r)

    emit_raw_table("By exit reason (raw stock drift)", dict(by_reason))
    emit_excess_table("By exit reason (excess vs XBI)", dict(by_reason))
    emit_raw_table("By catalyst timing (raw)", dict(by_timing))
    emit_excess_table("By catalyst timing (excess vs XBI)", dict(by_timing))
    emit_raw_table("By exit reason × catalyst timing (raw)", dict(cross))
    emit_excess_table("By exit reason × catalyst timing (excess vs XBI)", dict(cross))

    # --- Counterfactual ---
    cf_rows = [r for r in rows if r.cf_eligible]
    lines.append("## Counterfactual")
    lines.append("")
    lines.append(
        "Universe: exits **before** catalyst date with recoverable `event_date` "
        f"and entry price. n eligible = **{len(cf_rows)}** / {len(rows)}."
    )
    lines.append("")
    lines.append(
        "For each target horizon, counterfactual return = "
        "`close(target) / entry − 1`. Diff = CF return − actual realized return. "
        "Positive diff ⇒ holding longer would have improved the outcome. "
        "p5 / p95 of the diff distribution show the downside/upside tails of "
        "holding through (or nearer) the binary event."
    )
    lines.append("")

    def emit_cf_table(title: str, groups: dict[str, list[RowMetrics]]) -> None:
        lines.append(f"### {title}")
        lines.append("")
        lines.append(
            "| Bucket | target | n | med Δ vs actual (pp) | % improved | "
            "p5 (tail) | p95 | warn |"
        )
        lines.append("|---|---|---:|---:|---:|---:|---:|---|")
        for name in sorted(groups, key=lambda k: (-len(groups[k]), k)):
            grp = groups[name]
            for prefix, label, _ in CF_TARGETS:
                a = _cf_agg(grp, f"{prefix}_diff_pct")
                warn = "n<10" if a["n"] < MIN_BUCKET_N else ""
                lines.append(
                    f"| {name} | {label} | {a['n']} | {_fmt(a['median_diff'])} | "
                    f"{_fmt(a['pct_improved'], 1)} | {_fmt(a['p5'])} | "
                    f"{_fmt(a['p95'])} | {warn} |"
                )
        lines.append("")

    emit_cf_table("All pre-catalyst eligible", {"all_pre_catalyst": cf_rows})

    by_dtc: dict[str, list[RowMetrics]] = defaultdict(list)
    for r in cf_rows:
        by_dtc[r.days_to_catalyst_bucket or "unknown"].append(r)
    emit_cf_table("Split by days_to_catalyst at actual exit", dict(by_dtc))

    by_cf_reason: dict[str, list[RowMetrics]] = defaultdict(list)
    for r in cf_rows:
        by_cf_reason[r.exit_reason].append(r)
    emit_cf_table("Split by exit reason (pre-catalyst only)", dict(by_cf_reason))

    # Sample-size warnings
    lines.append("## Sample-size warnings (n < 10)")
    lines.append("")
    warns: list[str] = []
    for name, grp in sorted(cross.items()):
        if len(grp) < MIN_BUCKET_N:
            warns.append(f"- cross `{name}`: n={len(grp)}")
    for name, grp in sorted(by_reason.items()):
        if len(grp) < MIN_BUCKET_N:
            warns.append(f"- reason `{name}`: n={len(grp)}")
    for name, grp in sorted(by_dtc.items()):
        if len(grp) < MIN_BUCKET_N:
            warns.append(f"- CF dtc-bucket `{name}`: n={len(grp)}")
    for name, grp in sorted(by_cf_reason.items()):
        if len(grp) < MIN_BUCKET_N:
            warns.append(f"- CF reason `{name}`: n={len(grp)}")
    # CF target cells with n<10
    cf_warn_groups: list[tuple[str, list[RowMetrics]]] = [
        ("all_pre_catalyst", cf_rows),
        *[(k, v) for k, v in sorted(by_dtc.items())],
        *[(f"reason:{k}", v) for k, v in sorted(by_cf_reason.items())],
    ]
    for name, grp in cf_warn_groups:
        for prefix, label, _ in CF_TARGETS:
            a = _cf_agg(grp, f"{prefix}_diff_pct")
            if a["n"] < MIN_BUCKET_N:
                warns.append(f"- CF `{name}` × {label}: n={a['n']}")
    # de-dupe
    seen_w: set[str] = set()
    uniq_warns = []
    for w in warns:
        if w not in seen_w:
            seen_w.add(w)
            uniq_warns.append(w)
    if not uniq_warns:
        lines.append("*None.*")
    else:
        lines.extend(uniq_warns)
    lines.append("")

    incomplete_n = sum(1 for r in rows if r.post_exit_incomplete)
    lines.append("## Post-exit price completeness")
    lines.append("")
    lines.append(
        f"Positions with incomplete post-exit drift (flagged, not dropped): "
        f"**{incomplete_n}** / {len(rows)}"
    )
    cf_inc = sum(1 for r in cf_rows if r.cf_incomplete)
    lines.append(
        f"CF rows with incomplete target price(s): **{cf_inc}** / {len(cf_rows)}"
    )
    lines.append("")

    lines.append("## UNPARSED evaluation texts (first 30 unique)")
    lines.append("")
    unparsed = [r for r in rows if r.exit_reason == "UNPARSED"]
    if not unparsed:
        lines.append("*None — every row matched a regex.*")
    else:
        seen_text: set[str] = set()
        shown = 0
        for r in unparsed:
            t = r.evaluation_text or "(empty)"
            if t in seen_text:
                continue
            seen_text.add(t)
            n_same = sum(1 for x in unparsed if x.evaluation_text == t)
            lines.append(f"1. `{r.ticker}` · n={n_same} · `{t}`")
            shown += 1
            if shown >= 30:
                break
    lines.append("")
    lines.append("---")
    lines.append("*Read-only research. Decision stack unchanged.*")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    closed = load_closed_positions()
    print(f"Closed positions loaded: {len(closed)}")

    tickers = sorted({p.ticker for p in closed})
    print(f"Unique tickers: {len(tickers)} + {BENCHMARK_TICKER} — fetching OHLCV…")
    bars_by_tk: dict[str, list[Bar]] = {}
    for i, tk in enumerate(tickers, 1):
        bars_by_tk[tk] = fetch_ohlcv(tk)
        if i % 20 == 0 or i == len(tickers):
            print(f"  OHLCV {i}/{len(tickers)}")
    xbi_bars = fetch_ohlcv(BENCHMARK_TICKER)
    print(f"  XBI bars: {len(xbi_bars)}")

    rows = [compute_row(p, bars_by_tk.get(p.ticker, []), xbi_bars) for p in closed]
    reason_counts: Counter[str] = Counter(r.exit_reason for r in rows)

    csv_path = OUT_DIR / "exit_quality_rows.csv"
    md_path = OUT_DIR / "exit_quality_summary.md"
    write_csv(rows, csv_path)
    write_markdown(rows, md_path, reason_counts=reason_counts)

    print("\n=== ExitReason counts ===")
    for code in EXIT_REASONS:
        print(f"  {code:22s} {reason_counts.get(code, 0)}")
    cf_n = sum(1 for r in rows if r.cf_eligible)
    print(f"\nCF eligible (pre-catalyst): {cf_n}")
    print(f"CSV: {csv_path}")
    print(f"MD:  {md_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
