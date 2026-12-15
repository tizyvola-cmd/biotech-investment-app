"""Curated IT/UK university spin-offs for the Platforms patent screen."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SEED_PATH = Path(__file__).resolve().parent / "platform_spinoffs.json"


@lru_cache(maxsize=1)
def load_spinoffs(*, include_inactive: bool = False) -> list[dict[str, Any]]:
    raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    rows = list(raw.get("spinoffs") or [])
    out: list[dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        if not include_inactive and row.get("active") is False:
            continue
        sid = str(row.get("id") or "").strip()
        if not sid:
            continue
        out.append(row)
    return out


def spinoff_by_id(spinoff_id: str) -> dict[str, Any] | None:
    want = (spinoff_id or "").casefold().strip()
    for row in load_spinoffs(include_inactive=True):
        if str(row.get("id") or "").casefold() == want:
            return row
    return None


def _norm_blob(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").casefold()).strip()


def match_spinoffs_in_text(*parts: str) -> list[dict[str, Any]]:
    """Return seed rows whose alias appears in applicant / owner text."""
    blob = _norm_blob(" ".join(str(p or "") for p in parts))
    if not blob:
        return []
    hits: list[dict[str, Any]] = []
    for row in load_spinoffs():
        aliases = [str(row.get("name") or "")] + list(row.get("aliases") or [])
        for alias in aliases:
            needle = _norm_blob(alias)
            if len(needle) < 4:
                continue
            if needle in blob:
                hits.append(row)
                break
    return hits


def match_spinoff_ids(*parts: str) -> list[str]:
    return [str(r["id"]) for r in match_spinoffs_in_text(*parts)]


def startup_entry_from_spinoff(row: dict[str, Any], *, founder: bool = False) -> dict[str, Any]:
    focus = row.get("focus") if isinstance(row.get("focus"), dict) else {}
    note_en = str((focus or {}).get("en") or "").strip()
    note_it = str((focus or {}).get("it") or note_en).strip()
    entry: dict[str, Any] = {
        "name": str(row.get("name") or row.get("id")),
        "founder": bool(founder),
        "role": {
            "en": "University-linked spin-off (patent applicant)",
            "it": "Spin-off universitaria (titolare sul brevetto)",
        },
        "note": {
            "en": note_en or "Matched from Platforms spin-off screen.",
            "it": note_it or "Collegata dallo screen spin-off Platforms.",
        },
    }
    href = str(row.get("href") or "").strip()
    if href:
        entry["href"] = href
    entry["spinoffId"] = str(row.get("id") or "")
    return entry
