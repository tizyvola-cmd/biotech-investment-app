"""Gemini (or configured AI) profile pack for Platforms Start-ups company cards.

Fills: purpose/scopo, pipeline + lead candidate, technology & science,
development stage hint, and lead investors — used when the desk row is thin.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from platforms_desk_clinical import promote_stage_if_in_clinic

_JSON_BLOCK = re.compile(r"\{[\s\S]*\}")


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _lang_text(en: str, it: str = "") -> dict[str, str]:
    en_s = (en or "").strip()
    it_s = (it or "").strip() or en_s
    return {"en": en_s, "it": it_s}


def _parse_json_object(raw: str | None) -> dict[str, Any] | None:
    if not raw:
        return None
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        m = _JSON_BLOCK.search(text)
        if not m:
            return None
        try:
            data = json.loads(m.group(0))
            return data if isinstance(data, dict) else None
        except json.JSONDecodeError:
            return None


def _company_context(company: dict[str, Any]) -> str:
    bits = [
        f"Name: {company.get('name')}",
        f"Country: {company.get('country')}",
        f"City: {company.get('city') or company.get('mapCity')}",
        f"Website: {company.get('website')}",
        f"Stage (desk): {company.get('developmentStage')}",
        f"Therapeutic area: {company.get('therapeuticArea') or company.get('vertical')}",
        f"Indications: {', '.join(company.get('indications') or [])}",
        f"Indication text: {(company.get('indication') or {}).get('en')}",
        f"Value proposition: {(company.get('valueProposition') or {}).get('en')}",
        f"Technology: {(company.get('technology') or {}).get('en')}",
        f"Web snippet: {company.get('webSnippet')}",
        f"Investors (desk): {', '.join(company.get('investors') or [])}",
        f"SIC/ATECO: {', '.join(str(x) for x in (company.get('sicCodes') or []))}",
        f"Patent titles: {'; '.join((company.get('patentTitles') or [])[:4])}",
    ]
    return "\n".join(b for b in bits if b and not b.endswith(": None") and not b.endswith(": "))


def enrich_company_profile(
    company: dict[str, Any],
    *,
    force: bool = False,
) -> dict[str, Any]:
    """Call Gemini (preferred) and stamp profile fields onto ``company``."""
    name = str(company.get("name") or "").strip()
    if len(name) < 2:
        return {"ok": False, "error": "missing_name", "company": name}

    if (
        not force
        and company.get("profileGeminiAt")
        and (
            company.get("valueProposition")
            or company.get("pipeline")
            or company.get("leadCandidate")
            or company.get("leadInvestors")
        )
    ):
        return {
            "ok": True,
            "cached": True,
            "company": name,
            "profile": _profile_view(company),
        }

    try:
        import ai_provider
    except ImportError:
        return {"ok": False, "error": "ai_provider_missing", "company": name}

    providers = ai_provider.configured_providers()
    if not providers:
        return {"ok": False, "error": "no_ai_key", "company": name}

    # Prefer Gemini when available (user request).
    if "gemini" in providers:
        try:
            ai_provider.set_active_provider("gemini")
        except Exception:  # noqa: BLE001
            pass

    system = (
        "You are a biotech VC analyst. Return ONLY a JSON object (no markdown) with keys:\n"
        "purpose_en, purpose_it, pipeline_en, pipeline_it, lead_candidate, "
        "technology_en, technology_it, development_stage, lead_investors.\n"
        "development_stage must be one of: discovery, preclinical, clinical, phase1, phase2, "
        "phase3, approved, unknown.\n"
        "lead_investors is an array of strings (lead / named VCs or corporates). "
        "If unknown, use []. Be factual; if unsure say so briefly in the EN field."
    )
    prompt = (
        f"Summarize this UK/IT biotech start-up for an investment desk card.\n\n"
        f"{_company_context(company)}\n\n"
        "Fill purpose (scopo), pipeline + lead candidate, technology & science, "
        "stage, and lead investors. Use public knowledge when the desk fields are thin."
    )

    raw = ai_provider.call_ai(prompt, system=system, max_tokens=1200, task="summary")
    parsed = _parse_json_object(raw)
    if not parsed:
        return {
            "ok": False,
            "error": "gemini_parse_failed",
            "company": name,
            "rawTail": (raw or "")[-500:],
        }

    purpose_en = str(parsed.get("purpose_en") or parsed.get("purpose") or "").strip()
    purpose_it = str(parsed.get("purpose_it") or "").strip()
    pipeline_en = str(parsed.get("pipeline_en") or parsed.get("pipeline") or "").strip()
    pipeline_it = str(parsed.get("pipeline_it") or "").strip()
    tech_en = str(parsed.get("technology_en") or parsed.get("technology") or "").strip()
    tech_it = str(parsed.get("technology_it") or "").strip()
    lead = str(parsed.get("lead_candidate") or parsed.get("leadCandidate") or "").strip()
    stage = str(parsed.get("development_stage") or parsed.get("developmentStage") or "").strip().lower()
    investors_raw = parsed.get("lead_investors") or parsed.get("leadInvestors") or []
    lead_investors: list[str] = []
    if isinstance(investors_raw, list):
        lead_investors = [str(x).strip() for x in investors_raw if str(x).strip()][:12]
    elif isinstance(investors_raw, str) and investors_raw.strip():
        lead_investors = [x.strip() for x in re.split(r"[,;|]", investors_raw) if x.strip()][:12]

    if purpose_en and not (company.get("valueProposition") or {}).get("en"):
        company["valueProposition"] = _lang_text(purpose_en, purpose_it)
    if pipeline_en:
        company["pipeline"] = _lang_text(pipeline_en, pipeline_it)
    if lead:
        company["leadCandidate"] = lead
    if tech_en and not (company.get("technology") or {}).get("en"):
        company["technology"] = _lang_text(tech_en, tech_it)
    if stage in {
        "discovery",
        "preclinical",
        "clinical",
        "phase1",
        "phase2",
        "phase3",
        "approved",
        "unknown",
    }:
        cur = str(company.get("developmentStage") or "unknown").lower()
        if cur in ("", "unknown") or force:
            company["developmentStage"] = stage
    # A live CT.gov study wins over a preclinical/discovery label from the model.
    promote_stage_if_in_clinic(company)
    if lead_investors:
        company["leadInvestors"] = lead_investors
        # Also merge into investors list for Team cell when empty.
        existing = [str(x).strip() for x in (company.get("investors") or []) if str(x).strip()]
        if not existing:
            company["investors"] = lead_investors
        else:
            merged = list(existing)
            for inv in lead_investors:
                if inv not in merged:
                    merged.append(inv)
            company["investors"] = merged[:20]

    company["profileGeminiAt"] = _now_iso()
    if company.get("enrichStatus") == "pending":
        company["enrichStatus"] = "partial"
        company["enrichStatusAt"] = _now_iso()

    return {
        "ok": True,
        "cached": False,
        "company": name,
        "provider": ai_provider.active_provider(),
        "profile": _profile_view(company),
    }


def _profile_view(company: dict[str, Any]) -> dict[str, Any]:
    return {
        "valueProposition": company.get("valueProposition"),
        "pipeline": company.get("pipeline"),
        "leadCandidate": company.get("leadCandidate"),
        "technology": company.get("technology"),
        "developmentStage": company.get("developmentStage"),
        "leadInvestors": company.get("leadInvestors") or company.get("investors") or [],
        "profileGeminiAt": company.get("profileGeminiAt"),
    }


def attach_profile_to_company(company: dict[str, Any], *, force: bool = False) -> dict[str, Any]:
    return enrich_company_profile(company, force=force)
