"""Papers 2024–2026 at UK/IT universities, classified with the platform keywords.

Keeps a paper only when a first or last author is at a whitelist university
and the title or abstract matches a keyword. One family per paper.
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
from platform_family_keywords import API_SEED_QUERIES, FAMILIES  # noqa: E402

OUT = ROOT / "scripts" / "_platform_paper_hits.json"

NEEDLES = [
    ("uk", "university of oxford"),
    ("uk", "university of cambridge"),
    ("uk", "imperial college"),
    ("uk", "university college london"),
    ("uk", "king's college london"),
    ("uk", "kings college london"),
    ("uk", "queen mary university"),
    ("uk", "institute of cancer research"),
    ("uk", "francis crick"),
    ("uk", "university of manchester"),
    ("uk", "university of edinburgh"),
    ("uk", "university of glasgow"),
    ("uk", "university of birmingham"),
    ("uk", "university of bristol"),
    ("uk", "university of nottingham"),
    ("uk", "university of southampton"),
    ("uk", "newcastle university"),
    ("uk", "cardiff university"),
    ("uk", "university of dundee"),
    ("it", "university of padua"),
    ("it", "university of padova"),
    ("it", "university of bologna"),
    ("it", "university of milan"),
    ("it", "university of turin"),
    ("it", "university of siena"),
    ("it", "university of pisa"),
    ("it", "sapienza"),
    ("it", "federico ii"),
    ("it", "university of florence"),
    ("it", "university of genoa"),
    ("it", "university of pavia"),
    ("it", "university of parma"),
    ("it", "chieti"),
    ("it", "magna graecia"),
    ("it", "university of l'aquila"),
    ("it", "university of verona"),
    ("it", "humanitas"),
    ("it", "san raffaele"),
    ("it", "italian institute of technology"),
]

QUERIES = [
    (family, seed) for family, seeds in API_SEED_QUERIES.items() for seed in seeds
]
COMPILED = {
    family: [(p, re.compile(r"(?<!\w)" + re.escape(p) + r"s?(?!\w)", re.I)) for p in phrases]
    for family, phrases in FAMILIES.items()
}


def abstract_text(work: dict) -> str:
    index = work.get("abstract_inverted_index") or {}
    if not isinstance(index, dict) or not index:
        return ""
    words = []
    for word, positions in index.items():
        for pos in positions:
            words.append((pos, word))
    words.sort()
    return " ".join(word for _, word in words)


def uni_of(institutions: list[dict]) -> tuple[str, str] | None:
    for inst in institutions:
        name = (inst.get("display_name") or "").lower()
        for country, needle in NEEDLES:
            if needle in name:
                return country, inst.get("display_name") or needle
    return None


def endpoint_authors(work: dict) -> list[dict]:
    people = []
    for authorship in work.get("authorships") or []:
        if authorship.get("author_position") not in ("first", "last"):
            continue
        uni = uni_of(authorship.get("institutions") or [])
        if not uni:
            continue
        author = authorship.get("author") or {}
        people.append(
            {
                "name": author.get("display_name") or "",
                "position": authorship.get("author_position"),
                "country": uni[0],
                "institution": uni[1],
            }
        )
    return people


def family_of(blob: str, fallback: str) -> tuple[str, list[str]]:
    found = {}
    for family, regs in COMPILED.items():
        hits = [phrase for phrase, reg in regs if reg.search(blob)]
        if hits:
            found[family] = hits
    if not found:
        return "", []
    best = max(found, key=lambda family: (len(found[family]), family == fallback))
    return best, found[best][:4]


def get_works(query: str) -> list[dict]:
    url = (
        "https://api.openalex.org/works?search="
        + urllib.parse.quote(query)
        + "&filter=publication_year:2024-2026,authorships.institutions.country_code:it|gb,type:article"
        + "&per-page=20&mailto=tizyvola@gmail.com"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "mailto:tizyvola@gmail.com"})
    with urllib.request.urlopen(req, timeout=40) as response:
        data = json.loads(response.read().decode())
    return data.get("results") or []


def main() -> None:
    papers = {}
    for family, query in QUERIES:
        try:
            works = get_works(query)
        except Exception as exc:  # noqa: BLE001
            print("ERR", query, type(exc).__name__)
            time.sleep(0.3)
            continue
        added = 0
        for work in works:
            people = endpoint_authors(work)
            if not people:
                continue
            title = work.get("title") or ""
            blob = f"{title}\n{abstract_text(work)}"
            chosen, terms = family_of(blob, family)
            if not chosen:
                continue
            doi = ((work.get("ids") or {}).get("doi") or "").replace("https://doi.org/", "")
            key = doi or work.get("id")
            if key in papers:
                continue
            abstract = abstract_text(work)
            first = next((p for p in people if p.get("position") == "first"), None)
            last = next((p for p in people if p.get("position") == "last"), None)
            corresponding_name = ""
            for authorship in work.get("authorships") or []:
                if not authorship.get("is_corresponding"):
                    continue
                corresponding_name = str((authorship.get("author") or {}).get("display_name") or "")
                if corresponding_name:
                    break
            papers[key] = {
                "year": work.get("publication_year"),
                "title": title[:240],
                "doi": doi,
                "href": f"https://doi.org/{doi}" if doi else work.get("id"),
                "family": chosen,
                "terms": terms,
                "authors": people,
                "abstract": abstract[:2000],
                "publishedDate": work.get("publication_date") or "",
                "citations": work.get("cited_by_count"),
                "firstAuthor": (first or {}).get("name") or "",
                "correspondingAuthor": corresponding_name or (last or {}).get("name") or "",
                "impactFactor": None,
            }
            added += 1
        print(query, "page", len(works), "new", added, "total", len(papers))
        time.sleep(0.2)
    OUT.write_text(json.dumps({"asof": "2026-10-26", "papers": list(papers.values())}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("WROTE", len(papers))


if __name__ == "__main__":
    main()
