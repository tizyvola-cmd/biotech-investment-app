"""Phase 1 B4 — RR illiquid flag."""
from __future__ import annotations

from datetime import date

import event_vol_index as evi


def test_rr_illiquid_identical_iv():
    assert (
        evi.rr_illiquid_flag(
            iv_call=0.5123,
            iv_put=0.5123,
            call_oi=500,
            put_oi=500,
            call_vol=100,
            put_vol=100,
        )
        is True
    )


def test_rr_illiquid_low_oi():
    assert (
        evi.rr_illiquid_flag(
            iv_call=0.4,
            iv_put=0.5,
            call_oi=10,
            put_oi=500,
            call_vol=100,
            put_vol=100,
        )
        is True
    )


def test_rr_liquid_ok():
    assert (
        evi.rr_illiquid_flag(
            iv_call=0.4,
            iv_put=0.5,
            call_oi=200,
            put_oi=200,
            call_vol=50,
            put_vol=50,
        )
        is False
    )


def test_compute_metrics_sets_rr_illiquid():
    calls = [
        {
            "strike": 11.0,
            "impliedVolatility": 0.55,
            "openInterest": 5,
            "volume": 1,
            "bid": 0.5,
            "ask": 0.6,
        }
    ]
    puts = [
        {
            "strike": 9.0,
            "impliedVolatility": 0.45,
            "openInterest": 5,
            "volume": 1,
            "bid": 0.4,
            "ask": 0.5,
        }
    ]
    # ATM legs also needed
    calls_atm = [
        {
            "strike": 10.0,
            "impliedVolatility": 0.5,
            "openInterest": 100,
            "volume": 20,
            "bid": 0.5,
            "ask": 0.6,
            "lastPrice": 0.55,
        },
        *calls,
    ]
    puts_atm = [
        {
            "strike": 10.0,
            "impliedVolatility": 0.5,
            "openInterest": 100,
            "volume": 20,
            "bid": 0.5,
            "ask": 0.6,
            "lastPrice": 0.55,
        },
        *puts,
    ]
    out = evi.compute_event_vol_metrics(
        spot=10.0,
        asof=date(2026, 9, 10),
        event_iso="2026-10-01",
        expiry_ev="2026-10-03",
        expiry_bg="2026-11-21",
        calls_ev=calls_atm,
        puts_ev=puts_atm,
        calls_bg=calls_atm,
        puts_bg=puts_atm,
    )
    assert out.get("rr10") is not None
    assert out.get("rr_illiquid") is True
    assert out.get("iv_call_10") is not None
