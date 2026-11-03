"""Full UK/IT institute backfill for Platforms Patents.

1) Print the institute roster (UK + Italy).
2) Screen patents last 5 years with institute as applicant/assignee
   (delivery-platform keywords, therapeutics-only).
3) Screen papers last 2 years with UK/IT affiliation match (therapeutics-only).
4) Ingest new hits into ``data/platforms_desk.json``.

Usage:
  py -3 scripts/run_platform_institute_backfill.py
  py -3 scripts/run_platform_institute_backfill.py --list-only
  py -3 scripts/run_platform_institute_backfill.py --papers-only
  py -3 scripts/run_platform_institute_backfill.py --patents-only
  py -3 scripts/run_platform_institute_backfill.py --skip-ingest
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from platform_universities import (  # noqa: E402
    list_institutes_summary,
    paper_year_from,
    patent_min_ymd,
)
import platforms_desk as pd  # noqa: E402


def _run(script: str, extra: list[str] | None = None) -> int:
    cmd = [sys.executable, "-u", str(SCRIPTS / script), *(extra or [])]
    print(">", " ".join(cmd), flush=True)
    return subprocess.call(cmd, cwd=str(ROOT))


def _load(path: Path, key: str) -> list[dict]:
    if not path.is_file():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    rows = raw.get(key) if isinstance(raw, dict) else None
    return [r for r in (rows or []) if isinstance(r, dict)]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list-only", action="store_true", help="Print institute roster and exit")
    parser.add_argument("--patents-only", action="store_true")
    parser.add_argument("--papers-only", action="store_true")
    parser.add_argument("--skip-ingest", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    rows = list_institutes_summary()
    uk = sum(1 for r in rows if r["country"] == "uk")
    it = sum(1 for r in rows if r["country"] == "it")
    print(f"INSTITUTES uk={uk} it={it} total={len(rows)}", flush=True)
    print(f"PATENTS window pd>={patent_min_ymd(years=5)} (rolling 5y)", flush=True)
    print(f"PAPERS window year>={paper_year_from(years=2)} (rolling 2y)", flush=True)
    print(f"FILTER activity=therapeutics", flush=True)
    for r in rows:
        print(f"  {r['country'].upper():2}  {r['city']:<16} {r['name']}", flush=True)
    roster_out = SCRIPTS / "_platform_institute_roster.json"
    roster_out.write_text(
        json.dumps(
            {
                "asof": date.today().isoformat(),
                "uk": uk,
                "it": it,
                "total": len(rows),
                "patentMinYmd": patent_min_ymd(years=5),
                "paperYearFrom": paper_year_from(years=2),
                "institutes": rows,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("WROTE", roster_out, flush=True)
    if args.list_only:
        return 0

    do_patents = not args.papers_only
    do_papers = not args.patents_only

    if do_patents:
        # Prefer Google assignee sweep (full roster, last 5y, therapeutics) —
        # EPO OPS family-chunk screen is slow under robot throttle.
        code = _run("screen_platform_institute_patents_google.py", ["--fresh"])
        if code != 0:
            print(f"WARN google institute patents exit {code}", flush=True)
        code = _run("screen_platform_institute_patents.py", ["--fresh"])
        if code != 0:
            print(f"WARN OPS institute CPC patents exit {code}", flush=True)

    if do_papers:
        code = _run("screen_platform_openalex_papers.py")
        if code != 0:
            print(f"WARN openalex papers exit {code}", flush=True)

    if args.skip_ingest:
        return 0

    patent_hits: list[dict] = []
    for name in (
        "_platform_institute_patent_hits_google.json",
        "_platform_institute_patent_hits.json",
        "_platform_ops_hits.json",
        "_platform_keyword_first_hits.json",
        "_platform_assignee_hits.json",
        "_platform_spinoff_hits.json",
    ):
        patent_hits.extend(_load(SCRIPTS / name, "hits"))

    seen: set[str] = set()
    unique_patents: list[dict] = []
    for hit in patent_hits:
        num = pd.normalize_patent_number(str(hit.get("number") or ""))
        if not num or num in seen:
            continue
        # Prefer already-tagged therapeutics; otherwise classify on the fly.
        kind = str(hit.get("activityKind") or "").strip()
        if kind and kind != "therapeutics":
            continue
        if not kind:
            blob = f"{hit.get('title') or ''}\n{hit.get('abstract') or ''}"
            from platform_activity import is_therapeutics

            if not is_therapeutics(blob):
                continue
        seen.add(num)
        unique_patents.append(hit)

    paper_hits = _load(SCRIPTS / "_platform_paper_hits.json", "papers")
    known_p = pd.known_patent_numbers()
    known_h = pd.known_paper_hrefs()
    new_p = [
        h
        for h in unique_patents
        if pd.normalize_patent_number(str(h.get("number") or "")) not in known_p
    ]
    new_papers = [
        h
        for h in paper_hits
        if str(h.get("href") or "").rstrip("/").lower() not in known_h
        and pd.paper_is_platform_tech(h)
        and (
            str(h.get("activityKind") or "") == "therapeutics"
            or __import__("platform_activity", fromlist=["is_therapeutics"]).is_therapeutics(
                f"{h.get('title') or ''}\n{h.get('abstract') or ''}"
            )
        )
    ]

    print(
        f"DIFF therapeutics patents={len(new_p)}/{len(unique_patents)} "
        f"papers={len(new_papers)}/{len(paper_hits)}",
        flush=True,
    )
    if args.dry_run:
        for h in new_p[:25]:
            print("  P", h.get("year"), h.get("university"), (h.get("title") or "")[:80], flush=True)
        for h in new_papers[:25]:
            print("  A", h.get("year"), h.get("university"), (h.get("title") or "")[:80], flush=True)
        return 0

    batch = date.today().isoformat()
    if new_p:
        print(pd.ingest_patent_hits(new_p, batch_id=batch, backfill=True), flush=True)
    if new_papers:
        print(pd.ingest_paper_hits(new_papers, batch_id=batch, backfill=True), flush=True)
    print("DONE institute backfill", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
