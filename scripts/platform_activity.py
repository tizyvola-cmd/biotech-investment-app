"""Activity classifier (therapeutics / diagnostics / devices / lab / other).

Python port of desktop-ui classifyActivityFromText — used to filter patent
and paper screens down to therapeutics before desk ingest.
"""
from __future__ import annotations

import re
from typing import Literal

ActivityKind = Literal["therapeutics", "diagnostics", "medical_device", "lab_tools", "other"]

THERAPEUTIC_RE = re.compile(
    r"\b(therapeut|pharma(?:ceutic)?|biopharm|drug|medicin|vaccine|vaccin|antibody|\bmab\b|\badc\b|"
    r"pipeline|clinical[- ]stage|preclinical|\bind\b|\bcta\b|small\s*molecule|oligonucleotide|"
    r"gene\s*therap|cell\s*therap|car-?t|immuno-?onc|agonist|inhibitor|activator|"
    r"protac|degrader|treatment\s+of|patients?\s+with|conjugate|nanoparticle|liposome|"
    r"payload|linker|galnac|sirna|antisense|half[- ]life|pegylat)\b",
    re.I,
)
DIAGNOSTIC_RE = re.compile(
    r"\b(diagnostic|\bdx\b|diagnos|assay|biomarker|companion\s+diagnostic|\bcdx\b|"
    r"screening\s+test|liquid\s+biopsy|imaging\s+(?:agent|device)|in\s+vitro\s+diagnostic|"
    r"\bivd\b|patholog|detect(?:ion|or)?\s+of|point[- ]of[- ]care|\bpoc\b)\b",
    re.I,
)
LAB_TOOL_RE = re.compile(
    r"\b(laboratory|lab\s*tool|lab\s*equip|research\s+tool|reagent|consumable|"
    r"instrument(?:ation)?|analyser|analyzer|spectromet|sequenc(?:er|ing)\s+kit|"
    r"kit\s+for|microfluid|organ[- ]on[- ]chip|culture\s+media|labware)\b",
    re.I,
)
MEDICAL_DEVICE_RE = re.compile(
    r"\b(medical\s+devices?|med[\s-]?tech|implant\w*|stent|catheter|prosthes\w*|"
    r"orthopae?dic|pacemaker|defibrillator|surgical|endoscop\w*|neurostim\w*)\b",
    re.I,
)
# Disease-area cues → therapeutics (mirrors classifyAreaFromText boost).
AREA_RE = re.compile(
    r"\b(cancer|oncolog|tumor|tumour|myeloma|leukemia|lymphoma|alzheimer|parkinson|"
    r"neurodegener|cardiovasc|diabetes|obesit|inflammat|autoimmun|infecti|"
    r"respiratory|asthma|rare\s+disease|ophthalm|vaccine)\b",
    re.I,
)
PLATFORM_TECH_RE = re.compile(
    r"\b(antibody[- ]drug|adc|lipid\s+nanoparticle|\blnp\b|liposome|galnac|"
    r"drug\s+conjugat|cleavable\s+linker|endosomal|blood[- ]brain|"
    r"exosome|fcrn|pegylat|protac|nanobody|payload)\b",
    re.I,
)


def classify_activity_from_text(text: str) -> ActivityKind:
    blob = text or ""
    scores = {
        "therapeutics": 0,
        "diagnostics": 0,
        "medical_device": 0,
        "lab_tools": 0,
        "other": 0,
    }
    if THERAPEUTIC_RE.search(blob):
        scores["therapeutics"] += 3
    if DIAGNOSTIC_RE.search(blob):
        scores["diagnostics"] += 3
    if MEDICAL_DEVICE_RE.search(blob):
        scores["medical_device"] += 3
    if LAB_TOOL_RE.search(blob):
        scores["lab_tools"] += 3
    if re.search(r"\btherapeutics?\b", blob, re.I):
        scores["therapeutics"] += 2
    if re.search(r"\bdiagnostics?\b", blob, re.I):
        scores["diagnostics"] += 2
    if re.search(r"\b(pharma|biopharma)\b", blob, re.I):
        scores["therapeutics"] += 2
    if AREA_RE.search(blob):
        scores["therapeutics"] += 4
    if PLATFORM_TECH_RE.search(blob) and scores["diagnostics"] < 3 and scores["lab_tools"] < 3:
        scores["therapeutics"] += 2

    ranked = sorted(
        ((k, v) for k, v in scores.items() if k != "other"),
        key=lambda kv: kv[1],
        reverse=True,
    )
    if not ranked or ranked[0][1] <= 0:
        return "other"
    if ranked[0][1] < 2:
        return "other"
    best_k, best_v = ranked[0]
    second_v = ranked[1][1] if len(ranked) > 1 else 0
    if best_v == second_v and best_k != "therapeutics" and scores["therapeutics"] == best_v:
        return "therapeutics"
    return best_k  # type: ignore[return-value]


def is_therapeutics(text: str) -> bool:
    return classify_activity_from_text(text) == "therapeutics"
