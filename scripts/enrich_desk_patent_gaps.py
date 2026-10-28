#!/usr/bin/env python3
"""Close desk-estimate → product-card gaps via EPO OPS + deep-dive rebuild.

Rule: product cards = 1 per numbered public inventor filing.
A founders desk estimate (~25) alone must never imply 25 product cards.

  py -u scripts/list_desk_patent_gaps.py
  py -u scripts/enrich_desk_patent_gaps.py --limit 40
  py -u scripts/enrich_desk_patent_gaps.py --limit 40 --offset 40
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOUNDERS = ROOT / "desktop-ui" / "src" / "sheet" / "vi26FoundersDataset.json"
CACHE = ROOT / "data" / "ops_patent_cache.json"
GAPS = ROOT / "data" / "patent_desk_gaps.json"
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


def is_real(p: dict) -> bool:
    title = str(p.get("title") or "")
    number = str(p.get("number") or "").strip()
    blob = f"{title} {p.get('note') or ''} {number}"
    if STUB_RE.search(blob):
        return False
    return bool(number and title)


def sync_founders_from_cache(names: set[str]) -> int:
    if not CACHE.is_file() or not FOUNDERS.is_file():
        return 0
    cache = json.loads(CACHE.read_text(encoding="utf-8"))
    founders = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    updated = 0
    for inst in founders.get("institutes") or []:
        for e in inst.get("experts") or []:
            key = norm(e.get("name") or "")
            if key not in names:
                continue
            cached = cache.get(key) or {}
            pats = [p for p in (cached.get("inventorPatents") or []) if is_real(p)]
            if not pats:
                continue
            e["patents"] = len(pats)
            e["patentList"] = [
                {
                    "title": p.get("title"),
                    "year": p.get("year"),
                    "number": p.get("number"),
                    "href": p.get("href"),
                    "note": p.get("note") or "",
                }
                for p in pats
            ]
            updated += 1
    if updated:
        FOUNDERS.write_text(
            json.dumps(founders, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    return updated


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--max-patents", type=int, default=25)
    ap.add_argument("--sleep", type=float, default=6.0)
    ap.add_argument("--skip-ops", action="store_true")
    ap.add_argument("--skip-rebuild", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    # Refresh gap list
    subprocess.check_call([sys.executable, "-u", str(ROOT / "scripts" / "list_desk_patent_gaps.py")])
    payload = json.loads(GAPS.read_text(encoding="utf-8"))
    gap = payload.get("gap_desk_no_real") or []
    batch = gap[args.offset : args.offset + args.limit]
    names = [r["name"] for r in batch if r.get("name")]
    log(f"batch offset={args.offset} limit={args.limit} names={len(names)}")
    if not names:
        log("nothing to enrich")
        return 0

    if not args.skip_ops:
        cmd = [
            sys.executable,
            "-u",
            str(ROOT / "scripts" / "enrich_patents_ops.py"),
            "--force",
            "--max-patents",
            str(args.max_patents),
            "--sleep",
            str(args.sleep),
            "--names",
            *names,
        ]
        if args.dry_run:
            cmd.append("--dry-run")
        log("OPS: " + " ".join(cmd[-8:]))
        subprocess.check_call(cmd)

    if not args.dry_run:
        n = sync_founders_from_cache({norm(n) for n in names})
        log(f"founders patentList synced={n}")

    if not args.skip_rebuild and not args.dry_run:
        subprocess.check_call(
            [sys.executable, "-u", str(ROOT / "scripts" / "rebuild_deepdive_from_patents.py")]
        )

    # Re-list remaining gaps
    subprocess.check_call([sys.executable, "-u", str(ROOT / "scripts" / "list_desk_patent_gaps.py")])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
