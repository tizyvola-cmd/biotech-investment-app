#!/usr/bin/env python3
"""Recount institute researchers under patents and/or recent high-IF papers."""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
YEAR = time.localtime().tm_year
PAPER_MIN = YEAR - 2
PATENT_MIN = YEAR - 5
STUB = re.compile(
    r"google patents|espacenet search|inventor portfolio|filings reported",
    re.I,
)


def is_high_impact(journal: str | None) -> bool:
    j = (journal or "").strip().lower()
    if not j or j in {"cells", "cancers", "life science alliance"}:
        return False
    if re.search(r"\bpnas\b", j) or re.search(r"proc(?:eedings)?\.?\s+nat(?:iona)?l\.?\s+acad", j):
        return True
    if re.match(r"^nature\b", j) or re.match(r"^nat[\.\s]", j):
        return True
    if re.match(r"^science\b", j) or re.match(r"^sci[\.\s](transl|immunol|adv|signal)", j):
        return True
    if re.match(r"^cell\b", j):
        return True
    if re.match(r"^(cancer|molecular|developmental)\s+cell\b", j):
        return True
    if re.match(r"^immunity\b", j) or re.match(r"^neuron\b", j):
        return True
    return False


def has_patent(person: dict) -> bool:
    if int(person.get("patents") or 0) > 0:
        return True
    for p in person.get("inventorPatents") or []:
        if not isinstance(p, dict):
            continue
        title = str(p.get("title") or "")
        num = str(p.get("number") or "").strip()
        if STUB.search(f"{title} {p.get('note') or ''} {num}"):
            continue
        if num and title:
            return True
    return False


def has_high_if(person: dict) -> bool:
    for p in person.get("correspondingPapers") or []:
        y = int(p.get("year") or 0)
        if y < PAPER_MIN:
            continue
        if is_high_impact(str(p.get("journal") or p.get("venue") or "")):
            return True
    return False


def has_card(person: dict) -> bool:
    return bool(person.get("products"))


def main() -> None:
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    by: dict[str, dict] = {}
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for ev in (node.get("evidence") or {}).values():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = (person.get("name") or "").strip().lower()
                    if not key:
                        continue
                    pat = has_patent(person)
                    hif = has_high_if(person)
                    card = has_card(person)
                    cur = by.get(key) or {
                        "name": person.get("name"),
                        "patent": False,
                        "hif": False,
                        "card": False,
                        "copies": 0,
                    }
                    cur["copies"] += 1
                    cur["patent"] = cur["patent"] or pat
                    cur["hif"] = cur["hif"] or hif
                    cur["card"] = cur["card"] or card
                    by[key] = cur

    rows = list(by.values())
    selected = [r for r in rows if r["patent"] or r["hif"] or r["card"]]
    selected_empty = [r for r in selected if not r["card"]]
    print(f"YEAR={YEAR} PAPER_MIN={PAPER_MIN} PATENT_MIN={PATENT_MIN}")
    print(f"unique in evidence.people={len(rows)}")
    print(f"pass gate (patent OR high-IF<=2y OR existing card)={len(selected)}")
    print(f"  of which with product/project card={len(selected) - len(selected_empty)}")
    print(f"  of which SELECTED but no card yet (true gaps)={len(selected_empty)}")
    print(f"  patent-only selected={sum(1 for r in selected if r['patent'] and not r['hif'])}")
    print(f"  high-IF-only selected={sum(1 for r in selected if r['hif'] and not r['patent'])}")
    print(f"  both={sum(1 for r in selected if r['patent'] and r['hif'])}")
    print(f"excluded by new gate={len(rows) - len(selected)}")


if __name__ == "__main__":
    main()
