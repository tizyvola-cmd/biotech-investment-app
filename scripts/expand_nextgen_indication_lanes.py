#!/usr/bin/env python3
"""
Add Next Gen Scout lanes for Top-5 indications that were unmapped (-- ist/-- ric).

Pulls institutes from vi26UkItalyDataset sections and seeds people from
vi26FoundersDataset (top 20). Does not invent PubMed products — those stay
for later enrichment.

Usage:
  py -u scripts/expand_nextgen_indication_lanes.py
"""
from __future__ import annotations

import json
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
UKIT = ROOT / "desktop-ui" / "src" / "sheet" / "vi26UkItalyDataset.json"
FOUNDERS = ROOT / "desktop-ui" / "src" / "sheet" / "vi26FoundersDataset.json"

# New / gap-filling lanes for Top 5 sunburst indications without coverage.
NEW_LANES: list[dict] = [
    {
        "id": "af-vte",
        "cliffKey": "Anticoagulants (FXa inhibitors)",
        "top5Area": "Cardiovascular & renal",
        "top5Names": ["Atrial fibrillation and VTE"],
        "label": {
            "en": "Anticoagulation (AF / VTE)",
            "it": "Anticoagulazione (FA / TEV)",
        },
        "institutes": [
            "University of Oxford · CTSU",
            "Imperial College · NHLI",
            "University of Cambridge · BHF Centre",
            "Centro Cardiologico Monzino, Milano",
            "Università di Padova",
            "Mario Negri, Milano e Bergamo",
        ],
        "platforms": ["multi_target_sm", "ai_redesign"],
        "why": {
            "en": "Factor Xa LOE opens oral FXIa / next-gen anticoagulation and bleeding-sparing strategies.",
            "it": "LOE dei Factor Xa apre FXIa orale / anticoagulazione next-gen e strategie bleeding-sparing.",
        },
    },
    {
        "id": "attr",
        "cliffKey": "Cardiomyopathies (ATTR)",
        "top5Area": "Cardiovascular & renal",
        "top5Names": ["ATTR amyloidosis"],
        "label": {
            "en": "ATTR cardiomyopathy",
            "it": "Cardiomiopatia ATTR",
        },
        "institutes": [
            "UCL · National Amyloidosis Centre",
            "Imperial College · NHLI",
            "Centro Cardiologico Monzino, Milano",
            "Università di Padova",
            "University of Oxford · CTSU",
        ],
        "platforms": ["protein_eng", "multi_target_sm"],
        "why": {
            "en": "World reference centres for ATTR diagnosis and trials after TTR stabilizer LOE.",
            "it": "Centri di riferimento mondiali per diagnosi e trial ATTR dopo LOE degli stabilizzatori TTR.",
        },
    },
    {
        "id": "lipids",
        "cliffKey": "Lipids (PCSK9)",
        "top5Area": "Cardiovascular & renal",
        "top5Names": ["Hypercholesterolaemia"],
        "label": {
            "en": "Lipids (PCSK9 / next)",
            "it": "Lipidi (PCSK9 / next)",
        },
        "institutes": [
            "University of Cambridge · BHF Centre",
            "University of Oxford · CTSU",
            "Imperial College · NHLI",
            "Centro Cardiologico Monzino, Milano",
            "Mario Negri, Milano e Bergamo",
        ],
        "platforms": ["multi_target_sm", "ai_redesign"],
        "why": {
            "en": "Post-PCSK9 lipid biology: oral PCSK9, ANGPTL3, Lp(a) and vascular genetics.",
            "it": "Biologia lipidica post-PCSK9: PCSK9 orale, ANGPTL3, Lp(a) e genetica vascolare.",
        },
    },
    {
        "id": "pah",
        "cliffKey": "Pulmonary arterial hypertension",
        "top5Area": "Cardiovascular & renal",
        "top5Names": ["Pulmonary hypertension"],
        "label": {
            "en": "Pulmonary arterial hypertension",
            "it": "Ipertensione arteriosa polmonare",
        },
        "institutes": [
            "Imperial College · NHLI",
            "University of Cambridge · BHF Centre",
            "Centro Cardiologico Monzino, Milano",
            "Università di Padova",
            "University of Oxford · CTSU",
        ],
        "platforms": ["multi_target_sm", "protein_eng"],
        "why": {
            "en": "PAH reference clinics and vascular biology for next-gen PAH assets after prostacyclin / ERA LOE.",
            "it": "Cliniche di riferimento PAH e biologia vascolare per asset next-gen dopo LOE prostacicline / ERA.",
        },
    },
    {
        "id": "lupus",
        "cliffKey": "Lupus & autoinflammatory diseases",
        "top5Area": "Immunology & dermatology",
        "top5Names": ["Lupus"],
        "label": {
            "en": "Lupus & autoinflammation",
            "it": "Lupus e autoinfiammazione",
        },
        "institutes": [
            "University of Oxford · Kennedy Institute",
            "University of Cambridge · CITIID",
            "Francis Crick Institute",
            "San Raffaele, Milano",
            "Humanitas, Milano",
            "IRCCS Gaslini, Genova",
        ],
        "platforms": ["multi_ab", "protein_eng"],
        "why": {
            "en": "Anti-TNF birthplace + innate immunity / autoinflammation centres for SLE and periodic fever biology.",
            "it": "Culla dell'anti-TNF + centri di immunità innata / autoinfiammazione per SLE e febbri periodiche.",
        },
    },
    {
        "id": "ra",
        "cliffKey": "Rheumatoid arthritis (TNF, JAK)",
        "top5Area": "Immunology & dermatology",
        "top5Names": ["Rheumatoid arthritis"],
        "label": {
            "en": "Rheumatoid arthritis (TNF / JAK)",
            "it": "Artrite reumatoide (TNF / JAK)",
        },
        "institutes": [
            "University of Oxford · Kennedy Institute",
            "University of Cambridge · CITIID",
            "San Raffaele, Milano",
            "Humanitas, Milano",
            "King's College London · St John's",
            "IDI-IRCCS, Roma",
        ],
        "platforms": ["multi_ab", "multi_target_sm"],
        "why": {
            "en": "TNF/JAK LOE in RA: Kennedy lineage plus clinical immunology and dermatology-rheum bridges.",
            "it": "LOE TNF/JAK in AR: lineage Kennedy più immunologia clinica e ponti dermato-reuma.",
        },
    },
    {
        "id": "onc-other",
        "cliffKey": "Immuno-oncology (PD-1/PD-L1, CTLA-4)",  # reuse large onc cliff bucket for ranking
        "top5Area": "Oncology & haem-onc",
        "top5Names": ["Other oncology indications"],
        "label": {
            "en": "Other oncology (broader pool)",
            "it": "Altra oncologia (pool ampio)",
        },
        "institutes": [
            "University of Oxford",
            "Francis Crick Institute",
            "Institute of Cancer Research",
            "IFOM, Milano",
            "Humanitas, Milano",
            "Università degli Studi di Milano",
            "IEO, Milano",
        ],
        "platforms": ["protein_eng", "multi_ab", "ai_redesign"],
        "why": {
            "en": "Broader UK/IT oncology bench for indications outside the four named Top-5 onc slices.",
            "it": "Banco oncologico UK/IT più ampio per indicazioni fuori dalle quattro slice Top-5 nominate.",
        },
    },
    {
        "id": "immuno-other",
        "cliffKey": "Lupus & autoinflammatory diseases",
        "top5Area": "Immunology & dermatology",
        "top5Names": ["Other immunology"],
        "label": {
            "en": "Other immunology",
            "it": "Altra immunologia",
        },
        "institutes": [
            "University of Oxford · Kennedy Institute",
            "Francis Crick Institute",
            "IRCCS Gaslini, Genova",
            "IDI-IRCCS, Roma",
            "San Raffaele, Milano",
            "Humanitas, Milano",
        ],
        "platforms": ["multi_ab", "protein_eng"],
        "why": {
            "en": "Catch-all immunology / inflammation centres for residual LOE outside AD/asthma and psoriasis.",
            "it": "Centri immuno/infiammazione residuali fuori da AD/asma e psoriasi.",
        },
    },
    {
        "id": "cardio-other",
        "cliffKey": "Anticoagulants (FXa inhibitors)",
        "top5Area": "Cardiovascular & renal",
        "top5Names": ["Other cardio-renal"],
        "label": {
            "en": "Other cardio-renal",
            "it": "Altro cardio-renale",
        },
        "institutes": [
            "University of Oxford · CTSU",
            "Imperial College · NHLI",
            "University of Cambridge · BHF Centre",
            "Mario Negri, Milano e Bergamo",
            "Centro Cardiologico Monzino, Milano",
            "Università di Padova",
        ],
        "platforms": ["multi_target_sm", "ai_redesign"],
        "why": {
            "en": "Residual cardio-renal LOE covered by the same UK/IT CV reference network.",
            "it": "LOE cardio-renale residuale coperto dalla stessa rete di riferimento CV UK/IT.",
        },
    },
    {
        "id": "neuro-other",
        "cliffKey": "Multiple sclerosis",
        "top5Area": "Neuroscience & psychiatry",
        "top5Names": ["Other neuro"],
        "label": {
            "en": "Other neuroscience",
            "it": "Altra neuroscienza",
        },
        "institutes": [
            "UCL Queen Square · UK DRI",
            "University of Oxford · Nuffield NDCN",
            "IIT, Genova e Rovereto",
            "Università degli Studi di Milano",
            "San Raffaele, Milano",
        ],
        "platforms": ["protein_eng", "multi_ab"],
        "why": {
            "en": "Broader neuro / antibody-CNS and neurodegeneration pool beyond MS and psychiatry slices.",
            "it": "Pool neuro / Ab-CNS e neurodegenerazione oltre le slice MS e psichiatria.",
        },
    },
    {
        "id": "metabolic-other",
        "cliffKey": "Obesity & diabetes (GLP-1/GIP incretins)",
        "top5Area": "Diabetes & obesity",
        "top5Names": ["Other metabolic"],
        "label": {
            "en": "Other metabolic",
            "it": "Altro metabolico",
        },
        "institutes": [
            "University of Cambridge · MRC MDU",
            "University of Oxford · OCDEM",
            "University of Exeter",
            "Università di Pisa",
            "Università Federico II, Napoli",
            "San Raffaele Diabetes Research Institute",
        ],
        "platforms": ["multi_target_sm", "ai_redesign"],
        "why": {
            "en": "Residual metabolic LOE via the diabetes / obesity reference network.",
            "it": "LOE metabolico residuale via la rete di riferimento diabete / obesità.",
        },
    },
]


def build_node(
    name: str,
    country: str,
    platforms: list[str],
    why: dict,
    strength: str,
    experts: list[dict],
) -> dict:
    # Prefer peptide only if in platform defs — nextGen uses fixed platform ids
    plats = [p for p in platforms if p != "peptide"] or ["multi_target_sm"]
    people = []
    for e in experts[:20]:
        people.append(
            {
                "name": e.get("name"),
                "role": e.get("title") or "Researcher",
                "focus": e.get("focus") or "",
                "cvSummary": {
                    "en": f"{e.get('title') or 'Researcher'}. Focus: {e.get('focus') or '—'}. H-index {e.get('hIndex') or '—'}; ~{e.get('publications') or '—'} publications (desk/OpenAlex).",
                    "it": f"{e.get('title') or 'Researcher'}. Focus: {e.get('focus') or '—'}. H-index {e.get('hIndex') or '—'}; ~{e.get('publications') or '—'} pubblicazioni (desk/OpenAlex).",
                },
            }
        )
    evidence = {}
    for plat in plats:
        evidence[plat] = {
            "stage": {
                "id": "translational",
                "label": {
                    "en": "Translational / clinical reference",
                    "it": "Traslazionale / riferimento clinico",
                },
            },
            "summary": {
                "en": strength[:280] if strength else why["en"],
                "it": strength[:280] if strength else why["it"],
            },
            "people": people,
            "papers": [],
            "patents": [],
            "licenses": [],
        }
    return {
        "institute": name,
        "country": country,
        "platforms": plats,
        "groups": [f"{p.get('name')} — {p.get('focus') or p.get('role')}" for p in people[:4] if p.get("name")],
        "why": why,
        "evidence": evidence,
    }


def main() -> None:
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    ukit = json.loads(UKIT.read_text(encoding="utf-8"))
    founders = json.loads(FOUNDERS.read_text(encoding="utf-8"))

    row_by_name: dict[str, dict] = {}
    for sec in ukit.get("sections") or []:
        for row in sec.get("rows") or []:
            row_by_name[row["name"]] = row

    founders_by_name = {i["name"]: i for i in founders.get("institutes") or []}
    existing = {l["id"]: l for l in scout.get("lanes") or []}

    mapping_export: dict[str, list[str]] = {}
    added = 0
    updated = 0

    for spec in NEW_LANES:
        supply = []
        for iname in spec["institutes"]:
            row = row_by_name.get(iname)
            if not row:
                print(f"  WARN missing UK/IT row: {iname}", flush=True)
                continue
            fe = founders_by_name.get(iname, {}).get("experts") or []
            supply.append(
                build_node(
                    iname,
                    row["country"],
                    spec["platforms"],
                    spec["why"],
                    row.get("strength") or "",
                    fe,
                )
            )
        lane = {
            "id": spec["id"],
            "cliffKey": spec["cliffKey"],
            "top5Area": spec["top5Area"],
            "label": spec["label"],
            "supply": supply,
        }
        for t5 in spec["top5Names"]:
            mapping_export.setdefault(t5, []).append(spec["id"])

        if spec["id"] in existing:
            # Replace supply / meta for gap lanes we own
            idx = next(i for i, l in enumerate(scout["lanes"]) if l["id"] == spec["id"])
            scout["lanes"][idx] = lane
            updated += 1
            print(f"[update] {spec['id']} institutes={len(supply)}", flush=True)
        else:
            scout["lanes"].append(lane)
            added += 1
            print(f"[add] {spec['id']} institutes={len(supply)}", flush=True)

    scout["asof"] = time.strftime("%Y-%m-%d")
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    map_path = ROOT / "desktop-ui" / "src" / "sheet" / "top5IndicationLaneMap.json"
    # Merge with known primary lanes for already-covered indications
    base = {
        "Immuno-oncology (PD-1/PD-L1)": ["io-pd1"],
        "Multiple myeloma": ["myeloma"],
        "HR+ breast cancer": ["breast-adc"],
        "EGFR-mutant NSCLC": ["precision-onc"],
        "Diabetes, heart failure, kidney (SGLT2)": ["cardio-renal"],
        "Atopic dermatitis, asthma, COPD": ["type2-inflam"],
        "Psoriasis and psoriatic arthritis": ["pso-ibd"],
        "Type 2 diabetes": ["obesity-glp1"],
        "Obesity": ["obesity-glp1"],
        "Multiple sclerosis": ["ms-neuro"],
        "Schizophrenia and bipolar": ["psychiatry"],
        "Major depression": ["psychiatry"],
    }
    base.update(mapping_export)
    map_path.write_text(json.dumps(base, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"[done] added={added} updated={updated} lanes={len(scout['lanes'])}", flush=True)
    print(f"[done] map → {map_path}", flush=True)


if __name__ == "__main__":
    main()
