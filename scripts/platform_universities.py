"""UK/IT universities & research institutes for the Platforms patent/paper screen.

Canonical roster: ``platform_institutes_uk_it.json``.
Run 1 (keyword-first) matches assignee text against NEEDLES.
Run 2 (university deep search) queries each row's OPS applicant CQL.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parent
_ROSTER = _ROOT / "platform_institutes_uk_it.json"


# Traction path chart + institute screens: keep filings/papers from 2019.
PATENT_HISTORY_FLOOR_YEAR = 2019
PAPER_HISTORY_FLOOR_YEAR = 2019


def patent_min_ymd(*, years: int | None = None, days: int | None = None) -> str:
    """YYYYMMDD lower bound for patent publication date.

    Prefer ``days`` (biweekly lookback) when set; else rolling year window with floor 2019.
    """
    if days is not None and days > 0:
        return (date.today() - timedelta(days=days)).strftime("%Y%m%d")
    y = patent_min_year(years=years)
    return f"{y}0101"


def patent_min_year(*, years: int | None = None) -> int:
    """Earliest patent year to collect. Default reaches ``PATENT_HISTORY_FLOOR_YEAR``."""
    if years is None:
        years = max(5, date.today().year - PATENT_HISTORY_FLOOR_YEAR)
    return max(PATENT_HISTORY_FLOOR_YEAR, date.today().year - years)


def paper_year_from(*, years: int | None = None, days: int | None = None) -> int:
    """Earliest paper year. Default reaches ``PAPER_HISTORY_FLOOR_YEAR`` (OpenAlex census / screens)."""
    if days is not None and days > 0:
        return (date.today() - timedelta(days=days)).year
    if years is None:
        years = max(2, date.today().year - PAPER_HISTORY_FLOOR_YEAR)
    return max(PAPER_HISTORY_FLOOR_YEAR, date.today().year - years)


def paper_from_ymd(*, days: int = 14) -> str:
    """YYYY-MM-DD lower bound for OpenAlex ``from_publication_date`` (biweekly)."""
    return (date.today() - timedelta(days=max(1, days))).isoformat()


def _load_institutes() -> list[dict[str, Any]]:
    raw = json.loads(_ROSTER.read_text(encoding="utf-8"))
    rows = raw.get("institutes") if isinstance(raw, dict) else None
    if not isinstance(rows, list) or not rows:
        raise RuntimeError(f"empty institute roster: {_ROSTER}")
    return [r for r in rows if isinstance(r, dict) and r.get("name")]


def load_institute_rows() -> list[dict[str, Any]]:
    """Public copy of the extended UK/IT institute roster."""
    return list(_load_institutes())


def _ops_tuple(row: dict[str, Any]) -> tuple[str, str, str, str, list[str]]:
    needles = [str(n).lower() for n in (row.get("needles") or []) if str(n).strip()]
    return (
        str(row.get("country") or "").lower(),
        str(row.get("city") or ""),
        str(row.get("name") or ""),
        str(row.get("opsCql") or ""),
        needles,
    )


OPS_ASSIGNEES: list[tuple[str, str, str, str, list[str]]] = [
    _ops_tuple(r) for r in _load_institutes()
]

GOOGLE_ASSIGNEES: list[tuple[str, str, str, str]] = []
for _row in _load_institutes():
    country = str(_row.get("country") or "").lower()
    city = str(_row.get("city") or "")
    name = str(_row.get("name") or "")
    for g in _row.get("google") or [name]:
        GOOGLE_ASSIGNEES.append((country, city, name, str(g)))

# OpenAlex affiliation needles: (country, lowercase substring)
OPENALEX_NEEDLES: list[tuple[str, str]] = []
_seen_oa: set[tuple[str, str]] = set()
for _row in _load_institutes():
    country = str(_row.get("country") or "").lower()
    for n in _row.get("openalex") or _row.get("needles") or []:
        key = (country, str(n).lower().strip())
        if not key[1] or key in _seen_oa:
            continue
        _seen_oa.add(key)
        OPENALEX_NEEDLES.append(key)

# Curated UI desk names (modalityPlatformPatentScreen.ts) — kept for docs / diffs.
PLATFORM_DESK_CURATED_NAMES = {
    "Università degli Studi di Padova",
    "Università G. d’Annunzio Chieti–Pescara",
    "Università G. d'Annunzio Chieti–Pescara",
    "Università Magna Graecia di Catanzaro",
    "Università degli Studi dell’Aquila",
    "Università degli Studi dell'Aquila",
    "Università di Siena",
    "Università di Torino",
    "Imperial College London",
    "University of Oxford",
    "University of Liverpool",
    "University of Cambridge",
    "University of Edinburgh",
    "University College London",
    "Queen Mary University of London",
    "Sapienza Università di Roma",
}

# Full IT/UK screen set = every OPS assignee row.
PLATFORM_DESK_NAMES = {row[2] for row in OPS_ASSIGNEES} | PLATFORM_DESK_CURATED_NAMES
PLATFORM_SCREEN_NAMES = PLATFORM_DESK_NAMES


def list_institutes_summary() -> list[dict[str, str]]:
    return [
        {"country": c, "city": city, "name": name}
        for c, city, name, _cql, _n in OPS_ASSIGNEES
    ]


def match_university(assignee_blob: str) -> tuple[str, str, str] | None:
    """Return (country, city, desk_name) if assignee text matches a UK/IT university."""
    blob = (assignee_blob or "").lower()
    if not blob:
        return None
    for country, city, desk, _cql, needles in OPS_ASSIGNEES:
        if any(needle in blob for needle in needles):
            return country, city, desk
    return None


def ops_rows_for_desk_names(names: set[str]) -> list[tuple[str, str, str, str, list[str]]]:
    """OPS assignee rows whose desk name is in the given set."""
    wanted = {n.casefold() for n in names}
    return [row for row in OPS_ASSIGNEES if row[2].casefold() in wanted]


if __name__ == "__main__":
    rows = list_institutes_summary()
    uk = sum(1 for r in rows if r["country"] == "uk")
    it = sum(1 for r in rows if r["country"] == "it")
    print(f"institutes={len(rows)} uk={uk} it={it}")
    print(f"patent_min_ymd={patent_min_ymd()} paper_from_year={paper_year_from()}")
    for r in rows:
        print(f"{r['country'].upper():2}  {r['city']:<14} {r['name']}")
