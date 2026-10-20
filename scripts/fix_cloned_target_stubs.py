#!/usr/bin/env python3
"""
Detect and clear cloned target-programme stubs (same product/CV on many people),
then enrich each author via OpenAlex (+ optional Gemini).

Usage:
  py -u scripts/fix_cloned_target_stubs.py --lane ra --limit 40
  py -u scripts/fix_cloned_target_stubs.py --dry-run
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def is_cloned_stub(person: dict) -> bool:
    cv = ((person.get("cvSummary") or {}).get("en") or "")
    if re.search(r"OpenAlex UK/IT author on ", cv):
        return True
    products = person.get("products") or []
    if len(products) == 1:
        name = (products[0].get("name") or "").lower()
        tech = ((products[0].get("technology") or {}).get("en") or "")
        if name.endswith("programme") and "Academic" in tech and person.get("hIndex") is None:
            papers = person.get("correspondingPapers") or []
            # cloned stubs often have 0–1 papers and no pmid
            if len(papers) <= 1 and not any(p.get("pmid") for p in papers):
                return True
    return False


def clear_clone(person: dict) -> None:
    """Strip cloned target product; keep identity for OpenAlex enrich."""
    person["products"] = []
    # Drop papers that are just target summary dumps (no pmid)
    papers = person.get("correspondingPapers") or []
    person["correspondingPapers"] = [
        p for p in papers if p.get("pmid") or p.get("href") or p.get("year")
    ]
    person["cvSummary"] = {
        "en": f"OpenAlex author — enriching dossier for {person.get('name')}.",
        "it": f"Autore OpenAlex — arricchimento dossier per {person.get('name')}.",
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lane", default="", help="Only this lane (e.g. ra)")
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-gemini", action="store_true")
    ap.add_argument("--skip-enrich", action="store_true", help="Only clear clones")
    args = ap.parse_args()

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))

    # Count clone product names
    prod_counts: dict[str, int] = defaultdict(int)
    clones: list[tuple[str, str, dict]] = []
    for lane in scout.get("lanes") or []:
        lid = lane.get("id") or ""
        if args.lane and lid != args.lane:
            continue
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    if not is_cloned_stub(person):
                        continue
                    pname = ((person.get("products") or [{}])[0].get("name") or "")
                    if pname:
                        prod_counts[pname] += 1
                    clones.append((lid, node.get("institute") or "", person))

    log(f"cloned_stubs={len(clones)}")
    for pname, n in sorted(prod_counts.items(), key=lambda x: -x[1])[:15]:
        log(f"  clone product x{n}: {pname}")

    if args.dry_run:
        return

    cleared = 0
    names: list[str] = []
    seen: set[str] = set()
    for lid, inst, person in clones:
        clear_clone(person)
        cleared += 1
        nm = person.get("name") or ""
        key = (person.get("openalexId") or nm).lower()
        if key and key not in seen:
            seen.add(key)
            names.append(nm)
        log(f"  clear {lid} · {inst[:40]} · {nm}")

    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"cleared={cleared} unique_authors={len(names)}")

    if args.skip_enrich or not names:
        return

    # Enrich unique authors (OpenAlex + Gemini) via subprocess for clean imports
    import subprocess

    cmd = [
        sys.executable,
        "-u",
        str(ROOT / "scripts" / "enrich_thin_openalex_stubs.py"),
        "--force",
        "--limit",
        str(args.limit),
        "--names",
        *names[: args.limit],
    ]
    if args.lane:
        cmd.extend(["--lane", args.lane])
    if args.no_gemini:
        cmd.append("--no-gemini")
    log("running: " + " ".join(cmd[:8]) + f" … ({len(names[: args.limit])} names)")
    subprocess.check_call(cmd, cwd=str(ROOT))


if __name__ == "__main__":
    main()
