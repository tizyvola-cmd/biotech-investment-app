"""Run 2 (Google) — university deep search with platform keyword families.

Use after Run 1 (screen_platform_keyword_first.py). With --platform-unis,
only universities on the Platforms desk (+ Run 1 discoveries) are queried.
"""
from __future__ import annotations

import html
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
from platform_universities import GOOGLE_ASSIGNEES, PLATFORM_DESK_NAMES  # noqa: E402

OUT = ROOT / "scripts" / "_platform_assignee_hits.json"
RUN1 = ROOT / "scripts" / "_platform_keyword_first_hits.json"
ASSIGNEES = GOOGLE_ASSIGNEES

QUERIES = {
    family: " OR ".join(
        f'"{seed}"' if " " in seed else seed for seed in seeds
    )
    for family, seeds in API_SEED_QUERIES.items()
}

COMPILED = {
    family: [(phrase, re.compile(r"(?<!\w)" + re.escape(phrase) + r"s?(?!\w)", re.I)) for phrase in phrases]
    for family, phrases in FAMILIES.items()
}


def clean(value: str) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    return html.unescape(re.sub(r"\s+", " ", text)).strip()


def year_of(value: str) -> int:
    match = re.search(r"(20\d\d)", value or "")
    return int(match.group(1)) if match else 0


def match_families(blob: str) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for family, regs in COMPILED.items():
        hits = [phrase for phrase, reg in regs if reg.search(blob)]
        if hits:
            found[family] = hits[:6]
    return found


def choose_family(found: dict[str, list[str]], query_family: str) -> str:
    if not found:
        return ""
    best = max(found, key=lambda family: (len(found[family]), family == query_family))
    return best


def google(query: str, assignee: str) -> list[dict]:
    from platform_universities import patent_min_ymd

    raw = (
        f"q={urllib.parse.quote_plus(query)}"
        f"&assignee={urllib.parse.quote_plus(assignee)}"
        f"&after={patent_min_ymd(years=5)}&num=8"
    )
    url = "https://patents.google.com/xhr/query?url=" + urllib.parse.quote(raw, safe="") + "&exp="
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=40) as response:
        data = json.loads(response.read().decode())
    clusters = (data.get("results") or {}).get("cluster") or []
    rows = []
    for cluster in clusters:
        for item in cluster.get("result") or []:
            if isinstance(item, dict):
                rows.append(item.get("patent") or item)
    return rows


def assignees_for_run() -> list[tuple[str, str, str, str]]:
    if "--platform-unis" not in sys.argv:
        return list(ASSIGNEES)
    names = {n.casefold() for n in PLATFORM_DESK_NAMES}
    if RUN1.exists():
        prior = json.loads(RUN1.read_text(encoding="utf-8"))
        for row in prior.get("universities_discovered") or []:
            if row.get("university"):
                names.add(str(row["university"]).casefold())
        for hit in prior.get("hits") or []:
            if hit.get("university"):
                names.add(str(hit["university"]).casefold())
    rows = [row for row in ASSIGNEES if row[2].casefold() in names]
    print(f"run2 google platform-unis | {len(rows)} assignee queries", flush=True)
    return rows


def main() -> None:
    kept = []
    seen = set()
    errors = 0
    for country, city, desk_name, needle in assignees_for_run():
        for family, query in QUERIES.items():
            try:
                rows = google(query, needle)
            except Exception as exc:  # noqa: BLE001
                errors += 1
                print("ERR", needle, family, type(exc).__name__)
                time.sleep(0.4)
                continue
            for row in rows:
                number = clean(str(row.get("publication_number") or ""))
                title = clean(str(row.get("title") or ""))
                snippet = clean(str(row.get("snippet") or ""))
                assignee = clean(str(row.get("assignee") or ""))
                if needle.lower() not in assignee.lower() and needle.lower() not in title.lower():
                    continue
                year = year_of(str(row.get("publication_date") or ""))
                if year and year < 2021:
                    continue
                found = match_families(f"{title}\n{snippet}")
                chosen = choose_family(found, family)
                if not chosen:
                    continue
                key = re.sub(r"[^A-Z0-9]", "", number.upper())[:12]
                if not key or key in seen:
                    continue
                seen.add(key)
                kept.append(
                    {
                        "number": number,
                        "year": year,
                        "title": title[:240],
                        "snippet": snippet[:500],
                        "assignee": assignee[:180],
                        "inventor": clean(str(row.get("inventor") or ""))[:180],
                        "family": chosen,
                        "terms": found[chosen],
                        "country": country,
                        "city": city,
                        "university": desk_name,
                        "href": f"https://patents.google.com/patent/{number}",
                    }
                )
            time.sleep(0.25)
            print(f"{desk_name} | {family} | kept {len(kept)}")
    OUT.write_text(json.dumps({"asof": "2026-10-26", "hits": kept, "errors": errors}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("WROTE", len(kept), "errors", errors)


if __name__ == "__main__":
    main()
