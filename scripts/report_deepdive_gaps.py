#!/usr/bin/env python3
"""Recount deep-dive coverage after patent/paper age windows.

Windows (year-only, YEAR_NOW from localtime):
  patents for product cards: year >= NOW-5
  papers for unpublished projects: year >= NOW-2
"""
from __future__ import annotations

import json
import re
import time
from collections import Counter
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


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def real_recent_pats(inv: list) -> int:
    n = 0
    for p in inv or []:
        if not isinstance(p, dict):
            continue
        title = str(p.get("title") or "")
        num = str(p.get("number") or "").strip()
        if STUB.search(f"{title} {p.get('note') or ''} {num}"):
            continue
        if not (num and title):
            continue
        try:
            y = int(p.get("year") or 0)
        except (TypeError, ValueError):
            y = 0
        if y >= PATENT_MIN:
            n += 1
    return n


def main() -> None:
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    by: dict[str, dict] = {}
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for ev in (node.get("evidence") or {}).values():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = norm(person.get("name") or "")
                    if not key:
                        continue
                    prods = person.get("products") or []
                    pub = sum(1 for p in prods if p.get("evidenceOrigin") == "public_patent")
                    proj = sum(
                        1 for p in prods if p.get("evidenceOrigin") == "unpublished_project"
                    )
                    real = real_recent_pats(person.get("inventorPatents") or [])
                    papers = person.get("correspondingPapers") or []
                    recent_papers = sum(1 for p in papers if int(p.get("year") or 0) >= PAPER_MIN)
                    desk = int(person.get("patents") or 0)
                    cur = by.get(key) or {
                        "name": person.get("name"),
                        "copies": 0,
                        "pub": 0,
                        "proj": 0,
                        "real": 0,
                        "recent_papers": 0,
                        "desk": 0,
                    }
                    cur["copies"] += 1
                    cur["pub"] = max(cur["pub"], pub)
                    cur["proj"] = max(cur["proj"], proj)
                    cur["real"] = max(cur["real"], real)
                    cur["recent_papers"] = max(cur["recent_papers"], recent_papers)
                    cur["desk"] = max(cur["desk"], desk)
                    by[key] = cur

    rows = list(by.values())
    empty = [r for r in rows if r["pub"] == 0 and r["proj"] == 0]
    with_asset = [r for r in rows if r["pub"] > 0 or r["proj"] > 0]
    reasons: Counter[str] = Counter()
    for r in empty:
        if r["real"] > 0:
            reasons["D has_recent_patents_but_no_product_card"] += 1
        elif r["desk"] >= 2 and r["recent_papers"] == 0:
            reasons["B desk_estimate_no_recent_OPS_no_recent_paper"] += 1
        elif r["recent_papers"] > 0:
            reasons["C has_papers_<=2y_but_fail_asset_filter_or_not_rebuilt"] += 1
        elif r["desk"] > 0:
            reasons["B2 desk_estimate_only"] += 1
        else:
            reasons["A no_recent_patent_no_recent_paper"] += 1

    print(f"YEAR_NOW={YEAR} PATENT_MIN={PATENT_MIN} PAPER_MIN={PAPER_MIN}")
    print(f"unique people={len(rows)}")
    print(f"with product/project cards={len(with_asset)}")
    print(f"empty unique={len(empty)} empty copies={sum(r['copies'] for r in empty)}")
    print(f"public_patent people={sum(1 for r in rows if r['pub']>0)}")
    print(f"project-only people={sum(1 for r in rows if r['pub']==0 and r['proj']>0)}")
    print("empty reasons:")
    for k, v in reasons.most_common():
        print(f"  {v:5d} {k}")


if __name__ == "__main__":
    main()
