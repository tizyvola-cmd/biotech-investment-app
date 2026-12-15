"""Old event-vol disk prints without rr_illiquid must backfill / not count as fresh."""
from __future__ import annotations

import event_vol_index as evi


def test_row_has_print_requires_rr_illiquid_key():
    old = {"ivr": 0.4, "rr10": 0.01, "em_straddle": 0.1}
    assert evi._row_has_print(old) is False
    old["rr_illiquid"] = False
    assert evi._row_has_print(old) is True


def test_ensure_rr_illiquid_backfills_false_when_rr10_known():
    row = evi._ensure_rr_illiquid({"rr10": 0.02, "ivr": 0.5})
    assert row["rr_illiquid"] is False


def test_ensure_rr_illiquid_recomputes_from_legs():
    row = evi._ensure_rr_illiquid(
        {
            "rr10": 0.0,
            "iv_call_10": 0.5,
            "iv_put_10": 0.5,
            "rr_call_oi": 1,
            "rr_put_oi": 1,
            "rr_call_vol": 0,
            "rr_put_vol": 0,
        }
    )
    assert row["rr_illiquid"] is True
