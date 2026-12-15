#!/usr/bin/env python3
"""List researchers with a desk patent estimate but no numbered public filings.

Product cards are 1:1 with public inventor filings (number + title), never with
the founders desk estimate (~N). Use this list to drive OPS enrichment:

  py -u scripts/list_desk_patent_gaps.py
  py -u scripts/enrich_desk_patent_gaps.py --limit 40
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
FOUNDERS = ROOT / "desktop-ui" / "src" / "sheet" / "vi26FoundersDataset.json"
OUT = ROOT / "data" / "patent_desk_gaps.json"
STUB_RE = re.compile(
    r"google patents|espacenet search|inventor portfolio|filings reported",
    re.I,
)


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def real_count(inv: list) -> int:
    n = 0
    for p in inv or []:
        if not isinstance(p, dict):
            continue
        title = str(p.get("title") or "")
        number = str(p.get("number") or "").strip()
        blob = f"{title} {p.get('note') or ''} {number}"
        if STUB_RE.search(blob):
            continue
        if number and title:
            n += 1
    return n


def collect() -> dict:
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    by: dict[str, dict] = {}

    for inst in founders.get("institutes") or []:
        for e in inst.get("experts") or []:
            key = norm(e.get("name") or "")
            if not key:
                continue
            desk = e.get("patents")
            real = real_count(e.get("patentList") or [])
            by[key] = {
                "name": e.get("name"),
                "desk": int(desk) if desk is not None else 0,
                "real": real,
                "source": "founders",
            }

    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for ev in (node.get("evidence") or {}).values():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = norm(person.get("name") or "")
                    if not key:
                        continue
                    real = real_count(person.get("inventorPatents") or [])
                    desk = person.get("patents")
                    cur = by.get(key) or {
                        "name": person.get("name"),
                        "desk": 0,
                        "real": 0,
                        "source": "scout",
                    }
                    cur["real"] = max(int(cur["real"]), real)
                    if desk is not None:
                        cur["desk"] = max(int(cur["desk"]), int(desk) or 0)
                    by[key] = cur

    gap = [r for r in by.values() if r["desk"] >= 2 and r["real"] == 0]
    gap.sort(key=lambda r: (-r["desk"], r["name"] or ""))
    under = [
        r
        for r in by.values()
        if r["desk"] >= 5 and 0 < r["real"] < min(r["desk"], 8)
    ]
    under.sort(key=lambda r: (-(r["desk"] - r["real"]), r["name"] or ""))
    return {
        "gap_desk_no_real": gap,
        "underlinked": under,
        "gap_count": len(gap),
        "under_count": len(under),
    }


def main() -> None:
    payload = collect()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"gap_desk_no_real={payload['gap_count']} underlinked={payload['under_count']} -> {OUT}")
    for r in payload["gap_desk_no_real"][:30]:
        log(f"  {r['desk']:3d} desk | {r['real']} real | {r['name']}")
    names_path = ROOT / "data" / "patent_desk_gap_names.txt"
    names_path.write_text(
        "\n".join(r["name"] for r in payload["gap_desk_no_real"] if r.get("name")) + "\n",
        encoding="utf-8",
    )
    log(f"names -> {names_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
