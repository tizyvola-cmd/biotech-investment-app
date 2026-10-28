"""Tag desk patents with curated spin-off ids and attach startups on profiles.

Uses ``scripts/platform_spinoffs.json`` aliases against patent owners/applicants.
Also merges spin-off entries into inventor ``profiles[].startups`` when the
person is listed on a tagged filing.

Usage:
  py -u scripts/enrich_platforms_desk_spinoffs.py
  py -u scripts/enrich_platforms_desk_spinoffs.py --dry-run
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import platforms_desk as pd  # noqa: E402
from platform_spinoffs import (  # noqa: E402
    load_spinoffs,
    match_spinoff_ids,
    spinoff_by_id,
    startup_entry_from_spinoff,
)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    desk = pd.load_desk()
    patents = list(desk.get("patents") or [])
    profiles = dict(desk.get("profiles") or {})
    seed = {str(r["id"]): r for r in load_spinoffs()}

    tagged = 0
    patent_to_spinoffs: dict[str, list[str]] = {}
    for patent in patents:
        if not isinstance(patent, dict):
            continue
        owners = list(patent.get("owners") or [])
        existing = [str(x) for x in (patent.get("spinoffIds") or []) if x]
        found = match_spinoff_ids(*[str(x) for x in owners], str(patent.get("title") or ""))
        merged: list[str] = []
        seen: set[str] = set()
        for sid in existing + found:
            if sid in seed and sid not in seen:
                seen.add(sid)
                merged.append(sid)
        if merged != existing:
            patent["spinoffIds"] = merged
            tagged += 1
        if merged:
            patent_to_spinoffs[pd.normalize_patent_number(str(patent.get("number") or ""))] = merged

    # Attach startups onto profiles of inventors named on tagged patents.
    profile_updates = 0
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            pid = str(inv.get("id") or "")
            if not pid:
                continue
            linked_ids: list[str] = []
            for num in inv.get("patentNumbers") or []:
                linked_ids.extend(patent_to_spinoffs.get(pd.normalize_patent_number(str(num)), []))
            # unique
            seen_s: set[str] = set()
            uniq = []
            for sid in linked_ids:
                if sid not in seen_s:
                    seen_s.add(sid)
                    uniq.append(sid)
            if not uniq:
                continue
            profile = dict(profiles.get(pid) or {})
            startups = list(profile.get("startups") or [])
            known_names = {str(s.get("name") or "").casefold() for s in startups if isinstance(s, dict)}
            known_ids = {str(s.get("spinoffId") or "") for s in startups if isinstance(s, dict)}
            changed = False
            for sid in uniq:
                row = spinoff_by_id(sid)
                if not row:
                    continue
                name = str(row.get("name") or sid)
                if sid in known_ids or name.casefold() in known_names:
                    continue
                startups.append(startup_entry_from_spinoff(row, founder=False))
                known_names.add(name.casefold())
                known_ids.add(sid)
                changed = True
            if changed or not profile.get("bio"):
                if not profile.get("bio"):
                    # Keep a minimal bio if enrich profiles has not run yet.
                    uni_name = str(uni.get("name") or "")
                    profile["bio"] = {
                        "en": f"{inv.get('name')} appears on the Platforms desk at {uni_name}.",
                        "it": f"{inv.get('name')} compare sul desk Platforms presso {uni_name}.",
                    }
                if profile.get("hIndex") is None:
                    profile.setdefault("hIndex", None)
                if profile.get("works") is None:
                    profile.setdefault("works", None)
                profile.setdefault("openAlexId", profile.get("openAlexId") or "")
                profile["startups"] = startups
                profiles[pid] = profile
                profile_updates += 1

    print(
        f"spinoffs seed={len(seed)} patents_tagged={tagged}/{len(patents)} profiles_updated={profile_updates}",
        flush=True,
    )
    if args.dry_run:
        for num, ids in list(patent_to_spinoffs.items())[:15]:
            print(f"  {num} → {', '.join(ids)}", flush=True)
        return 0

    desk["patents"] = patents
    desk["profiles"] = profiles
    pd.save_desk(desk)
    print(f"saved → {pd.DATA_PATH}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
