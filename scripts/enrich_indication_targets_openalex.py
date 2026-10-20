#!/usr/bin/env python3
"""
Enrich top5IndicationTargetMap with UK/IT researchers from OpenAlex per target,
and inject matching people into the alz-neuro (and other) scout lanes so deep-dive works.

Usage:
  py -u scripts/enrich_indication_targets_openalex.py
  py -u scripts/enrich_indication_targets_openalex.py --indication "Alzheimer's disease"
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
SHEET = ROOT / "desktop-ui" / "src" / "sheet"
TARGET_MAP = SHEET / "top5IndicationTargetMap.json"
SCOUT = SHEET / "nextGenScoutDataset.json"
LANE_MAP = SHEET / "top5IndicationLaneMap.json"

UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"

# Desk institute display name → OpenAlex search string
INST_SEARCH: dict[str, str] = {
    "UCL Queen Square · UK DRI": "University College London",
    "University of Oxford · Nuffield NDCN": "University of Oxford",
    "University of Cambridge · Clinical Neurosciences": "University of Cambridge",
    "King's College London · IoPPN": "King's College London",
    "University of Edinburgh · MS Centre": "University of Edinburgh",
    "IIT, Genova e Rovereto": "Istituto Italiano di Tecnologia",
    "Università degli Studi di Milano": "University of Milan",
    "San Raffaele, Milano": "IRCCS Ospedale San Raffaele",
    "Mario Negri, Milano e Bergamo": "Mario Negri Institute",
    "Università di Padova": "University of Padua",
    "Università di Pisa": "University of Pisa",
}

# OpenAlex institution name fragments → desk institute
OA_TO_DESK: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"university college london|ucl\b", re.I), "UCL Queen Square · UK DRI"),
    (re.compile(r"university of oxford|oxford university", re.I), "University of Oxford · Nuffield NDCN"),
    (re.compile(r"university of cambridge|cambridge university", re.I), "University of Cambridge · Clinical Neurosciences"),
    (re.compile(r"king.?s college london", re.I), "King's College London · IoPPN"),
    (re.compile(r"university of edinburgh|edinburgh university", re.I), "University of Edinburgh · MS Centre"),
    (re.compile(r"italiano di tecnologia|\biit\b", re.I), "IIT, Genova e Rovereto"),
    (re.compile(r"university of milan|universit[aà] degli studi di milano|statale di milano", re.I), "Università degli Studi di Milano"),
    (re.compile(r"san raffaele", re.I), "San Raffaele, Milano"),
    (re.compile(r"mario negri", re.I), "Mario Negri, Milano e Bergamo"),
    (re.compile(r"university of padua|universit[aà] (degli studi )?di padova|padova", re.I), "Università di Padova"),
    (re.compile(r"university of pisa|universit[aà] (degli studi )?di pisa", re.I), "Università di Pisa"),
    (re.compile(r"imperial college", re.I), "Imperial College · NHLI"),
    (re.compile(r"francis crick", re.I), "Francis Crick Institute"),
]

COUNTRY = {"GB": "uk", "IT": "it"}


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def http_get(url: str, retries: int = 8) -> dict | list | None:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = min(90, 5 * (2**attempt))
                log(f"  429 backoff {wait}s")
                time.sleep(wait)
                continue
            log(f"  HTTP {e.code} {url[:80]}")
            return None
        except Exception as e:
            log(f"  err {e}")
            time.sleep(2)
    return None


def map_inst(oa_name: str) -> str | None:
    for rx, desk in OA_TO_DESK:
        if rx.search(oa_name or ""):
            return desk
    return None


def query_works(indication: str, target_name: str, keywords: list[str], per_page: int = 40) -> list[dict]:
    """Recent GB/IT works mentioning indication + target keywords."""
    q_bits = [indication.split("(")[0].strip()]
    # Prefer strongest keyword tokens
    for k in keywords[:4]:
        if len(k) >= 3:
            q_bits.append(k)
    q_bits.append(target_name.split("(")[0].strip()[:40])
    q = " ".join(dict.fromkeys(q_bits))  # unique order-preserving
    filt = "institutions.country_code:GB|IT,from_publication_date:2019-01-01,type:article"
    url = (
        "https://api.openalex.org/works?"
        + urllib.parse.urlencode(
            {
                "search": q,
                "filter": filt,
                "per_page": str(per_page),
                "sort": "cited_by_count:desc",
            }
        )
    )
    data = http_get(url)
    time.sleep(0.35)
    if not isinstance(data, dict):
        return []
    return list(data.get("results") or [])


def authors_from_works(works: list[dict], target_keywords: list[str], limit: int = 12) -> list[dict]:
    """Aggregate UK/IT authors mapped to desk institutes."""
    scores: dict[str, dict] = {}
    for w in works:
        title = (w.get("title") or "").lower()
        # Soft relevance: at least one keyword in title (else keep if work already search-filtered)
        kw_hit = any(k.lower() in title for k in target_keywords if len(k) >= 4)
        for auth in w.get("authorships") or []:
            author = auth.get("author") or {}
            name = (author.get("display_name") or "").strip()
            if not name or len(name) < 4:
                continue
            insts = auth.get("institutions") or []
            desk = None
            country = None
            oa_inst = ""
            for inst in insts:
                cc = (inst.get("country_code") or "").upper()
                if cc not in COUNTRY:
                    continue
                mapped = map_inst(inst.get("display_name") or "")
                if mapped:
                    desk = mapped
                    country = COUNTRY[cc]
                    oa_inst = inst.get("display_name") or ""
                    break
            if not desk:
                continue
            key = f"{name.lower()}::{desk}"
            row = scores.get(key)
            if not row:
                row = {
                    "name": name,
                    "institute": desk,
                    "country": country,
                    "openalexId": author.get("id") or "",
                    "works": 0,
                    "cited": 0,
                    "focus": "",
                    "kwHits": 0,
                }
                scores[key] = row
            row["works"] += 1
            row["cited"] += int(w.get("cited_by_count") or 0)
            if kw_hit:
                row["kwHits"] += 1
            if not row["focus"] and title:
                row["focus"] = (w.get("title") or "")[:120]
    ranked = sorted(
        scores.values(),
        key=lambda r: (r["kwHits"], r["works"], r["cited"]),
        reverse=True,
    )
    return ranked[:limit]


def ensure_lane_person(lane: dict, link: dict, target: dict) -> None:
    """Inject OpenAlex person into lane supply so deep-dive can resolve them."""
    inst_name = link["institute"]
    supply = lane.setdefault("supply", [])
    node = next((n for n in supply if n.get("institute") == inst_name), None)
    if not node:
        node = {
            "institute": inst_name,
            "country": link.get("country") or "uk",
            "why": {
                "en": "OpenAlex-enriched neurodegeneration / indication target activity.",
                "it": "Attivita target (OpenAlex) su neurodegenerazione / indicazione.",
            },
            "evidence": {"protein_eng": {"people": []}},
        }
        supply.append(node)
    evid = node.setdefault("evidence", {})
    pe = evid.setdefault("protein_eng", {"people": []})
    people = pe.setdefault("people", [])
    if any((p.get("name") or "").lower() == link["name"].lower() for p in people):
        # Enrich focus with target keywords for matching
        for p in people:
            if (p.get("name") or "").lower() == link["name"].lower():
                focus = p.get("focus") or ""
                extra = f"{target.get('name')}; {', '.join((target.get('keywords') or [])[:4])}"
                if target.get("name", "").split("(")[0].strip().lower() not in focus.lower():
                    p["focus"] = f"{focus}; {extra}".strip("; ")
                return
    kw = ", ".join((target.get("keywords") or [])[:6])
    title = link.get("focus") or f"{target.get('name')} therapeutic research"
    people.append(
        {
            "name": link["name"],
            "role": "Researcher (OpenAlex)",
            "focus": f"{target.get('name')}: {kw}. {link.get('focus') or ''}".strip(),
            "products": [
                {
                    "name": f"{target.get('name')} programme",
                    "technology": {"en": "Academic / translational", "it": "Accademico / traslazionale"},
                    "indication": {"en": target.get("name") or "", "it": target.get("name") or ""},
                    "moa": {"en": target.get("pathway") or "", "it": target.get("pathway") or ""},
                    "targetProtein": {"en": target.get("name") or "", "it": target.get("name") or ""},
                    "pathway": {"en": target.get("pathway") or "", "it": target.get("pathway") or ""},
                    "biologicalProcess": {"en": "Therapeutic targeting", "it": "Targeting terapeutico"},
                }
            ],
            "correspondingPapers": [
                {
                    "title": title[:200],
                    "abstract": {
                        "en": f"Therapeutic targeting of {target.get('name')} — disease treatment research (OpenAlex-linked).",
                        "it": f"Targeting terapeutico di {target.get('name')} — ricerca (OpenAlex).",
                    },
                }
            ],
            "inventorPatents": [],
            "cvSummary": {
                "en": f"OpenAlex UK/IT author linked to {target.get('name')} on this indication.",
                "it": f"Autore OpenAlex UK/IT collegato a {target.get('name')} su questa indicazione.",
            },
            "openalexId": link.get("openalexId") or "",
        }
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--indication", default="", help="Only enrich this indication")
    ap.add_argument("--max-targets", type=int, default=0, help="Limit targets per indication (0=all)")
    ap.add_argument("--per-target", type=int, default=10, help="Max researchers per target")
    args = ap.parse_args()

    tmap = json.loads(TARGET_MAP.read_text(encoding="utf-8"))
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    lane_map = json.loads(LANE_MAP.read_text(encoding="utf-8"))
    lanes_by = {l["id"]: l for l in scout.get("lanes") or []}

    inds = list((tmap.get("byIndication") or {}).keys())
    if args.indication:
        inds = [i for i in inds if i == args.indication]
        if not inds:
            raise SystemExit(f"indication not found: {args.indication}")

    for ind in inds:
        block = tmap["byIndication"][ind]
        targets = list(block.get("targets") or [])
        if args.max_targets:
            targets = targets[: args.max_targets]
        lane_ids = lane_map.get(ind) or []
        log(f"\n=== {ind} ({len(targets)} targets) lanes={lane_ids}")
        for t in targets:
            log(f"  target: {t.get('name')}")
            works = query_works(ind, t.get("name") or "", t.get("keywords") or [])
            links = authors_from_works(works, t.get("keywords") or [], limit=args.per_target)
            # Persist desk links on target
            t["deskLinks"] = [
                {
                    "name": r["name"],
                    "institute": r["institute"],
                    "country": r["country"],
                    "openalexId": r.get("openalexId") or "",
                    "focus": r.get("focus") or "",
                    "works": r.get("works") or 0,
                }
                for r in links
            ]
            # Ensure keywords include target name tokens for fallback matching
            kws = list(t.get("keywords") or [])
            for tok in re.split(r"[^a-zA-Z0-9]+", t.get("name") or ""):
                if len(tok) >= 3 and tok.lower() not in {x.lower() for x in kws}:
                    kws.append(tok.lower())
            t["keywords"] = kws[:16]
            log(f"    OpenAlex links: {len(links)}")
            for lid in lane_ids:
                lane = lanes_by.get(lid)
                if not lane:
                    continue
                for r in links:
                    ensure_lane_person(lane, r, t)
            time.sleep(0.2)

    TARGET_MAP.write_text(json.dumps(tmap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log("\nWrote target map + scout lanes")


if __name__ == "__main__":
    main()
