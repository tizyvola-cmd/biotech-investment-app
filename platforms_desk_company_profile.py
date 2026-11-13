"""Gemini (or configured AI) profile pack for Platforms Start-ups company cards.

Does a direct company search (Gemini + Google Search when available) and extracts
every desk field — especially treatment modality among:
small molecules, peptides, antibody, ADC, cell therapy, gene therapy,
RNA therapeutics, PROTAC, degraders & molecular glues.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

from platforms_desk_clinical import promote_stage_if_in_clinic

logger = logging.getLogger("platforms_desk_company_profile")

_JSON_BLOCK = re.compile(r"\{[\s\S]*\}")
_NAV_SCRAP = re.compile(
    r"\b(?:homepage|vai ai contenuti|chi sono|pubblicazioni|contatti|about us|"
    r"privacy policy|cookie policy|read more|careers?|skip to content|"
    r"press room|salta al contenuto)\b",
    re.I,
)
# Homepage chrome pasted into technology / purpose (not analyst prose).
_TECH_SCRAP = re.compile(
    r"(?:"
    r"skip to content|salta al contenuto|leaders in\b|"
    r"our approach\s+our pipeline|home\s+about\s+(?:leadership\s+)?(?:board\s+)?|"
    r"seleziona una pagina|all rights reserved|"
    r"\bhome\b.{0,24}\babout\b.{0,24}\b(?:technology\s+)?contact\b|"
    r"bringing treatments for autoimmune"
    r")",
    re.I,
)
_PERSON_BIO_SCRAP = re.compile(
    r"(?:"
    # "Name Surname Technology Officer …" / "Name Surname Clinical Development …"
    r"^[A-ZÀ-ÖØ-Ý][\w'`.-]+\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+(?:\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+)?\s+"
    r"(?:Technology Officer|Clinical Development|Business Manager|Senior Researcher|"
    r"Medical specialist|Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer|"
    r"Managing Director|Scientific Advisor)\b"
    r"|"
    r"\b(?:Technology Officer|Clinical Development(?:\s*&\s*Business)?\s*Manager|"
    r"Business Manager|Senior Researcher|Medical specialist|"
    r"Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer)\b"
    r")",
    re.I,
)

# Desk treatment-modality ids (must match desktop-ui STARTUP_MODALITY_ORDER).
_MODALITY_IDS = (
    "small_mol",
    "peptide",
    "antibody",
    "adc",
    "bispecific",
    "cell_therapy",
    "gene_therapy",
    "rna",
    "protac",
    "degrader",
    "radioligand",
    "vaccine",
    "digital_health",
    "platform",
)

_MODALITY_ALIASES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\badc\b|antibody[\s\-]?drug|immunoconjugat", re.I), "adc"),
    (re.compile(r"\bprotac\b", re.I), "protac"),
    (
        re.compile(r"molecular\s*glue|\bdegrader|\blytac|\bautac|\bgli?tac\b", re.I),
        "degrader",
    ),
    (
        re.compile(r"cell\s*therap|\bcar[\s\-]?t\b|\btil\b|nk\s*cell|stem\s*cell\s*therap", re.I),
        "cell_therapy",
    ),
    (
        re.compile(r"gene\s*therap|\baav\b|lentivir|crispr\s*therap|gene\s*edit", re.I),
        "gene_therapy",
    ),
    (
        re.compile(
            r"rna\s*therap|\bsirna\b|\baso\b|\bmrna\b|antisense|oligonucleotide|nucleic\s*acid",
            re.I,
        ),
        "rna",
    ),
    (re.compile(r"\bpeptide|\bpeptidomimetic", re.I), "peptide"),
    (
        re.compile(r"\bantibod|\bmab\b|\bnanobod|\bvhh\b|\bbsab\b|\bbiologic", re.I),
        "antibody",
    ),
    (
        re.compile(
            r"small\s*mol|inhibitor|activator|agonist|antagonist|ion\s*channel|\bkv\d",
            re.I,
        ),
        "small_mol",
    ),
    (
        re.compile(
            r"digital[\s\-_/]*health|digital[\s\-_/]*therapeut|\bdtx\b|"
            r"sa[\s\-_/]*md|software\s+as\s+(?:a\s+)?medical\s+device|"
            r"m[\s\-]?health|e[\s\-]?health|telemedic|telehealth|"
            r"(?:mobile|smartphone|web|health|patient|medical)\s+apps?|\bapps?\b|"
            r"ai[\s\-_/]+(?:driven|based|powered|enabled)?[\s\-_]*(?:drug|diagnos|clinic|health|medic)",
            re.I,
        ),
        "digital_health",
    ),
    (re.compile(r"^oligo$", re.I), "rna"),
    (re.compile(r"^protein$", re.I), "antibody"),
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _lang_text(en: str, it: str = "") -> dict[str, str]:
    en_s = (en or "").strip()
    it_s = (it or "").strip() or en_s
    return {"en": en_s, "it": it_s}


def _indication_is_scrap(value: Any) -> bool:
    if isinstance(value, dict):
        text = f"{value.get('en') or ''} {value.get('it') or ''}"
    else:
        text = str(value or "")
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 8:
        return True
    if _PERSON_BIO_SCRAP.search(text):
        return True
    if _TECH_SCRAP.search(text):
        return True
    hits = len(_NAV_SCRAP.findall(text))
    if hits >= 2:
        return True
    if hits >= 1 and re.search(r"\b\d{6,}\b", text):
        return True
    return False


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


def normalize_modality_id(raw: Any) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    key = text.lower().replace("-", "_").replace(" ", "_")
    if key in _MODALITY_IDS:
        return key
    for pat, mid in _MODALITY_ALIASES:
        if pat.search(text):
            return mid
    return None


def normalize_modalities(raw: Any) -> list[str]:
    items: list[Any]
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, str):
        items = re.split(r"[,;|/]", raw)
    else:
        return []
    out: list[str] = []
    for item in items:
        mid = normalize_modality_id(item)
        if mid and mid not in out:
            out.append(mid)
    return out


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
        f"Modalities (desk): {', '.join(company.get('modalities') or [])}",
        f"Web snippet: {company.get('webSnippet')}",
        f"Investors (desk): {', '.join(company.get('investors') or [])}",
        f"SIC/ATECO: {', '.join(str(x) for x in (company.get('sicCodes') or []))}",
        f"Patent titles: {'; '.join((company.get('patentTitles') or [])[:4])}",
    ]
    return "\n".join(b for b in bits if b and not b.endswith(": None") and not b.endswith(": "))


_PLACEHOLDER_RE = re.compile(
    r"^\s*(?:n/?a|n\.a\.|unknown|not available|none|null|-|—|–|\.+)\s*$",
    re.I,
)

# Constrained Gemini profile schema (nullable strings; no placeholder literals).
_COMPANY_PROFILE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "purpose_en": {"type": "string", "nullable": True},
        "purpose_it": {"type": "string", "nullable": True},
        "pipeline_en": {"type": "string", "nullable": True},
        "pipeline_it": {"type": "string", "nullable": True},
        "lead_candidate": {"type": "string", "nullable": True},
        "technology_en": {"type": "string", "nullable": True},
        "technology_it": {"type": "string", "nullable": True},
        "indication_en": {"type": "string", "nullable": True},
        "indication_it": {"type": "string", "nullable": True},
        "modalities": {
            "type": "array",
            "items": {"type": "string"},
            "nullable": True,
        },
        "development_stage": {"type": "string", "nullable": True},
        "lead_investors": {
            "type": "array",
            "items": {"type": "string"},
            "nullable": True,
        },
        "molecular_target": {"type": "string", "nullable": True},
        "moa_en": {"type": "string", "nullable": True},
        "moa_it": {"type": "string", "nullable": True},
        "activity_kind": {"type": "string", "nullable": True},
        "investments": {
            "type": "array",
            "items": {"type": "object"},
            "nullable": True,
        },
        "total_raised": {"type": "string", "nullable": True},
        "website": {"type": "string", "nullable": True},
    },
}


_URL_RE = re.compile(r"^https?://[^\s<>\"']+$", re.I)


def _normalize_website_url(raw: str | None) -> str | None:
    s = str(raw or "").strip()
    if not s or _PLACEHOLDER_RE.match(s):
        return None
    if not re.match(r"^https?://", s, re.I):
        s = "https://" + s.lstrip("/")
    if not _URL_RE.match(s):
        return None
    return s.rstrip("/")


def _ensure_company_website(company: dict[str, Any]) -> bool:
    """Discover + stamp website when missing. Returns True if the row changed."""
    if str(company.get("website") or "").strip():
        return False
    name = str(company.get("name") or "").strip()
    if len(name) < 2:
        return False
    changed = False
    try:
        import sys
        from pathlib import Path

        scripts = str(Path(__file__).resolve().parent / "scripts")
        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        from platform_company_web import probe_website  # type: ignore
    except Exception:  # noqa: BLE001
        probe_website = None  # type: ignore

    if probe_website is not None and not company.get("webCheckedAt"):
        try:
            hit = probe_website(
                name,
                known_url=None,
                desk_country=str(company.get("country") or "") or None,
            )
            company["webCheckedAt"] = _now_iso()
            changed = True
            disc = str(hit.get("discovery") or "")
            if disc.startswith("rejected_hq:") or disc == "rejected_spam":
                rejected = str(hit.get("rejectedWebsite") or "").strip() or None
                if rejected:
                    company["rejectedWebsite"] = rejected
                    if hit.get("rejectedHqCountry"):
                        company["rejectedWebsiteHq"] = hit.get("rejectedHqCountry")
            elif hit.get("website"):
                company["website"] = hit["website"]
                company.pop("rejectedWebsite", None)
                company.pop("rejectedWebsiteHq", None)
                if hit.get("webText"):
                    company["webSnippet"] = str(hit["webText"])[:1200]
        except Exception:  # noqa: BLE001
            logger.exception("website probe failed for %s", name)
    return changed


def _scrub_placeholder(value: Any) -> Any:
    """Drop N/A / unknown / '-' placeholders → None (or [] for lists)."""
    if value is None:
        return None
    if isinstance(value, str):
        if _PLACEHOLDER_RE.match(value) or not value.strip():
            return None
        return value.strip()
    if isinstance(value, list):
        out = []
        for item in value:
            if isinstance(item, str):
                cleaned = _scrub_placeholder(item)
                if cleaned is not None:
                    out.append(cleaned)
            elif isinstance(item, dict):
                scrubbed = {k: _scrub_placeholder(v) for k, v in item.items()}
                if any(v is not None and v != [] and v != "" for v in scrubbed.values()):
                    out.append(scrubbed)
            else:
                out.append(item)
        return out
    if isinstance(value, dict):
        return {k: _scrub_placeholder(v) for k, v in value.items()}
    return value


def _validate_profile_payload(parsed: dict[str, Any]) -> dict[str, Any]:
    """Keep only schema keys; null out placeholders instead of saving them."""
    allowed = set(_COMPANY_PROFILE_SCHEMA["properties"])
    out: dict[str, Any] = {}
    for key, raw in parsed.items():
        if key not in allowed:
            continue
        cleaned = _scrub_placeholder(raw)
        out[key] = cleaned
    return out


def _gemini_search_json(system: str, prompt: str, *, max_tokens: int = 1800) -> tuple[dict[str, Any] | None, str | None]:
    """Gemini JSON with Google Search first (company lookup), then no-tool / ai_provider.

    Gate 1.7: temperature=0, explicit response_schema, post-validate placeholders.
    """
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception:  # noqa: BLE001
        pass
    try:
        import ai_provider
    except ImportError:
        return None, "ai_provider_missing"

    raw_text: str | None = None
    last_err = ""
    system_gated = (
        system
        + " Use null (JSON null) for any unknown field — never the strings "
        + "'N/A', 'unknown', 'not available', or '-'."
    )

    # Optional grounded search via google-genai SDK.
    try:
        from google import genai
        from google.genai import types

        api_key = ai_provider.get_api_key("gemini")
        if api_key and "gemini" in ai_provider.configured_providers():
            client = genai.Client(api_key=api_key)
            search_tool = types.Tool(google_search=types.GoogleSearch())
            models_try = [
                "gemini-3.5-flash",
                "gemini-3.1-flash-lite",
                "gemini-3.5-flash-lite",
                "gemini-flash-lite-latest",
                "gemini-3.8-flash",
                "gemini-flash-latest",
            ]
            # Prefer Google Search for funding facts; fall back without tools on 429.
            # response_schema often conflicts with google_search — try search first
            # without schema, then schema-constrained call without tools.
            search_allowed = True
            for with_search in (True, False):
                if with_search and not search_allowed:
                    continue
                for model in models_try:
                    try:
                        cfg: dict[str, Any] = {
                            "system_instruction": system_gated,
                            "max_output_tokens": max_tokens,
                            "temperature": 0,
                            "response_mime_type": "application/json",
                        }
                        if with_search:
                            cfg["tools"] = [search_tool]
                        else:
                            cfg["response_schema"] = _COMPANY_PROFILE_SCHEMA
                        resp = client.models.generate_content(
                            model=model,
                            contents=prompt,
                            config=types.GenerateContentConfig(**cfg),
                        )
                        text = getattr(resp, "text", None)
                        if text:
                            raw_text = text
                            break
                        last_err = f"empty:{model}:search={with_search}"
                    except Exception as exc:  # noqa: BLE001
                        msg = str(exc)
                        last_err = f"{model}:search={with_search}:{type(exc).__name__}"
                        logger.info("gemini company profile %s failed: %s", model, exc)
                        if with_search and ("429" in msg or "RESOURCE_EXHAUSTED" in msg):
                            search_allowed = False
                            break
                        continue
                if raw_text:
                    break
    except Exception as exc:  # noqa: BLE001
        last_err = f"sdk:{type(exc).__name__}"
        logger.info("gemini grounded search unavailable: %s", exc)

    if not raw_text:
        try:
            if "gemini" in ai_provider.configured_providers():
                ai_provider.set_active_provider("gemini")
        except Exception:  # noqa: BLE001
            pass
        raw_text = ai_provider.call_ai(
            prompt, system=system_gated, max_tokens=max_tokens, task="summary"
        )
        if not raw_text:
            last_err = last_err or str(
                getattr(ai_provider, "_LAST_ERRORS", {}).get("gemini") or "empty"
            )

    if not raw_text:
        return None, last_err or "gemini_empty"
    parsed = _parse_json_object(raw_text)
    if not parsed:
        return None, "gemini_parse_failed"
    return _validate_profile_payload(parsed), None


def enrich_company_profile(
    company: dict[str, Any],
    *,
    force: bool = False,
) -> dict[str, Any]:
    """Call Gemini (search) and stamp profile + modality fields onto ``company``."""
    name = str(company.get("name") or "").strip()
    if len(name) < 2:
        return {"ok": False, "error": "missing_name", "company": name}

    # Hard cache: once Gemini has stamped the desk row, never re-query on
    # deep-dive open (force=true is the only refresh path). Still try to
    # fill a missing website so the card can show the link.
    if not force and company.get("profileGeminiAt"):
        website_updated = _ensure_company_website(company)
        return {
            "ok": True,
            "cached": True,
            "websiteUpdated": website_updated,
            "company": name,
            "profile": _profile_view(company),
        }

    website_updated = _ensure_company_website(company)

    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
        import ai_provider
    except ImportError:
        return {"ok": False, "error": "ai_provider_missing", "company": name}
    except Exception:  # noqa: BLE001
        try:
            import ai_provider
        except ImportError:
            return {"ok": False, "error": "ai_provider_missing", "company": name}

    providers = ai_provider.configured_providers()
    if not providers:
        return {"ok": False, "error": "no_ai_key", "company": name}

    if "gemini" in providers:
        try:
            ai_provider.set_active_provider("gemini")
        except Exception:  # noqa: BLE001
            pass

    modality_enum = ", ".join(_MODALITY_IDS)
    system = (
        "You are a biotech VC analyst writing a crisp desk card. Search the public web "
        "when needed. Return ONLY a JSON object (no markdown) with keys:\n"
        "purpose_en, purpose_it, pipeline_en, pipeline_it, lead_candidate, "
        "technology_en, technology_it, indication_en, indication_it, "
        "modalities, development_stage, lead_investors, molecular_target, "
        "moa_en, moa_it, activity_kind, investments, total_raised, website.\n"
        "Writing rules (critical — avoid website dump):\n"
        "- website = official company homepage URL (https://…) when found; null if unknown. "
        "Never invent a domain.\n"
        "- purpose_* = 1–2 plain sentences: what the company does and for whom. "
        "No slogans, menus, cookie banners, or nav chrome.\n"
        "- pipeline_* = short program list (asset → indication → stage) when known; "
        "else one factual sentence. Never paste homepage boilerplate.\n"
        "- technology_* = 1–2 sentences on the scientific platform / approach.\n"
        "- moa_* = mechanism of action in one short clause (e.g. 'CAR-T redirected "
        "against tumour antigens'); null if unknown.\n"
        "- molecular_target = gene/protein/pathway id or short name (e.g. 'KRAS', "
        "'CD19'); null if unknown or platform-only.\n"
        "- indication_* = short disease / use focus (never website menus).\n"
        "modalities = array of treatment modality ids from this exact set only: "
        f"[{modality_enum}]. "
        "Pick every modality that clearly applies to their therapeutic approach; "
        "use [] if they are diagnostics / lab tools / organoid platforms / devices "
        "with no drug modality.\n"
        "Mapping help: small molecules (inhibitors, activators, ion-channel modulators) → small_mol; "
        "peptides → peptide; monoclonal/antibodies/nanobodies → antibody; "
        "antibody-drug conjugates → adc; CAR-T / cell therapies → cell_therapy; "
        "AAV / gene editing therapies → gene_therapy; siRNA/ASO/mRNA/oligos → rna; "
        "PROTACs → protac; other degraders / molecular glues → degrader.\n"
        "activity_kind = one of: therapeutics, diagnostics, medical_device, lab_tools, other.\n"
        "development_stage must be one of: discovery, preclinical, clinical, phase1, phase2, "
        "phase3, approved, unknown.\n"
        "lead_investors is an array of strings. If unknown, use [].\n"
        "investments = array of objects {round, amount, date, investors} for disclosed "
        "financing rounds (Seed, Pre-Seed, Series A/B/C, Bridge, …). "
        "round should be short (Seed / A / B / C / Pre-Seed / Bridge). "
        "amount like '$61M' or '€12 million'; date as YYYY-MM or YYYY-MM-DD when known; "
        "investors = array of lead/participant names for that round. Use [] if unknown.\n"
        "total_raised = cumulative disclosed capital as a short string (e.g. '$141M'), "
        "or null if unknown. Prefer press releases, Crunchbase/Tracxn summaries, company news.\n"
        "Write English fields in English and Italian fields in Italian. Be factual — do not invent rounds."
    )
    website = str(company.get("website") or "").strip()
    prompt = (
        f"Look up this UK/IT biotech / life-science start-up and extract a desk card.\n"
        f"Company legal name: {name}\n"
        f"Website: {website or 'unknown — please find the official homepage URL'}\n"
        f"Search queries to use: \"{name} biotech\", \"{name} modality\", "
        f"\"{name} MoA\", \"{name} target\", "
        f"\"{name} funding\", \"{name} Series A\", \"{name} raised\", "
        f"\"{name} pipeline\", and the website if known.\n\n"
        f"Desk context (may be thin or noisy — rewrite; do not copy verbatim):\n"
        f"{_company_context(company)}\n\n"
        "Priority fields: modality → molecular_target → moa → purpose → pipeline → "
        "lead candidate → technology → stage → indication → activity kind → "
        "lead investors → disclosed financing (last series + total raised). "
        "Rewrite noisy web snippets into clear analyst prose."
    )

    parsed, err = _gemini_search_json(system, prompt, max_tokens=1800)
    if not parsed:
        return {
            "ok": False,
            "error": err or "gemini_parse_failed",
            "company": name,
        }

    def _nz(v: Any) -> str:
        """Non-placeholder string or empty (placeholders already scrubbed)."""
        if v is None:
            return ""
        s = str(v).strip()
        return "" if _PLACEHOLDER_RE.match(s) else s

    purpose_en = _nz(parsed.get("purpose_en") or parsed.get("purpose"))
    purpose_it = _nz(parsed.get("purpose_it"))
    pipeline_en = _nz(parsed.get("pipeline_en") or parsed.get("pipeline"))
    pipeline_it = _nz(parsed.get("pipeline_it"))
    tech_en = _nz(parsed.get("technology_en") or parsed.get("technology"))
    tech_it = _nz(parsed.get("technology_it"))
    ind_en = _nz(parsed.get("indication_en") or parsed.get("indication"))
    ind_it = _nz(parsed.get("indication_it"))
    lead = _nz(parsed.get("lead_candidate") or parsed.get("leadCandidate"))
    target = _nz(parsed.get("molecular_target") or parsed.get("molecularTarget"))
    moa_en = _nz(parsed.get("moa_en") or parsed.get("moa") or parsed.get("mechanismOfAction"))
    moa_it = _nz(parsed.get("moa_it"))
    activity = _nz(parsed.get("activity_kind") or parsed.get("activityKind")).lower()
    stage = _nz(parsed.get("development_stage") or parsed.get("developmentStage")).lower()
    modalities = normalize_modalities(parsed.get("modalities") or parsed.get("modality"))
    investors_raw = parsed.get("lead_investors") or parsed.get("leadInvestors") or []
    lead_investors: list[str] = []
    if isinstance(investors_raw, list):
        lead_investors = [str(x).strip() for x in investors_raw if str(x).strip()][:12]
    elif isinstance(investors_raw, str) and investors_raw.strip():
        lead_investors = [x.strip() for x in re.split(r"[,;|]", investors_raw) if x.strip()][:12]

    if purpose_en and not _indication_is_scrap(purpose_en) and (
        force
        or not (company.get("valueProposition") or {}).get("en")
        or _indication_is_scrap(company.get("valueProposition"))
    ):
        company["valueProposition"] = _lang_text(purpose_en, purpose_it)
    if pipeline_en and not _indication_is_scrap(pipeline_en):
        company["pipeline"] = _lang_text(pipeline_en, pipeline_it)
    if lead:
        company["leadCandidate"] = lead
    if tech_en and not _indication_is_scrap(tech_en) and (
        force
        or not (company.get("technology") or {}).get("en")
        or _indication_is_scrap(company.get("technology"))
    ):
        company["technology"] = _lang_text(tech_en, tech_it)
    # Drop stale homepage dumps already stamped on the desk row.
    if _indication_is_scrap(company.get("technology")):
        company["technology"] = None
    if _indication_is_scrap(company.get("valueProposition")):
        company["valueProposition"] = None
    if ind_en and (force or _indication_is_scrap(company.get("indication"))):
        company["indication"] = _lang_text(ind_en, ind_it or ind_en)
    if modalities and (force or not normalize_modalities(company.get("modalities"))):
        company["modalities"] = modalities
    if target:
        company["molecularTarget"] = target
    if moa_en and (
        force
        or not (company.get("mechanismOfAction") or {}).get("en")
        or _indication_is_scrap(company.get("mechanismOfAction"))
    ):
        company["mechanismOfAction"] = _lang_text(moa_en, moa_it)
    if activity in {"therapeutics", "diagnostics", "medical_device", "lab_tools", "other"}:
        if force or not company.get("activityKind"):
            company["activityKind"] = activity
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
        existing = [str(x).strip() for x in (company.get("investors") or []) if str(x).strip()]
        if not existing:
            company["investors"] = lead_investors
        else:
            merged = list(existing)
            for inv in lead_investors:
                if inv not in merged:
                    merged.append(inv)
            company["investors"] = merged[:20]

    # Financing rounds + total raised (Gemini web search).
    investments_raw = parsed.get("investments") or parsed.get("rounds") or []
    rounds_out: list[dict[str, Any]] = []
    if isinstance(investments_raw, list):
        for row in investments_raw[:8]:
            if not isinstance(row, dict):
                continue
            rnd = str(row.get("round") or row.get("series") or "").strip() or None
            amount = str(row.get("amount") or row.get("size") or "").strip() or None
            date = str(row.get("date") or row.get("announced") or "").strip() or None
            invs_raw = row.get("investors") or row.get("participants") or []
            invs: list[str] = []
            if isinstance(invs_raw, list):
                invs = [str(x).strip() for x in invs_raw if str(x).strip()][:8]
            elif isinstance(invs_raw, str) and invs_raw.strip():
                invs = [x.strip() for x in re.split(r"[,;|]", invs_raw) if x.strip()][:8]
            if not (rnd or amount or date or invs):
                continue
            rounds_out.append(
                {
                    "round": rnd,
                    "amount": amount,
                    "date": date,
                    "investors": invs,
                }
            )
    total_raised = str(
        parsed.get("total_raised") or parsed.get("totalRaised") or parsed.get("funding_total") or ""
    ).strip()
    if rounds_out and (force or not company.get("investments")):
        company["investments"] = rounds_out
    if total_raised and (force or not company.get("totalRaised")):
        company["totalRaised"] = total_raised

    gem_site = _normalize_website_url(
        parsed.get("website") or parsed.get("homepage") or parsed.get("url")
    )
    if gem_site and (force or not str(company.get("website") or "").strip()):
        company["website"] = gem_site
        company.pop("rejectedWebsite", None)
        company.pop("rejectedWebsiteHq", None)
        website_updated = True

    # Flatten round investors into investors list when still empty.
    if rounds_out and not (company.get("investors") or company.get("leadInvestors")):
        flat: list[str] = []
        for r in rounds_out:
            for inv in r.get("investors") or []:
                if inv and inv not in flat:
                    flat.append(inv)
        if flat:
            company["investors"] = flat[:20]

    company["profileGeminiAt"] = _now_iso()
    if company.get("enrichStatus") == "pending":
        company["enrichStatus"] = "partial"
        company["enrichStatusAt"] = _now_iso()

    return {
        "ok": True,
        "cached": False,
        "websiteUpdated": website_updated
        or bool(str(company.get("website") or "").strip()),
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
        "indication": company.get("indication"),
        "modalities": company.get("modalities") or [],
        "molecularTarget": company.get("molecularTarget"),
        "mechanismOfAction": company.get("mechanismOfAction"),
        "activityKind": company.get("activityKind"),
        "developmentStage": company.get("developmentStage"),
        "leadInvestors": company.get("leadInvestors") or company.get("investors") or [],
        "investments": company.get("investments") or [],
        "totalRaised": company.get("totalRaised"),
        "website": company.get("website"),
        "rejectedWebsite": company.get("rejectedWebsite"),
        "rejectedWebsiteHq": company.get("rejectedWebsiteHq"),
        "profileGeminiAt": company.get("profileGeminiAt"),
    }


def attach_profile_to_company(company: dict[str, Any], *, force: bool = False) -> dict[str, Any]:
    return enrich_company_profile(company, force=force)
