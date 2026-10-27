"""OpenAlex screen of UK/IT university works for the six platform families.

Papers: publication year >= 2024. Patents: type patent, any year, reported separately.
Keeps a work only when the title contains a family phrase and an author institution
matches a Top 6 university. Does not invent records.
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from platform_family_keywords import FAMILIES  # noqa: E402

OUT = ROOT / "scripts" / "_platform_openalex_hits.json"
MAILTO = "tizyvola@gmail.com"

UNI_RE = re.compile(
    r"university of (oxford|cambridge|manchester|edinburgh|glasgow|bristol|birmingham|"
    r"leeds|liverpool|nottingham|sheffield|southampton|warwick|dundee|exeter|leicester|"
    r"aberdeen|padua|padova|milan|milano|bologna|turin|torino|siena|pisa|genoa|genova|"
    r"florence|firenze|pavia|verona|perugia|bari|catania|palermo|trieste|udine|ferrara|"
    r"parma|cagliari|brescia|messina|aquila|chieti|naples federico|federico ii)|"
    r"imperial college|university college london|\bucl\b|king'?s college london|"
    r"queen mary|newcastle university|cardiff university|institute of cancer research|"
    r"francis crick|sapienza|magna graecia|universit[aà] degli studi di|"
    r"universit[aà] di (padova|bologna|milano|torino|siena|pisa|genova|firenze|pavia|"
    r"verona|perugia|bari|palermo|trieste)",
    re.I,
)


def compile_phrases(phrases: list[str]) -> list[tuple[str, re.Pattern[str]]]:
    out = []
    for phrase in phrases:
        out.append((phrase, re.compile(r"(?<!\w)" + re.escape(phrase) + r"s?(?!\w)", re.I)))
    return out


COMPILED = {family: compile_phrases(phrases) for family, phrases in FAMILIES.items()}


def get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": f"mailto:{MAILTO}"})
    with urllib.request.urlopen(req, timeout=40) as response:
        return json.loads(response.read().decode())


def search(query: str, country: str, *, papers: bool) -> list[dict]:
    filters = [f"authorships.institutions.country_code:{country}"]
    if papers:
        filters.append("publication_year:2024|2025|2026")
        filters.append("type:article|review|preprint")
    else:
        filters.append("type:patent")
    url = (
        "https://api.openalex.org/works?search="
        + urllib.parse.quote(query)
        + "&filter="
        + urllib.parse.quote(",".join(filters))
        + "&per-page=25&mailto="
        + MAILTO
    )
    try:
        return get(url).get("results") or []
    except Exception as exc:  # noqa: BLE001 — keep the screen going
        print("ERR", country, query, type(exc).__name__, exc)
        return []


def institutions(work: dict) -> list[str]:
    names = []
    for authorship in work.get("authorships") or []:
        for inst in authorship.get("institutions") or []:
            name = inst.get("display_name") or ""
            if name and UNI_RE.search(name):
                names.append(name)
    return sorted(set(names))


def matched(family: str, title: str) -> list[str]:
    hits = []
    for phrase, pattern in COMPILED[family]:
        if pattern.search(title):
            hits.append(phrase)
    return hits


def main() -> None:
    kept: list[dict] = []
    seen: set[str] = set()
    for papers in (True, False):
        kind = "paper" if papers else "patent"
        for family, phrases in FAMILIES.items():
            for query in phrases[:3]:
                for country in ("gb", "it"):
                    for work in search(query, country, papers=papers):
                        title = work.get("display_name") or ""
                        hits = matched(family, title)
                        unis = institutions(work)
                        if not hits or not unis:
                            continue
                        key = work.get("id") or title
                        if key in seen:
                            continue
                        seen.add(key)
                        authors = []
                        for authorship in (work.get("authorships") or [])[:8]:
                            author = (authorship.get("author") or {}).get("display_name")
                            if author:
                                authors.append(author)
                        loc = work.get("primary_location") or {}
                        source = (loc.get("source") or {}).get("display_name") or ""
                        kept.append(
                            {
                                "kind": kind,
                                "family": family,
                                "year": work.get("publication_year"),
                                "title": title,
                                "terms": hits,
                                "universities": unis,
                                "authors": authors,
                                "venue": source,
                                "href": (work.get("ids") or {}).get("doi") or work.get("id"),
                                "country": country,
                            }
                        )
                    time.sleep(0.15)
                print(kind, family, query, "kept", len(kept), flush=True)
    OUT.write_text(json.dumps(kept, ensure_ascii=False, indent=2), encoding="utf-8")
    print("TOTAL", len(kept), "papers", sum(1 for row in kept if row["kind"] == "paper"), "patents", sum(1 for row in kept if row["kind"] == "patent"))
    for family in FAMILIES:
        rows = [row for row in kept if row["family"] == family]
        print("---", family, len(rows))
        for row in rows[:6]:
            print(f"  {row['kind']} {row['year']} {row['country']} {row['universities'][0][:40]} | {row['title'][:100]}")


if __name__ == "__main__":
    main()
