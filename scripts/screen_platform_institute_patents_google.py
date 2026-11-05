"""Google Patents — institute assignee search, last 5 years, therapeutics.

Bypasses EPO OPS robot throttle. One query per google assignee string.
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from platform_activity import is_therapeutics  # noqa: E402
from platform_family_keywords import has_composition_of_matter, match_modalities  # noqa: E402
from platform_universities import GOOGLE_ASSIGNEES, patent_min_year, patent_min_ymd  # noqa: E402
from screen_platform_ops_patents import choose_family, match_families, stem  # noqa: E402

OUT = ROOT / "scripts" / "_platform_institute_patent_hits_google.json"


def clean(value: str) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    return html.unescape(re.sub(r"\s+", " ", text)).strip()


def google_assignee(assignee: str, num: int = 40) -> list[dict]:
    # Broad therapeutic cue in q so we don't pull pure IT/engineering filings.
    q = "(pharmaceutical OR therapeutic OR antibody OR oligonucleotide OR nanoparticle OR vaccine OR peptide OR conjugate OR inhibitor)"
    raw = (
        f"q={urllib.parse.quote_plus(q)}"
        f"&assignee={urllib.parse.quote_plus(assignee)}"
        f"&after={patent_min_ymd(years=5)}&num={num}"
    )
    url = "https://patents.google.com/xhr/query?url=" + urllib.parse.quote(raw, safe="") + "&exp="
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; SuperNova/1.0)"})
    with urllib.request.urlopen(req, timeout=45) as response:
        data = json.loads(response.read().decode())
    clusters = (data.get("results") or {}).get("cluster") or []
    rows = []
    for cluster in clusters:
        for item in cluster.get("result") or []:
            if isinstance(item, dict):
                rows.append(item.get("patent") or item)
    return rows


def main() -> None:
    fresh = "--fresh" in sys.argv
    limit = 0
    for i, arg in enumerate(sys.argv):
        if arg == "--limit" and i + 1 < len(sys.argv):
            limit = int(sys.argv[i + 1])
    year_min = patent_min_year(years=5)
    kept: list[dict] = []
    seen: set[str] = set()
    if OUT.exists() and not fresh:
        prior = json.loads(OUT.read_text(encoding="utf-8"))
        kept = prior.get("hits") or []
        seen = {stem(r.get("number") or "") for r in kept}

    rows = list(GOOGLE_ASSIGNEES)
    if limit:
        rows = rows[:limit]
    print(f"google institute patents | assignees={len(rows)} after={patent_min_ymd()}", flush=True)
    errors = 0
    skipped = 0
    for country, city, desk, needle in rows:
        try:
            page = google_assignee(needle, num=40)
        except Exception as exc:  # noqa: BLE001
            errors += 1
            print("ERR", needle, type(exc).__name__, flush=True)
            time.sleep(0.6)
            continue
        added = 0
        for row in page:
            number = clean(str(row.get("publication_number") or ""))
            title = clean(str(row.get("title") or ""))
            snippet = clean(str(row.get("snippet") or ""))
            assignee = clean(str(row.get("assignee") or ""))
            key = stem(number)
            if not key or key in seen:
                continue
            year = 0
            m = re.search(r"(20\d{2})", str(row.get("publication_date") or number or ""))
            if m:
                year = int(m.group(1))
            if year and year < year_min:
                continue
            blob = f"{title}\n{snippet}\n{assignee}"
            if not is_therapeutics(blob):
                skipped += 1
                continue
            found = match_families(blob)
            # Never default to payload — payload = warhead engineering only.
            chosen = choose_family(found) if found else ""
            seen.add(key)
            kept.append(
                {
                    "number": number,
                    "year": year,
                    "title": title[:240],
                    "abstract": snippet[:700],
                    "applicants": [assignee] if assignee else [],
                    "inventors": [],
                    "family": chosen,
                    "also": sorted(set(found) - {chosen}) if found else [],
                    "terms": (found.get(chosen) or []) if found else [],
                    "modalities": match_modalities(blob),
                    "composition_of_matter": has_composition_of_matter(blob),
                    "activityKind": "therapeutics",
                    "source": "google_institute",
                    "country": country,
                    "city": city,
                    "university": desk,
                }
            )
            added += 1
        print(f"{desk} | {needle} | page {len(page)} | new {added} | kept {len(kept)}", flush=True)
        OUT.write_text(
            json.dumps(
                {
                    "asof": date.today().isoformat(),
                    "pdMin": patent_min_ymd(),
                    "errors": errors,
                    "skippedNonTherapeutics": skipped,
                    "hits": kept,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        time.sleep(0.35)
    print("WROTE", len(kept), "errors", errors, "skipped", skipped, flush=True)


if __name__ == "__main__":
    main()
