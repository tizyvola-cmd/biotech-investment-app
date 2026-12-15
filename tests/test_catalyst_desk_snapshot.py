"""Phase 1 — catalyst_desk_snapshot store tests."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

import catalyst_desk_snapshot as cds

NY = ZoneInfo("America/New_York")


@pytest.fixture()
def tmp_store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(cds, "_CACHE_DIR", tmp_path / "catalyst_desk_snapshot")
    return tmp_path


def test_upsert_idempotent_same_day(tmp_store: Path):
    day = "2026-09-10"
    row = {
        "snapshot_date": day,
        "ticker": "ETON",
        "event_key": "ETON|2026-09-16|cd|drug",
        "close": 10.0,
        "rr10": 0.01,
    }
    a = cds.upsert_rows(day, [row])
    assert a["row_count"] == 1
    row2 = dict(row)
    row2["close"] = 11.0
    b = cds.upsert_rows(day, [row2])
    assert b["row_count"] == 1
    stored = b["rows"]["ETON|2026-09-16|cd|drug"]
    assert stored["close"] == 11.0
    # Only one day file
    files = list((tmp_store / "catalyst_desk_snapshot").glob("*.json"))
    assert len(files) == 1


def test_never_overwrites_other_dates(tmp_store: Path):
    cds.upsert_rows(
        "2026-09-10",
        [
            {
                "snapshot_date": "2026-09-10",
                "ticker": "AAA",
                "event_key": "AAA|2026-10-01|cd|",
                "close": 1.0,
            }
        ],
    )
    cds.upsert_rows(
        "2026-09-11",
        [
            {
                "snapshot_date": "2026-09-11",
                "ticker": "AAA",
                "event_key": "AAA|2026-10-01|cd|",
                "close": 2.0,
            }
        ],
    )
    d10 = cds.load_day("2026-09-10")
    d11 = cds.load_day("2026-09-11")
    assert d10["rows"]["AAA|2026-10-01|cd|"]["close"] == 1.0
    assert d11["rows"]["AAA|2026-10-01|cd|"]["close"] == 2.0


def test_non_trading_day_skip(monkeypatch: pytest.MonkeyPatch, tmp_store: Path):
    # Saturday
    sat = datetime(2026, 9, 12, 17, 0, tzinfo=NY)
    monkeypatch.setattr(cds, "ny_session_date", lambda ref=None: sat.date())
    out = cds.run_catalyst_desk_daily_snapshot(
        force=False, snapshot_date="2026-09-12"
    )
    assert out.get("skipped") is True
    assert out.get("row_count") == 0


def test_due_for_after_close_trading_day(tmp_store: Path):
    fri_pre = datetime(2026, 9, 11, 15, 0, tzinfo=NY)
    fri_post = datetime(2026, 9, 11, 16, 30, tzinfo=NY)
    assert cds.due_for_daily_desk_snapshot(fri_pre) is False
    assert cds.due_for_daily_desk_snapshot(fri_post) is True
    # After file written, not due
    cds.upsert_rows(
        "2026-09-11",
        [
            {
                "snapshot_date": "2026-09-11",
                "ticker": "X",
                "event_key": "X|2026-10-01|cd|",
            }
        ],
    )
    assert cds.due_for_daily_desk_snapshot(fri_post) is False
