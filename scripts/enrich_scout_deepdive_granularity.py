#!/usr/bin/env python3
"""
Improve Next Gen Scout deep-dive granularity for OpenAlex-expanded researchers:

1) Drop non-biomedical OpenAlex fillers (e.g. astrophysics high h-index noise)
2) Re-fill founders top-20 with Life/Health Sciences authors only
3) Rebuild people on gap lanes from cleaned founders
4) Attach recent works (first / last-3 author) + abstracts from OpenAlex
   (PMID when available) onto scout people missing correspondingPapers
5) Fill focus from OpenAlex topics

Usage:
  py -u scripts/enrich_scout_deepdive_granularity.py
  py -u scripts/enrich_scout_deepdive_granularity.py --skip-refill --limit-enrich 40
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
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
# OpenAlex polite pool: include a real contact in the UA string.
UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"
TARGET = 20
YEAR_FROM = 2021
SAVE_EVERY = 15


def log(msg: str) -> None:
    """Windows cp1252-safe stdout."""
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)

BIO_DOMAINS = {"life sciences", "health sciences"}
GAP_LANE_IDS = {
    "af-vte",
    "attr",
    "lipids",
    "pah",
    "lupus",
    "ra",
    "onc-other",
    "immuno-other",
    "cardio-other",
    "neuro-other",
    "metabolic-other",
}

# Reuse institute resolution from expand_founders_top20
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


def http_get(url: str, retries: int = 8) -> dict | list:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    last: Exception | None = None
    delay = 1.5
    for _i in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            # OpenAlex polite-pool / 429 — back off hard
            if exc.code in (429, 503):
                time.sleep(delay)
                delay = min(delay * 2.0, 60.0)
                continue
            time.sleep(delay)
            delay = min(delay * 1.5, 30.0)
        except (urllib.error.URLError, TimeoutError) as exc:
            last = exc
            time.sleep(delay)
            delay = min(delay * 1.5, 30.0)
    raise RuntimeError(f"GET failed {url}: {last}")


def reconstruct_abstract(inv: dict | None) -> str:
    if not inv or not isinstance(inv, dict):
        return ""
    positions: dict[int, str] = {}
    for word, idxs in inv.items():
        for i in idxs:
            positions[int(i)] = word
    if not positions:
        return ""
    return " ".join(positions[i] for i in sorted(positions))


def is_biomedical_author(author: dict) -> bool:
    topics = author.get("topics") or []
    if not topics:
        # unknown — keep curated, drop pure OpenAlex unknowns with initials only
        return False
    for t in topics[:8]:
        domain = ((t.get("domain") or {}).get("display_name") or "").lower()
        if domain in BIO_DOMAINS:
            return True
    return False


def focus_from_topics(author: dict) -> str:
    names = []
    for t in (author.get("topics") or [])[:3]:
        n = (t.get("display_name") or "").strip()
        if n:
            names.append(n)
    return "; ".join(names)


def resolve_institution_id(query: str, country: str | None) -> str | None:
    q = urllib.parse.quote(query)
    data = http_get(f"https://api.openalex.org/institutions?search={q}&per_page=5")
    results = data.get("results") or []
    if not results:
        return None
    prefer = "GB" if country in ("uk", "gb") else ("IT" if country == "it" else None)
    if prefer:
        for r in results:
            if r.get("country_code") == prefer:
                return r["id"]
    return results[0]["id"]


def fetch_bio_authors(inst_id: str, n: int = 50) -> list[dict]:
    oid = inst_id.split("/")[-1]
    url = (
        "https://api.openalex.org/authors"
        f"?filter=last_known_institutions.id:{oid}"
        f"&sort=summary_stats.h_index:desc"
        f"&per_page={min(n, 50)}"
        "&select=id,display_name,orcid,works_count,cited_by_count,summary_stats,"
        "last_known_institutions,topics"
    )
    try:
        data = http_get(url)
    except Exception:
        url2 = (
            "https://api.openalex.org/authors"
            f"?filter=affiliations.institution.id:{oid}"
            f"&sort=cited_by_count:desc"
            f"&per_page={min(n, 50)}"
            "&select=id,display_name,orcid,works_count,cited_by_count,summary_stats,topics"
        )
        data = http_get(url2)
    out = []
    for a in data.get("results") or []:
        name = (a.get("display_name") or "").strip()
        if not name or len(name) < 3:
            continue
        low = name.lower()
        if any(x in low for x in ("consortium", "collaboration", "group author", "et al")):
            continue
        # Prefer full names over "M. Razzano"
        if re.match(r"^[A-Z]\.\s", name) and " " not in name[3:].strip():
            # single initial + surname only — often physics consortia noise
            if not is_biomedical_author(a):
                continue
        if not is_biomedical_author(a):
            continue
        stats = a.get("summary_stats") or {}
        out.append(
            {
                "name": name,
                "hIndex": stats.get("h_index"),
                "publications": a.get("works_count"),
                "citedBy": a.get("cited_by_count"),
                "orcid": a.get("orcid"),
                "openalex": a.get("id"),
                "focus": focus_from_topics(a),
                "topics": [
                    t.get("display_name")
                    for t in (a.get("topics") or [])[:5]
                    if t.get("display_name")
                ],
            }
        )
    return out


def expert_from_openalex(row: dict, areas: list[str]) -> dict:
    orcid = row.get("orcid") or ""
    oa = row.get("openalex") or ""
    if orcid and not str(orcid).startswith("http"):
        profile = f"https://orcid.org/{orcid}"
    elif orcid:
        profile = orcid
    else:
        profile = oa
    return {
        "id": slug(row["name"]),
        "name": row["name"],
        "title": "Researcher (OpenAlex)",
        "focus": row.get("focus") or "",
        "areas": areas,
        "hIndex": row.get("hIndex"),
        "publications": row.get("publications"),
        "patents": None,
        "startups": [],
        "achievements": [
            "Ranked among top-cited biomedical authors at this institute (OpenAlex Life/Health Sciences)."
        ],
        "recentPublications": [],
        "profileHref": profile,
        "openalexId": oa,
        "source": "openalex",
    }


def author_position_ok(authorships: list, author_id: str) -> str | None:
    """Return authorRole if this author is first or among last 3."""
    if not authorships:
        return None
    n = len(authorships)
    idxs = []
    aid = author_id.rstrip("/").split("/")[-1]
    for i, a in enumerate(authorships):
        aaid = ((a.get("author") or {}).get("id") or "").rstrip("/").split("/")[-1]
        if aaid == aid:
            idxs.append(i)
    if not idxs:
        return None
    last3 = set(range(max(0, n - 3), n))
    is_first = 0 in idxs
    is_last3 = any(i in last3 for i in idxs)
    if is_first and is_last3 and n <= 3:
        return "first_last3"
    if is_first:
        return "first"
    if is_last3:
        return "last3"
    return None


def fetch_works_for_author(author_id: str, display_name: str, *, per_page: int = 40) -> list[dict]:
    oid = author_id.rstrip("/").split("/")[-1]
    url = (
        "https://api.openalex.org/works"
        f"?filter=author.id:{oid},from_publication_date:{YEAR_FROM}-01-01"
        f"&sort=publication_date:desc"
        f"&per_page={per_page}"
        "&select=id,display_name,publication_year,authorships,primary_location,ids,"
        "abstract_inverted_index,type"
    )
    data = http_get(url)
    out: list[dict] = []
    for w in data.get("results") or []:
        role = author_position_ok(w.get("authorships") or [], author_id)
        if not role:
            continue
        title = (w.get("display_name") or "").strip()
        if not title:
            continue
        # Skip non-article noise lightly
        wtype = (w.get("type") or "").lower()
        if wtype in {"paratext", "peer-review"}:
            continue
        abstract = reconstruct_abstract(w.get("abstract_inverted_index"))
        ids = w.get("ids") or {}
        pmid = None
        if ids.get("pmid"):
            pmid = str(ids["pmid"]).rstrip("/").split("/")[-1]
        year = w.get("publication_year")
        if year is not None and int(year) < YEAR_FROM:
            continue
        journal = None
        loc = w.get("primary_location") or {}
        src = loc.get("source") or {}
        if isinstance(src, dict):
            journal = src.get("display_name")
        href = None
        if pmid:
            href = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
        elif ids.get("doi"):
            href = ids["doi"] if str(ids["doi"]).startswith("http") else f"https://doi.org/{ids['doi']}"
        elif loc.get("landing_page_url"):
            href = loc["landing_page_url"]
        row: dict = {
            "pmid": pmid,
            "year": year,
            "title": title,
            "journal": journal,
            "href": href,
            "authorRole": role,
            "by": display_name,
            "openalexWork": w.get("id"),
        }
        if abstract:
            row["abstract"] = {"en": abstract, "it": abstract}
        out.append(row)
        if len(out) >= 12:
            break
    return out


def resolve_author_id(name: str, openalex_id: str | None = None) -> tuple[str | None, dict | None]:
    if openalex_id:
        oid = openalex_id.rstrip("/").split("/")[-1]
        try:
            a = http_get(f"https://api.openalex.org/authors/{oid}")
            return a.get("id"), a
        except Exception:
            pass
    q = urllib.parse.quote(name)
    data = http_get(f"https://api.openalex.org/authors?search={q}&per_page=5")
    for a in data.get("results") or []:
        if is_biomedical_author(a):
            return a.get("id"), a
    # fallback: first result if name matches loosely
    results = data.get("results") or []
    if results:
        return results[0].get("id"), results[0]
    return None, None


def refill_founders(founders: dict, *, sleep: float) -> int:
    """Drop non-bio OpenAlex experts and refill with biomedical authors."""
    changed = 0
    for inst in founders.get("institutes") or []:
        name = inst["name"]
        country = inst.get("country")
        areas = [e.get("area") for e in (inst.get("excellence") or []) if e.get("area")]
        if not areas:
            areas = ["Oncology & haem-onc"]

        curated = [
            e
            for e in (inst.get("experts") or [])
            if e.get("source") != "openalex"
            and e.get("name")
            and not str(e.get("name")).startswith("Lead PI group")
        ]
        # Keep existing OpenAlex only if biomedical (re-check via stored openalexId when possible)
        kept_oa = []
        for e in inst.get("experts") or []:
            if e.get("source") != "openalex":
                continue
            oid = e.get("openalexId") or ""
            # Re-validate when we have id; else drop initials-only without focus
            if oid:
                try:
                    a = http_get(f"https://api.openalex.org/authors/{oid.rstrip('/').split('/')[-1]}")
                    time.sleep(sleep)
                    if is_biomedical_author(a):
                        e["focus"] = e.get("focus") or focus_from_topics(a)
                        e["name"] = a.get("display_name") or e["name"]
                        kept_oa.append(e)
                    continue
                except Exception:
                    pass
            # No id: keep only if focus looks biomedical / full name
            focus = (e.get("focus") or "").lower()
            if focus and not re.match(r"^[A-Z]\.\s", e.get("name") or ""):
                kept_oa.append(e)

        by_norm = {norm_name(e["name"]): e for e in curated}
        for e in kept_oa:
            by_norm.setdefault(norm_name(e["name"]), e)

        query = SEARCH_OVERRIDE.get(name) or name.split("·")[0].split(",")[0].strip()
        print(f"[refill] {name} → {query!r}", flush=True)
        try:
            iid = ID_OVERRIDE.get(name) or resolve_institution_id(query, country)
            if not iid:
                print("  no institution", flush=True)
                inst["experts"] = (curated + kept_oa)[:TARGET]
                continue
            authors = fetch_bio_authors(iid, n=50)
            print(f"  bio authors={len(authors)}", flush=True)
        except Exception as exc:
            print(f"  ERROR {exc}", flush=True)
            inst["experts"] = (curated + kept_oa)[:TARGET]
            continue

        merged = list(curated)
        for row in authors:
            if len(merged) >= TARGET:
                break
            key = norm_name(row["name"])
            if key in by_norm:
                e = by_norm[key]
                if e.get("hIndex") is None and row.get("hIndex") is not None:
                    e["hIndex"] = row["hIndex"]
                if not e.get("focus") and row.get("focus"):
                    e["focus"] = row["focus"]
                if not e.get("openalexId") and row.get("openalex"):
                    e["openalexId"] = row["openalex"]
                continue
            ex = expert_from_openalex(row, areas[:2])
            merged.append(ex)
            by_norm[key] = ex

        # append remaining kept_oa not already in
        for e in kept_oa:
            if len(merged) >= TARGET:
                break
            if norm_name(e["name"]) not in {norm_name(x["name"]) for x in merged}:
                merged.append(e)

        curated_keys = {norm_name(e["name"]) for e in curated}
        head = [e for e in merged if norm_name(e["name"]) in curated_keys]
        tail = [e for e in merged if norm_name(e["name"]) not in curated_keys]
        tail.sort(key=lambda e: (e.get("hIndex") or -1, e.get("publications") or -1), reverse=True)
        new_experts = (head + tail)[:TARGET]
        if [e.get("name") for e in new_experts] != [e.get("name") for e in (inst.get("experts") or [])]:
            changed += 1
        inst["experts"] = new_experts
        print(f"  experts={len(inst['experts'])}", flush=True)
        time.sleep(sleep)
    return changed


def people_from_experts(experts: list[dict]) -> list[dict]:
    people = []
    for e in experts[:20]:
        people.append(
            {
                "name": e.get("name"),
                "role": e.get("title") or "Researcher",
                "focus": e.get("focus") or "",
                "openalexId": e.get("openalexId"),
                "cvSummary": {
                    "en": (
                        f"{e.get('title') or 'Researcher'}. Focus: {e.get('focus') or '—'}."
                        f" H-index {e.get('hIndex') or '—'}; ~{e.get('publications') or '—'} publications"
                        f"{' (OpenAlex Life/Health Sciences)' if e.get('source') == 'openalex' else ' (desk/OpenAlex)'}."
                    ),
                    "it": (
                        f"{e.get('title') or 'Researcher'}. Focus: {e.get('focus') or '—'}."
                        f" H-index {e.get('hIndex') or '—'}; ~{e.get('publications') or '—'} pubblicazioni"
                        f"{' (OpenAlex Life/Health Sciences)' if e.get('source') == 'openalex' else ' (desk/OpenAlex)'}."
                    ),
                },
            }
        )
    return people


def rebuild_gap_lane_people(scout: dict, founders: dict) -> int:
    founders_by = {i["name"]: i for i in founders.get("institutes") or []}
    n = 0
    for lane in scout.get("lanes") or []:
        if lane.get("id") not in GAP_LANE_IDS:
            continue
        for node in lane.get("supply") or []:
            fe = founders_by.get(node.get("institute") or "", {}).get("experts") or []
            people = people_from_experts(fe)
            for block in (node.get("evidence") or {}).values():
                # Preserve papers/products if same name already enriched
                old_by = {
                    norm_name(p.get("name") or ""): p
                    for p in (block.get("people") or [])
                    if p.get("name")
                }
                merged = []
                for p in people:
                    key = norm_name(p["name"] or "")
                    old = old_by.get(key)
                    if old:
                        if old.get("correspondingPapers"):
                            p["correspondingPapers"] = old["correspondingPapers"]
                        if old.get("products"):
                            p["products"] = old["products"]
                        if old.get("screeningNote"):
                            p["screeningNote"] = old["screeningNote"]
                    merged.append(p)
                block["people"] = merged
                n += 1
            node["groups"] = [
                f"{p.get('name')} — {p.get('focus') or p.get('role')}"
                for p in people[:4]
                if p.get("name")
            ]
    return n


def founders_openalex_index(founders: dict) -> dict[str, str]:
    """norm_name → openalex author id."""
    out: dict[str, str] = {}
    for inst in founders.get("institutes") or []:
        for e in inst.get("experts") or []:
            name = (e.get("name") or "").strip()
            oid = (e.get("openalexId") or "").strip()
            if name and oid:
                out[norm_name(name)] = oid
    return out


def collect_people_needing_enrichment(
    scout: dict,
    *,
    gap_only: bool = False,
    ids_only: bool = False,
    id_index: dict[str, str] | None = None,
) -> list[tuple[str, str | None]]:
    """Unique (name, openalexId) missing papers."""
    seen: dict[str, tuple[str, str | None]] = {}
    for lane in scout.get("lanes") or []:
        if gap_only and lane.get("id") not in GAP_LANE_IDS:
            continue
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for p in block.get("people") or []:
                    name = (p.get("name") or "").strip()
                    if not name:
                        continue
                    key = norm_name(name)
                    if key in seen:
                        # upgrade missing id if we learn one later
                        if not seen[key][1] and (p.get("openalexId") or (id_index or {}).get(key)):
                            seen[key] = (
                                name,
                                p.get("openalexId") or (id_index or {}).get(key),
                            )
                        continue
                    if p.get("correspondingPapers"):
                        continue
                    oid = p.get("openalexId") or (id_index or {}).get(key)
                    if ids_only and not oid:
                        continue
                    seen[key] = (name, oid)
    # Prefer people with OpenAlex id first (no search → fewer 429s)
    rows = list(seen.values())
    rows.sort(key=lambda r: (0 if r[1] else 1, r[0].lower()))
    return rows


def apply_papers(
    scout: dict,
    papers_by: dict[str, list[dict]],
    meta_by: dict[str, dict],
) -> tuple[int, int]:
    n_touch = 0
    n_with = 0
    note = {
        "en": "Screening: papers where this researcher is first author or among the last three authors — last 5 years. Abstracts from OpenAlex/PubMed when available. Products only from what those sources describe.",
        "it": "Screening: papers in cui il ricercatore è primo autore oppure tra gli ultimi tre nomi — ultimi 5 anni. Abstract da OpenAlex/PubMed quando disponibili. Prodotti solo da quanto descritto in quelle fonti.",
    }
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for p in block.get("people") or []:
                    key = norm_name(p.get("name") or "")
                    if key not in papers_by:
                        continue
                    papers = papers_by[key]
                    p["correspondingPapers"] = papers
                    p["screeningNote"] = dict(note)
                    meta = meta_by.get(key) or {}
                    if meta.get("focus") and not (p.get("focus") or "").strip():
                        p["focus"] = meta["focus"]
                    if meta.get("display_name") and p.get("name") != meta["display_name"]:
                        # upgrade initials → full OpenAlex display name when safer
                        if re.match(r"^[A-Z]\.\s", p.get("name") or ""):
                            p["name"] = meta["display_name"]
                    if meta.get("openalexId"):
                        p["openalexId"] = meta["openalexId"]
                    if meta.get("cv_bit"):
                        cv = p.get("cvSummary") or {}
                        # refresh focus in cv lines lightly
                        if isinstance(cv, dict) and meta.get("focus"):
                            role = p.get("role") or "Researcher"
                            h = ""
                            m = re.search(r"H-index\s+([^;]+)", (cv.get("en") or ""))
                            if m:
                                h = m.group(1).strip()
                            pubs = ""
                            m2 = re.search(r"~([^ ]+)\s+publications", (cv.get("en") or ""))
                            if m2:
                                pubs = m2.group(1)
                            p["cvSummary"] = {
                                "en": f"{role}. Focus: {meta['focus']}. H-index {h or '—'}; ~{pubs or '—'} publications (OpenAlex Life/Health Sciences).",
                                "it": f"{role}. Focus: {meta['focus']}. H-index {h or '—'}; ~{pubs or '—'} pubblicazioni (OpenAlex Life/Health Sciences).",
                            }
                    n_touch += 1
                    if papers:
                        n_with += 1
    return n_touch, n_with


def save_scout(scout: dict) -> None:
    scout["asof"] = time.strftime("%Y-%m-%d")
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-refill", action="store_true")
    ap.add_argument("--skip-enrich", action="store_true")
    ap.add_argument("--gap-only", action="store_true", help="Only enrich people on gap lanes")
    ap.add_argument("--ids-only", action="store_true", help="Only people with known OpenAlex id")
    ap.add_argument("--limit-enrich", type=int, default=0)
    ap.add_argument("--sleep", type=float, default=1.5)
    args = ap.parse_args()

    founders = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    id_index = founders_openalex_index(founders)

    if not args.skip_refill:
        print("[1] refill founders with biomedical OpenAlex authors…", flush=True)
        n_ch = refill_founders(founders, sleep=args.sleep)
        founders["asof"] = time.strftime("%Y-%m-%d")
        FOUNDERS.write_text(
            json.dumps(founders, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        id_index = founders_openalex_index(founders)
        print(f"[1] founders institutes rewritten≈{n_ch}", flush=True)
    else:
        print("[1] skip refill (using current founders)", flush=True)

    print("[2] rebuild gap-lane people from cleaned founders…", flush=True)
    n_nodes = rebuild_gap_lane_people(scout, founders)
    print(f"[2] gap evidence blocks updated={n_nodes}", flush=True)
    save_scout(scout)
    print("[2] scout saved after rebuild (astro noise removed from gap lanes)", flush=True)

    papers_by: dict[str, list[dict]] = {}
    meta_by: dict[str, dict] = {}
    if not args.skip_enrich:
        need = collect_people_needing_enrichment(
            scout,
            gap_only=args.gap_only,
            ids_only=args.ids_only,
            id_index=id_index,
        )
        if args.limit_enrich:
            need = need[: args.limit_enrich]
        print(
            f"[3] enrich OpenAlex works for {len(need)} people"
            f"{' (gap lanes)' if args.gap_only else ''}"
            f"{' (ids only)' if args.ids_only else ''}…",
            flush=True,
        )
        junk_re = re.compile(r"\b(collaborator|network|programmes?|group|lab)\b", re.I)
        ok_since_save = 0

        for i, (name, oa_id) in enumerate(need, 1):
            key = norm_name(name)
            if junk_re.search(name):
                print(f"  [{i}/{len(need)}] {name}: skip junk name", flush=True)
                continue
            try:
                known_id = oa_id or id_index.get(key)
                aid, author = resolve_author_id(name, known_id)
                time.sleep(args.sleep)
                if not aid:
                    print(f"  [{i}/{len(need)}] {name}: no OpenAlex author", flush=True)
                    continue
                # Founders ids already bio-filtered; only gate search-resolved authors
                if not known_id and author and not is_biomedical_author(author):
                    print(f"  [{i}/{len(need)}] {name}: skip non-bio", flush=True)
                    continue
                works = fetch_works_for_author(aid, (author or {}).get("display_name") or name)
                time.sleep(args.sleep)
                if not works:
                    print(f"  [{i}/{len(need)}] {name}: 0 papers (keep empty)", flush=True)
                    continue
                papers_by[key] = works
                meta_by[key] = {
                    "focus": focus_from_topics(author or {}),
                    "display_name": (author or {}).get("display_name") or name,
                    "openalexId": aid,
                    "cv_bit": True,
                }
                ok_since_save += 1
                log(f"  [{i}/{len(need)}] {name}: {len(works)} papers")
                if ok_since_save >= SAVE_EVERY:
                    apply_papers(scout, papers_by, meta_by)
                    save_scout(scout)
                    log(f"  ...checkpoint save (+{ok_since_save})")
                    ok_since_save = 0
            except Exception as exc:
                log(f"  [{i}/{len(need)}] {name}: ERROR {exc}")
                time.sleep(max(12.0, args.sleep * 4))

        n_touch, n_with = apply_papers(scout, papers_by, meta_by)
        print(f"[3] applied papers touch={n_touch} with_papers={n_with}", flush=True)
    else:
        print("[3] skip enrich", flush=True)

    save_scout(scout)
    print(f"[done] {SCOUT}", flush=True)
    print(f"[done] {FOUNDERS}", flush=True)


if __name__ == "__main__":
    main()
