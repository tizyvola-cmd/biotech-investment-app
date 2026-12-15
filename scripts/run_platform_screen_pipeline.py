"""Platforms patent screen — two-run pipeline.

Run 1 (keyword-first):
  screen_platform_keyword_first.py
  → keywords → patent hits → keep only UK/IT university assignees
  → _platform_keyword_first_hits.json

Run 2 (university deep search on platform desk + run-1 discoveries):
  screen_platform_ops_patents.py --platform-unis
  → assignee CQL per university already on the Platforms desk (and/or
    discovered in run 1), classified with the same keyword families
  → _platform_ops_hits.json

Optional Google mirror of run 2:
  screen_platform_assignee_patents.py --platform-unis

Does not write the UI desk; review JSON only. Curate survivors into
modalityPlatformPatentScreen.ts by hand.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"


def run(script: str, extra: list[str] | None = None) -> int:
    cmd = [sys.executable, "-u", str(SCRIPTS / script), *(extra or [])]
    print(">", " ".join(cmd), flush=True)
    return subprocess.call(cmd, cwd=str(ROOT))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run1-only", action="store_true")
    parser.add_argument("--run2-only", action="store_true")
    parser.add_argument("--with-google-run2", action="store_true", help="Also run Google Patents assignee deep search")
    parser.add_argument("--fresh", action="store_true", help="Pass --fresh to OPS run 2")
    parser.add_argument(
        "--all-unis",
        action="store_true",
        help="Run 2 against the full UK/IT institute roster (not only desk subset)",
    )
    parser.add_argument(
        "--therapeutics-only",
        action="store_true",
        help="Keep only therapeutics-classified patent hits in run 2",
    )
    parser.add_argument(
        "--days",
        type=int,
        default=None,
        help="Biweekly lookback in days (e.g. 14). Narrows OPS pd>= and skips Run 1 multi-year crawl.",
    )
    args = parser.parse_args()

    do1 = not args.run2_only
    do2 = not args.run1_only
    # Biweekly: skip keyword-first multi-year crawl — OPS run 2/3 with pd last N days only.
    if args.days:
        do1 = False
        do2 = True

    if do1:
        # Prefer Google keyword-first; if rate-limited, fall back to OPS keyword-first.
        code = run("screen_platform_keyword_first.py")
        if code != 0:
            raise SystemExit(code)
        hits_path = SCRIPTS / "_platform_keyword_first_hits.json"
        hits = 0
        if hits_path.exists():
            import json

            hits = len(json.loads(hits_path.read_text(encoding="utf-8")).get("hits") or [])
        if hits == 0:
            print("Run1 Google empty/blocked — falling back to OPS keyword-first", flush=True)
            code = run("screen_platform_keyword_first_ops.py")
            if code != 0:
                raise SystemExit(code)

    if do2:
        if args.all_unis:
            extra = ["--all-unis"]
        else:
            extra = ["--platform-unis"]
        if args.fresh or args.days:
            extra.append("--fresh")
        if args.therapeutics_only:
            extra.append("--therapeutics-only")
        if args.days:
            extra.extend(["--days", str(args.days)])
        code = run("screen_platform_ops_patents.py", extra)
        if code != 0:
            raise SystemExit(code)
        if args.with_google_run2:
            code = run(
                "screen_platform_assignee_patents.py",
                ["--all-unis"] if args.all_unis else ["--platform-unis"],
            )
            if code != 0:
                raise SystemExit(code)

    # Run 3 — curated university spin-off / venture assignees (pa= company).
    spin_extra: list[str] = []
    if args.fresh or args.days:
        spin_extra.append("--fresh")
    if args.days:
        spin_extra.extend(["--days", str(args.days)])
    if (SCRIPTS / "screen_platform_ops_spinoffs.py").is_file():
        code = run("screen_platform_ops_spinoffs.py", spin_extra or None)
        if code != 0:
            print(f"WARN spinoff OPS screen exit {code}", flush=True)

    print("DONE platform screen pipeline", flush=True)


if __name__ == "__main__":
    main()
