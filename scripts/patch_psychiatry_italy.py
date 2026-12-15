#!/usr/bin/env python3
"""Replace empty/wrong psychiatry IT nodes with founders-curated Italian psychiatrists."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "desktop-ui" / "src" / "sheet"
SCOUT = SHEET / "nextGenScoutDataset.json"
FOUNDERS = SHEET / "vi26FoundersDataset.json"

RX = re.compile(
    r"schizophren|bipolar|depression|psychiatr|psychosis|antipsych|mood disorder|major depress|suicide",
    re.I,
)


def expert_to_person(e: dict) -> dict:
    focus = e.get("focus") or ""
    title = e.get("title") or "Researcher"
    h = e.get("hIndex")
    pubs = e.get("publications")
    pats = e.get("patents")
    cv = f"{title}. Focus: {focus}."
    if h is not None:
        cv += f" H-index {h}."
    if pubs is not None:
        cv += f" ~{pubs} publications."
    if pats is not None:
        cv += f" ~{pats} patents (desk)."
    head = focus.split(";")[0].strip()[:60] or "Psychiatry"
    person: dict = {
        "name": e["name"],
        "role": title,
        "focus": focus,
        "hIndex": h,
        "publications": pubs,
        "patents": pats,
        "startups": e.get("startups") or [],
        "profileHref": e.get("profileHref"),
        "cvSummary": {"en": cv, "it": cv},
        "products": [
            {
                "name": f"{head} programme",
                "technology": {"en": "Small molecule / CNS", "it": "Small molecule / CNS"},
                "indication": {
                    "en": "Psychiatry (schizophrenia / mood)",
                    "it": "Psichiatria (schizofrenia / umore)",
                },
                "moa": {
                    "en": focus[:160] or "Psychiatric MoA under desk review",
                    "it": focus[:160] or "MoA psichiatrico (desk)",
                },
                "targetProtein": {
                    "en": "CNS / psychiatric targets",
                    "it": "Target CNS / psichiatrici",
                },
                "pathway": {
                    "en": "Neurotransmission / mood circuits",
                    "it": "Neurotrasmissione / circuiti umore",
                },
                "biologicalProcess": {
                    "en": "Therapeutic targeting",
                    "it": "Targeting terapeutico",
                },
                "stage": {
                    "id": "translational",
                    "label": {
                        "en": "Translational / clinical research",
                        "it": "Traslazionale / ricerca clinica",
                    },
                },
            }
        ],
        "correspondingPapers": [],
        "inventorPatents": [],
    }
    for rp in (e.get("recentPublications") or [])[:4]:
        person["correspondingPapers"].append(
            {
                "title": rp.get("title") or "",
                "year": rp.get("year"),
                "href": rp.get("href"),
                "journal": rp.get("venue") or "",
                "note": rp.get("note") or "",
            }
        )
    return person


def main() -> None:
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = json.loads(FOUNDERS.read_text(encoding="utf-8"))

    by_inst: dict[str, dict] = {}
    for inst in founders.get("institutes") or []:
        if inst.get("country") != "it":
            continue
        people = []
        for e in inst.get("experts") or []:
            blob = " ".join([e.get("name", ""), e.get("title", ""), e.get("focus", "")])
            if RX.search(blob):
                people.append(expert_to_person(e))
        if not people:
            continue
        by_inst[inst["name"]] = {
            "institute": inst["name"],
            "country": "it",
            "platforms": ["multi_target_sm", "ai_redesign"],
            "groups": [f"{inst.get('city') or 'IT'} — psychiatry / mood / psychosis"],
            "why": {
                "en": f"Italian psychiatry / mood research node ({inst['name']}) for next-gen MoA BD outreach.",
                "it": f"Nodo italiano di psichiatria / umore ({inst['name']}) per outreach MoA next-gen.",
            },
            "evidence": {
                "multi_target_sm": {
                    "stage": {
                        "id": "translational",
                        "label": {
                            "en": "Translational / clinical",
                            "it": "Traslazionale / clinico",
                        },
                    },
                    "summary": {
                        "en": "Italian psychiatry desk node — founders-curated researchers.",
                        "it": "Nodo desk psichiatria IT — ricercatori curati founders.",
                    },
                    "people": people,
                    "papers": [],
                    "patents": [],
                    "licenses": [],
                }
            },
        }

    print("IT psych institutes:")
    for k, v in by_inst.items():
        n = len(v["evidence"]["multi_target_sm"]["people"])
        print(f"  {k}: {n}")

    lane = next(l for l in scout["lanes"] if l["id"] == "psychiatry")
    uk = [n for n in lane["supply"] if n.get("country") == "uk"]
    lane["supply"] = uk + list(by_inst.values())
    print(
        "supply:",
        [
            (
                n["country"],
                n["institute"],
                len((n.get("evidence") or {}).get("multi_target_sm", {}).get("people") or []),
            )
            for n in lane["supply"]
        ],
    )
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("saved", SCOUT)


if __name__ == "__main__":
    main()
