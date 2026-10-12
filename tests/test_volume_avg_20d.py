"""Phase 1 B3 — vol_avg_20d / pct_of_20d (Soft BUY still uses pct_of_prev)."""
from __future__ import annotations

import market_volume_history as mvh


def test_vs_prev_includes_20d_avg():
    # 22 sessions: 20 prior + today + prev
    sessions = [(f"2026-08-{i:02d}", 100_000.0 + i * 1000) for i in range(1, 23)]
    # force last two usable
    sessions[-2] = ("2026-09-09", 200_000.0)
    sessions[-1] = ("2026-09-10", 400_000.0)
    close = {d: 10.0 for d, _ in sessions}
    close["2026-09-10"] = 11.0
    close["2026-09-09"] = 10.0
    row = mvh._vs_prev_row_from_sessions(sessions, close)
    assert row is not None
    assert row["pct_of_prev"] == 200.0
    assert row["vol_avg_20d"] is not None
    assert row["pct_of_20d"] is not None
    # Soft BUY gate input unchanged
    assert row["pct_of_prev"] == 200.0
    assert mvh._vs_prev_row_complete(row) is True


def test_vs_prev_incomplete_without_20d():
    row = {
        "pct_of_prev": 100.0,
        "last_close": 10.0,
        "prev_close": 9.0,
        # missing vol_avg_20d / pct_of_20d
    }
    assert mvh._vs_prev_row_complete(row) is False
