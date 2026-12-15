"""Six patent-cliff areas used on the UK/IT desk bars (Top 5 LOE + Alzheimer)."""
from __future__ import annotations

import re
from typing import Any

# Same vivid set as desktop-ui STARTUP_AREA_VIVID.
SIX_AREA_IDS = (
    "oncology",
    "cardio_renal",
    "immuno_derm",
    "diabetes_obesity",
    "neuroscience",
    "alzheimer",
)

_AREA_RE: dict[str, re.Pattern[str]] = {
    "alzheimer": re.compile(
        r"\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|"
        r"huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|duchenne|"
        r"myotonic|fshd|dementia|mci\b|trem2|apoe|lecanemab|donanemab|"
        r"brainshuttle|ftld|ftd\b|psp\b)\b",
        re.I,
    ),
    "oncology": re.compile(
        r"\b(cancer|oncolog|tumou?r|neoplasm|haem|heme|myeloma|leukemia|lymphoma|"
        r"melanoma|car-?t|immuno-?onc|solid tumou?r|abnormal\s+cell\s+growth|"
        r"kras|lag-?3|pd-?1|pd-?l1|ctla-?4|checkpoint\s+inhibit|oncogene)\b",
        re.I,
    ),
    "cardio_renal": re.compile(
        r"\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|pah|"
        r"cholesterol|sglt|hypertension|athero|pcsk9|hyperlipid)\b",
        re.I,
    ),
    "immuno_derm": re.compile(
        r"\b(immun\w*|derm\w*|inflam\w*|lupus|psoria\w*|atopic|asthma|copd|"
        r"allergy|autoimmun\w*|rheum\w*|cytokine|tnf|il-\d)\b",
        re.I,
    ),
    "diabetes_obesity": re.compile(
        r"\b(diabetes|obesit|glp|incretin|metabolic|endocrin|insulin|glycaem|"
        r"glycemic|weight\s*loss|nash|masld|mash)\b",
        re.I,
    ),
    "neuroscience": re.compile(
        r"\b(neuro\w*|psychiatr\w*|ms\b|multiple sclerosis|depression|"
        r"schizophren\w*|bipolar|cns|epilep\w*|stroke|seizure|"
        r"cognitive\s+disorder|cognition|gaba\s*a)\b",
        re.I,
    ),
}


def text_in_six_areas(blob: str) -> bool:
    text = str(blob or "")
    if not text.strip():
        return False
    if _AREA_RE["alzheimer"].search(text):
        return True
    for area_id in SIX_AREA_IDS:
        if area_id == "alzheimer":
            continue
        if _AREA_RE[area_id].search(text):
            return True
    return False


def company_blob(row: dict[str, Any]) -> str:
    parts: list[str] = [str(row.get("name") or "")]
    for key in ("indication", "technology", "valueProposition", "pipeline", "ipSummary"):
        value = row.get(key)
        if isinstance(value, dict):
            parts.append(str(value.get("en") or ""))
        elif value:
            parts.append(str(value))
    for key in ("indications", "techHints", "patentTitles", "families"):
        parts.extend(str(x) for x in (row.get(key) or []) if x)
    parts.append(str(row.get("webSnippet") or ""))
    parts.append(str(row.get("therapeuticArea") or row.get("vertical") or ""))
    parts.append(str(row.get("leadCandidate") or ""))
    return " ".join(parts)


def patent_blob(row: dict[str, Any]) -> str:
    parts = [str(row.get("title") or "")]
    for key in ("technology", "indication", "valueProposition", "short", "note"):
        value = row.get(key)
        if isinstance(value, dict):
            parts.append(str(value.get("en") or ""))
    parts.extend(str(x) for x in (row.get("owners") or []) if x)
    return " ".join(parts)


def paper_blob(row: dict[str, Any]) -> str:
    parts = [
        str(row.get("title") or ""),
        str(row.get("abstract") or ""),
        str(row.get("venue") or ""),
    ]
    note = row.get("note")
    if isinstance(note, dict):
        parts.append(str(note.get("en") or ""))
    return " ".join(parts)


def clinical_blob(row: dict[str, Any]) -> str:
    parts = [
        str(row.get("briefTitle") or ""),
        str(row.get("indication") or ""),
        " ".join(str(x) for x in (row.get("conditions") or []) if x),
        " ".join(str(x) for x in (row.get("interventions") or []) if x),
    ]
    return " ".join(parts)
