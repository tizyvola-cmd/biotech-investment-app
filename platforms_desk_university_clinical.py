"""CT.gov clinical corpus for UK/IT Platforms universities (lead sponsor).

Uses ``scripts/platform_institutes_uk_it.json`` — same roster as patent/paper screens.
Caches under ``data/platforms_university_clinical.json`` and per-institute files.
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from platforms_desk_clinical import (  # noqa: E402
    _http_get_json,
    _PAGE_SIZE,
    _rank_key,
)

ROOT = Path(__file__).resolve().parent
ROSTER_PATH = ROOT / "scripts" / "platform_institutes_uk_it.json"
CORPUS_PATH = ROOT / "data" / "platforms_university_clinical.json"
CACHE_DIR = ROOT / "data" / "cache" / "platforms_university_clinical"
_TTL_SEC = 14 * 24 * 3600


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")
    return s[:96] or "unknown"


def load_institutes() -> list[dict[str, Any]]:
    raw = json.loads(ROSTER_PATH.read_text(encoding="utf-8"))
    rows = raw.get("institutes") if isinstance(raw, dict) else None
    if not isinstance(rows, list):
        return []
    return [r for r in rows if isinstance(r, dict) and str(r.get("name") or "").strip()]


def _query_terms(institute: dict[str, Any]) -> list[str]:
    name = str(institute.get("name") or "").strip()
    terms: list[str] = []
    for candidate in [name, *(institute.get("google") or [])]:
        c = str(candidate or "").strip()
        if len(c) >= 4 and c not in terms:
            terms.append(c)
    # Prefer longer OpenAlex / needle phrases when they look like org names
    for n in institute.get("openalex") or []:
        c = str(n or "").strip()
        if len(c) >= 8 and c.lower() not in {t.lower() for t in terms}:
            terms.append(c)
    return terms[:5]


def _needles(institute: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for src in (
        [institute.get("name")],
        institute.get("google") or [],
        institute.get("openalex") or [],
        institute.get("needles") or [],
    ):
        for n in src:
            s = str(n or "").strip().lower()
            if len(s) >= 5 and s not in out:
                out.append(s)
    return out


_UNI_HINT = re.compile(
    r"\b(university|universit[aà]|college|institute|istituto|politecnico|"
    r"school of|nhs foundation|fondazione|ospedale universit)\b",
    re.I,
)


def _lead_ok(institute: dict[str, Any], study_row: dict[str, Any]) -> bool:
    lead = str(study_row.get("leadSponsor") or "").lower()
    if not lead:
        return False
    needles = _needles(institute)
    strong = [n for n in needles if len(n) >= 6]
    pool = strong or needles
    uni_hint = bool(_UNI_HINT.search(lead))
    for n in pool:
        if n not in lead:
            continue
        # Short city/token needles need an academic org cue in the lead name.
        if len(n) < 10 and not uni_hint:
            continue
        return True
    return False


def _cache_path(name: str) -> Path:
    return CACHE_DIR / f"{_slug(name)}.json"


def _load_uni_cache(name: str) -> dict[str, Any] | None:
    path = _cache_path(name)
    if not path.is_file():
        return None
    try:
        if time.time() - path.stat().st_mtime > _TTL_SEC:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, json.JSONDecodeError):
        return None


def _save_uni_cache(name: str, payload: dict[str, Any]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    _cache_path(name).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def fetch_university_clinical(
    institute: dict[str, Any],
    *,
    force: bool = False,
    limit: int = 12,
) -> dict[str, Any]:
    """CT.gov studies where this institute is lead sponsor."""
    name = str(institute.get("name") or "").strip()
    if len(name) < 3:
        return {"ok": False, "university": name, "studies": [], "error": "missing_name"}

    if not force:
        cached = _load_uni_cache(name)
        if cached:
            out = dict(cached)
            out["cached"] = True
            out["ok"] = True
            return out

    seen: dict[str, dict[str, Any]] = {}
    for term in _query_terms(institute):
        # Lead sponsor first — user asked for university-as-sponsor trials.
        for query_key in ("query.lead", "query.spons"):
            data = _http_get_json(
                {
                    query_key: term,
                    "pageSize": str(_PAGE_SIZE),
                    "countTotal": "false",
                }
            )
            if not data:
                continue
            for study in data.get("studies") or []:
                if not isinstance(study, dict):
                    continue
                row = _normalize_study_university(study, institute)
                if not row:
                    continue
                nct = row["nctId"]
                if nct not in seen:
                    seen[nct] = row
            time.sleep(0.12)
        if len(seen) >= limit:
            break

    studies = sorted(seen.values(), key=_rank_key)[:limit]
    payload = {
        "ok": True,
        "university": name,
        "country": str(institute.get("country") or "").lower(),
        "city": str(institute.get("city") or ""),
        "fetchedAt": _now_iso(),
        "count": len(studies),
        "studies": studies,
        "cached": False,
        "error": None,
    }
    _save_uni_cache(name, payload)
    return payload


def _normalize_study_university(study: dict[str, Any], institute: dict[str, Any]) -> dict[str, Any] | None:
    """Like company normalize but lead-sponsor gate uses institute needles."""
    from platforms_desk_clinical import (  # local import for fields
        _fmt_date,
        _phase_label,
        _primary_outcome_measures,
        _results_readout_lines,
        _study_length_label,
    )

    protocol = study.get("protocolSection")
    if not isinstance(protocol, dict):
        return None
    sponsor = (
        protocol.get("sponsorCollaboratorsModule")
        if isinstance(protocol.get("sponsorCollaboratorsModule"), dict)
        else {}
    )
    lead = sponsor.get("leadSponsor") if isinstance(sponsor.get("leadSponsor"), dict) else {}
    lead_name = str(lead.get("name") or "").strip()
    probe = {"leadSponsor": lead_name}
    if not _lead_ok(institute, probe):
        return None

    ident = protocol.get("identificationModule") if isinstance(protocol.get("identificationModule"), dict) else {}
    status_m = protocol.get("statusModule") if isinstance(protocol.get("statusModule"), dict) else {}
    design = protocol.get("designModule") if isinstance(protocol.get("designModule"), dict) else {}
    conditions_m = protocol.get("conditionsModule") if isinstance(protocol.get("conditionsModule"), dict) else {}
    arms = protocol.get("armsInterventionsModule") if isinstance(protocol.get("armsInterventionsModule"), dict) else {}

    nct = str(ident.get("nctId") or "").strip().upper()
    title = str(ident.get("briefTitle") or "").strip()
    if not nct or not title:
        return None

    phases = design.get("phases") or []
    conditions = [
        str(c).strip() for c in (conditions_m.get("conditions") or []) if str(c).strip()
    ][:6]
    interventions = [
        str(x.get("name") or "").strip()
        for x in (arms.get("interventions") or [])
        if isinstance(x, dict) and str(x.get("name") or "").strip()
    ][:6]
    has_results = bool(study["hasResults"]) if "hasResults" in study else None
    primary_completion = _fmt_date(status_m.get("primaryCompletionDateStruct"))
    completion = _fmt_date(status_m.get("completionDateStruct"))
    start_date = _fmt_date(status_m.get("startDateStruct"))
    enrollment_info = design.get("enrollmentInfo") if isinstance(design.get("enrollmentInfo"), dict) else {}
    try:
        enrollment_n = int(enrollment_info.get("count")) if enrollment_info.get("count") is not None else None
    except (TypeError, ValueError):
        enrollment_n = None
    enrollment_type = str(enrollment_info.get("type") or "").strip() or None
    readout_lines = _results_readout_lines(study)
    primary_outcomes = _primary_outcome_measures(protocol)
    name = str(institute.get("name") or "")

    return {
        "nctId": nct,
        "briefTitle": title,
        "phase": _phase_label(phases),
        "status": str(status_m.get("overallStatus") or "").strip(),
        "conditions": conditions,
        "indication": " · ".join(conditions[:3]) if conditions else "",
        "interventions": interventions,
        "leadSponsor": lead_name,
        "primaryCompletion": primary_completion,
        "completion": completion,
        "startDate": start_date,
        "enrollmentCount": enrollment_n,
        "enrollmentType": enrollment_type,
        "studyLength": _study_length_label(start_date, primary_completion or completion),
        "hasResults": has_results,
        "primaryOutcomes": primary_outcomes,
        "readoutLines": readout_lines,
        "dataSummary": (
            (" · ".join(readout_lines[:2]) if readout_lines else "")
            or (
                "Results posted on CT.gov"
                if has_results
                else ("No results table yet" if has_results is False else "")
            )
        ),
        "href": f"https://clinicaltrials.gov/study/{nct}",
        "universityName": name,
        "universityCountry": str(institute.get("country") or "").lower(),
        "universityCity": str(institute.get("city") or ""),
    }


_ACTIVE_STATUSES = frozenset(
    {
        "recruiting",
        "not_yet_recruiting",
        "enrolling_by_invitation",
        "active_not_recruiting",
        "available",
        "temporarily_not_available",
    }
)


def _parse_study_ts(value: Any) -> float | None:
    s = str(value or "").strip()
    if not s:
        return None
    m = re.match(r"^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?", s)
    if not m:
        return None
    year = int(m.group(1))
    month = int(m.group(2) or "1")
    day = int(m.group(3) or "1")
    try:
        return datetime(year, month, day, tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def keep_study_window(study: dict[str, Any], *, now: float | None = None) -> bool:
    """Active studies always; finished only if completion ≤ 2 years ago."""
    now_ts = now if now is not None else datetime.now(timezone.utc).timestamp()
    status = str(study.get("status") or "").strip().lower().replace(" ", "_")
    if status in _ACTIVE_STATUSES:
        return True
    if status and not re.search(r"complet|terminat|withdraw|suspend|archiv", status):
        return True
    end = _parse_study_ts(study.get("primaryCompletion")) or _parse_study_ts(study.get("completion"))
    if end is None:
        return False
    return end >= now_ts - (2 * 365.25 * 24 * 3600)


def load_corpus() -> dict[str, Any]:
    if not CORPUS_PATH.is_file():
        return {
            "ok": True,
            "updatedAt": None,
            "universities": 0,
            "studies": [],
            "byUniversity": [],
        }
    try:
        data = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return {"ok": False, "studies": [], "error": "bad_corpus"}
        raw = [s for s in (data.get("studies") or []) if isinstance(s, dict)]
        kept = [s for s in raw if keep_study_window(s)]
        data = dict(data)
        data["studies"] = kept
        data["studyCount"] = len(kept)
        data["studyCountRaw"] = len(raw)
        return data
    except (OSError, json.JSONDecodeError) as exc:
        return {"ok": False, "studies": [], "error": str(exc)}


def save_corpus(payload: dict[str, Any]) -> None:
    CORPUS_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = CORPUS_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(CORPUS_PATH)


def build_corpus(
    *,
    force: bool = False,
    limit_unis: int | None = None,
    per_uni: int = 12,
) -> dict[str, Any]:
    institutes = load_institutes()
    if limit_unis is not None:
        institutes = institutes[: max(0, limit_unis)]

    by_uni: list[dict[str, Any]] = []
    all_studies: list[dict[str, Any]] = []
    seen_nct: set[str] = set()

    for inst in institutes:
        pack = fetch_university_clinical(inst, force=force, limit=per_uni)
        studies = pack.get("studies") if isinstance(pack.get("studies"), list) else []
        by_uni.append(
            {
                "name": inst.get("name"),
                "country": str(inst.get("country") or "").lower(),
                "city": inst.get("city"),
                "count": len(studies),
                "error": pack.get("error"),
            }
        )
        for study in studies:
            nct = str(study.get("nctId") or "")
            if not nct or nct in seen_nct:
                continue
            seen_nct.add(nct)
            all_studies.append(study)

    all_studies.sort(key=_rank_key)
    payload = {
        "ok": True,
        "updatedAt": _now_iso(),
        "universities": len(institutes),
        "studyCount": len(all_studies),
        "studies": all_studies,
        "byUniversity": by_uni,
    }
    save_corpus(payload)
    return payload
