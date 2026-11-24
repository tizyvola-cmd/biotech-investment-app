"""OPS screen for curated university spin-off / venture assignees.

One query per active seed company (``platform_spinoffs.json``), then the same
platform keyword / composition filters as the university OPS screen.

Writes ``scripts/_platform_spinoff_hits.json`` for biweekly ingest.
Does not rewrite the UI desk by itself.

Usage:
  py -u scripts/screen_platform_ops_spinoffs.py
  py -u scripts/screen_platform_ops_spinoffs.py --fresh
  py -u scripts/screen_platform_ops_spinoffs.py --limit 5
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import enrich_patents_ops as ops  # noqa: E402
from platform_family_keywords import (  # noqa: E402
    has_composition_of_matter,
    keep_for_com_screen,
    match_modalities,
)
from platform_spinoffs import load_spinoffs  # noqa: E402
from screen_platform_ops_patents import (  # noqa: E402
    ANCHOR,
    applicant_ok,
    choose_family,
    match_families,
    search_biblio,
    stem,
)

OUT = ROOT / "scripts" / "_platform_spinoff_hits.json"

# Compact title/abstract gate so each company needs one OPS query, not six family chunks.
PLATFORM_CQL = (
    "("
    'ta=conjugat or ta all "antibody drug" or ta=immunoconjugate or ta=nanobody '
    'or ta=galnac or ta=sirna or ta=oligonucleotide or ta all "lipid nanoparticle" '
    "or ta=liposome or ta=exosome or ta=nanoparticle or ta=micelle or ta=pegylat "
    'or ta=linker or ta=payload or ta=protac or ta=degrader or ta all "drug delivery" '
    'or ta all "gene delivery" or ta all "targeted delivery" or ta=transcytosis'
    ")"
)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--fresh", action="store_true")
    ap.add_argument("--limit", type=int, default=0, help="Only first N seed companies")
    ap.add_argument("--id", action="append", default=[], help="Only these spinoff ids")
    ap.add_argument(
        "--days",
        type=int,
        default=None,
        help="Biweekly lookback in days (e.g. 14). Narrows OPS pd>= window.",
    )
    args = ap.parse_args()

    ops._bootstrap_env()
    key, secret = ops.ops_credentials()
    if len(key) < 8 or len(secret) < 8:
        print("NO OPS CREDENTIALS — writing empty stub; use enrich from existing owners", flush=True)
        if not OUT.exists() or args.fresh:
            OUT.write_text(
                json.dumps({"asof": date.today().isoformat(), "queries": 0, "hits": [], "note": "no OPS credentials"}, indent=2)
                + "\n",
                encoding="utf-8",
            )
        return 0

    client = ops.OpsClient(key, secret)
    client.min_interval = 3.5

    kept: list[dict] = []
    seen: set[str] = set()
    # Narrow biweekly window always starts fresh — do not merge a multi-year cache.
    if OUT.exists() and not args.fresh and not args.id and args.days is None:
        prior = json.loads(OUT.read_text(encoding="utf-8"))
        kept = list(prior.get("hits") or [])
        seen = {stem(row.get("number") or "") for row in kept if isinstance(row, dict)}

    rows = load_spinoffs()
    if args.id:
        want = {x.casefold() for x in args.id}
        rows = [r for r in rows if str(r.get("id") or "").casefold() in want]
    if args.limit > 0:
        rows = rows[: args.limit]

    from platform_universities import patent_min_ymd

    pd_min = patent_min_ymd(days=args.days)
    year_min = int(pd_min[:4])
    print(f"spinoff ops | pd>={pd_min} days={args.days}", flush=True)

    queries = 0
    for company in rows:
        sid = str(company.get("id") or "")
        name = str(company.get("name") or sid)
        ops_pa = str(company.get("opsPa") or name).strip()
        needles = [str(a).lower() for a in (company.get("aliases") or []) if a]
        needles.append(ops_pa.lower())
        needles.append(name.lower())

        cql = f'pa all "{ops_pa}" and pd>={pd_min} and {PLATFORM_CQL}'
        queries += 1
        total, page = search_biblio(client, cql, 1, 25)
        if total > 25:
            _t, more = search_biblio(client, cql, 26, 50)
            page.extend(more)
            total = _t or total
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
            if not keep_for_com_screen(title, abstract):
                continue
            if not ANCHOR.search(blob):
                continue
            found = match_families(blob)
            if not found and re.search(r"conjugat", blob, re.I) and re.search(
                r"linker|antibody|ligand|payload|nanoparticle|liposome", blob, re.I
            ):
                found = {"conjugate": ["conjugate"]}
            if not found:
                continue
            chosen = choose_family(found) or "conjugate"
            year = int(row.get("year") or 0)
            priority = int(row.get("priority_year") or 0)
            if year and year < year_min:
                continue
            if priority and priority < year_min and args.days is None:
                continue
            seen.add(key_num)
            pub = str(row.get("publishedDate") or row.get("publication_date") or "").strip()
            hit = {
                "number": number,
                "year": year,
                "priority_year": priority,
                "family_id": family_id,
                "title": title[:240],
                "abstract": abstract[:700],
                "applicants": applicants[:8],
                "inventors": (row.get("inventors") or [])[:8],
                "family": chosen,
                "also": sorted(set(found) - {chosen}),
                "terms": found.get(chosen) or [],
                "modalities": match_modalities(blob),
                "composition_of_matter": has_composition_of_matter(blob),
                "country": company.get("country") or "",
                "city": "",
                "university": company.get("universityName") or "",
                "spinoffId": sid,
                "spinoffName": name,
                "source": "spinoff_ops",
            }
            if pub:
                hit["publishedDate"] = pub[:10]
            kept.append(hit)
            added += 1
        print(f"{name} | ops {total} | new {added} | kept {len(kept)}", flush=True)
        OUT.write_text(
            json.dumps(
                {
                    "asof": date.today().isoformat(),
                    "queries": queries,
                    "hits": kept,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

    print("WROTE", len(kept), "queries", queries, "→", OUT, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
