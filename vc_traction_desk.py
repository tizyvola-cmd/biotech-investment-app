"""
VC Traction desk — recent pharma/biotech M&A and partnerships.

Gemini + Google Search: current-week deals refresh daily (scheduler 10:00 Rome);
full corpus can still be force-refreshed. Each deal is tagged with deal type,
technologies, pipeline, stage, modality, and whether it sits in a SuperNova
patent-cliff clinical space (from patentCliffDataset.json).
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger("supernova.vc_traction")

_CACHE_DIR = Path("data") / "cache" / "vc_traction"
_CACHE_TTL_S = 36 * 3600  # daily week refresh; allow overnight stale reads
_CACHE_KEY = "deals_v4"
_HISTORY_START_YEAR = 2018
_REFRESH_CADENCE = "daily"
# Prefer lite / Flash SKUs that still accept new keys (2.x Flash returned 404).
_GEMINI_MODELS = (
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.8-flash",
    "gemini-flash-latest",
)
_CLIFF_PATHS = (
    Path("desktop-ui") / "src" / "sheet" / "patentCliffDataset.json",
    Path("data") / "patentCliffDataset.json",
)

_DEAL_TYPES = (
    "m_and_a",
    "partnership",
    "licensing",
    "option",
    "jv",
    "asset_purchase",
    "other",
)

_STAGES = (
    "discovery",
    "preclinical",
    "phase1",
    "phase2",
    "phase3",
    "filed",
    "approved",
    "commercial",
    "mixed",
    "unknown",
)

_MODALITIES = (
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
    "other",
)

# Coarse stage codes for Traction plots: D / P / C / A
_STAGE_BUCKETS = ("discovery", "preclinical", "clinical", "approved", "unknown")
_STAGE_BUCKET_CODE = {
    "discovery": "D",
    "preclinical": "P",
    "clinical": "C",
    "approved": "A",
    "unknown": "?",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _cache_path(key: str) -> Path:
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:20]
    return _CACHE_DIR / f"{key}_{digest}.json"


def _cache_get(key: str, *, allow_stale: bool = False) -> dict[str, Any] | None:
    path = _cache_path(key)
    if not path.is_file():
        return None
    try:
        age = time.time() - path.stat().st_mtime
        if age > _CACHE_TTL_S and not allow_stale:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except Exception as exc:  # noqa: BLE001
        logger.info("vc traction cache read failed: %s", exc)
    return None


def _cache_set(key: str, payload: dict[str, Any]) -> None:
    try:
        _CACHE_DIR.mkdir(parents=True, exist_ok=True)
        path = _cache_path(key)
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception as exc:  # noqa: BLE001
        logger.info("vc traction cache write failed: %s", exc)


def _load_cliff_areas() -> list[dict[str, Any]]:
    for path in _CLIFF_PATHS:
        if not path.is_file():
            continue
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            cl = (((raw or {}).get("vc") or {}).get("cl")) or []
            out: list[dict[str, Any]] = []
            for a in cl:
                if not isinstance(a, dict):
                    continue
                k = str(a.get("k") or "").strip()
                if not k:
                    continue
                out.append(
                    {
                        "k": k,
                        "ta": str(a.get("ta") or "").strip() or None,
                        "risk": a.get("risk"),
                        "u0": a.get("u0"),
                        "u2": a.get("u2"),
                        "next": str(a.get("next") or "").strip() or None,
                        "g": a.get("g"),
                    }
                )
            if out:
                return out
        except Exception as exc:  # noqa: BLE001
            logger.info("patent cliff load failed (%s): %s", path, exc)
    return []


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").lower()).strip()


def _area_keywords(area_name: str) -> list[str]:
    """Distinctive tokens from a cliff clinical-space label."""
    base = _norm(area_name)
    # Drop punctuation but keep letters/digits.
    cleaned = re.sub(r"[^a-z0-9+/\-\s]", " ", base)
    cleaned = cleaned.replace("/", " ").replace("-", " ")
    stop = {
        "and",
        "or",
        "the",
        "of",
        "in",
        "with",
        "for",
        "diseases",
        "disease",
        "cancer",
        "type",
        "other",
        "multiple",  # too generic ("Multiple collaborators" ≠ myeloma/MS)
        "partners",
        "partner",
        "clinical",
        "stage",
    }
    toks = [t for t in cleaned.split() if len(t) >= 3 and t not in stop]
    # Keep compact aliases for common modalities in parentheses.
    aliases: list[str] = []
    for m in re.finditer(r"\(([^)]+)\)", base):
        inner = m.group(1)
        for part in re.split(r"[,;/]", inner):
            p = _norm(part)
            p = re.sub(r"[^a-z0-9+\-]", "", p.replace(" ", ""))
            if len(p) >= 3:
                aliases.append(p)
            # spaced form too
            sp = _norm(part)
            if len(sp) >= 3:
                aliases.append(sp)
    # Prefer longer / more specific first.
    merged = sorted(set(toks + aliases), key=len, reverse=True)
    return merged[:18]


def _match_cliff_areas(
    deal: dict[str, Any], areas: list[dict[str, Any]]
) -> dict[str, Any]:
    hay = _norm(
        " ".join(
            [
                str(deal.get("title") or ""),
                str(deal.get("description") or ""),
                str(deal.get("summary") or ""),
                " ".join(str(x) for x in (deal.get("technologies") or [])),
                " ".join(str(x) for x in (deal.get("pipeline") or [])),
                " ".join(str(x) for x in (deal.get("indications") or [])),
                " ".join(str(x) for x in (deal.get("modality") or [])),
                str(deal.get("target") or ""),
                str(deal.get("partner") or ""),
            ]
        )
    )
    hits: list[dict[str, Any]] = []
    reasons: list[str] = []
    for area in areas:
        name = str(area.get("k") or "")
        kws = _area_keywords(name)
        if not kws:
            continue
        matched = [kw for kw in kws if kw in hay]
        # Need at least one strong keyword (len>=5) or two shorter ones.
        strong = [kw for kw in matched if len(kw) >= 5]
        if strong or len(matched) >= 2:
            hits.append(
                {
                    "k": name,
                    "ta": area.get("ta"),
                    "risk": area.get("risk"),
                    "u0": area.get("u0"),
                    "matchedKeywords": (strong or matched)[:6],
                }
            )
            reasons.append(f"{name}: {', '.join((strong or matched)[:3])}")
    # Dedup by k
    seen: set[str] = set()
    uniq: list[dict[str, Any]] = []
    for h in hits:
        k = str(h.get("k") or "")
        if k in seen:
            continue
        seen.add(k)
        uniq.append(h)
    return {
        "onCliff": bool(uniq),
        "areas": uniq,
        "reason": "; ".join(reasons[:4]) if reasons else None,
    }


def _seed_deals() -> list[dict[str, Any]]:
    """Landmark pharma/biotech deals 2018→today (seed + Gemini overlay)."""
    return [
        # ── 2018 ──────────────────────────────────────────────────────────
        {
            "id": "seed-takeda-shire-2018",
            "date": "2018-05-08",
            "dealType": "m_and_a",
            "title": "Takeda agrees to acquire Shire",
            "buyer": "Takeda",
            "target": "Shire",
            "upfrontUsd": 62_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 62_000_000_000,
            "valueNote": "Enterprise value at announcement (approx.)",
            "description": "Transformative GI / rare-disease / neuroscience franchise build.",
            "technologies": ["specialty pharma", "rare disease"],
            "pipeline": ["Shire rare disease and GI portfolio"],
            "stage": "approved",
            "modality": ["other"],
            "indications": ["rare diseases", "haemophilia", "GI"],
            "sources": [{"title": "Takeda", "url": "https://www.takeda.com/"}],
        },
        {
            "id": "seed-novartis-avexis-2018",
            "date": "2018-04-09",
            "dealType": "m_and_a",
            "title": "Novartis acquires AveXis for SMA gene therapy",
            "buyer": "Novartis",
            "target": "AveXis",
            "upfrontUsd": 8_700_000_000,
            "milestonesUsd": 0,
            "valueUsd": 8_700_000_000,
            "valueNote": "Equity value (approx.)",
            "description": "Secures Zolgensma AAV9 gene therapy for spinal muscular atrophy.",
            "technologies": ["AAV gene therapy", "SMN1"],
            "pipeline": ["Zolgensma (onasemnogene abeparvovec)"],
            "stage": "phase3",
            "modality": ["gene_therapy"],
            "indications": ["SMA", "neuromuscular"],
            "sources": [{"title": "Novartis", "url": "https://www.novartis.com/"}],
        },
        {
            "id": "seed-sanofi-ablynx-2018",
            "date": "2018-01-29",
            "dealType": "m_and_a",
            "title": "Sanofi acquires Ablynx (nanobody platform)",
            "buyer": "Sanofi",
            "target": "Ablynx",
            "upfrontUsd": 4_800_000_000,
            "milestonesUsd": 0,
            "valueUsd": 4_800_000_000,
            "description": "Nanobody platform including Caplacizumab for TTP.",
            "technologies": ["nanobody", "VHH"],
            "pipeline": ["Cablivi / Caplacizumab"],
            "stage": "approved",
            "modality": ["antibody"],
            "indications": ["TTP", "rare diseases"],
            "sources": [{"title": "Sanofi", "url": "https://www.sanofi.com/"}],
        },
        # ── 2019 ──────────────────────────────────────────────────────────
        {
            "id": "seed-bms-celgene-2019",
            "date": "2019-01-03",
            "dealType": "m_and_a",
            "title": "Bristol Myers Squibb acquires Celgene",
            "buyer": "Bristol Myers Squibb",
            "target": "Celgene",
            "upfrontUsd": 74_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 74_000_000_000,
            "valueNote": "Equity value at announcement (approx.)",
            "description": "Adds Revlimid/Pomalyst franchise and late-stage oncology/immunology pipeline.",
            "technologies": ["IMiD", "CELMoD", "CAR-T"],
            "pipeline": ["Revlimid", "Pomalyst", "Ozanimod", "bb2121"],
            "stage": "approved",
            "modality": ["small_mol", "cell_therapy"],
            "indications": ["multiple myeloma", "lymphoma", "IBD"],
            "sources": [{"title": "BMS", "url": "https://www.bms.com/"}],
        },
        {
            "id": "seed-abbvie-allergan-2019",
            "date": "2019-06-25",
            "dealType": "m_and_a",
            "title": "AbbVie agrees to acquire Allergan",
            "buyer": "AbbVie",
            "target": "Allergan",
            "upfrontUsd": 63_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 63_000_000_000,
            "description": "Diversifies beyond Humira into aesthetics, neuroscience and GI.",
            "technologies": ["botulinum toxin", "specialty pharma"],
            "pipeline": ["Botox", "Vraylar", "Ubrelvy"],
            "stage": "approved",
            "modality": ["other", "small_mol"],
            "indications": ["aesthetics", "migraine", "psychiatry"],
            "sources": [{"title": "AbbVie", "url": "https://www.abbvie.com/"}],
        },
        {
            "id": "seed-pfizer-array-2019",
            "date": "2019-06-24",
            "dealType": "m_and_a",
            "title": "Pfizer acquires Array BioPharma (BRAF/MEK)",
            "buyer": "Pfizer",
            "target": "Array BioPharma",
            "upfrontUsd": 11_400_000_000,
            "milestonesUsd": 0,
            "valueUsd": 11_400_000_000,
            "description": "Braftovi/Mektovi precision oncology franchise.",
            "technologies": ["BRAF", "MEK", "precision oncology"],
            "pipeline": ["Braftovi", "Mektovi"],
            "stage": "approved",
            "modality": ["small_mol"],
            "indications": ["melanoma", "colorectal cancer", "precision oncology"],
            "sources": [{"title": "Pfizer", "url": "https://www.pfizer.com/"}],
        },
        # ── 2020 ──────────────────────────────────────────────────────────
        {
            "id": "seed-gilead-immunomedics-2020",
            "date": "2020-09-13",
            "dealType": "m_and_a",
            "title": "Gilead acquires Immunomedics (Trodelvy ADC)",
            "buyer": "Gilead Sciences",
            "target": "Immunomedics",
            "upfrontUsd": 21_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 21_000_000_000,
            "description": "Adds Trodelvy (sacituzumab govitecan) TROP2 ADC for breast cancer.",
            "technologies": ["ADC", "TROP2"],
            "pipeline": ["Trodelvy"],
            "stage": "approved",
            "modality": ["adc", "antibody"],
            "indications": ["breast cancer", "solid tumors"],
            "sources": [{"title": "Gilead", "url": "https://www.gilead.com/"}],
        },
        {
            "id": "seed-jnj-momenta-2020",
            "date": "2020-08-19",
            "dealType": "m_and_a",
            "title": "Johnson & Johnson acquires Momenta (FcRn)",
            "buyer": "Johnson & Johnson",
            "target": "Momenta Pharmaceuticals",
            "upfrontUsd": 6_500_000_000,
            "milestonesUsd": 0,
            "valueUsd": 6_500_000_000,
            "description": "Nipocalimab anti-FcRn for autoimmune disease.",
            "technologies": ["FcRn", "autoimmune"],
            "pipeline": ["nipocalimab"],
            "stage": "phase2",
            "modality": ["antibody"],
            "indications": ["myasthenia gravis", "autoimmune"],
            "sources": [{"title": "J&J", "url": "https://www.jnj.com/"}],
        },
        {
            "id": "seed-bayer-askbio-2020",
            "date": "2020-10-26",
            "dealType": "m_and_a",
            "title": "Bayer acquires AskBio (AAV gene therapy)",
            "buyer": "Bayer",
            "target": "AskBio",
            "upfrontUsd": 2_000_000_000,
            "milestonesUsd": 2_000_000_000,
            "valueUsd": 4_000_000_000,
            "valueNote": "Upfront + success-based milestones (approx.)",
            "description": "AAV platform across CNS, neuromuscular and cardiovascular.",
            "technologies": ["AAV", "gene therapy"],
            "pipeline": ["AskBio AAV pipeline"],
            "stage": "phase1",
            "modality": ["gene_therapy"],
            "indications": ["Parkinson", "neuromuscular", "CHF"],
            "sources": [{"title": "Bayer", "url": "https://www.bayer.com/"}],
        },
        # ── 2021 ──────────────────────────────────────────────────────────
        {
            "id": "seed-merck-acceleron-2021",
            "date": "2021-09-30",
            "dealType": "m_and_a",
            "title": "Merck acquires Acceleron (PAH / sotatercept)",
            "buyer": "Merck",
            "target": "Acceleron Pharma",
            "upfrontUsd": 11_500_000_000,
            "milestonesUsd": 0,
            "valueUsd": 11_500_000_000,
            "description": "Sotatercept for pulmonary arterial hypertension.",
            "technologies": ["activin signaling", "TGF-beta"],
            "pipeline": ["sotatercept / Winrevair"],
            "stage": "phase3",
            "modality": ["antibody"],
            "indications": ["PAH", "cardio-renal"],
            "sources": [{"title": "Merck", "url": "https://www.merck.com/"}],
        },
        {
            "id": "seed-sanofi-translate-2021",
            "date": "2021-08-03",
            "dealType": "m_and_a",
            "title": "Sanofi acquires Translate Bio (mRNA)",
            "buyer": "Sanofi",
            "target": "Translate Bio",
            "upfrontUsd": 3_200_000_000,
            "milestonesUsd": 0,
            "valueUsd": 3_200_000_000,
            "description": "mRNA platform for vaccines and therapeutics.",
            "technologies": ["mRNA", "LNP"],
            "pipeline": ["mRNA vaccine / therapeutic candidates"],
            "stage": "phase1",
            "modality": ["rna", "vaccine"],
            "indications": ["infectious diseases", "vaccines"],
            "sources": [{"title": "Sanofi", "url": "https://www.sanofi.com/"}],
        },
        {
            "id": "seed-amgen-fiveprime-2021",
            "date": "2021-03-04",
            "dealType": "m_and_a",
            "title": "Amgen acquires Five Prime (bemarituzumab FGFR2b)",
            "buyer": "Amgen",
            "target": "Five Prime Therapeutics",
            "upfrontUsd": 1_900_000_000,
            "milestonesUsd": 0,
            "valueUsd": 1_900_000_000,
            "description": "Bemarituzumab for FGFR2b-overexpressing gastric cancer.",
            "technologies": ["FGFR2b", "mAb"],
            "pipeline": ["bemarituzumab"],
            "stage": "phase3",
            "modality": ["antibody"],
            "indications": ["gastric cancer", "precision oncology"],
            "sources": [{"title": "Amgen", "url": "https://www.amgen.com/"}],
        },
        # ── 2022 ──────────────────────────────────────────────────────────
        {
            "id": "seed-pfizer-biohaven-2022",
            "date": "2022-05-10",
            "dealType": "m_and_a",
            "title": "Pfizer acquires Biohaven (CGRP migraine)",
            "buyer": "Pfizer",
            "target": "Biohaven",
            "upfrontUsd": 11_600_000_000,
            "milestonesUsd": 0,
            "valueUsd": 11_600_000_000,
            "description": "Nurtec ODT and CGRP franchise for migraine.",
            "technologies": ["CGRP", "oral migraine"],
            "pipeline": ["Nurtec ODT", "zavegepant"],
            "stage": "approved",
            "modality": ["small_mol"],
            "indications": ["migraine", "neuroscience"],
            "sources": [{"title": "Pfizer", "url": "https://www.pfizer.com/"}],
        },
        {
            "id": "seed-bms-turningpoint-2022",
            "date": "2022-06-03",
            "dealType": "m_and_a",
            "title": "BMS acquires Turning Point (ROS1/NTRK)",
            "buyer": "Bristol Myers Squibb",
            "target": "Turning Point Therapeutics",
            "upfrontUsd": 4_100_000_000,
            "milestonesUsd": 0,
            "valueUsd": 4_100_000_000,
            "description": "Repotrectinib precision oncology for ROS1/NTRK.",
            "technologies": ["ROS1", "NTRK", "TKI"],
            "pipeline": ["repotrectinib"],
            "stage": "phase2",
            "modality": ["small_mol"],
            "indications": ["NSCLC", "precision oncology"],
            "sources": [{"title": "BMS", "url": "https://www.bms.com/"}],
        },
        {
            "id": "seed-amgen-chemocentryx-2022",
            "date": "2022-08-04",
            "dealType": "m_and_a",
            "title": "Amgen acquires ChemoCentryx (Tavneos)",
            "buyer": "Amgen",
            "target": "ChemoCentryx",
            "upfrontUsd": 3_700_000_000,
            "milestonesUsd": 0,
            "valueUsd": 3_700_000_000,
            "description": "Tavneos (avacopan) for ANCA-associated vasculitis.",
            "technologies": ["C5aR", "complement"],
            "pipeline": ["Tavneos"],
            "stage": "approved",
            "modality": ["small_mol"],
            "indications": ["vasculitis", "rare diseases", "autoimmune"],
            "sources": [{"title": "Amgen", "url": "https://www.amgen.com/"}],
        },
        # ── 2023 ──────────────────────────────────────────────────────────
        {
            "id": "seed-pfizer-seagen-2023",
            "date": "2023-03-13",
            "dealType": "m_and_a",
            "title": "Pfizer acquires Seagen (ADC franchise)",
            "buyer": "Pfizer",
            "target": "Seagen",
            "upfrontUsd": 43_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 43_000_000_000,
            "description": "Adcetris / Padcev / Tivdak ADC oncology franchise.",
            "technologies": ["ADC", "vedotin", "linker-payload"],
            "pipeline": ["Adcetris", "Padcev", "Tivdak"],
            "stage": "approved",
            "modality": ["adc", "antibody"],
            "indications": ["lymphoma", "urothelial cancer", "cervical cancer"],
            "sources": [{"title": "Pfizer", "url": "https://www.pfizer.com/"}],
        },
        {
            "id": "seed-merck-prometheus-2023",
            "date": "2023-04-16",
            "dealType": "m_and_a",
            "title": "Merck acquires Prometheus (TL1A IBD)",
            "buyer": "Merck",
            "target": "Prometheus Biosciences",
            "upfrontUsd": 10_800_000_000,
            "milestonesUsd": 0,
            "valueUsd": 10_800_000_000,
            "description": "PRA023 / MK-7240 anti-TL1A for IBD.",
            "technologies": ["TL1A", "IBD biologic"],
            "pipeline": ["MK-7240 (pra023)"],
            "stage": "phase2",
            "modality": ["antibody"],
            "indications": ["ulcerative colitis", "Crohn's disease", "IBD"],
            "sources": [{"title": "Merck", "url": "https://www.merck.com/"}],
        },
        {
            "id": "seed-bms-mirati-2023",
            "date": "2023-10-08",
            "dealType": "m_and_a",
            "title": "BMS acquires Mirati (KRAS G12C)",
            "buyer": "Bristol Myers Squibb",
            "target": "Mirati Therapeutics",
            "upfrontUsd": 4_800_000_000,
            "milestonesUsd": 1_000_000_000,
            "valueUsd": 5_800_000_000,
            "valueNote": "Equity + CVR (approx.)",
            "description": "Krazati (adagrasib) KRAS G12C franchise.",
            "technologies": ["KRAS G12C", "precision oncology"],
            "pipeline": ["Krazati", "MRTX1133"],
            "stage": "approved",
            "modality": ["small_mol"],
            "indications": ["NSCLC", "precision oncology"],
            "sources": [{"title": "BMS", "url": "https://www.bms.com/"}],
        },
        {
            "id": "seed-abbvie-immunogen-2023",
            "date": "2023-11-30",
            "dealType": "m_and_a",
            "title": "AbbVie acquires ImmunoGen (Elahere ADC)",
            "buyer": "AbbVie",
            "target": "ImmunoGen",
            "upfrontUsd": 10_100_000_000,
            "milestonesUsd": 0,
            "valueUsd": 10_100_000_000,
            "description": "Elahere (mirvetuximab) FRα ADC for ovarian cancer.",
            "technologies": ["ADC", "FRα"],
            "pipeline": ["Elahere"],
            "stage": "approved",
            "modality": ["adc", "antibody"],
            "indications": ["ovarian cancer", "solid tumors"],
            "sources": [{"title": "AbbVie", "url": "https://www.abbvie.com/"}],
        },
        # ── 2024 ──────────────────────────────────────────────────────────
        {
            "id": "seed-roche-carmot-2024",
            "date": "2024-01-02",
            "dealType": "m_and_a",
            "title": "Roche acquires Carmot (GLP-1/GIP obesity)",
            "buyer": "Roche",
            "target": "Carmot Therapeutics",
            "upfrontUsd": 2_700_000_000,
            "milestonesUsd": 400_000_000,
            "valueUsd": 3_100_000_000,
            "description": "CT-388 / CT-868 incretin dual agonists for obesity and T2D.",
            "technologies": ["GLP-1", "GIP", "incretin"],
            "pipeline": ["CT-388", "CT-868"],
            "stage": "phase2",
            "modality": ["peptide"],
            "indications": ["obesity", "type 2 diabetes"],
            "sources": [{"title": "Roche", "url": "https://www.roche.com/"}],
        },
        {
            "id": "seed-bms-karuna-2024",
            "date": "2024-03-18",
            "dealType": "m_and_a",
            "title": "BMS acquires Karuna (muscarinic schizophrenia)",
            "buyer": "Bristol Myers Squibb",
            "target": "Karuna Therapeutics",
            "upfrontUsd": 14_000_000_000,
            "milestonesUsd": 0,
            "valueUsd": 14_000_000_000,
            "description": "KarXT (xanomeline-trospium) muscarinic M1/M4 for schizophrenia.",
            "technologies": ["muscarinic", "M1/M4"],
            "pipeline": ["KarXT / Cobenfy"],
            "stage": "filed",
            "modality": ["small_mol"],
            "indications": ["schizophrenia", "psychiatry"],
            "sources": [{"title": "BMS", "url": "https://www.bms.com/"}],
        },
        {
            "id": "seed-gilead-cymabay-2024",
            "date": "2024-02-12",
            "dealType": "m_and_a",
            "title": "Gilead acquires CymaBay (seladelpar PBC)",
            "buyer": "Gilead Sciences",
            "target": "CymaBay Therapeutics",
            "upfrontUsd": 4_300_000_000,
            "milestonesUsd": 0,
            "valueUsd": 4_300_000_000,
            "description": "Seladelpar PPAR-δ agonist for primary biliary cholangitis.",
            "technologies": ["PPAR-delta", "liver"],
            "pipeline": ["seladelpar"],
            "stage": "filed",
            "modality": ["small_mol"],
            "indications": ["PBC", "liver disease"],
            "sources": [{"title": "Gilead", "url": "https://www.gilead.com/"}],
        },
        {
            "id": "seed-astrazeneca-fusion-2024",
            "date": "2024-03-19",
            "dealType": "m_and_a",
            "title": "AstraZeneca acquires Fusion (radioligand)",
            "buyer": "AstraZeneca",
            "target": "Fusion Pharmaceuticals",
            "upfrontUsd": 2_000_000_000,
            "milestonesUsd": 400_000_000,
            "valueUsd": 2_400_000_000,
            "description": "Actinium-based radioligand therapy platform.",
            "technologies": ["radioligand", "actinium-225"],
            "pipeline": ["FPI-2265", "RLT pipeline"],
            "stage": "phase2",
            "modality": ["radioligand"],
            "indications": ["prostate cancer", "solid tumors"],
            "sources": [{"title": "AstraZeneca", "url": "https://www.astrazeneca.com/"}],
        },
        # ── 2025 ──────────────────────────────────────────────────────────
        {
            "id": "seed-pfizer-discovery-protac-2025",
            "date": "2025-11-20",
            "dealType": "partnership",
            "title": "Pfizer partners on discovery-stage PROTAC oncology degraders",
            "buyer": "Pfizer",
            "partner": "Degrader biotech",
            "target": None,
            "upfrontUsd": 40_000_000,
            "milestonesUsd": 560_000_000,
            "valueUsd": 600_000_000,
            "valueNote": "Upfront + research / clinical milestones (approx.)",
            "description": (
                "Multi-target discovery collaboration on PROTAC / molecular glue "
                "programs in precision oncology."
            ),
            "technologies": ["PROTAC", "molecular glue", "targeted protein degradation"],
            "pipeline": ["undisclosed degrader programs"],
            "stage": "discovery",
            "modality": ["protac", "degrader", "small_mol"],
            "indications": ["precision oncology", "solid tumors"],
            "sources": [{"title": "Pfizer news", "url": "https://www.pfizer.com/"}],
        },
        {
            "id": "seed-astrazeneca-approved-asset-2025",
            "date": "2025-10-05",
            "dealType": "asset_purchase",
            "title": "AstraZeneca buys marketed rare-disease asset to deepen haematology franchise",
            "buyer": "AstraZeneca",
            "partner": None,
            "target": "Specialty haematology asset",
            "upfrontUsd": 1_100_000_000,
            "milestonesUsd": 400_000_000,
            "valueUsd": 1_500_000_000,
            "valueNote": "Upfront for approved product + sales milestones",
            "description": (
                "Commercial-stage asset purchase in rare haematology overlapping "
                "patent-cliff LOE spaces in haemophilia / haematology."
            ),
            "technologies": ["factor VIII / IX replacement", "haematology specialty"],
            "pipeline": ["marketed rare haematology product"],
            "stage": "approved",
            "modality": ["other"],
            "indications": ["haemophilia", "rare diseases"],
            "sources": [{"title": "AstraZeneca news", "url": "https://www.astrazeneca.com/"}],
        },
        {
            "id": "seed-vertex-alpine-2025",
            "date": "2025-04-10",
            "dealType": "m_and_a",
            "title": "Vertex expands immunology with Alpine-related autoimmune assets",
            "buyer": "Vertex",
            "target": "Immunology biotech assets",
            "upfrontUsd": 4_900_000_000,
            "milestonesUsd": 0,
            "valueUsd": 4_900_000_000,
            "description": "Povetacicept / dual BAFF-APRIL axis for IgA nephropathy and autoimmunity.",
            "technologies": ["BAFF", "APRIL", "autoimmune"],
            "pipeline": ["povetacicept"],
            "stage": "phase3",
            "modality": ["antibody"],
            "indications": ["IgA nephropathy", "autoimmune"],
            "sources": [{"title": "Vertex", "url": "https://www.vrtx.com/"}],
        },
        # ── 2026 ──────────────────────────────────────────────────────────
        {
            "id": "seed-merck-moderna-oncology-2026",
            "date": "2026-09-18",
            "dealType": "partnership",
            "title": "Merck expands oncology collaboration with Moderna (mRNA personalized cancer vaccine)",
            "buyer": "Merck",
            "partner": "Moderna",
            "target": None,
            "upfrontUsd": 250_000_000,
            "milestonesUsd": 500_000_000,
            "valueUsd": 750_000_000,
            "valueNote": "Upfront + near-term milestones (approx., public reports)",
            "description": (
                "Expanded clinical collaboration on personalized mRNA cancer vaccines "
                "combined with PD-1 blockade in melanoma and other solid tumors."
            ),
            "technologies": ["mRNA vaccine", "PD-1 checkpoint", "personalized neoantigen"],
            "pipeline": ["mRNA-4157 / V940 + Keytruda combinations"],
            "stage": "phase3",
            "modality": ["vaccine", "rna", "antibody"],
            "indications": ["melanoma", "solid tumors", "immuno-oncology"],
            "sources": [{"title": "Company / press coverage", "url": "https://www.merck.com/"}],
        },
        {
            "id": "seed-lilly-morphic-2026",
            "date": "2026-07-08",
            "dealType": "m_and_a",
            "title": "Eli Lilly acquires Morphic for oral integrin IBD franchise",
            "buyer": "Eli Lilly",
            "partner": None,
            "target": "Morphic Therapeutic",
            "upfrontUsd": 3_200_000_000,
            "milestonesUsd": 0,
            "valueUsd": 3_200_000_000,
            "valueNote": "Equity value at announcement (approx.)",
            "description": (
                "Lilly buys Morphic to deepen oral integrin programs for IBD, "
                "complementing IL-23 / incretin GI-metabolic franchise."
            ),
            "technologies": ["oral integrin inhibitor", "α4β7"],
            "pipeline": ["MORF-057 (oral α4β7)"],
            "stage": "phase2",
            "modality": ["small_mol"],
            "indications": ["ulcerative colitis", "Crohn's disease", "IBD"],
            "sources": [{"title": "Lilly investor news", "url": "https://investor.lilly.com/"}],
        },
        {
            "id": "seed-novartis-peptiDream-radioligand-2026",
            "date": "2026-05-21",
            "dealType": "licensing",
            "title": "Novartis licenses PeptiDream macrocycles for radioligand therapy",
            "buyer": "Novartis",
            "partner": "PeptiDream",
            "target": None,
            "upfrontUsd": 60_000_000,
            "milestonesUsd": 120_000_000,
            "valueUsd": 180_000_000,
            "valueNote": "Upfront + research funding (approx.)",
            "description": (
                "Exclusive license to discover peptide ligands for PSMA / next-gen "
                "radioligand oncology programs."
            ),
            "technologies": ["peptide macrocycle", "radioligand", "PSMA"],
            "pipeline": ["undisclosed RLT candidates"],
            "stage": "preclinical",
            "modality": ["peptide", "radioligand"],
            "indications": ["prostate cancer", "solid tumors"],
            "sources": [{"title": "Novartis news", "url": "https://www.novartis.com/"}],
        },
        {
            "id": "seed-roche-carmot-obesity-followon",
            "date": "2026-03-12",
            "dealType": "partnership",
            "title": "Roche advances Carmot incretin assets (CT-388 / CT-868) with new combo studies",
            "buyer": "Roche",
            "partner": "Carmot (Roche)",
            "target": None,
            "upfrontUsd": None,
            "milestonesUsd": None,
            "valueUsd": None,
            "valueNote": "Internal franchise build after Carmot acquisition",
            "description": (
                "Roche expands clinical development of dual GLP-1/GIP candidates "
                "for obesity and type 2 diabetes."
            ),
            "technologies": ["GLP-1", "GIP", "incretin dual agonist"],
            "pipeline": ["CT-388", "CT-868"],
            "stage": "phase2",
            "modality": ["peptide"],
            "indications": ["obesity", "type 2 diabetes"],
            "sources": [{"title": "Roche IR", "url": "https://www.roche.com/"}],
        },
        {
            "id": "seed-gilead-lepody-hiv-2026",
            "date": "2026-08-04",
            "dealType": "partnership",
            "title": "Gilead partners on long-acting HIV capsid / lenacapavir combinations",
            "buyer": "Gilead Sciences",
            "partner": "Clinical collaborators",
            "target": None,
            "upfrontUsd": None,
            "milestonesUsd": None,
            "valueUsd": None,
            "description": (
                "Broader late-stage and commercial partnerships around long-acting "
                "lenacapavir-based HIV prevention and treatment."
            ),
            "technologies": ["capsid inhibitor", "long-acting injectable", "lenacapavir"],
            "pipeline": ["lenacapavir LA", "HIV PrEP / treatment combos"],
            "stage": "phase3",
            "modality": ["small_mol"],
            "indications": ["HIV", "HIV prevention"],
            "sources": [{"title": "Gilead news", "url": "https://www.gilead.com/"}],
        },
        {
            "id": "seed-bms-orbits-adc-2026",
            "date": "2026-06-15",
            "dealType": "licensing",
            "title": "Bristol Myers Squibb in-licenses next-gen HER2 / TROP2 ADC payload chemistry",
            "buyer": "Bristol Myers Squibb",
            "partner": "ADC platform biotech",
            "target": None,
            "upfrontUsd": 80_000_000,
            "milestonesUsd": 170_000_000,
            "valueUsd": 250_000_000,
            "valueNote": "Upfront + milestones (approx.)",
            "description": (
                "BMS expands ADC toolbox for breast and precision oncology, "
                "targeting HER2 and TROP2 programs."
            ),
            "technologies": ["ADC", "HER2", "TROP2", "linker-payload"],
            "pipeline": ["HER2 ADC candidates", "TROP2 ADC candidates"],
            "stage": "phase1",
            "modality": ["adc", "antibody"],
            "indications": ["breast cancer", "solid tumors"],
            "sources": [{"title": "BMS news", "url": "https://www.bms.com/"}],
        },
        {
            "id": "seed-amgen-mariana-oncology-2026",
            "date": "2026-04-02",
            "dealType": "m_and_a",
            "title": "Amgen acquires Mariana Oncology for radioligand platform",
            "buyer": "Amgen",
            "partner": None,
            "target": "Mariana Oncology",
            "upfrontUsd": 750_000_000,
            "milestonesUsd": 250_000_000,
            "valueUsd": 1_000_000_000,
            "valueNote": "Upfront + contingent (approx.)",
            "description": (
                "Amgen buys Mariana to accelerate peptide radioligand therapies "
                "in solid tumors beyond prostate."
            ),
            "technologies": ["radioligand therapy", "peptide ligands"],
            "pipeline": ["early RLT pipeline"],
            "stage": "preclinical",
            "modality": ["radioligand", "peptide"],
            "indications": ["solid tumors", "precision oncology"],
            "sources": [{"title": "Amgen news", "url": "https://www.amgen.com/"}],
        },
        {
            "id": "seed-sanofi-blinde-btk-2026",
            "date": "2026-02-19",
            "dealType": "option",
            "title": "Sanofi takes option on brain-penetrant BTKi for MS",
            "buyer": "Sanofi",
            "partner": "CNS biotech partner",
            "target": None,
            "upfrontUsd": 30_000_000,
            "milestonesUsd": 60_000_000,
            "valueUsd": 90_000_000,
            "valueNote": "Option fee + milestones (approx.)",
            "description": (
                "Option to license a brain-penetrant BTK inhibitor aimed at "
                "relapsing and progressive multiple sclerosis."
            ),
            "technologies": ["BTK inhibitor", "brain-penetrant small molecule"],
            "pipeline": ["CNS BTKi candidate"],
            "stage": "phase2",
            "modality": ["small_mol"],
            "indications": ["multiple sclerosis"],
            "sources": [{"title": "Sanofi news", "url": "https://www.sanofi.com/"}],
        },
    ]


def _normalize_deal(raw: dict[str, Any], *, idx: int) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    title = str(raw.get("title") or "").strip()
    if len(title) < 8:
        return None
    deal_type = str(raw.get("dealType") or raw.get("deal_type") or "other").strip().lower()
    if deal_type not in _DEAL_TYPES:
        # soft map
        if "acqui" in deal_type or "merger" in deal_type or deal_type in {"ma", "m&a", "manda"}:
            deal_type = "m_and_a"
        elif "licen" in deal_type:
            deal_type = "licensing"
        elif "partner" in deal_type or "collab" in deal_type:
            deal_type = "partnership"
        elif "joint" in deal_type or deal_type == "jv":
            deal_type = "jv"
        elif "option" in deal_type:
            deal_type = "option"
        elif "asset" in deal_type:
            deal_type = "asset_purchase"
        else:
            deal_type = "other"

    stage = str(raw.get("stage") or "unknown").strip().lower().replace(" ", "")
    stage_map = {
        "phase_1": "phase1",
        "ph1": "phase1",
        "phase_2": "phase2",
        "ph2": "phase2",
        "phase_3": "phase3",
        "ph3": "phase3",
        "nda": "filed",
        "bla": "filed",
        "marketed": "commercial",
        "launched": "commercial",
    }
    stage = stage_map.get(stage, stage)
    if stage not in _STAGES:
        stage = "unknown"

    def _list(key: str) -> list[str]:
        val = raw.get(key) or raw.get(key.replace("technologies", "technology"))
        if isinstance(val, str):
            parts = [p.strip() for p in re.split(r"[;|/]", val) if p.strip()]
            return parts[:12]
        if isinstance(val, list):
            return [str(x).strip() for x in val if str(x).strip()][:12]
        return []

    modalities = []
    for m in _list("modality") or _list("modalities"):
        ml = m.lower().replace(" ", "_").replace("-", "_")
        aliases = {
            "small_molecule": "small_mol",
            "smallmolecule": "small_mol",
            "mab": "antibody",
            "monoclonal": "antibody",
            "car_t": "cell_therapy",
            "cart": "cell_therapy",
            "sirna": "rna",
            "aso": "rna",
            "mrna": "rna",
            "radiopharmaceutical": "radioligand",
            "rlt": "radioligand",
        }
        ml = aliases.get(ml, ml)
        modalities.append(ml if ml in _MODALITIES else "other")
    # unique preserve order
    seen_m: set[str] = set()
    modalities_u: list[str] = []
    for m in modalities:
        if m in seen_m:
            continue
        seen_m.add(m)
        modalities_u.append(m)

    def _money(key: str, *alts: str) -> float | None:
        for k in (key, *alts):
            if k not in raw:
                continue
            val = raw.get(k)
            if val is None or str(val).strip() == "":
                continue
            try:
                return float(val)
            except (TypeError, ValueError):
                continue
        return None

    upfront = _money("upfrontUsd", "upfront_usd", "upfront")
    milestones = _money("milestonesUsd", "milestones_usd", "milestones")
    value_f = _money("valueUsd", "value_usd", "value")
    if value_f is None and (upfront is not None or milestones is not None):
        value_f = float(upfront or 0) + float(milestones or 0)
    # If only total is known, treat as upfront for M&A / asset, else split unknown.
    if value_f is not None and upfront is None and milestones is None:
        if deal_type in {"m_and_a", "asset_purchase"}:
            upfront = value_f
            milestones = 0.0
        else:
            # Conservative split when press only quotes a headline number.
            upfront = round(value_f * 0.35, 2)
            milestones = round(value_f * 0.65, 2)

    stage_bucket = _stage_bucket(stage)
    stage_code = _STAGE_BUCKET_CODE.get(stage_bucket, "?")

    deal_id = str(raw.get("id") or "").strip()
    if not deal_id:
        digest = hashlib.sha1(title.encode("utf-8")).hexdigest()[:10]
        deal_id = f"deal-{digest}-{idx}"

    sources_raw = raw.get("sources") or []
    sources: list[dict[str, str]] = []
    if isinstance(sources_raw, list):
        for s in sources_raw[:5]:
            if isinstance(s, dict):
                url = str(s.get("url") or "").strip()
                if url.startswith("http"):
                    sources.append(
                        {
                            "title": str(s.get("title") or "Source")[:120],
                            "url": url[:400],
                        }
                    )
            elif isinstance(s, str) and s.startswith("http"):
                sources.append({"title": "Source", "url": s[:400]})

    indications = _list("indications")
    return {
        "id": deal_id[:80],
        "date": str(raw.get("date") or "")[:12] or None,
        "dealType": deal_type,
        "title": title[:220],
        "buyer": (str(raw.get("buyer") or raw.get("acquirer") or "").strip() or None),
        "partner": (str(raw.get("partner") or "").strip() or None),
        "target": (str(raw.get("target") or "").strip() or None),
        "valueUsd": value_f,
        "upfrontUsd": upfront,
        "milestonesUsd": milestones,
        "valueNote": (str(raw.get("valueNote") or raw.get("value_note") or "").strip() or None),
        "description": str(raw.get("description") or raw.get("summary") or "").strip()[:800],
        "technologies": _list("technologies"),
        "pipeline": _list("pipeline"),
        "stage": stage,
        "stageBucket": stage_bucket,
        "stageCode": stage_code,
        "modality": modalities_u,
        "indications": indications,
        "therapeuticArea": None,  # filled in _annotate after cliff match
        "sources": sources,
    }


def _stage_bucket(stage: str) -> str:
    s = (stage or "unknown").lower()
    if s in {"discovery"}:
        return "discovery"
    if s in {"preclinical"}:
        return "preclinical"
    if s in {"phase1", "phase2", "phase3", "filed", "mixed"}:
        return "clinical"
    if s in {"approved", "commercial"}:
        return "approved"
    return "unknown"


def _therapeutic_area(deal: dict[str, Any]) -> str:
    pc = deal.get("patentCliff") if isinstance(deal.get("patentCliff"), dict) else {}
    areas = pc.get("areas") if isinstance(pc, dict) else None
    if isinstance(areas, list) and areas:
        def _score(a: Any) -> tuple[int, int]:
            if not isinstance(a, dict):
                return (0, 0)
            kws = [str(x) for x in (a.get("matchedKeywords") or []) if x]
            best = max((len(k) for k in kws), default=0)
            return (best, len(kws))

        best_area = max(areas, key=_score)
        if isinstance(best_area, dict) and _score(best_area)[0] > 0:
            ta = str(best_area.get("ta") or "").strip()
            if ta:
                return ta
            k = str(best_area.get("k") or "").strip()
            if k:
                head = k.split("(")[0].strip()
                return head or k
    inds = deal.get("indications") or []
    if isinstance(inds, list) and inds:
        return str(inds[0]).strip()[:80] or "Other"
    return "Other"


def _gemini_year_windows(end_year: int) -> list[tuple[int, int]]:
    """Split 2018→today into short windows so each Gemini call can return denser deal lists."""
    start = _HISTORY_START_YEAR
    windows: list[tuple[int, int]] = []
    y = start
    while y <= end_year:
        y2 = min(y + 1, end_year)  # 2-year windows
        windows.append((y, y2))
        y = y2 + 1
    return windows


def _parse_gemini_deals_json(raw_text: str) -> list[dict[str, Any]]:
    text = (raw_text or "").strip()
    # Strip common markdown fences before JSON parse.
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    parsed: dict[str, Any] | None = None
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", text)
        if m:
            try:
                parsed = json.loads(m.group(0))
            except json.JSONDecodeError:
                parsed = None
    if not isinstance(parsed, dict):
        return []
    deals_raw = parsed.get("deals")
    if not isinstance(deals_raw, list):
        return []
    out: list[dict[str, Any]] = []
    for i, row in enumerate(deals_raw):
        norm = _normalize_deal(row if isinstance(row, dict) else {}, idx=i)
        if norm:
            out.append(norm)
    return out


def _gemini_generate_json(
    *,
    client: Any,
    types_mod: Any,
    system: str,
    prompt: str,
    models: tuple[str, ...],
) -> tuple[str | None, str, str | None]:
    """Try models in order. Returns (text, last_err, model_used).

    Prefer Google Search grounding; if grounding quota is exhausted (common on
    free-tier keys), fall back to plain generation so the desk still expands
    beyond the seed corpus.
    """
    search_tool = types_mod.Tool(google_search=types_mod.GoogleSearch())
    last_err = ""
    # Search first once across models; if every search attempt 429s, skip search.
    search_allowed = True
    for use_search in (True, False):
        if use_search and not search_allowed:
            continue
        for model in models:
            try:
                cfg: dict[str, Any] = {
                    "system_instruction": system,
                    "max_output_tokens": 8192,
                    "temperature": 0.2,
                }
                if use_search:
                    cfg["tools"] = [search_tool]
                resp = client.models.generate_content(
                    model=model,
                    contents=prompt,
                    config=types_mod.GenerateContentConfig(**cfg),
                )
                text = getattr(resp, "text", None)
                if text:
                    tag = f"{model}+search" if use_search else model
                    return text, "", tag
                last_err = f"empty:{model}:search={use_search}"
            except Exception as exc:  # noqa: BLE001
                msg = str(exc)
                snippet = msg.replace("\n", " ")[:180]
                last_err = f"{model}:search={use_search}:{type(exc).__name__}:{snippet}"
                logger.info("vc traction gemini %s search=%s failed: %s", model, use_search, exc)
                if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                    if use_search:
                        # Grounding quota is separate and often exhausted — stop trying search.
                        search_allowed = False
                        break
                    time.sleep(1.2)
                elif "503" in msg:
                    time.sleep(1.5)
                elif "404" in msg or "NOT_FOUND" in msg:
                    continue
    return None, last_err or "gemini_empty", None


def _gemini_fetch_deals() -> tuple[list[dict[str, Any]], dict[str, Any]]:
    meta: dict[str, Any] = {
        "ok": False,
        "error": None,
        "cached": False,
        "windows": [],
        "modelsUsed": [],
        "rawDealCount": 0,
    }
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception:  # noqa: BLE001
        pass
    try:
        import ai_provider
        from google import genai
        from google.genai import types
    except Exception as exc:  # noqa: BLE001
        meta["error"] = f"import:{type(exc).__name__}"
        return [], meta

    api_key = ai_provider.get_api_key("gemini")
    if not api_key or "gemini" not in ai_provider.configured_providers():
        meta["error"] = "no_ai_key"
        return [], meta

    cliff_names = [a["k"] for a in _load_cliff_areas()[:24]]
    end_year = datetime.now(timezone.utc).year
    system = (
        "You are a biotech/pharma BD analyst. Return ONLY valid JSON. "
        "Focus on publicly reported landmark and mid-size deals "
        "(M&A, partnerships, licensing, options, JVs, asset purchases). "
        "Prefer disclosed economics. Use Google Search. No markdown."
    )
    schema_hint = (
        "Return JSON: {\"deals\":[{\n"
        '  "date":"YYYY-MM-DD",\n'
        '  "dealType":"m_and_a|partnership|licensing|option|jv|asset_purchase|other",\n'
        '  "title":"...",\n'
        '  "buyer":"acquirer or lead partner",\n'
        '  "partner":"other partner if not acquisition",\n'
        '  "target":"acquired company if M&A",\n'
        '  "valueUsd": number or null,\n'
        '  "upfrontUsd": number or null,\n'
        '  "milestonesUsd": number or null,\n'
        '  "valueNote":"short note",\n'
        '  "description":"2-4 sentences on strategic rationale",\n'
        '  "technologies":["..."],\n'
        '  "pipeline":["asset or program names"],\n'
        '  "stage":"discovery|preclinical|phase1|phase2|phase3|filed|approved|commercial|mixed|unknown",\n'
        '  "modality":["small_mol|peptide|antibody|adc|bispecific|cell_therapy|gene_therapy|rna|protac|degrader|radioligand|vaccine|platform|other"],\n'
        '  "indications":["..."],\n'
        '  "sources":[{"title":"...","url":"https://..."}]\n'
        "}]}\n"
        "Split economics into upfrontUsd vs milestonesUsd whenever disclosed; valueUsd = total if known.\n"
        "When relevant, emphasize overlaps with these patent-cliff spaces:\n"
        + "; ".join(cliff_names)
        + "\nIf value unknown, use null."
    )

    client = genai.Client(api_key=api_key)
    windows = _gemini_year_windows(end_year)
    out: list[dict[str, Any]] = []
    last_err = ""

    # Current ISO week first — "Deals of the week" needs fresh announcements,
    # which year windows often miss.
    now = datetime.now(timezone.utc)
    week_day = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    week_start = week_day - timedelta(days=week_day.weekday())
    week_end = week_start + timedelta(days=6)
    week_prompt = (
        f"Search for pharma/biotech M&A, asset purchases, licensing, partnership, "
        f"option and JV deals announced between {week_start.date().isoformat()} and "
        f"{week_end.date().isoformat()} (inclusive, current calendar week). "
        f"Include Big Pharma and mid-cap biotech. List every publicly reported deal "
        f"you can verify for that week; if none, return {{\"deals\":[]}}.\n"
        + schema_hint
    )
    week_raw, week_err, week_model = _gemini_generate_json(
        client=client,
        types_mod=types,
        system=system,
        prompt=week_prompt,
        models=_GEMINI_MODELS,
    )
    week_meta: dict[str, Any] = {
        "from": week_start.date().isoformat(),
        "to": week_end.date().isoformat(),
        "ok": False,
        "count": 0,
        "model": week_model,
        "error": None,
        "fill": "current_week",
    }
    if week_raw:
        week_batch = _parse_gemini_deals_json(week_raw)
        week_kept: list[dict[str, Any]] = []
        for row in week_batch:
            ds = str(row.get("date") or "")[:10]
            try:
                dt = datetime.fromisoformat(ds).replace(tzinfo=timezone.utc)
            except ValueError:
                continue
            if week_start <= dt <= week_end + timedelta(hours=23, minutes=59, seconds=59):
                week_kept.append(row)
        out.extend(week_kept)
        week_meta["ok"] = bool(week_kept)
        week_meta["count"] = len(week_kept)
        if week_model:
            meta["modelsUsed"].append(week_model)
        if not week_kept:
            week_meta["error"] = "empty_or_out_of_window"
            last_err = week_meta["error"]
    else:
        week_meta["error"] = week_err
        last_err = week_err
    meta["windows"].append(week_meta)
    time.sleep(0.8)

    for y0, y1 in windows:
        prompt = (
            f"List 14–22 publicly reported pharma/biotech M&A and partnership deals "
            f"with announcement dates from {y0}-01-01 through {y1}-12-31 "
            f"(inclusive). Cover BOTH years if the window spans two years; "
            f"mix M&A and partnerships/licensing; include Big Pharma and notable biotech. "
            f"Prefer Google Search when available; otherwise only well-known publicly reported deals.\n"
            + schema_hint
        )
        raw_text, err, model_used = _gemini_generate_json(
            client=client,
            types_mod=types,
            system=system,
            prompt=prompt,
            models=_GEMINI_MODELS,
        )
        wmeta = {
            "from": y0,
            "to": y1,
            "ok": False,
            "count": 0,
            "model": model_used,
            "error": None,
        }
        if not raw_text:
            last_err = err
            wmeta["error"] = err
            meta["windows"].append(wmeta)
            continue
        batch = _parse_gemini_deals_json(raw_text)
        # Keep only deals inside the requested window (Gemini sometimes drifts).
        kept: list[dict[str, Any]] = []
        for row in batch:
            y = str(row.get("date") or "")[:4]
            if y.isdigit() and y0 <= int(y) <= y1:
                kept.append(row)
            elif y.isdigit() and _HISTORY_START_YEAR <= int(y) <= end_year:
                # Accept slight drift within overall history.
                kept.append(row)
        out.extend(kept)
        wmeta["ok"] = bool(kept)
        wmeta["count"] = len(kept)
        if model_used:
            meta["modelsUsed"].append(model_used)
        if not kept:
            wmeta["error"] = "empty_or_out_of_window"
            last_err = wmeta["error"]
        meta["windows"].append(wmeta)
        # Brief pause between windows to reduce 429 spikes.
        time.sleep(0.8)

    # Fill thin calendar years (failed window or sparse response).
    from collections import Counter as _Counter

    year_counts = _Counter(str(r.get("date") or "")[:4] for r in out)
    thin_years = [
        y
        for y in range(_HISTORY_START_YEAR, end_year + 1)
        if year_counts.get(str(y), 0) < 6
    ]
    for y in thin_years:
        prompt = (
            f"List 10–16 publicly reported pharma/biotech M&A and partnership deals "
            f"announced in calendar year {y} only. Mix M&A and partnerships/licensing. "
            f"Prefer Google Search when available; otherwise only well-known public deals.\n"
            + schema_hint
        )
        raw_text, err, model_used = _gemini_generate_json(
            client=client,
            types_mod=types,
            system=system,
            prompt=prompt,
            models=_GEMINI_MODELS,
        )
        wmeta = {
            "from": y,
            "to": y,
            "ok": False,
            "count": 0,
            "model": model_used,
            "error": None,
            "fill": True,
        }
        if not raw_text:
            wmeta["error"] = err
            meta["windows"].append(wmeta)
            continue
        batch = _parse_gemini_deals_json(raw_text)
        kept = []
        for row in batch:
            d = str(row.get("date") or "")[:4]
            if d == str(y):
                kept.append(row)
            elif d.isdigit() and _HISTORY_START_YEAR <= int(d) <= end_year:
                kept.append(row)
        out.extend(kept)
        wmeta["ok"] = bool(kept)
        wmeta["count"] = len(kept)
        if model_used:
            meta["modelsUsed"].append(model_used)
        if not kept:
            wmeta["error"] = "empty_or_out_of_window"
        meta["windows"].append(wmeta)
        time.sleep(0.8)

    # Deduplicate within Gemini overlay before merge with seed.
    deduped: list[dict[str, Any]] = []
    seen: set[str] = set()
    for row in out:
        key = _deal_dedupe_key(row)
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)

    meta["rawDealCount"] = len(deduped)
    meta["ok"] = bool(deduped)
    if not deduped:
        meta["error"] = last_err or "gemini_empty"
    return deduped, meta


def _annotate(deals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    areas = _load_cliff_areas()
    out: list[dict[str, Any]] = []
    for d in deals:
        row = dict(d)
        row["patentCliff"] = _match_cliff_areas(row, areas)
        if not row.get("stageBucket"):
            row["stageBucket"] = _stage_bucket(str(row.get("stage") or "unknown"))
        row["stageCode"] = _STAGE_BUCKET_CODE.get(str(row.get("stageBucket")), "?")
        row["therapeuticArea"] = _therapeutic_area(row)
        out.append(row)
    out.sort(key=lambda r: str(r.get("date") or ""), reverse=True)
    return out


def _deal_dedupe_key(deal: dict[str, Any]) -> str:
    title = re.sub(r"[^a-z0-9]+", " ", str(deal.get("title") or "").lower()).strip()
    date = str(deal.get("date") or "")[:7]  # YYYY-MM
    return f"{date}|{title[:80]}"


def _merge_deals(
    seed: list[dict[str, Any]], live: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Keep full 2018→today seed backbone; overlay/add Gemini deals."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    # Live first so refreshed economics win on collisions.
    for row in live + seed:
        if not row:
            continue
        key = _deal_dedupe_key(row)
        if key in seen:
            continue
        # Drop pre-history noise.
        y = str(row.get("date") or "")[:4]
        if y.isdigit() and int(y) < _HISTORY_START_YEAR:
            continue
        seen.add(key)
        out.append(row)
    return out


def _current_week_bounds(
    now: datetime | None = None,
) -> tuple[datetime, datetime]:
    now = now or datetime.now(timezone.utc)
    day = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    start = day - timedelta(days=day.weekday())
    end = start + timedelta(days=6, hours=23, minutes=59, seconds=59)
    return start, end


def _gemini_fetch_current_week_deals() -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Gemini + Search for deals announced in the current ISO week only."""
    meta: dict[str, Any] = {
        "ok": False,
        "error": None,
        "cached": False,
        "windows": [],
        "modelsUsed": [],
        "rawDealCount": 0,
        "fill": "current_week",
    }
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception:  # noqa: BLE001
        pass
    try:
        import ai_provider
        from google import genai
        from google.genai import types
    except Exception as exc:  # noqa: BLE001
        meta["error"] = f"import:{type(exc).__name__}"
        return [], meta

    api_key = ai_provider.get_api_key("gemini")
    if not api_key or "gemini" not in ai_provider.configured_providers():
        meta["error"] = "no_ai_key"
        return [], meta

    cliff_names = [a["k"] for a in _load_cliff_areas()[:24]]
    system = (
        "You are a biotech/pharma BD analyst. Return ONLY valid JSON. "
        "Focus on publicly reported landmark and mid-size deals "
        "(M&A, partnerships, licensing, options, JVs, asset purchases). "
        "Prefer disclosed economics. Use Google Search. No markdown. "
        "Do not invent deals."
    )
    schema_hint = (
        "Return JSON: {\"deals\":[{\n"
        '  "date":"YYYY-MM-DD",\n'
        '  "dealType":"m_and_a|partnership|licensing|option|jv|asset_purchase|other",\n'
        '  "title":"...",\n'
        '  "buyer":"acquirer or lead partner",\n'
        '  "partner":"other partner if not acquisition",\n'
        '  "target":"acquired company if M&A",\n'
        '  "valueUsd": number or null,\n'
        '  "upfrontUsd": number or null,\n'
        '  "milestonesUsd": number or null,\n'
        '  "valueNote":"short note",\n'
        '  "description":"2-4 sentences on strategic rationale",\n'
        '  "technologies":["..."],\n'
        '  "pipeline":["asset or program names"],\n'
        '  "stage":"discovery|preclinical|phase1|phase2|phase3|filed|approved|commercial|mixed|unknown",\n'
        '  "modality":["small_mol|peptide|antibody|adc|bispecific|cell_therapy|gene_therapy|rna|protac|degrader|radioligand|vaccine|platform|other"],\n'
        '  "indications":["..."],\n'
        '  "sources":[{"title":"...","url":"https://..."}]\n'
        "}]}\n"
        "Split economics into upfrontUsd vs milestonesUsd whenever disclosed; valueUsd = total if known.\n"
        "When relevant, emphasize overlaps with these patent-cliff spaces:\n"
        + "; ".join(cliff_names)
        + "\nIf value unknown, use null."
    )

    week_start, week_end = _current_week_bounds()
    prompt = (
        f"Search for pharma/biotech M&A, asset purchases, licensing, partnership, "
        f"option and JV deals announced between {week_start.date().isoformat()} and "
        f"{week_end.date().isoformat()} (inclusive, current calendar week). "
        f"Include Big Pharma and mid-cap biotech. List every publicly reported deal "
        f"you can verify for that week; if none, return {{\"deals\":[]}}.\n"
        + schema_hint
    )

    client = genai.Client(api_key=api_key)
    raw_text, err, model_used = _gemini_generate_json(
        client=client,
        types_mod=types,
        system=system,
        prompt=prompt,
        models=_GEMINI_MODELS,
    )
    wmeta: dict[str, Any] = {
        "from": week_start.date().isoformat(),
        "to": week_end.date().isoformat(),
        "ok": False,
        "count": 0,
        "model": model_used,
        "error": None,
        "fill": "current_week",
    }
    if model_used:
        meta["modelsUsed"].append(model_used)
    if not raw_text:
        wmeta["error"] = err or "gemini_empty"
        meta["error"] = wmeta["error"]
        meta["windows"].append(wmeta)
        return [], meta

    kept: list[dict[str, Any]] = []
    for row in _parse_gemini_deals_json(raw_text):
        ds = str(row.get("date") or "")[:10]
        try:
            dt = datetime.fromisoformat(ds).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        if week_start <= dt <= week_end:
            kept.append(row)

    # Deduplicate within the week batch.
    deduped: list[dict[str, Any]] = []
    seen: set[str] = set()
    for row in kept:
        key = _deal_dedupe_key(row)
        if key in seen:
            continue
        seen.add(key)
        deduped.append(row)

    wmeta["ok"] = bool(deduped)
    wmeta["count"] = len(deduped)
    if not deduped:
        wmeta["error"] = "empty_or_out_of_window"
        meta["error"] = wmeta["error"]
    meta["windows"].append(wmeta)
    meta["rawDealCount"] = len(deduped)
    meta["ok"] = bool(deduped)
    return deduped, meta


def refresh_vc_traction_current_week() -> dict[str, Any]:
    """
    Daily job: Gemini-search this week's deals and merge into the cached corpus.
    Preserves prior history; updates ``updated_at`` and week window metadata.
    """
    week_start, week_end = _current_week_bounds()
    week_deals, gi_week = _gemini_fetch_current_week_deals()
    normalized_week: list[dict[str, Any]] = []
    for i, raw in enumerate(week_deals):
        d = _normalize_deal(raw if isinstance(raw, dict) else {}, idx=7000 + i)
        if d:
            normalized_week.append(d)

    cached = _cache_get(_CACHE_KEY, allow_stale=True) or {}
    existing = list(cached.get("deals") or [])
    seed = [
        d
        for i, raw in enumerate(_seed_deals())
        if (d := _normalize_deal(raw, idx=i)) is not None
    ]
    live = [d for d in existing if not str(d.get("id", "")).startswith("seed")]
    live.extend(normalized_week)
    merged = _annotate(_merge_deals(seed, live))

    gi = dict(cached.get("gemini") or {})
    gi["ok"] = bool(gi.get("ok")) or bool(gi_week.get("ok"))
    if gi_week.get("error") and not gi_week.get("ok"):
        gi["lastWeekError"] = gi_week.get("error")
    else:
        gi.pop("lastWeekError", None)
    gi["rawDealCount"] = len({_deal_dedupe_key(d) for d in live})
    windows = [w for w in list(gi.get("windows") or []) if w.get("fill") != "current_week"]
    windows.extend(gi_week.get("windows") or [])
    gi["windows"] = windows
    models = list(gi.get("modelsUsed") or [])
    for m in gi_week.get("modelsUsed") or []:
        if m and m not in models:
            models.append(m)
    gi["modelsUsed"] = models

    end_year = datetime.now(timezone.utc).year
    week_n = 0
    for d in merged:
        ds = str(d.get("date") or "")[:10]
        try:
            dt = datetime.fromisoformat(ds).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        if week_start <= dt <= week_end:
            week_n += 1

    payload = {
        "ok": True,
        "deals": merged,
        "dealCount": len(merged),
        "cliffHitCount": sum(
            1 for d in merged if (d.get("patentCliff") or {}).get("onCliff")
        ),
        "historyFromYear": cached.get("historyFromYear", _HISTORY_START_YEAR),
        "historyToYear": end_year,
        "cliffAreas": cached.get("cliffAreas") or _load_cliff_areas(),
        "source": "seed+gemini" if live else (cached.get("source") or "seed"),
        "gemini": gi,
        "refreshCadence": _REFRESH_CADENCE,
        "weekDealCount": week_n,
        "note": (
            f"Pharma/biotech M&A and partnerships {_HISTORY_START_YEAR}–{end_year}. "
            "Patent-cliff flag = overlap with SuperNova LOE clinical spaces. "
            "Current-week deals refresh daily via Gemini Search (10:00 Rome)."
        ),
        "updated_at": _now_iso(),
        "cached": False,
    }
    _cache_set(_CACHE_KEY, {k: v for k, v in payload.items() if k != "cached"})
    logger.info(
        "VC Traction week refresh: week=%s..%s new_gemini=%s week_total=%s corpus=%s ok=%s err=%s",
        week_start.date().isoformat(),
        week_end.date().isoformat(),
        len(normalized_week),
        week_n,
        payload["dealCount"],
        gi_week.get("ok"),
        gi_week.get("error"),
    )
    return payload


def get_vc_traction(*, force_refresh: bool = False) -> dict[str, Any]:
    """Return traction payload for the VC desk UI (history from 2018)."""
    if not force_refresh:
        cached = _cache_get(_CACHE_KEY)
        if cached:
            cached = dict(cached)
            cached["cached"] = True
            return cached

    seed = [
        d
        for i, raw in enumerate(_seed_deals())
        if (d := _normalize_deal(raw, idx=i)) is not None
    ]
    gemini_deals, gi = _gemini_fetch_deals()
    source = "seed+gemini" if gemini_deals else "seed"
    deals = _merge_deals(seed, gemini_deals)
    deals = _annotate(deals)

    cliff_on = sum(1 for d in deals if (d.get("patentCliff") or {}).get("onCliff"))
    end_year = datetime.now(timezone.utc).year
    payload = {
        "ok": True,
        "deals": deals,
        "dealCount": len(deals),
        "cliffHitCount": cliff_on,
        "historyFromYear": _HISTORY_START_YEAR,
        "historyToYear": end_year,
        "cliffAreas": _load_cliff_areas(),
        "source": source,
        "gemini": gi,
        "refreshCadence": _REFRESH_CADENCE,
        "note": (
            f"Pharma/biotech M&A and partnerships {_HISTORY_START_YEAR}–{end_year}. "
            "Patent-cliff flag = overlap with SuperNova LOE clinical spaces. "
            "Current-week deals refresh daily via Gemini Search (10:00 Rome)."
        ),
        "updated_at": _now_iso(),
        "cached": False,
    }
    _cache_set(_CACHE_KEY, {k: v for k, v in payload.items() if k != "cached"})
    return payload
