"""Run 1 — keyword-first Platforms patent screen.

1. Query Google Patents by family seed keywords (no assignee filter).
2. Keep a hit only when the assignee text matches a UK/IT university needle.
3. Classify with the full family vocabulary.

Output: scripts/_platform_keyword_first_hits.json (review list, not the desk).
Run 2 is the university deep search (screen_platform_ops_patents / assignee).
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
from platform_family_keywords import (  # noqa: E402
    API_SEED_QUERIES,
    FAMILIES,
    keep_for_com_screen,
    match_modalities,
    has_composition_of_matter,
)
from platform_universities import match_university  # noqa: E402

OUT = ROOT / "scripts" / "_platform_keyword_first_hits.json"

# One Google query per seed (not a single OR blob) so university filings are not
# crowded out by company hits on the first page.
SEED_QUERIES = [
    (family, seed) for family, seeds in API_SEED_QUERIES.items() for seed in seeds
]

COMPILED = {
    family: [
        (phrase, re.compile(r"(?<!\w)" + re.escape(phrase) + r"s?(?!\w)", re.I))
        for phrase in phrases
    ]
    for family, phrases in FAMILIES.items()
}

FOREIGN = re.compile(r"nanjing|suzhou|shenzhen|shanghai|beijing|tsinghua|fudan", re.I)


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
    return max(found, key=lambda family: (len(found[family]), family == query_family))


def google_keyword(query: str, num: int = 40) -> list[dict]:
    """Keyword search only — no assignee. Prefer EP/WO/GB/IT publications in the query."""
    phrase = f'"{query}"' if " " in query else query
    scoped = f"({phrase}) (EP OR WO OR GB OR IT OR Cambridge OR Oxford OR Imperial OR Padova OR Sapienza)"
    from platform_universities import patent_min_ymd

    raw = f"q={urllib.parse.quote_plus(scoped)}&after={patent_min_ymd()}&num={num}"
    url = "https://patents.google.com/xhr/query?url=" + urllib.parse.quote(raw, safe="") + "&exp="
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=45) as response:
        data = json.loads(response.read().decode())
    clusters = (data.get("results") or {}).get("cluster") or []
    rows: list[dict] = []
    for cluster in clusters:
        for item in cluster.get("result") or []:
            if isinstance(item, dict):
                rows.append(item.get("patent") or item)
    return rows


def main() -> None:
    kept: list[dict] = []
    seen: set[str] = set()
    discovered: dict[str, dict] = {}
    errors = 0
    for family, seed in SEED_QUERIES:
        try:
            rows = google_keyword(seed)
        except Exception as exc:  # noqa: BLE001
            errors += 1
            print("ERR", family, seed, type(exc).__name__, flush=True)
            time.sleep(0.5)
            continue
        added = 0
        for row in rows:
            number = clean(str(row.get("publication_number") or ""))
            title = clean(str(row.get("title") or ""))
            snippet = clean(str(row.get("snippet") or ""))
            assignee = clean(str(row.get("assignee") or ""))
            inventor = clean(str(row.get("inventor") or ""))
            blob_party = f"{assignee}\n{inventor}\n{title}"
            if FOREIGN.search(assignee):
                continue
            matched = match_university(blob_party)
            if not matched:
                continue
            country, city, desk = matched
            pub_raw = str(row.get("publication_date") or "").strip()
            year = year_of(pub_raw)
            if year and year < 2021:
                continue
            blob = f"{title}\n{snippet}\n{assignee}"
            if not keep_for_com_screen(title, snippet):
                continue
            found = match_families(blob)
            chosen = choose_family(found, family) or family
            if not found and chosen != family:
                continue
            if not found:
                found = {family: [seed]}
            key = re.sub(r"[^A-Z0-9]", "", number.upper())[:14]
            if not key or key in seen:
                continue
            seen.add(key)
            modalities = match_modalities(blob)
            hit = {
                "number": number,
                "year": year,
                "title": title[:240],
                "snippet": snippet[:500],
                "assignee": assignee[:180],
                "inventor": inventor[:180],
                "family": chosen,
                "query_family": family,
                "seed": seed,
                "terms": found.get(chosen) or [seed],
                "modalities": modalities,
                "composition_of_matter": has_composition_of_matter(blob),
                "country": country,
                "city": city,
                "university": desk,
                "href": f"https://patents.google.com/patent/{number}",
                "run": 1,
            }
            # Prefer day-precise Google publication_date when present.
            digits = re.sub(r"\D", "", pub_raw)
            if len(digits) >= 8:
                hit["publishedDate"] = f"{digits[:4]}-{digits[4:6]}-{digits[6:8]}"
            kept.append(hit)
            )
            discovered[desk] = {"country": country, "city": city, "university": desk}
            added += 1
        print(
            f"run1 keyword | {family} | {seed} | rows {len(rows)} | new {added} | kept {len(kept)}",
            flush=True,
        )
        time.sleep(0.3)

    payload = {
        "asof": "2026-10-26",
        "run": 1,
        "method": "keyword-first then UK/IT university match",
        "hits": kept,
        "universities_discovered": sorted(discovered.values(), key=lambda row: (row["country"], row["city"], row["university"])),
        "errors": errors,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print("WROTE", OUT.name, "hits", len(kept), "unis", len(discovered), "errors", errors, flush=True)


if __name__ == "__main__":
    main()
