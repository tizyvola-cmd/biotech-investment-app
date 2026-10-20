#!/usr/bin/env python3
"""
Expand vi26FoundersDataset experts to top-20 per institute via OpenAlex.

Keeps curated experts first (by name), then fills with OpenAlex authors ranked
by summary_stats.h_index / cited_by_count.

Usage:
  py -u scripts/expand_founders_top20.py
  py -u scripts/expand_founders_top20.py --limit 3
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOUNDERS = ROOT / "desktop-ui" / "src" / "sheet" / "vi26FoundersDataset.json"
UA = "SuperNovaDesk/1.0 (mailto:desk@supernova.local)"
TARGET = 20

# Desk institute name → OpenAlex search string (when display name is ambiguous)
SEARCH_OVERRIDE: dict[str, str] = {
    "Candiolo FPO-IRCCS, Torino": "Candiolo Cancer Institute",
    "IEO, Milano": "European Institute of Oncology",
    "IFOM, Milano": "IFOM",
    "San Raffaele, Milano": "IRCCS Ospedale San Raffaele",
    "Humanitas, Milano": "Humanitas University",
    "Mario Negri, Milano e Bergamo": "Mario Negri Institute",
    "IIT, Genova e Rovereto": "Istituto Italiano di Tecnologia",
    "IRCCS Gaslini, Genova": "Gaslini",
    "Università di Genova · San Martino": "Ospedale Policlinico San Martino",
    "Università degli Studi di Milano": "University of Milan",
    "Università di Padova": "University of Padua",
    "Università di Pisa": "University of Pisa",
    "Università Federico II, Napoli": "University of Naples Federico II",
    "IDI-IRCCS, Roma": "Istituto Dermopatico Immacolata",
    "Centro Cardiologico Monzino, Milano": "Centro Cardiologico Monzino",
    "San Raffaele Diabetes Research Institute": "IRCCS Ospedale San Raffaele",
    "UCL Cancer Institute": "University College London",
    "Francis Crick Institute": "Francis Crick Institute",
    "Institute of Cancer Research": "Institute of Cancer Research",
    "UCL · National Amyloidosis Centre": "University College London",
    "Imperial College · NHLI": "Imperial College London",
    "Imperial College · Endocrinologia": "Imperial College London",
    "UCL Queen Square · UK DRI": "University College London",
    "King's College London · St John's": "King's College London",
    "King's College London · IoPPN": "King's College London",
    "University of Oxford": "University of Oxford",
    "University of Oxford · CTSU": "University of Oxford",
    "University of Oxford · Kennedy Institute": "University of Oxford",
    "University of Oxford · OCDEM": "University of Oxford",
    "University of Oxford · Nuffield NDCN": "University of Oxford",
    "University of Cambridge · CRUK CI": "University of Cambridge",
    "University of Cambridge · BHF Centre": "University of Cambridge",
    "University of Cambridge · CITIID": "University of Cambridge",
    "University of Cambridge · MRC MDU": "University of Cambridge",
    "University of Cambridge · Clinical Neurosciences": "University of Cambridge",
    "University of Exeter": "University of Exeter",
    "University of Edinburgh · MS Centre": "University of Edinburgh",
}

# Hard OpenAlex institution IDs when search is unreliable
ID_OVERRIDE: dict[str, str] = {
    "Institute of Cancer Research": "https://openalex.org/I142947616",
    "UCL Cancer Institute": "https://openalex.org/I45129253",
    "San Raffaele, Milano": "https://openalex.org/I4210133214",
    "San Raffaele Diabetes Research Institute": "https://openalex.org/I4210133214",
    "Università di Genova · San Martino": "https://openalex.org/I4210146472",
}


def slug(s: str) -> str:
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:64]


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def http_get(url: str, retries: int = 4) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    last: Exception | None = None
    for i in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as exc:
            last = exc
            time.sleep(1.2 * (i + 1))
    raise RuntimeError(f"GET failed {url}: {last}")


def resolve_institution_id(query: str, country: str | None) -> str | None:
    q = urllib.parse.quote(query)
    data = http_get(f"https://api.openalex.org/institutions?search={q}&per_page=5")
    results = data.get("results") or []
    if not results:
        return None
    if country in ("uk", "gb"):
        prefer = "GB"
    elif country == "it":
        prefer = "IT"
    else:
        prefer = None
    if prefer:
        for r in results:
            if r.get("country_code") == prefer:
                return r["id"]
    return results[0]["id"]


def fetch_top_authors(inst_id: str, n: int = 30) -> list[dict]:
    """Authors last-known at institution, ranked by h-index then citations."""
    oid = inst_id.split("/")[-1]
    # Prefer authors currently affiliated
    url = (
        "https://api.openalex.org/authors"
        f"?filter=last_known_institutions.id:{oid}"
        f"&sort=summary_stats.h_index:desc"
        f"&per_page={min(n, 50)}"
        "&select=id,display_name,orcid,works_count,cited_by_count,summary_stats,"
        "last_known_institutions"
    )
    try:
        data = http_get(url)
    except Exception:
        # Fallback: affiliations filter
        url2 = (
            "https://api.openalex.org/authors"
            f"?filter=affiliations.institution.id:{oid}"
            f"&sort=cited_by_count:desc"
            f"&per_page={min(n, 50)}"
            "&select=id,display_name,orcid,works_count,cited_by_count,summary_stats"
        )
        data = http_get(url2)
    out = []
    for a in data.get("results") or []:
        stats = a.get("summary_stats") or {}
        name = (a.get("display_name") or "").strip()
        if not name or len(name) < 3:
            continue
        # Skip institutional / consortium placeholders
        low = name.lower()
        if any(x in low for x in ("consortium", "collaboration", "group author", "et al")):
            continue
        out.append(
            {
                "name": name,
                "hIndex": stats.get("h_index"),
                "publications": a.get("works_count"),
                "citedBy": a.get("cited_by_count"),
                "orcid": a.get("orcid"),
                "openalex": a.get("id"),
            }
        )
    return out


def expert_from_openalex(row: dict, areas: list[str]) -> dict:
    orcid = row.get("orcid") or ""
    profile = orcid if orcid.startswith("http") else (f"https://orcid.org/{orcid}" if orcid else row.get("openalex"))
    return {
        "id": slug(row["name"]),
        "name": row["name"],
        "title": "Researcher (OpenAlex)",
        "focus": "",
        "areas": areas,
        "hIndex": row.get("hIndex"),
        "publications": row.get("publications"),
        "patents": None,
        "startups": [],
        "achievements": [
            "Ranked among top-cited authors affiliated with this institute (OpenAlex)."
        ],
        "recentPublications": [],
        "profileHref": profile,
        "source": "openalex",
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="Process only first N institutes")
    ap.add_argument("--only-under", type=int, default=0, help="Only institutes with < N experts")
    ap.add_argument("--sleep", type=float, default=0.35)
    args = ap.parse_args()

    data = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    institutes = data.get("institutes") or []
    if args.only_under:
        institutes = [
            i for i in institutes if len(i.get("experts") or []) < args.only_under
        ]
    if args.limit:
        institutes = institutes[: args.limit]

    for i, inst in enumerate(institutes, 1):
        name = inst["name"]
        country = inst.get("country")
        areas = [e.get("area") for e in (inst.get("excellence") or []) if e.get("area")]
        if not areas:
            areas = ["Oncology & haem-onc"]

        curated = list(inst.get("experts") or [])
        # Prefer original curated (non-openalex) as head; keep all known names for dedupe
        curated_head = [e for e in curated if e.get("source") != "openalex"]
        curated_head = [
            e
            for e in curated_head
            if e.get("name") and not str(e.get("name", "")).startswith("Lead PI group")
        ]
        by_norm = {norm_name(e["name"]): e for e in curated_head}

        query = SEARCH_OVERRIDE.get(name) or name.split("·")[0].split(",")[0].strip()
        print(f"[{i}/{len(institutes)}] {name} → search {query!r}", flush=True)
        try:
            iid = ID_OVERRIDE.get(name) or resolve_institution_id(query, country)
            if not iid:
                print("  no OpenAlex institution", flush=True)
                inst["experts"] = curated_head[:TARGET]
                time.sleep(args.sleep)
                continue
            authors = fetch_top_authors(iid, n=40)
            print(f"  openalex {iid.split('/')[-1]} authors={len(authors)}", flush=True)
        except Exception as exc:
            print(f"  ERROR {exc}", flush=True)
            inst["experts"] = curated_head[:TARGET]
            time.sleep(args.sleep)
            continue

        merged = list(curated_head)
        for row in authors:
            if len(merged) >= TARGET:
                break
            key = norm_name(row["name"])
            if key in by_norm:
                e = by_norm[key]
                if e.get("hIndex") is None and row.get("hIndex") is not None:
                    e["hIndex"] = row["hIndex"]
                if e.get("publications") is None and row.get("publications") is not None:
                    e["publications"] = row["publications"]
                if not e.get("profileHref") and row.get("orcid"):
                    e["profileHref"] = (
                        row["orcid"]
                        if str(row["orcid"]).startswith("http")
                        else f"https://orcid.org/{row['orcid']}"
                    )
                continue
            merged.append(expert_from_openalex(row, areas[:2]))
            by_norm[key] = merged[-1]

        curated_keys = {norm_name(e["name"]) for e in curated_head}
        head = [e for e in merged if norm_name(e["name"]) in curated_keys]
        tail = [e for e in merged if norm_name(e["name"]) not in curated_keys]
        tail.sort(key=lambda e: (e.get("hIndex") or -1, e.get("publications") or -1), reverse=True)
        inst["experts"] = (head + tail)[:TARGET]
        print(f"  experts now {len(inst['experts'])}", flush=True)
        time.sleep(args.sleep)

    # Patch processed institutes into full dataset
    if args.limit or args.only_under:
        full = json.loads(FOUNDERS.read_text(encoding="utf-8"))
        by = {i["name"]: i for i in institutes}
        for inst in full["institutes"]:
            if inst["name"] in by:
                inst["experts"] = by[inst["name"]]["experts"]
        data = full

    data["asof"] = time.strftime("%Y-%m-%d")
    data["lead"] = {
        "en": "For each institute recognised as excellent in a patent-cliff area: up to the top 20 professors and researchers worth a first conversation — H-index, publications, patents, start-ups (OpenAlex + desk curation).",
        "it": "Per ciascun istituto riconosciuto d'eccellenza in un'area del patent cliff: fino ai top 20 professori e ricercatori con cui vale la pena parlare — H-index, pubblicazioni, brevetti, start-up (OpenAlex + curatela desk).",
    }
    FOUNDERS.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    n_exp = sum(len(i.get("experts") or []) for i in data["institutes"])
    print(f"[done] {FOUNDERS} institutes={len(data['institutes'])} experts={n_exp}", flush=True)


if __name__ == "__main__":
    main()
