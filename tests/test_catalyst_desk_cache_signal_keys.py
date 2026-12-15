"""Desk hourly signal keys must include snapshot wiring fields."""
from __future__ import annotations

import catalyst_desk_cache as cdc


def test_vol_keys_include_20d_avg():
    assert "vol_avg_20d" in cdc._VOL_KEYS
    assert "pct_of_20d" in cdc._VOL_KEYS


def test_event_vol_keys_include_rr_illiquid():
    assert "rr_illiquid" in cdc._EVENT_VOL_KEYS


def test_missing_vol_avg_triggers_row_lacks_required():
    row = {"last_close": 10.0, "prev_close": 9.5, "pct_of_prev": 110.0}
    assert cdc._row_lacks_required(row, cdc._VOL_KEYS) is True
    row["vol_avg_20d"] = 100_000
    row["pct_of_20d"] = 110.0
    assert cdc._row_lacks_required(row, cdc._VOL_KEYS) is False


def test_missing_rr_illiquid_triggers_row_lacks_required():
    row = {"ivr": 0.5, "em_straddle": 0.1, "em_event": 0.2, "rr10": 0.01, "skew_cboe": 0.02}
    assert cdc._row_lacks_required(row, cdc._EVENT_VOL_KEYS) is True
    row["rr_illiquid"] = False
    assert cdc._row_lacks_required(row, cdc._EVENT_VOL_KEYS) is False
