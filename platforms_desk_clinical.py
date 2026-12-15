"""CT.gov clinical pack for Platforms Start-ups companies.

Searches ClinicalTrials.gov by sponsor/lead name and returns a compact
study list (phase, indication, primary completion, results / readout hints)
suitable for the Start-ups table + company card (Nasdaq-style data window).
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

_CTGOV_STUDIES = "https://clinicaltrials.gov/api/v2/studies"
_CACHE_DIR = Path(__file__).resolve().parent / "data" / "cache" / "platforms_company_clinical"
_TTL_SEC = 7 * 24 * 3600
_PAGE_SIZE = 20
_USER_AGENT = "SuperNova-Platforms/1.0"

_LEGAL = re.compile(
    r"\b(?:limited|ltd|llc|inc|incorporated|corp|corporation|plc|lp|llp|"
    r"holdings?|group|company|co|s\.?r\.?l\.?|s\.?p\.?a\.?|gmbh|ag|nv|sa|sas|"
    r"uk|italy|italia|usa|us)\b",
    re.I,
)
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")
    return s[:96] or "unknown"


def _cache_path(name: str) -> Path:
    return _CACHE_DIR / f"{_slug(name)}.json"


def _norm_company(value: str) -> str:
    text = (value or "").lower()
    text = text.replace("&", " and ")
    text = _LEGAL.sub(" ", text)
    text = _NON_ALNUM.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()


def _company_query_terms(company: str) -> list[str]:
    raw = (company or "").strip()
    if len(raw) < 3:
        return []
    terms: list[str] = []
    cleaned = raw
    for junk in (
        ", Inc.",
        " Inc.",
        " Inc",
        ", Corp.",
        " Corp.",
        " Corporation",
        " Ltd.",
        " Limited",
        " PLC",
        " plc",
        " S.R.L.",
        " Srl",
        " SRL",
        " GmbH",
        " AG",
        " S.A.",
        " Co.",
        " Company",
        " UK",
    ):
        if cleaned.lower().endswith(junk.lower()):
            cleaned = cleaned[: -len(junk)].strip(" ,")
    for candidate in (raw, cleaned):
        c = candidate.strip()
        if len(c) >= 3 and c not in terms:
            terms.append(c)
    token = re.split(r"[\s,]+", cleaned)[0] if cleaned else ""
    if (
        len(token) >= 5
        and token not in terms
        and token.lower()
        not in {
            "the",
            "bio",
            "therapeutics",
            "pharma",
            "pharmaceuticals",
            "sciences",
            "life",
        }
    ):
        terms.append(token)
    return terms[:4]


def _fmt_date(struct: Any) -> str | None:
    if not isinstance(struct, dict):
        return None
    d = str(struct.get("date") or "").strip()
    return d or None


def _parse_ym(value: str | None) -> tuple[int, int] | None:
    s = str(value or "").strip()
    m = re.match(r"^(\d{4})(?:-(\d{1,2}))?", s)
    if not m:
        return None
    year = int(m.group(1))
    month = int(m.group(2) or "1")
    if month < 1 or month > 12:
        month = 1
    return year, month


def _study_length_label(start: str | None, end: str | None) -> str | None:
    a = _parse_ym(start)
    b = _parse_ym(end)
    if not a or not b:
        return None
    months = (b[0] - a[0]) * 12 + (b[1] - a[1])
    if months < 0:
        return None
    if months < 12:
        return f"{months} mo"
    years = months // 12
    rem = months % 12
    if rem == 0:
        return f"{years} y"
    return f"{years} y {rem} mo"


def _phase_label(phases: Any) -> str:
    if isinstance(phases, list):
        parts = [str(p).replace("PHASE", "Phase ").replace("_", " ").strip() for p in phases if p]
        return ", ".join(parts)
    return str(phases or "").strip()


def _http_get_json(params: dict[str, str], *, timeout: float = 40.0) -> dict[str, Any] | None:
    try:
        url = f"{_CTGOV_STUDIES}?{urlencode(params)}"
        req = Request(url, headers={"User-Agent": _USER_AGENT})
        with urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, OSError):
        return None


_LEAD_INSTITUTION = re.compile(
    r"\b(?:hospital|hospitals|university|universita|università|nhs|authority|"
    r"college|foundation trust|health network|ambulance|school of medicine)\b",
    re.I,
)


def _sponsor_name_match(company: str, sponsor_name: str) -> bool:
    """True when CT.gov lead sponsor is the same org as the desk company.

    Uses normalized-name similarity (not collaborator substring). Shell
    names like "Oxford Biotech Ltd" / "Biogen X Pharmaceutical" fail
    against University of Oxford / Biogen.
    """
    from difflib import SequenceMatcher

    left = _norm_company(company)
    right = _norm_company(sponsor_name)
    if len(left) < 4 or len(right) < 4:
        return False
    # Desk newco vs hospital/university lead with the same place name → reject.
    if _LEAD_INSTITUTION.search(right) and not _LEAD_INSTITUTION.search(left):
        return False

    c_brand = next((t for t in left.split() if len(t) >= 5), "")
    l_brand = next((t for t in right.split() if len(t) >= 5), "")
    if not c_brand or c_brand != l_brand:
        return False

    # Same name, or desk brand expands into a longer lead ("Cartesian" →
    # "Cartesian Therapeutics"). Do NOT accept the reverse ("Biogen X" → "Biogen").
    if left == right or right.startswith(left + " ") or right == left:
        return True

    ratio = SequenceMatcher(None, left, right).ratio()
    if ratio >= 0.82:
        return True
    # Mid: same brand + similar length (blocks "Horizon AI Biotech" → "Horizon Health Network").
    if ratio >= 0.65:
        longer = max(len(left), len(right))
        if abs(len(left) - len(right)) <= longer * 0.45:
            return True
    # Short brand desk name ("Cartesian") expanding to "Cartesian Therapeutics".
    if left == c_brand and len(c_brand) >= 6 and right.startswith(c_brand):
        return True
    return False


def _company_token_ok(company: str, protocol: dict[str, Any]) -> bool:
    sponsor = protocol.get("sponsorCollaboratorsModule") or {}
    if not isinstance(sponsor, dict):
        return False
    lead = sponsor.get("leadSponsor") if isinstance(sponsor.get("leadSponsor"), dict) else {}
    return _sponsor_name_match(company, str(lead.get("name") or ""))


def _primary_outcome_measures(protocol: dict[str, Any]) -> list[str]:
    outcomes = protocol.get("outcomesModule") if isinstance(protocol.get("outcomesModule"), dict) else {}
    out: list[str] = []
    for om in outcomes.get("primaryOutcomes") or []:
        if not isinstance(om, dict):
            continue
        measure = str(om.get("measure") or "").strip()
        if measure:
            out.append(measure[:180])
    return out[:4]


def _results_readout_lines(study: dict[str, Any]) -> list[str]:
    """Short readout / data lines from CT.gov resultsSection when present."""
    rs = study.get("resultsSection")
    if not isinstance(rs, dict):
        return []
    lines: list[str] = []
    om = rs.get("outcomeMeasuresModule") or {}
    measures = om.get("outcomeMeasures") or om.get("outcomeMeasuresList") or []
    if isinstance(measures, list):
        for m in measures[:4]:
            if not isinstance(m, dict):
                continue
            title = str(m.get("title") or m.get("type") or "").strip()
            typ = str(m.get("type") or "").strip()
            if not title:
                continue
            prefix = "Primary" if "PRIMARY" in typ.upper() else ("Secondary" if "SECONDARY" in typ.upper() else "Outcome")
            # Prefer a reported group value if present
            value = ""
            for group in m.get("classes") or m.get("groups") or []:
                if not isinstance(group, dict):
                    continue
                for den in group.get("denoms") or []:
                    if isinstance(den, dict) and den.get("value") is not None:
                        value = str(den.get("value"))
                        break
                for cat in group.get("categories") or []:
                    if not isinstance(cat, dict):
                        continue
                    for msr in cat.get("measurements") or []:
                        if isinstance(msr, dict) and msr.get("value") is not None:
                            value = str(msr.get("value"))
                            break
                    if value:
                        break
                if value:
                    break
            if value:
                lines.append(f"{prefix}: {title[:120]} = {value[:80]}")
            else:
                lines.append(f"{prefix}: {title[:160]}")
    return lines[:5]


def _normalize_study(study: dict[str, Any], company: str) -> dict[str, Any] | None:
    protocol = study.get("protocolSection")
    if not isinstance(protocol, dict):
        return None
    if not _company_token_ok(company, protocol):
        return None

    ident = protocol.get("identificationModule") if isinstance(protocol.get("identificationModule"), dict) else {}
    status_m = protocol.get("statusModule") if isinstance(protocol.get("statusModule"), dict) else {}
    design = protocol.get("designModule") if isinstance(protocol.get("designModule"), dict) else {}
    conditions_m = protocol.get("conditionsModule") if isinstance(protocol.get("conditionsModule"), dict) else {}
    arms = protocol.get("armsInterventionsModule") if isinstance(protocol.get("armsInterventionsModule"), dict) else {}
    sponsor = (
        protocol.get("sponsorCollaboratorsModule")
        if isinstance(protocol.get("sponsorCollaboratorsModule"), dict)
        else {}
    )

    nct = str(ident.get("nctId") or "").strip().upper()
    title = str(ident.get("briefTitle") or "").strip()
    if not nct or not title:
        return None

    phases = design.get("phases") or []
    phase = _phase_label(phases)
    conditions = [
        str(c).strip()
        for c in (conditions_m.get("conditions") or [])
        if str(c).strip()
    ][:6]
    interventions = [
        str(x.get("name") or "").strip()
        for x in (arms.get("interventions") or [])
        if isinstance(x, dict) and str(x.get("name") or "").strip()
    ][:6]
    lead = sponsor.get("leadSponsor") if isinstance(sponsor.get("leadSponsor"), dict) else {}
    has_results = bool(study["hasResults"]) if "hasResults" in study else None
    primary_completion = _fmt_date(status_m.get("primaryCompletionDateStruct"))
    completion = _fmt_date(status_m.get("completionDateStruct"))
    start_date = _fmt_date(status_m.get("startDateStruct"))
    enrollment_info = design.get("enrollmentInfo") if isinstance(design.get("enrollmentInfo"), dict) else {}
    enrollment_count = enrollment_info.get("count")
    try:
        enrollment_n = int(enrollment_count) if enrollment_count is not None else None
    except (TypeError, ValueError):
        enrollment_n = None
    enrollment_type = str(enrollment_info.get("type") or "").strip()  # ACTUAL | ESTIMATED
    study_length = _study_length_label(start_date, primary_completion or completion)
    readout_lines = _results_readout_lines(study)
    primary_outcomes = _primary_outcome_measures(protocol)

    return {
        "nctId": nct,
        "briefTitle": title,
        "phase": phase,
        "status": str(status_m.get("overallStatus") or "").strip(),
        "conditions": conditions,
        "indication": " · ".join(conditions[:3]) if conditions else "",
        "interventions": interventions,
        "leadSponsor": str(lead.get("name") or "").strip(),
        "primaryCompletion": primary_completion,
        "completion": completion,
        "startDate": start_date,
        "enrollmentCount": enrollment_n,
        "enrollmentType": enrollment_type or None,
        "studyLength": study_length,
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
    }


def _rank_key(row: dict[str, Any]) -> tuple:
    # Prefer studies with results, then nearer/farther CD with a date, then phase depth
    has = 1 if row.get("hasResults") else 0
    cd = str(row.get("primaryCompletion") or row.get("completion") or "")
    phase = str(row.get("phase") or "")
    depth = 3 if "3" in phase else 2 if "2" in phase else 1 if "1" in phase else 0
    return (-has, -depth, cd == "", cd)


def _load_cache(name: str) -> dict[str, Any] | None:
    path = _cache_path(name)
    if not path.is_file():
        return None
    try:
        age = time.time() - path.stat().st_mtime
        if age > _TTL_SEC:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, json.JSONDecodeError):
        return None


def _save_cache(name: str, payload: dict[str, Any]) -> None:
    _CACHE_DIR.mkdir(parents=True, exist_ok=True)
    _cache_path(name).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def fetch_company_clinical(
    company_name: str,
    *,
    force: bool = False,
    limit: int = 8,
) -> dict[str, Any]:
    """Return CT.gov studies for a Platforms desk company name."""
    name = (company_name or "").strip()
    if len(name) < 3:
        return {"ok": False, "company": name, "studies": [], "error": "missing_name", "cached": False}

    if not force:
        cached = _load_cache(name)
        if cached:
            out = dict(cached)
            out["cached"] = True
            out["ok"] = True
            return out

    seen: dict[str, dict[str, Any]] = {}
    for term in _company_query_terms(name):
        for query_key in ("query.spons", "query.lead"):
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
                row = _normalize_study(study, name)
                if not row:
                    continue
                nct = row["nctId"]
                if nct not in seen:
                    seen[nct] = row
            time.sleep(0.15)
        if len(seen) >= limit:
            break

    studies = sorted(seen.values(), key=_rank_key)[:limit]
    primary = studies[0] if studies else None
    payload = {
        "ok": True,
        "company": name,
        "fetchedAt": _now_iso(),
        "count": len(studies),
        "studies": studies,
        "primary": primary,
        "cached": False,
        "error": None,
    }
    _save_cache(name, payload)
    return payload


def study_in_play(study: dict[str, Any]) -> bool:
    """Recruiting / active / not-yet-recruiting. Completed and stopped studies are not in play."""
    status = str(study.get("status") or "").lower().replace("_", " ")
    if re.search(r"\b(withdrawn|terminated|suspended|withheld)\b", status):
        return False
    if re.search(r"\bcompleted\b", status) and "not yet" not in status:
        return False
    if re.search(r"\b(recruiting|active|enrolling|not yet recruiting|available|ongoing)\b", status):
        return True
    phase = str(study.get("phase") or "").lower()
    return bool(re.search(r"phase\s*[0-4]|early phase", phase)) and not status


def promote_stage_if_in_clinic(company: dict[str, Any]) -> None:
    """A company with a study in play is clinical, even if the profile said preclinical."""
    studies = company.get("clinicalTrials") or []
    if not any(isinstance(row, dict) and study_in_play(row) for row in studies):
        return
    current = str(company.get("developmentStage") or "unknown").strip().lower().replace(" ", "")
    if current not in ("approved", "phase1", "phase2", "phase3", "clinical"):
        company["developmentStage"] = "clinical"


def attach_clinical_to_company(company: dict[str, Any], *, force: bool = False) -> dict[str, Any]:
    """Fetch + stamp clinicalTrials / clinicalPrimary onto a desk company dict."""
    name = str(company.get("name") or "").strip()
    pack = fetch_company_clinical(name, force=force)
    studies = pack.get("studies") if isinstance(pack.get("studies"), list) else []
    primary = pack.get("primary") if isinstance(pack.get("primary"), dict) else None
    company["clinicalTrials"] = studies
    company["clinicalPrimary"] = primary
    company["clinicalCheckedAt"] = pack.get("fetchedAt") or _now_iso()
    company["clinicalCount"] = len(studies)
    promote_stage_if_in_clinic(company)
    return pack
