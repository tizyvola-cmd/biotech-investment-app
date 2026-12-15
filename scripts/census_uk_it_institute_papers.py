"""Deduped OpenAlex paper census for UK/IT roster institutes (last 2 years).

Resolves each institute to an OpenAlex ID, then counts unique works per country
with ``institutions.id:I1|I2|…`` so multi-affiliated papers are not summed twice.

Writes ``data/uk_it_institute_paper_census.json``.

  py -u scripts/census_uk_it_institute_papers.py
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT))

from platform_universities import load_institute_rows, paper_year_from  # noqa: E402
from platforms_desk_six_areas import SIX_AREA_IDS  # noqa: E402

OUT = ROOT / "data" / "uk_it_institute_paper_census.json"
ID_CACHE = ROOT / "data" / "uk_it_openalex_institution_ids.json"
MAILTO = "mailto:tizyvola@gmail.com"
LIFE_SCIENCE = "C71924100|C86803240|C120492129|C121332964"
SIX_SEARCH = (
    "cancer OR oncology OR tumour OR tumor OR alzheimer OR dementia OR "
    "parkinson OR diabetes OR obesity OR psoriasis OR lupus OR asthma OR "
    "cardio OR renal OR kidney OR schizophrenia OR depression OR epilepsy OR "
    "\"multiple sclerosis\" OR immunotherapy OR checkpoint OR atherosclerosis"
)


def _get(url: str, *, retries: int = 8) -> dict:
    last: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": MAILTO})
        try:
            with urllib.request.urlopen(req, timeout=90) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            if int(getattr(exc, "code", 0) or 0) != 429:
                raise
            wait = min(180.0, 8.0 * (2**attempt))
            print(f"  429 backoff {wait:.0f}s (attempt {attempt + 1}/{retries})", flush=True)
            time.sleep(wait)
        except Exception as exc:  # noqa: BLE001 — network flake
            last = exc
            time.sleep(min(30.0, 2.0 * (attempt + 1)))
    assert last is not None
    raise last


def resolve_institution(inst: dict) -> str | None:
    name = str(inst.get("name") or "").strip()
    country = str(inst.get("country") or "").strip().lower()
    want_cc = "GB" if country == "uk" else "IT"
    queries: list[str] = []
    for src in (
        inst.get("openalex") or [],
        inst.get("google") or [],
        [name],
        inst.get("needles") or [],
    ):
        for raw in src:
            q = str(raw or "").strip()
            if len(q) >= 4 and q not in queries:
                queries.append(q)
    for q in queries[:6]:
        url = (
            "https://api.openalex.org/institutions?search="
            + urllib.parse.quote(q)
            + "&per-page=8"
        )
        try:
            data = _get(url)
        except Exception:
            time.sleep(0.2)
            continue
        needles = [n.lower() for n in queries if len(n) >= 5]
        for row in data.get("results") or []:
            if str(row.get("country_code") or "").upper() != want_cc:
                continue
            display = str(row.get("display_name") or "").lower()
            if any(n in display for n in needles):
                return str(row.get("id") or "").split("/")[-1]
        time.sleep(0.12)
    return None


def count_works(inst_ids: list[str], year_from: int, *, six_only: bool = False) -> int:
    if not inst_ids:
        return 0
    # OpenAlex accepts OR via |; chunk if the filter gets too long.
    total = 0
    chunk_size = 25
    for i in range(0, len(inst_ids), chunk_size):
        chunk = inst_ids[i : i + chunk_size]
        id_filter = "|".join(chunk)
        filt = (
            f"institutions.id:{id_filter},"
            f"from_publication_date:{year_from}-01-01,"
            f"to_publication_date:{date.today().isoformat()},"
            f"type:article|review,"
            f"concepts.id:{LIFE_SCIENCE}"
        )
        if six_only:
            url = (
                "https://api.openalex.org/works?filter="
                + urllib.parse.quote(filt, safe=":,|")
                + "&search="
                + urllib.parse.quote(SIX_SEARCH)
                + "&per-page=1"
            )
        else:
            url = (
                "https://api.openalex.org/works?filter="
                + urllib.parse.quote(filt, safe=":,|")
                + "&per-page=1"
            )
        data = _get(url)
        total += int((data.get("meta") or {}).get("count") or 0)
        time.sleep(0.6)
    return total


def main() -> None:
    year_from = paper_year_from()
    rows = load_institute_rows()
    id_cache: dict[str, dict] = {}
    if ID_CACHE.is_file():
        try:
            raw_cache = json.loads(ID_CACHE.read_text(encoding="utf-8"))
            if isinstance(raw_cache, dict):
                id_cache = raw_cache
        except (OSError, json.JSONDecodeError):
            id_cache = {}

    resolved: dict[str, list[str]] = {"uk": [], "it": []}
    detail = []
    for i, inst in enumerate(rows, 1):
        country = str(inst.get("country") or "").lower()
        name = str(inst.get("name") or "")
        if country not in resolved:
            continue
        cached = id_cache.get(name) if isinstance(id_cache.get(name), dict) else None
        inst_id = str((cached or {}).get("id") or "").strip() or None
        if not inst_id:
            inst_id = resolve_institution(inst)
            id_cache[name] = {"id": inst_id, "country": country}
            ID_CACHE.write_text(json.dumps(id_cache, ensure_ascii=False, indent=2), encoding="utf-8")
            time.sleep(1.0)
        detail.append(
            {
                "name": name,
                "country": country,
                "openalexId": inst_id,
                "error": None if inst_id else "institution_unresolved",
            }
        )
        if inst_id and inst_id not in resolved[country]:
            resolved[country].append(inst_id)
        print(f"[{i}/{len(rows)}] resolve {country} {name}: {inst_id or '—'}", flush=True)

    by_country = {"uk": {"papers": 0, "papersInSix": 0}, "it": {"papers": 0, "papersInSix": 0}}
    for country, ids in resolved.items():
        print(f"count {country} n_ids={len(ids)}", flush=True)
        total = count_works(ids, year_from, six_only=False)
        six = min(total, count_works(ids, year_from, six_only=True))
        # Chunked OR can still overcount papers shared across chunks — small bias.
        by_country[country] = {"papers": total, "papersInSix": six}
        print(f"  {country}: {six}/{total}", flush=True)

    payload = {
        "ok": True,
        "asOf": date.today().isoformat(),
        "yearFrom": year_from,
        "sixAreas": list(SIX_AREA_IDS),
        "note": (
            "OpenAlex unique works (life-science article/review, last 2 years) "
            "affiliated with at least one roster institute. Six-area = title/abstract search bag. "
            "Chunked institution OR may slightly overcount papers shared across chunks."
        ),
        "uk": by_country["uk"],
        "it": by_country["it"],
        "institutes": detail,
        "resolvedIds": resolved,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"uk": by_country["uk"], "it": by_country["it"], "path": str(OUT)}, indent=2))


if __name__ == "__main__":
    main()
