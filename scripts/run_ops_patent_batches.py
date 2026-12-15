#!/usr/bin/env python3
"""
Run EPO OPS patent enrich in automatic batches until the problem+openalex
cohort is exhausted (or max_rounds reached).

Usage:
  py -u scripts/run_ops_patent_batches.py
  py -u scripts/run_ops_patent_batches.py --batch-size 50 --sleep 3 --max-rounds 20
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--batch-size", type=int, default=20)
    ap.add_argument("--sleep", type=float, default=8.0)
    ap.add_argument("--max-patents", type=int, default=6)
    ap.add_argument("--max-rounds", type=int, default=25)
    ap.add_argument("--pause-between", type=float, default=90.0)
    args = ap.parse_args()

    for round_i in range(1, args.max_rounds + 1):
        print(f"\n===== OPS BATCH ROUND {round_i}/{args.max_rounds} =====", flush=True)
        cmd = [
            sys.executable,
            "-u",
            str(ROOT / "scripts" / "enrich_patents_ops.py"),
            "--problems-only",
            "--has-openalex",
            "--limit",
            str(args.batch_size),
            "--sleep",
            str(args.sleep),
            "--max-patents",
            str(args.max_patents),
        ]
        t0 = time.time()
        proc = subprocess.run(cmd, cwd=str(ROOT))
        elapsed = time.time() - t0
        print(f"round {round_i} exit={proc.returncode} elapsed={elapsed:.0f}s", flush=True)
        if proc.returncode != 0:
            print("stopping on error", flush=True)
            sys.exit(proc.returncode)

        # Count remaining candidates via dry-run
        dry = subprocess.run(
            [
                sys.executable,
                "-u",
                str(ROOT / "scripts" / "enrich_patents_ops.py"),
                "--problems-only",
                "--has-openalex",
                "--dry-run",
                "--limit",
                "3",
            ],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        out = (dry.stdout or "") + (dry.stderr or "")
        print(out.splitlines()[0] if out.strip() else "(no dry output)", flush=True)
        # Parse candidates=N
        remaining = None
        for line in out.splitlines():
            if line.startswith("candidates="):
                try:
                    remaining = int(line.split("candidates=")[1].split()[0])
                except Exception:
                    remaining = None
                break
        if remaining == 0:
            print("ALL DONE — no remaining problem+openalex candidates", flush=True)
            break
        if remaining is not None and remaining > 0:
            print(f"remaining≈{remaining} — pause {args.pause_between:.0f}s", flush=True)
        time.sleep(args.pause_between)

    print("batch runner finished", flush=True)


if __name__ == "__main__":
    main()
