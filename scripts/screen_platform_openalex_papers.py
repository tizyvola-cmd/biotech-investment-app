"""Papers at UK/IT institutes (rolling last 2 years), platform keywords + therapeutics.

Keeps a paper only when a first or last author is at a whitelist institute,
the title/abstract matches a delivery-platform keyword, and activity is
therapeutics (unless --keep-all-activities).
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from platform_activity import is_therapeutics  # noqa: E402
from platform_family_keywords import API_SEED_QUERIES, FAMILIES  # noqa: E402
from platform_universities import (  # noqa: E402
    OPENALEX_NEEDLES,
    paper_from_ymd,
    paper_year_from,
)

OUT = ROOT / "scripts" / "_platform_paper_hits.json"

NEEDLES = list(OPENALEX_NEEDLES)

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


def get_works(
    query: str,
    *,
    year_from: int,
    year_to: int,
    from_date: str | None = None,
) -> list[dict]:
    if from_date:
        date_filter = f"from_publication_date:{from_date}"
    else:
        date_filter = f"publication_year:{year_from}-{year_to}"
    url = (
        "https://api.openalex.org/works?search="
        + urllib.parse.quote(query)
        + f"&filter={date_filter},"
        + "authorships.institutions.country_code:it|gb,type:article"
        + "&per-page=25&mailto=tizyvola@gmail.com"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "mailto:tizyvola@gmail.com"})
    with urllib.request.urlopen(req, timeout=40) as response:
        data = json.loads(response.read().decode())
    return data.get("results") or []


def _cli_days() -> int | None:
    argv = sys.argv[1:]
    for i, arg in enumerate(argv):
        if arg == "--days" and i + 1 < len(argv):
            try:
                return max(1, int(argv[i + 1]))
            except ValueError:
                return None
        if arg.startswith("--days="):
            try:
                return max(1, int(arg.split("=", 1)[1]))
            except ValueError:
                return None
    return None


def main() -> None:
    therapeutics_only = "--keep-all-activities" not in sys.argv
    days = _cli_days()
    from_date = paper_from_ymd(days=days) if days else None
    year_from = paper_year_from(days=days)
    year_to = date.today().year
    papers: dict = {}
    skipped_non_tx = 0
    print(
        f"openalex papers | needles={len(NEEDLES)} years={year_from}-{year_to} "
        f"from_date={from_date or '-'} days={days} therapeutics_only={therapeutics_only}",
        flush=True,
    )
    for family, query in QUERIES:
        try:
            works = get_works(
                query, year_from=year_from, year_to=year_to, from_date=from_date
            )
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
            abstract = abstract_text(work)
            blob = f"{title}\n{abstract}"
            chosen, terms = family_of(blob, family)
            if not chosen:
                continue
            year = int(work.get("publication_year") or 0)
            if year and year < year_from:
                continue
            pub_raw = str(work.get("publication_date") or "").strip()
            if days and pub_raw:
                digits = re.sub(r"\D", "", pub_raw)
                if len(digits) >= 8:
                    try:
                        pub_d = date(int(digits[:4]), int(digits[4:6]), int(digits[6:8]))
                        if pub_d < date.today() - timedelta(days=days):
                            continue
                    except ValueError:
                        pass
                elif days:
                    # Year-only / month-only is not day-precise — skip for biweekly.
                    continue
            if therapeutics_only and not is_therapeutics(blob):
                skipped_non_tx += 1
                continue
            doi = ((work.get("ids") or {}).get("doi") or "").replace("https://doi.org/", "")
            key = doi or work.get("id")
            if key in papers:
                continue
            first = next((p for p in people if p.get("position") == "first"), None)
            last = next((p for p in people if p.get("position") == "last"), None)
            corresponding_name = ""
            for authorship in work.get("authorships") or []:
                if not authorship.get("is_corresponding"):
                    continue
                corresponding_name = str((authorship.get("author") or {}).get("display_name") or "")
                if corresponding_name:
                    break
            oa_type = str(work.get("type") or "").strip().lower()
            is_review = oa_type in {"review", "systematic-review"} or "review" in oa_type
            row = {
                "year": year or work.get("publication_year"),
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
                "university": (first or last or {}).get("institution") or "",
                "country": (first or last or {}).get("country") or "",
                "publicationTypes": [oa_type] if oa_type else [],
                "isReview": is_review,
            }
            if therapeutics_only:
                row["activityKind"] = "therapeutics"
            papers[key] = row
            added += 1
        print(query, "page", len(works), "new", added, "total", len(papers))
        time.sleep(0.2)
    OUT.write_text(
        json.dumps(
            {
                "asof": date.today().isoformat(),
                "yearFrom": year_from,
                "yearTo": year_to,
                "fromDate": from_date,
                "days": days,
                "therapeuticsOnly": therapeutics_only,
                "skippedNonTherapeutics": skipped_non_tx,
                "papers": list(papers.values()),
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("WROTE", len(papers), "skipped_non_tx", skipped_non_tx)


if __name__ == "__main__":
    main()
