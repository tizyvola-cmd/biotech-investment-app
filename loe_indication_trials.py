"""
CT.gov disease search for LOE indication desk (section B pipeline competition).

GET-facing helper: query.cond by desk indication → normalized interventional
Ph1–Ph3 studies with enrollment, sites, primary outcomes, completion dates.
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
_CACHE_DIR = Path(__file__).resolve().parent / "data" / "cache" / "loe_indication_trials"
_TTL_SEC = 24 * 3600
_PAGE_SIZE = 50
_MAX_PAGES = 2
_SLEEP_S = 0.4
_USER_AGENT = "SuperNova-LOE/1.0"

# Desk indicationName → CT.gov query.cond (+ optional extra term tokens)
INDICATION_COND: dict[str, dict[str, Any]] = {
    "HR+ breast cancer": {
        "cond": "Breast Neoplasms",
        "term": "HR+ OR \"hormone receptor\" OR CDK4 OR SERD OR ESR1",
    },
    "Immuno-oncology (PD-1/PD-L1)": {
        "cond": "Neoplasms",
        "term": "PD-1 OR PD-L1 OR pembrolizumab OR nivolumab OR bispecific",
    },
    "EGFR-mutant NSCLC": {
        "cond": "Non-Small-Cell Lung Carcinoma",
        "term": "EGFR OR osimertinib OR T790M",
    },
    "Multiple myeloma": {"cond": "Multiple Myeloma", "term": ""},
    "Obesity": {"cond": "Obesity", "term": "GLP-1 OR tirzepatide OR semaglutide"},
    "Type 2 diabetes": {"cond": "Diabetes Mellitus, Type 2", "term": ""},
    "Diabetes, heart failure, kidney (SGLT2)": {
        "cond": "Heart Failure OR Diabetes Mellitus, Type 2 OR Chronic Kidney Diseases",
        "term": "SGLT2 OR dapagliflozin OR empagliflozin",
    },
    "Alzheimer's disease": {"cond": "Alzheimer Disease", "term": ""},
    "Multiple sclerosis": {"cond": "Multiple Sclerosis", "term": ""},
    "Psoriasis and psoriatic arthritis": {
        "cond": "Psoriasis OR Arthritis, Psoriatic",
        "term": "",
    },
    "Atopic dermatitis, asthma, COPD": {
        "cond": "Dermatitis, Atopic OR Asthma OR Pulmonary Disease, Chronic Obstructive",
        "term": "",
    },
    "Rheumatoid arthritis": {"cond": "Arthritis, Rheumatoid", "term": ""},
    "Lupus": {"cond": "Lupus Erythematosus, Systemic", "term": ""},
    "Atrial fibrillation and VTE": {
        "cond": "Atrial Fibrillation OR Venous Thromboembolism",
        "term": "",
    },
    "Hypercholesterolaemia": {"cond": "Hypercholesterolemia", "term": "PCSK9 OR Lp(a)"},
    "ATTR amyloidosis": {"cond": "Amyloidosis", "term": "ATTR OR transthyretin"},
    "Pulmonary hypertension": {"cond": "Hypertension, Pulmonary", "term": ""},
    "Major depression": {"cond": "Depressive Disorder, Major", "term": ""},
    "Schizophrenia and bipolar": {
        "cond": "Schizophrenia OR Bipolar Disorder",
        "term": "",
    },
    "Parkinson's / synucleinopathies": {
        "cond": "Parkinson Disease",
        "term": "synuclein OR alpha-synuclein",
    },
}

_ALLOWED_STATUS = {
    "RECRUITING",
    "ACTIVE_NOT_RECRUITING",
    "NOT_YET_RECRUITING",
    "ENROLLING_BY_INVITATION",
}
_PHASE_TOKEN = re.compile(r"PHASE\s*([123])|Ph(?:ase)?\s*([123])", re.I)


def _slug(indication: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", indication.lower()).strip("-")
    return s[:80] or "unknown"


def _cache_path(indication: str) -> Path:
    return _CACHE_DIR / f"{_slug(indication)}.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _load_cache(indication: str) -> dict[str, Any] | None:
    path = _cache_path(indication)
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


def _save_cache(indication: str, payload: dict[str, Any]) -> None:
    _CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = _cache_path(indication)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def _http_get_json(params: dict[str, str], *, timeout: float = 45.0) -> dict[str, Any] | None:
    url = f"{_CTGOV_STUDIES}?{urlencode(params)}"
    try:
        req = Request(
            url,
            headers={"User-Agent": _USER_AGENT, "Accept": "application/json"},
        )
        with urlopen(req, timeout=timeout) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        return raw if isinstance(raw, dict) else None
    except (HTTPError, URLError, OSError, TimeoutError, json.JSONDecodeError):
        return None
    finally:
        time.sleep(_SLEEP_S)


def _fmt_date(struct: Any) -> str | None:
    if not isinstance(struct, dict):
        return None
    d = str(struct.get("date") or "").strip()
    return d or None


def _phase_label(phases: Any) -> str:
    if not isinstance(phases, list) or not phases:
        return ""
    labels: list[str] = []
    for p in phases:
        s = str(p or "").upper().replace(" ", "")
        m = _PHASE_TOKEN.search(str(p or ""))
        if m:
            n = m.group(1) or m.group(2)
            labels.append(f"Ph{n}")
        elif "PHASE1" in s:
            labels.append("Ph1")
        elif "PHASE2" in s:
            labels.append("Ph2")
        elif "PHASE3" in s:
            labels.append("Ph3")
    # Prefer highest phase label for bucketing
    order = {"Ph3": 3, "Ph2": 2, "Ph1": 1}
    labels = sorted(set(labels), key=lambda x: -order.get(x, 0))
    return "/".join(labels) if labels else ""


def _phase_bucket(phase_label: str) -> str | None:
    if "Ph3" in phase_label:
        return "ph3"
    if "Ph2" in phase_label:
        return "ph2"
    if "Ph1" in phase_label:
        return "ph1"
    return None


def _strategy_summary(protocol: dict[str, Any]) -> str:
    design = protocol.get("designModule") if isinstance(protocol.get("designModule"), dict) else {}
    info = design.get("designInfo") if isinstance(design.get("designInfo"), dict) else {}
    bits: list[str] = []
    alloc = str(info.get("allocation") or "").replace("_", " ").strip()
    if alloc:
        bits.append(alloc.title())
    masking = info.get("maskingInfo") if isinstance(info.get("maskingInfo"), dict) else {}
    mask = str(masking.get("masking") or "").replace("_", " ").strip()
    if mask and mask.upper() not in ("NONE", "N/A", "NA"):
        bits.append(mask.title())
    model = str(info.get("interventionModel") or "").replace("_", " ").strip()
    if model:
        bits.append(model.title())
    purpose = str(info.get("primaryPurpose") or "").replace("_", " ").strip()
    if purpose:
        bits.append(purpose.title())
    desc = protocol.get("descriptionModule") if isinstance(protocol.get("descriptionModule"), dict) else {}
    brief = str(desc.get("briefSummary") or "").strip()
    if brief:
        # One short sentence from brief summary
        sent = re.split(r"(?<=[.!?])\s+", brief)[0].strip()
        if len(sent) > 180:
            sent = sent[:177] + "…"
        if sent and sent.lower() not in ("", "n/a"):
            bits.append(sent)
    return " · ".join(bits[:4]) if bits else ""


def _normalize_study(study: dict[str, Any]) -> dict[str, Any] | None:
    protocol = study.get("protocolSection")
    if not isinstance(protocol, dict):
        return None
    ident = protocol.get("identificationModule") if isinstance(protocol.get("identificationModule"), dict) else {}
    status_m = protocol.get("statusModule") if isinstance(protocol.get("statusModule"), dict) else {}
    design = protocol.get("designModule") if isinstance(protocol.get("designModule"), dict) else {}
    sponsor = (
        protocol.get("sponsorCollaboratorsModule")
        if isinstance(protocol.get("sponsorCollaboratorsModule"), dict)
        else {}
    )
    arms = (
        protocol.get("armsInterventionsModule")
        if isinstance(protocol.get("armsInterventionsModule"), dict)
        else {}
    )
    outcomes = protocol.get("outcomesModule") if isinstance(protocol.get("outcomesModule"), dict) else {}
    contacts = (
        protocol.get("contactsLocationsModule")
        if isinstance(protocol.get("contactsLocationsModule"), dict)
        else {}
    )

    overall = str(status_m.get("overallStatus") or "").upper()
    if overall and overall not in _ALLOWED_STATUS:
        # Still allow recently completed only if primary completion is near — skip for merge MVP
        return None

    study_type = str(design.get("studyType") or "").upper()
    if study_type and study_type != "INTERVENTIONAL":
        return None

    phase = _phase_label(design.get("phases"))
    bucket = _phase_bucket(phase)
    if not bucket:
        return None

    interventions_raw = arms.get("interventions") or []
    drug_names: list[str] = []
    for it in interventions_raw:
        if not isinstance(it, dict):
            continue
        typ = str(it.get("type") or "").upper()
        name = str(it.get("name") or "").strip()
        if not name:
            continue
        if typ in ("DRUG", "BIOLOGICAL", "COMBINATION_PRODUCT") or not typ:
            if name.lower() not in ("placebo", "saline", "best supportive care"):
                drug_names.append(name)
    if not drug_names:
        return None

    lead = sponsor.get("leadSponsor") if isinstance(sponsor.get("leadSponsor"), dict) else {}
    lead_name = str(lead.get("name") or "").strip()
    lead_class = str(lead.get("class") or "").strip().upper()
    collabs = [
        str(c.get("name") or "").strip()
        for c in (sponsor.get("collaborators") or [])
        if isinstance(c, dict) and c.get("name")
    ]

    enroll_info = design.get("enrollmentInfo") if isinstance(design.get("enrollmentInfo"), dict) else {}
    enrollment = enroll_info.get("count")
    try:
        enrollment_n = int(enrollment) if enrollment is not None else None
    except (TypeError, ValueError):
        enrollment_n = None

    locations = contacts.get("locations") or []
    facility_count = len(locations) if isinstance(locations, list) else None

    primary_outcomes: list[str] = []
    for om in outcomes.get("primaryOutcomes") or []:
        if not isinstance(om, dict):
            continue
        measure = str(om.get("measure") or "").strip()
        if measure:
            primary_outcomes.append(measure[:160])

    nct = str(ident.get("nctId") or "").strip().upper()
    title = str(ident.get("briefTitle") or "").strip()
    if not nct or not title:
        return None

    return {
        "nctId": nct,
        "briefTitle": title,
        "phase": phase or bucket.upper().replace("PH", "Ph"),
        "phaseBucket": bucket,
        "status": overall,
        "interventions": drug_names[:8],
        "leadSponsor": lead_name,
        "leadSponsorClass": lead_class,
        "collaborators": collabs[:6],
        "enrollment": enrollment_n,
        "facilityCount": facility_count if facility_count else None,
        "primaryOutcomes": primary_outcomes[:4],
        "primaryCompletion": _fmt_date(status_m.get("primaryCompletionDateStruct")),
        "completion": _fmt_date(status_m.get("completionDateStruct")),
        "strategySummary": _strategy_summary(protocol),
        "href": f"https://clinicaltrials.gov/study/{nct}",
    }


def _rank_key(row: dict[str, Any]) -> tuple:
    industry = 1 if row.get("leadSponsorClass") == "INDUSTRY" else 0
    enroll = int(row.get("enrollment") or 0)
    return (-industry, -enroll, row.get("nctId") or "")


def _resolve_cond(indication: str) -> tuple[str, str]:
    meta = INDICATION_COND.get(indication)
    if meta:
        return str(meta.get("cond") or indication), str(meta.get("term") or "")
    # Fallback: strip parenthetical / use name as cond
    base = re.sub(r"\s*\([^)]*\)\s*", " ", indication).strip()
    return base or indication, ""


def fetch_indication_trials(
    indication: str,
    *,
    force: bool = False,
) -> dict[str, Any]:
    """Return cached or fresh CT.gov disease search for a LOE desk indication."""
    indication = (indication or "").strip()
    if not indication:
        return {"indication": "", "trials": [], "error": "missing indication", "cached": False}

    if not force:
        cached = _load_cache(indication)
        if cached:
            cached = dict(cached)
            cached["cached"] = True
            return cached

    cond, term = _resolve_cond(indication)
    params: dict[str, str] = {
        "query.cond": cond,
        "filter.overallStatus": "RECRUITING|ACTIVE_NOT_RECRUITING|NOT_YET_RECRUITING|ENROLLING_BY_INVITATION",
        "pageSize": str(_PAGE_SIZE),
        "countTotal": "true",
    }
    if term.strip():
        params["query.term"] = term.strip()

    # Prefer Ph3 / Ph2 pages via advanced filter, then merge Ph1
    collected: list[dict[str, Any]] = []
    seen_nct: set[str] = set()

    def ingest(raw: dict[str, Any] | None) -> str | None:
        if not raw:
            return None
        next_token = raw.get("nextPageToken")
        for study in raw.get("studies") or []:
            if not isinstance(study, dict):
                continue
            row = _normalize_study(study)
            if not row:
                continue
            nct = row["nctId"]
            if nct in seen_nct:
                continue
            seen_nct.add(nct)
            collected.append(row)
        return str(next_token) if next_token else None

    # Three phase-focused queries keep INDUSTRY late-stage signal denser
    for phase_adv in ("AREA[Phase]PHASE3", "AREA[Phase]PHASE2", "AREA[Phase]PHASE1"):
        p = dict(params)
        p["filter.advanced"] = phase_adv
        token: str | None = None
        for _ in range(_MAX_PAGES):
            page_params = dict(p)
            if token:
                page_params["pageToken"] = token
            raw = _http_get_json(page_params)
            token = ingest(raw)
            if not token:
                break
        if len(collected) >= 120:
            break

    collected.sort(key=_rank_key)
    # Cap payload for UI
    trials = collected[:80]

    payload = {
        "indication": indication,
        "cond": cond,
        "term": term,
        "fetchedAt": _now_iso(),
        "count": len(trials),
        "trials": trials,
        "cached": False,
        "error": None,
    }
    try:
        _save_cache(indication, payload)
    except OSError:
        pass
    return payload
