"""Phase 1 B2 — G-Trends low-signal rule."""
from __future__ import annotations

import search_interest as si


def test_low_signal_nulls_delta():
    assert si.is_low_signal_interest(5, 3) is True
    assert si._interest_delta_pct(5, 3) is None
    assert si.is_low_signal_interest(40, 5) is False
    assert si._interest_delta_pct(40, 20) == 100.0


def test_row_from_series_flags_low_signal():
    row = si.row_from_series("ZZZ", [2.0, 3.0, 4.0, 5.0, 6.0, 4.0])
    # last=4, prev from series — may or may not be low depending on values
    assert "low_signal" in row
    low = si.row_from_series("LOW", [1.0] * 25 + [2.0, 3.0])
    assert low["low_signal"] is True
    assert low["interest_delta_pct"] is None


def test_threshold_constant():
    assert si.LOW_SIGNAL_THRESHOLD == 10
