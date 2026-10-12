"""si_print_date must read short-interest pack key si_asof."""
from __future__ import annotations

import catalyst_desk_snapshot as cds


def test_assemble_row_si_print_date_from_si_asof():
    event = {
        "ticker": "ETON",
        "event_date": "2026-10-20",
        "event_type": "cd",
        "event_name": "drug",
        "days_until": 8,
    }
    morning = {"trends": {}, "accumulation": {}, "fda_brief": {}}
    hourly = {
        "vol": {},
        "event_vol": {},
        "pre_mkt": {},
        "short_interest": {
            "ETON": {
                "si_shares": 1_000_000,
                "si_delta_pct": 5.0,
                "days_to_cover": 2.1,
                "si_asof": "2026-10-09",
            }
        },
        "vs_xbi": {},
    }
    row = cds._assemble_row(
        snapshot_date="2026-10-10",
        event=event,
        morning=morning,
        hourly=hourly,
    )
    assert row["si_print_date"] == "2026-10-09"
