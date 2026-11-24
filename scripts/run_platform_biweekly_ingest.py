"""Biweekly Platforms screen → insert newly *published* patents/papers into desk.

Looks only at opportunities published (or companies incorporated) in the last
14 days — not merely “new to the desk” from a multi-year crawl.

1) Run ``run_platform_screen_pipeline.py --days 14`` (+ OpenAlex ``--days 14``).
2) Diff hits against baseline + runtime desk; keep day-precise pubs ≤14d.
3) Append new rows and push unread ``newHits`` for the desktop popup.

Usage:
  py -3 scripts/run_platform_biweekly_ingest.py
  py -3 scripts/run_platform_biweekly_ingest.py --skip-pipeline   # ingest existing JSON only
  py -3 scripts/run_platform_biweekly_ingest.py --dry-run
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

import platforms_desk as pd  # noqa: E402


def _load_hits(path: Path, key: str = "hits") -> list[dict]:
    if not path.is_file():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    rows = raw.get(key) if isinstance(raw, dict) else None
    return [r for r in (rows or []) if isinstance(r, dict)]


def _run(script: str, extra: list[str] | None = None) -> int:
    cmd = [sys.executable, "-u", str(SCRIPTS / script), *(extra or [])]
    print(">", " ".join(cmd), flush=True)
    return subprocess.call(cmd, cwd=str(ROOT))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-pipeline", action="store_true", help="Do not re-run OPS/keyword screens")
    parser.add_argument("--with-papers", action="store_true", default=True, help="Also ingest OpenAlex paper hits")
    parser.add_argument("--no-papers", action="store_true")
    parser.add_argument("--fresh", action="store_true", help="Pass --fresh to OPS run 2")
    parser.add_argument("--dry-run", action="store_true", help="Report diffs only; do not write desk")
    args = parser.parse_args()
    do_papers = args.with_papers and not args.no_papers
    batch_id = date.today().isoformat()

    if not args.skip_pipeline:
        # Patents/papers: only publications in the last 14 days (not "new to desk").
        pipe_extra = ["--days", "14"]
        if args.fresh:
            pipe_extra.append("--fresh")
        cmd = [sys.executable, "-u", str(SCRIPTS / "run_platform_screen_pipeline.py"), *pipe_extra]
        print(">", " ".join(cmd), flush=True)
        code = subprocess.call(cmd, cwd=str(ROOT))
        if code != 0:
            print(f"WARN pipeline exit {code} — continuing with whatever hit JSON exists", flush=True)
        if do_papers and (SCRIPTS / "screen_platform_openalex_papers.py").is_file():
            _run("screen_platform_openalex_papers.py", ["--days", "14"])
        # Newcos only: last 14 days (UK/IT + FR/DK/NL/DE/US screens).
        # Full 5-year backfill is a one-shot: --years 5 / --days 1825 on each screen.
        if (SCRIPTS / "screen_platform_companies_house.py").is_file():
            _run("screen_platform_companies_house.py", ["--days", "14"])
        if (SCRIPTS / "screen_platform_startup_innovative.py").is_file():
            _run("screen_platform_startup_innovative.py", ["--days", "14"])
        if (SCRIPTS / "screen_platform_eu_us_companies.py").is_file():
            # FR NAF recent window + broader US Form D lookback (capital raises).
            _run(
                "screen_platform_eu_us_companies.py",
                ["--days", "365", "--countries", "fr,us,dk,nl,de,se,ch,be,ie,es,il,ca,au,sg"],
            )

    patent_hits: list[dict] = []
    for name in (
        "_platform_ops_hits.json",
        "_platform_keyword_first_hits.json",
        "_platform_assignee_hits.json",
        "_platform_spinoff_hits.json",
    ):
        patent_hits.extend(_load_hits(SCRIPTS / name, "hits"))

    # De-dupe by normalized number, keep first
    seen: set[str] = set()
    unique_patents: list[dict] = []
    for hit in patent_hits:
        num = pd.normalize_patent_number(str(hit.get("number") or ""))
        if not num or num in seen:
            continue
        seen.add(num)
        unique_patents.append(hit)

    paper_hits = _load_hits(SCRIPTS / "_platform_paper_hits.json", "papers") if do_papers else []

    known_p = pd.known_patent_numbers()
    known_h = pd.known_paper_hrefs()

    def _pub_in_fortnight(hit: dict) -> bool:
        """Biweekly: require day-precise publication/filing in the last 14 days."""
        for key in ("publishedDate", "publication_date", "filingDate", "filing_date"):
            if pd._iso_within_days(str(hit.get(key) or ""), days=14):
                return True
        return False

    new_p = [
        h
        for h in unique_patents
        if pd.normalize_patent_number(str(h.get("number") or "")) not in known_p
        and _pub_in_fortnight(h)
    ]

    def _paper_on_desk(hit: dict) -> bool:
        uni = str(hit.get("university") or "").strip()
        if uni and pd.uni_id_for_paper_institution(uni):
            return True
        for author in hit.get("authors") or []:
            if not isinstance(author, dict):
                continue
            if str(author.get("country") or "").lower() not in ("it", "uk", ""):
                continue
            if pd.uni_id_for_paper_institution(str(author.get("institution") or "")):
                return True
        return False

    new_papers = [
        h
        for h in paper_hits
        if str(h.get("href") or "").rstrip("/").lower() not in known_h
        and _paper_on_desk(h)
        and pd.paper_is_platform_tech(h)
        and _pub_in_fortnight(h)
    ]
    new_papers.sort(key=lambda h: int(h.get("year") or 0), reverse=True)

    company_hits = _load_hits(SCRIPTS / "_platform_company_hits.json", "hits")
    company_hits.extend(_load_hits(SCRIPTS / "_platform_company_hits_it.json", "hits"))
    company_hits.extend(_load_hits(SCRIPTS / "_platform_company_hits_eu_us.json", "hits"))
    known_c = pd.known_company_ids()
    new_companies = [
        h
        for h in company_hits
        if str(h.get("id") or "").strip() and str(h.get("id") or "").strip() not in known_c
    ]

    print(
        f"candidates patents={len(new_p)}/{len(unique_patents)} papers={len(new_papers)}/{len(paper_hits)} "
        f"companies={len(new_companies)}/{len(company_hits)} batch={batch_id}",
        flush=True,
    )
    if args.dry_run:
        for hit in new_p[:20]:
            print(f"  patent {hit.get('number')} · {hit.get('university')} · {hit.get('family')}", flush=True)
        for hit in new_papers[:20]:
            print(f"  paper {hit.get('href')} · {hit.get('title', '')[:60]}", flush=True)
        for hit in new_companies[:20]:
            print(
                f"  company {hit.get('companyNumber')} · {hit.get('name')} · {hit.get('incorporatedOn')}",
                flush=True,
            )
        return 0

    r1 = pd.ingest_patent_hits(new_p, batch_id=batch_id)
    r2 = pd.ingest_paper_hits(new_papers, batch_id=batch_id) if do_papers else {"addedPapers": 0}
    r3 = pd.ingest_company_hits(new_companies, batch_id=batch_id)
    print(
        f"DONE ingested patents={r1.get('addedPatents')} papers={r2.get('addedPapers')} "
        f"companies={r3.get('addedCompanies')} unread={r3.get('unread')}",
        flush=True,
    )
    # Deep-dive bios / OpenAlex stats for any new inventors still missing a profile.
    # Cap the OpenAlex pass so a 429 storm cannot block spin-off tagging forever.
    if (SCRIPTS / "enrich_platforms_desk_profiles.py").is_file():
        _run("enrich_platforms_desk_profiles.py", ["--only-missing", "--limit", "20"])
    if (SCRIPTS / "enrich_platforms_desk_cards.py").is_file():
        _run("enrich_platforms_desk_cards.py")
    # PubMed/Crossref: abstract, authors, date, citations, journal IF for paper cards.
    if (SCRIPTS / "enrich_platforms_desk_papers_meta.py").is_file():
        _run("enrich_platforms_desk_papers_meta.py", ["--limit", "40"])
    # PubMed/Crossref: abstract, authors, date, citations, journal IF for paper cards.
    if (SCRIPTS / "enrich_platforms_desk_papers_meta.py").is_file():
        _run("enrich_platforms_desk_papers_meta.py", ["--limit", "40"])
    if (SCRIPTS / "enrich_platforms_desk_spinoffs.py").is_file():
        _run("enrich_platforms_desk_spinoffs.py")
    # OPS pa= bridge for newly incorporated Companies House rows (hinted first).
    if (SCRIPTS / "enrich_platforms_desk_companies_ops.py").is_file():
        _run(
            "enrich_platforms_desk_companies_ops.py",
            ["--prefer-named", "--limit", "40"],
        )
    if (SCRIPTS / "enrich_platforms_desk_company_cities.py").is_file():
        _run("enrich_platforms_desk_company_cities.py", ["--limit", "80"])
    # Homepage → disease vertical / indication (otherwise names collapse to platform).
    if (SCRIPTS / "enrich_platforms_desk_company_websites.py").is_file():
        _run(
            "enrich_platforms_desk_company_websites.py",
            ["--only-hinted", "--limit", "40"],
        )
    # Cheap name/techHints vertical for US Form D rows still missing a disease area.
    if (SCRIPTS / "enrich_platforms_desk_company_vertical_heuristic.py").is_file():
        _run(
            "enrich_platforms_desk_company_vertical_heuristic.py",
            ["--country", "us", "--only-missing"],
        )
    if (SCRIPTS / "stamp_platform_company_enrich_status.py").is_file():
        _run("stamp_platform_company_enrich_status.py", [])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
