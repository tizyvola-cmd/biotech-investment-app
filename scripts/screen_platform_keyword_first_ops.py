"""Run 1 (OPS) — keyword-first Platforms patent screen.

Searches EPO OPS by family seed text (no assignee filter), then keeps a hit
only when an applicant matches a UK/IT university needle.
Writes scripts/_platform_keyword_first_hits.json for Run 2.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import enrich_patents_ops as ops  # noqa: E402
import screen_platform_ops_patents as base  # noqa: E402
from platform_family_keywords import (  # noqa: E402
    API_SEED_QUERIES,
    has_composition_of_matter,
    keep_for_com_screen,
    match_modalities,
)
from platform_universities import match_university  # noqa: E402

OUT = ROOT / "scripts" / "_platform_keyword_first_hits.json"


def main() -> None:
    ops._bootstrap_env()
    key, secret = ops.ops_credentials()
    if len(key) < 8 or len(secret) < 8:
        print("NO OPS CREDENTIALS")
        return
    client = ops.OpsClient(key, secret)
    client.min_interval = 3.0

    kept: list[dict] = []
    seen: set[str] = set()
    discovered: dict[str, dict] = {}
    queries = 0

    for family, seeds in API_SEED_QUERIES.items():
        for seed in seeds:
            phrase = seed.replace('"', "")
            # Title/abstract text search, recent pubs only.
            from platform_universities import patent_min_ymd

            cql = f'txt any "{phrase}" and pd>={patent_min_ymd(years=5)}'
            queries += 1
            total, rows = base.search_biblio(client, cql, 1, 25)
            added = 0
            for row in rows:
                number = row.get("number") or ""
                family_id = str(row.get("family_id") or "")
                key_num = family_id or base.stem(number)
                if not key_num or key_num in seen:
                    continue
                applicants = row.get("applicants") or []
                inventors = row.get("inventors") or []
                party = " ".join(applicants + inventors)
                if base.FOREIGN_CENTRE.search(party):
                    continue
                matched = match_university(party)
                if not matched:
                    continue
                country, city, desk = matched
                title = row.get("title") or ""
                abstract = row.get("abstract") or ""
                blob = f"{title}\n{abstract}"
                if not keep_for_com_screen(title, abstract):
                    continue
                if not base.ANCHOR.search(blob):
                    continue
                found = base.match_families(blob)
                chosen = base.choose_family(found) or family
                if not found:
                    found = {family: [seed]}
                year = row.get("year") or 0
                if year and year < 2021:
                    continue
                seen.add(key_num)
                kept.append(
                    {
                        "number": number,
                        "year": year,
                        "priority_year": row.get("priority_year") or 0,
                        "family_id": family_id,
                        "title": title[:240],
                        "abstract": abstract[:700],
                        "applicants": applicants[:6],
                        "inventors": inventors[:8],
                        "family": chosen,
                        "query_family": family,
                        "seed": seed,
                        "terms": found.get(chosen) or [seed],
                        "modalities": match_modalities(blob),
                        "composition_of_matter": has_composition_of_matter(blob),
                        "country": country,
                        "city": city,
                        "university": desk,
                        "run": 1,
                        "source": "ops-keyword-first",
                    }
                )
                discovered[desk] = {"country": country, "city": city, "university": desk}
                added += 1
            print(
                f"run1 ops-kw | {family} | {seed} | ops {total} | new {added} | kept {len(kept)}",
                flush=True,
            )
            OUT.write_text(
                json.dumps(
                    {
                        "asof": "2026-10-26",
                        "run": 1,
                        "method": "OPS keyword-first then UK/IT university match",
                        "queries": queries,
                        "hits": kept,
                        "universities_discovered": sorted(
                            discovered.values(),
                            key=lambda row: (row["country"], row["city"], row["university"]),
                        ),
                    },
                    ensure_ascii=False,
                    indent=2,
                ),
                encoding="utf-8",
            )

    print("WROTE", OUT.name, "hits", len(kept), "unis", len(discovered), "queries", queries, flush=True)


if __name__ == "__main__":
    main()
