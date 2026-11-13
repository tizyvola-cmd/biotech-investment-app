"""
Timezone-aware refresh windows for the web host scheduler (``Europe/Rome`` default).

* **Hourly financial** — Lun–Ven, slot ogni ora da ``15:30`` a ``21:30`` (fine ``22:00``).
* **Morning research** — Lun–Ven, una volta al giorno a ``07:00`` (CD + IPO).
* **SDS cohort refresh** — Lun–Ven, una volta al giorno a ``09:00`` (ricalcolo completo coorte Supernova).
* **EIS / clinical feed** — Lun–Ven, una volta al giorno a ``10:00`` (arricchimento feed + rebuild calibrazione EIS).
* **Model Lab accuracy** — Lun–Ven, una volta al giorno a ``16:30`` (RA Calibration + SDS Accuracy + EIS Magnitude snapshots).
* **Saturday WeeklyFull** — Sabato, una volta al giorno nella finestra ``at``–``window_end`` (default 07:00–14:00).
* **Guidance Calendar** — Lunedì ``at`` (default 10:30) + catch-up mid-week se saltato.
* **8-K dossier** — Mercoledì ``at`` (default 07:15) + catch-up late-week se saltato.
* **VC Traction daily** — Lun–Ven ≥ ``10:00`` Gemini Search deals settimana corrente (+ catch-up stesso giorno).
* **VC Traction full** — Lunedì ``at`` (default 08:45) + catch-up mid-week se saltato.
* **Traction Path chart** — primo lunedì del mese ``at`` (default 07:35) + catch-up dopo se saltato
  (papers / patents / clinical M / deals / start-ups).
* **Google Trends** — giorni NYSE aperti 10:00/16:00/21:00 Rome; weekend/festivi 11:30/17:00.
"""
from __future__ import annotations

import datetime as dt
import re
from zoneinfo import ZoneInfo

_TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})$")


def parse_hhmm(value: str, *, default: dt.time) -> dt.time:
    raw = (value or "").strip()
    m = _TIME_RE.match(raw)
    if not m:
        return default
    hour, minute = int(m.group(1)), int(m.group(2))
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return default
    return dt.time(hour, minute)


def rome_now(*, tz_name: str = "Europe/Rome") -> dt.datetime:
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Europe/Rome")
    return dt.datetime.now(tz)


def is_weekday(d: dt.date) -> bool:
    return d.weekday() < 5


def current_hourly_financial_slot(
    now: dt.datetime,
    *,
    start: dt.time,
    end: dt.time,
) -> int | None:
    """
    Slot index for hourly financial refresh (0 = first run at ``start``).

    Returns ``None`` outside ``[start, end)`` or on invalid slot.
    Example: start 15:30, end 22:00 → slots 0..6 at 15:30 … 21:30.
    """
    t = now.time()
    if t < start or t >= end:
        return None
    start_m = start.hour * 60 + start.minute
    end_m = end.hour * 60 + end.minute
    now_m = t.hour * 60 + t.minute
    delta = now_m - start_m
    if delta < 0:
        return None
    slot = delta // 60
    slot_start_m = start_m + slot * 60
    if slot_start_m >= end_m:
        return None
    return int(slot)


def should_run_hourly_financial(
    now: dt.datetime,
    *,
    start: dt.time,
    end: dt.time,
    last_slot: int | None,
    last_date: dt.date | None,
    grace_minutes: int = 12,
) -> bool:
    """True once per slot per calendar day (within ``grace_minutes`` after slot start)."""
    if not is_weekday(now.date()):
        return False
    slot = current_hourly_financial_slot(now, start=start, end=end)
    if slot is None:
        return False
    if last_date == now.date() and last_slot == slot:
        return False
    start_m = start.hour * 60 + start.minute
    slot_start_m = start_m + slot * 60
    now_m = now.hour * 60 + now.minute
    if now_m < slot_start_m or now_m > slot_start_m + grace_minutes:
        return False
    return True


def should_run_morning_refresh(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    grace_minutes: int = 10,
) -> bool:
    """True once per weekday when clock is within ``grace_minutes`` after ``at``."""
    return should_run_daily_at(
        now, at=at, last_date=last_date, grace_minutes=grace_minutes
    )


def should_run_daily_at(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    grace_minutes: int = 10,
) -> bool:
    """True once per weekday when clock is within ``grace_minutes`` after ``at``."""
    if not is_weekday(now.date()):
        return False
    if last_date == now.date():
        return False
    target_m = at.hour * 60 + at.minute
    now_m = now.hour * 60 + now.minute
    return target_m <= now_m <= target_m + grace_minutes


def should_run_sds_refresh(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    grace_minutes: int = 10,
) -> bool:
    """True once per weekday for scheduled full SDS cohort refresh."""
    return should_run_daily_at(
        now, at=at, last_date=last_date, grace_minutes=grace_minutes
    )


def should_run_eis_refresh(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    grace_minutes: int = 10,
) -> bool:
    """True once per weekday for scheduled EIS / clinical feed refresh."""
    return should_run_daily_at(
        now, at=at, last_date=last_date, grace_minutes=grace_minutes
    )


def should_run_model_lab_refresh(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    grace_minutes: int = 10,
) -> bool:
    """True once per weekday for scheduled RA Calibration + SDS Accuracy refresh."""
    return should_run_daily_at(
        now, at=at, last_date=last_date, grace_minutes=grace_minutes
    )


def is_saturday(d: dt.date) -> bool:
    return d.weekday() == 5


def should_run_saturday_weekly_full(
    now: dt.datetime,
    *,
    at: dt.time,
    last_date: dt.date | None,
    window_end: dt.time | None = None,
) -> bool:
    """
    True once per Saturday when clock is in ``[at, window_end)``.

    Default window 07:00–14:00 (allineato all'autostart desktop sabato mattina).
    Se il servizio riparte in ritardo, il run parte al primo poll nella finestra.
    """
    if not is_saturday(now.date()):
        return False
    if last_date == now.date():
        return False
    end = window_end or dt.time(14, 0)
    target_m = at.hour * 60 + at.minute
    end_m = end.hour * 60 + end.minute
    now_m = now.hour * 60 + now.minute
    return target_m <= now_m < end_m


def iso_week_key(d: dt.date) -> str:
    """ISO week id, e.g. ``2026-W46``."""
    iso = d.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def _minutes(t: dt.time) -> int:
    return t.hour * 60 + t.minute


def should_run_guidance_calendar_weekly(
    now: dt.datetime,
    *,
    last_week: str | None,
    at: dt.time,
) -> bool:
    """Monday ≥ ``at`` once per ISO week; Tue–Sun catch-up if Monday was missed."""
    week = iso_week_key(now.date())
    if last_week == week:
        return False
    now_m = _minutes(now.time())
    at_m = _minutes(at)
    if now.weekday() == 0:
        return now_m >= at_m
    # Catch-up later in the week (any time after Monday's scheduled hour).
    return now.weekday() > 0


def should_run_8k_dossier_weekly(
    now: dt.datetime,
    *,
    last_week: str | None,
    at: dt.time,
) -> bool:
    """Wednesday ≥ ``at`` once per ISO week; Thu–Sun catch-up if Wednesday was missed."""
    week = iso_week_key(now.date())
    if last_week == week:
        return False
    if now.weekday() < 2:
        return False
    now_m = _minutes(now.time())
    at_m = _minutes(at)
    if now.weekday() == 2:
        return now_m >= at_m
    return True


def should_run_vc_traction_weekly(
    now: dt.datetime,
    *,
    last_week: str | None,
    at: dt.time,
) -> bool:
    """Monday ≥ ``at`` once per ISO week; Tue–Sun catch-up if Monday was missed."""
    return should_run_guidance_calendar_weekly(now, last_week=last_week, at=at)


def should_run_vc_traction_daily(
    now: dt.datetime,
    *,
    last_date: dt.date | None,
    at: dt.time,
) -> bool:
    """
    Weekday once after ``at`` (default 10:00 Rome): Gemini current-week deals.
    Catch-up any time later the same day if the 10:00 slot was missed.
    """
    if not is_weekday(now.date()):
        return False
    if last_date == now.date():
        return False
    return _minutes(now.time()) >= _minutes(at)


def calendar_month_key(d: dt.date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def first_monday_of_month(d: dt.date) -> dt.date:
    """Calendar date of the first Monday on or after the 1st of ``d``'s month."""
    first = d.replace(day=1)
    offset = (0 - first.weekday()) % 7
    return first + dt.timedelta(days=offset)


def should_run_first_monday_monthly(
    now: dt.datetime,
    *,
    last_month: str | None,
    at: dt.time,
) -> bool:
    """Once per calendar month on/after the first Monday ≥ ``at``; later days catch up."""
    mk = calendar_month_key(now.date())
    if last_month == mk:
        return False
    first_mon = first_monday_of_month(now.date())
    if now.date() < first_mon:
        return False
    now_m = _minutes(now.time())
    at_m = _minutes(at)
    if now.date() == first_mon:
        return now_m >= at_m
    return True


def should_run_traction_path_monthly(
    now: dt.datetime,
    *,
    last_month: str | None,
    at: dt.time,
) -> bool:
    """First Monday ≥ ``at`` once per month — Traction Path chart census refresh."""
    return should_run_first_monday_monthly(now, last_month=last_month, at=at)


def _is_likely_nyse_open_day(d: dt.date) -> bool:
    """Weekday proxy for NYSE open (holiday calendar not required for slot gating)."""
    return is_weekday(d)


def trends_refresh_slot_id(now: dt.datetime) -> str | None:
    """
    Return the active Trends slot id for ``now``, or None outside windows.

    Open days: 10:00 / 16:00 / 21:00 Rome.
    Weekend / holidays: 11:30 / 17:00 Rome.
    Slot stays active for 45 minutes after the nominal time.
    """
    day = now.date()
    now_m = _minutes(now.time())
    grace = 45
    if _is_likely_nyse_open_day(day):
        candidates = (
            ("open-10", 10 * 60),
            ("open-16", 16 * 60),
            ("open-21", 21 * 60),
        )
    else:
        candidates = (
            ("closed-1130", 11 * 60 + 30),
            ("closed-1700", 17 * 60),
        )
    for slot_id, start_m in candidates:
        if start_m <= now_m <= start_m + grace:
            return f"{day.isoformat()}:{slot_id}"
    return None


def should_run_trends_refresh(
    now: dt.datetime,
    *,
    last_slot: str | None,
) -> bool:
    """True once per Trends slot while inside the slot window."""
    slot = trends_refresh_slot_id(now)
    if not slot:
        return False
    return last_slot != slot


__all__ = [
    "current_hourly_financial_slot",
    "is_weekday",
    "parse_hhmm",
    "rome_now",
    "should_run_hourly_financial",
    "should_run_daily_at",
    "should_run_morning_refresh",
    "should_run_sds_refresh",
    "should_run_eis_refresh",
    "should_run_model_lab_refresh",
    "is_saturday",
    "should_run_saturday_weekly_full",
    "iso_week_key",
    "should_run_guidance_calendar_weekly",
    "should_run_8k_dossier_weekly",
    "should_run_vc_traction_weekly",
    "should_run_vc_traction_daily",
    "calendar_month_key",
    "first_monday_of_month",
    "should_run_first_monday_monthly",
    "should_run_traction_path_monthly",
    "trends_refresh_slot_id",
    "should_run_trends_refresh",
]
