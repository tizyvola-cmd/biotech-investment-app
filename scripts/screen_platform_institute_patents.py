"""Institute-sponsored patents — full UK/IT roster, last 5 years, therapeutics.

One OPS query per institute (applicant + therapeutic CPC), not 6 family
keyword chunks. Much faster under EPO robot throttling.

Usage:
  py -3 scripts/screen_platform_institute_patents.py
  py -3 scripts/screen_platform_institute_patents.py --fresh
  py -3 scripts/screen_platform_institute_patents.py --limit 10
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import enrich_patents_ops as ops  # noqa: E402
from platform_activity import is_therapeutics  # noqa: E402
from platform_family_keywords import (  # noqa: E402
    has_composition_of_matter,
    match_modalities,
)
from platform_universities import OPS_ASSIGNEES, patent_min_year, patent_min_ymd  # noqa: E402
from screen_platform_ops_patents import (  # noqa: E402
    choose_family,
    match_families,
    search_biblio,
    stem,
)

OUT = ROOT / "scripts" / "_platform_institute_patent_hits.json"

# Pharma / biotech CPC buckets — covers drugs, peptides, gene/cell therapy, etc.
THERAPEUTIC_CPC = (
    '(cpc any "A61K" or cpc any "A61P" or cpc any "C07K" or cpc any "C12N" '
    'or cpc any "C07D" or cpc any "C12P" or cpc any "A61Q")'
)


def applicant_ok(applicants: list[str], needles: list[str]) -> bool:
    blob = " ".join(applicants or []).lower()
    if not blob:
        return False
    return any(n in blob for n in needles)


def main() -> None:
    fresh = "--fresh" in sys.argv
    limit = 0
    for i, arg in enumerate(sys.argv):
        if arg == "--limit" and i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])
    pd_min = patent_min_ymd(years=5)
    year_min = patent_min_year(years=5)
    ops._bootstrap_env()
    key, secret = ops.ops_credentials()
    if len(key) < 8 or len(secret) < 8:
        print("NO OPS CREDENTIALS", flush=True)
        return
    client = ops.OpsClient(key, secret)
    client.min_interval = 2.5

    kept: list[dict] = []
    seen: set[str] = set()
    done_unis: set[str] = set()
    if OUT.exists() and not fresh:
        prior = json.loads(OUT.read_text(encoding="utf-8"))
        kept = prior.get("hits") or []
        seen = {stem(row.get("number") or "") for row in kept}
        done_unis = {str(row.get("university") or "") for row in kept if row.get("university")}

    rows = list(OPS_ASSIGNEES)
    if limit:
        rows = rows[:limit]
    print(
        f"institute patents | unis={len(rows)} pd>={pd_min} "
        f"resume_kept={len(kept)} done_unis={len(done_unis)}",
        flush=True,
    )
    queries = 0
    skipped_non_tx = 0
    asof = date.today().isoformat()

    for country, city, desk, applicant, needles in rows:
        if desk in done_unis and not fresh:
            print(f"SKIP {desk} (already in cache)", flush=True)
            continue
        cql = f"{applicant} and pd>={pd_min} and {THERAPEUTIC_CPC}"
        queries += 1
        total, page = search_biblio(client, cql, 1, 50)
        if total > 50:
            _t, more = search_biblio(client, cql, 51, 100)
            page.extend(more)
            queries += 1
        added = 0
        for row in page:
            number = row.get("number") or ""
            family_id = str(row.get("family_id") or "")
            key_num = family_id or stem(number)
            applicants = row.get("applicants") or []
            if not key_num or key_num in seen:
                continue
            if not applicant_ok(applicants, needles):
                continue
            title = row.get("title") or ""
            abstract = row.get("abstract") or ""
            blob = f"{title}\n{abstract}"
            year = int(row.get("year") or 0)
            priority = int(row.get("priority_year") or 0)
            if year and year < year_min:
                continue
            if priority and priority < year_min:
                continue
            if not is_therapeutics(blob):
                # Empty abstract: keep if title alone is thin — require some drug cue
                if not title or not is_therapeutics(title):
                    skipped_non_tx += 1
                    continue
            found = match_families(blob)
            chosen = choose_family(found) if found else ""
            if not chosen:
                # Still a therapeutic institute patent — park under conjugate for desk pies
                # unless modalities say otherwise.
                mods = match_modalities(blob)
                if "oligo" in mods:
                    chosen = "carrier"
                elif "protein" in mods:
                    chosen = "conjugate"
                else:
                    chosen = "payload"
            seen.add(key_num)
            kept.append(
                {
                    "number": number,
                    "year": year,
                    "priority_year": priority,
                    "family_id": family_id,
                    "title": title[:240],
                    "abstract": abstract[:700],
                    "applicants": applicants[:6],
                    "inventors": (row.get("inventors") or [])[:8],
                    "family": chosen,
                    "also": sorted(set(found) - {chosen}) if found else [],
                    "terms": (found.get(chosen) or []) if found else [],
                    "modalities": match_modalities(blob),
                    "composition_of_matter": has_composition_of_matter(blob),
                    "activityKind": "therapeutics",
                    "source": "institute_cpc",
                    "country": country,
                    "city": city,
                    "university": desk,
                }
            )
            added += 1
        print(
            f"{desk} | ops {total} | new {added} | kept {len(kept)}",
            flush=True,
        )
        OUT.write_text(
            json.dumps(
                {
                    "asof": asof,
                    "pdMin": pd_min,
                    "queries": queries,
                    "therapeuticsOnly": True,
                    "skippedNonTherapeutics": skipped_non_tx,
                    "mode": "institute_cpc",
                    "hits": kept,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    print(
        "WROTE",
        len(kept),
        "queries",
        queries,
        "skipped_non_tx",
        skipped_non_tx,
        flush=True,
    )


if __name__ == "__main__":
    main()
