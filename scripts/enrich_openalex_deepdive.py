#!/usr/bin/env python3
"""
Upgrade OpenAlex stub researchers in nextGenScoutDataset so deep dives are usable:
  - author h-index / works_count from OpenAlex
  - real corresponding papers with PMID/DOI href + short abstract
  - product.sourcePmids + inferred stage from paper titles
  - optional merge of founders startups / patents when name matches

Usage:
  py -u scripts/enrich_openalex_deepdive.py
  py -u scripts/enrich_openalex_deepdive.py --lane alz-neuro --limit 40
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
SCOUT = SHEET / "nextGenScoutDataset.json"
FOUNDERS = SHEET / "vi26FoundersDataset.json"

UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"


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
            log(f"  HTTP {e.code} {url[:100]}")
            return None
        except Exception as e:
            log(f"  err {e}")
            time.sleep(2)
    return None


def norm_name(s: str) -> str:
    s = (s or "").lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def oa_author_id(raw: str) -> str:
    raw = (raw or "").strip()
    if not raw:
        return ""
    m = re.search(r"(A\d+)", raw)
    return m.group(1) if m else ""


def infer_stage(titles: list[str]) -> dict:
    blob = " ".join(titles).lower()
    if re.search(r"\bphase\s*(iii|3)\b|\bphase\s*iii\b", blob):
        return {
            "id": "clinical",
            "label": {"en": "Clinical (Ph III evidence)", "it": "Clinico (evidenza Ph III)"},
        }
    if re.search(r"\bphase\s*(ii|2)\b", blob):
        return {
            "id": "clinical",
            "label": {"en": "Clinical (Ph II evidence)", "it": "Clinico (evidenza Ph II)"},
        }
    if re.search(r"\bphase\s*(i|1)\b|first[- ]in[- ]human|clinical trial", blob):
        return {
            "id": "clinical",
            "label": {"en": "Clinical / early clinical", "it": "Clinico / early clinical"},
        }
    if re.search(r"\bin\s*vivo\b|mouse|murine|rodent|preclinical", blob):
        return {
            "id": "preclinical",
            "label": {"en": "Preclinical / in vivo", "it": "Preclinico / in vivo"},
        }
    if re.search(r"\bbiomarker|assay|diagnostic|csf\b|plasma\b", blob):
        return {
            "id": "translational",
            "label": {"en": "Translational / biomarker", "it": "Traslazionale / biomarker"},
        }
    return {
        "id": "discovery",
        "label": {"en": "Discovery / academic", "it": "Discovery / accademico"},
    }


def infer_modality(titles: list[str], target_name: str) -> dict:
    blob = f"{' '.join(titles)} {target_name}".lower()
    if re.search(r"\b(antibody|mab\b|nanobod|immunoglobulin|gantenerumab|lecanemab|donanemab|aducanumab)\b", blob):
        return {"en": "mAb / antibody", "it": "mAb / antibody"}
    if re.search(r"\b(bispecific|trispecific|tce)\b", blob):
        return {"en": "Bi/trispecific", "it": "Bi/trispecific"}
    if re.search(r"\b(aso\b|sirna|antisense|oligonucleotide)\b", blob):
        return {"en": "siRNA / ASO / oligo", "it": "siRNA / ASO / oligo"}
    if re.search(r"\b(small[- ]molecule|inhibitor|agonist|antagonist|memantine)\b", blob):
        return {"en": "Small molecule", "it": "Small molecule"}
    if re.search(r"\b(gene therap|aav|crispr|cell therap)\b", blob):
        return {"en": "Cell / gene therapy", "it": "Cell / gene therapy"}
    if re.search(r"\b(peptide)\b", blob):
        return {"en": "Peptide", "it": "Peptide"}
    if re.search(r"\b(biomarker|assay|diagnostic)\b", blob):
        return {"en": "Biomarker / assay", "it": "Biomarker / assay"}
    return {"en": "Academic / translational", "it": "Accademico / traslazionale"}


def fetch_author(oa_id: str) -> dict | None:
    aid = oa_author_id(oa_id)
    if not aid:
        return None
    url = f"https://api.openalex.org/authors/{aid}"
    data = http_get(url)
    time.sleep(0.3)
    return data if isinstance(data, dict) else None


def fetch_author_works(oa_id: str, per_page: int = 8) -> list[dict]:
    aid = oa_author_id(oa_id)
    if not aid:
        return []
    filt = f"author.id:{aid},from_publication_date:2018-01-01,type:article"
    url = (
        "https://api.openalex.org/works?"
        + urllib.parse.urlencode(
            {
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


def work_to_paper(w: dict) -> dict | None:
    title = (w.get("title") or "").strip()
    if not title:
        return None
    ids = w.get("ids") or {}
    pmid = None
    if ids.get("pmid"):
        m = re.search(r"(\d{5,})", str(ids["pmid"]))
        pmid = m.group(1) if m else None
    doi = ids.get("doi") or w.get("doi")
    href = None
    if pmid:
        href = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
    elif doi:
        href = doi if str(doi).startswith("http") else f"https://doi.org/{str(doi).replace('https://doi.org/', '')}"
    elif w.get("id"):
        href = str(w["id"]).replace("https://openalex.org/", "https://openalex.org/")
    year = None
    try:
        year = int(str(w.get("publication_year") or "")[:4])
    except ValueError:
        year = None
    abstract_bits = []
    inv = w.get("abstract_inverted_index")
    if isinstance(inv, dict) and inv:
        # reconstruct roughly
        positions: list[tuple[int, str]] = []
        for word, idxs in inv.items():
            for i in idxs:
                positions.append((int(i), word))
        positions.sort()
        abstract_bits.append(" ".join(w for _, w in positions)[:600])
    journal = ""
    primary = w.get("primary_location") or {}
    source = primary.get("source") or {}
    journal = source.get("display_name") or ""
    paper: dict = {
        "title": title[:240],
        "year": year,
        "href": href,
        "journal": journal,
        "authorRole": "corresponding",
    }
    if pmid:
        paper["pmid"] = pmid
    if abstract_bits:
        paper["abstract"] = {
            "en": abstract_bits[0],
            "it": abstract_bits[0],
        }
    return paper


def is_openalex_stub(person: dict) -> bool:
    role = person.get("role") or ""
    cv = ((person.get("cvSummary") or {}).get("en") or "")
    if person.get("openalexId"):
        return True
    if re.search(r"openalex", role, re.I) or re.search(r"openalex", cv, re.I):
        return True
    return False


def load_founders_by_name() -> dict[str, dict]:
    data = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    for inst in data.get("institutes") or []:
        for e in inst.get("experts") or []:
            key = norm_name(e.get("name") or "")
            if not key:
                continue
            prev = out.get(key)
            # Prefer richer entry
            score = (e.get("hIndex") or 0) + (e.get("publications") or 0) / 100
            prev_score = ((prev or {}).get("hIndex") or 0) + ((prev or {}).get("publications") or 0) / 100
            if not prev or score >= prev_score:
                out[key] = e
    return out


def enrich_person(person: dict, founders: dict[str, dict], works_n: int) -> bool:
    """Return True if person was modified.

    Guardrail: when openalexId is present, ALWAYS use that author id.
    Never replace via name search (omonimi). Name resolution is out of scope here.
    """
    oa = person.get("openalexId") or ""
    if not oa_author_id(oa):
        # No trusted id — do not search by name (homonym risk).
        return False

    author = fetch_author(oa)
    works = fetch_author_works(oa, per_page=works_n)
    papers = [p for p in (work_to_paper(w) for w in works) if p]
    titles = [p["title"] for p in papers]

    changed = False
    stats = (author or {}).get("summary_stats") or {}
    h_index = stats.get("h_index")
    works_count = (author or {}).get("works_count")
    cited = (author or {}).get("cited_by_count")

    fe = founders.get(norm_name(person.get("name") or ""))
    if fe:
        if person.get("hIndex") is None and fe.get("hIndex") is not None:
            person["hIndex"] = fe["hIndex"]
            changed = True
        if person.get("publications") is None and fe.get("publications") is not None:
            person["publications"] = fe["publications"]
            changed = True
        if person.get("patents") is None and fe.get("patents") is not None:
            person["patents"] = fe["patents"]
            changed = True
        if fe.get("startups") and not person.get("startups"):
            person["startups"] = fe["startups"]
            changed = True
        if fe.get("profileHref") and not person.get("profileHref"):
            person["profileHref"] = fe["profileHref"]
            changed = True

    # Always refresh metrics from the trusted OpenAlex author id.
    if h_index is not None:
        person["hIndex"] = int(h_index)
        changed = True
    if works_count is not None:
        person["publications"] = int(works_count)
        changed = True

    # Always refresh papers when we got real ones with pmid/href
    rich = [p for p in papers if p.get("pmid") or p.get("href")]
    if rich:
        person["correspondingPapers"] = rich[:8]
        changed = True

    # CV from OpenAlex + metrics
    last = ((author or {}).get("last_known_institutions") or [{}])[0]
    inst_label = last.get("display_name") or ""
    cv_en = (
        f"OpenAlex author"
        + (f" · {inst_label}" if inst_label else "")
        + (f" · h-index {person.get('hIndex')}" if person.get("hIndex") is not None else "")
        + (f" · {person.get('publications')} works" if person.get("publications") is not None else "")
        + (f" · {cited} citations" if cited else "")
        + "."
    )
    person["cvSummary"] = {"en": cv_en, "it": cv_en}
    if not (person.get("role") or "").strip() or "OpenAlex" in (person.get("role") or ""):
        person["role"] = "Researcher (OpenAlex)"
    changed = True

    # Do NOT invent "{target} programme" clone products — leave products empty
    # for Gemini / multi-source enrich to fill from real papers.
    products = [
        p
        for p in (person.get("products") or [])
        if isinstance(p, dict)
        and (p.get("name") or "").strip()
        and not re.search(r"(programme|program)$", (p.get("name") or ""), re.I)
    ]
    if products != (person.get("products") or []):
        person["products"] = products
        changed = True

    pmids = [p["pmid"] for p in rich if p.get("pmid")]
    stage = infer_stage(titles)
    for prod in products:
        name = prod.get("name") or ""
        modality = infer_modality(titles, name)
        if modality and (
            not prod.get("technology")
            or "Academic" in ((prod.get("technology") or {}).get("en") or "")
        ):
            prod["technology"] = modality
            changed = True
        if pmids:
            prod["sourcePmids"] = pmids[:5]
            changed = True
        if not prod.get("stage"):
            prod["stage"] = stage
            changed = True
        # Keep existing moa/indication if already set from target map

    # Patent search link (desk note — not a filing list)
    if not person.get("inventorPatents"):
        q = urllib.parse.quote(person.get("name") or "")
        person["inventorPatents"] = [
            {
                "title": f"Google Patents inventor search — {person.get('name')}",
                "href": f"https://patents.google.com/?inventor={q}",
                "note": "OpenAlex has no patent graph — verify filings on Google Patents / Espacenet.",
            }
        ]
        if person.get("patents") is None and fe and fe.get("patents") is not None:
            person["patents"] = fe["patents"]
        changed = True

    return changed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lane", default="", help="Only this lane id (e.g. alz-neuro)")
    ap.add_argument("--limit", type=int, default=0, help="Max OpenAlex people to enrich (0=all)")
    ap.add_argument("--works", type=int, default=8, help="Works to pull per author")
    ap.add_argument("--force", action="store_true", help="Re-enrich even if already has PMID papers")
    args = ap.parse_args()

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = load_founders_by_name()
    touched = 0
    scanned = 0

    for lane in scout.get("lanes") or []:
        if args.lane and lane.get("id") != args.lane:
            continue
        for node in lane.get("supply") or []:
            evid = node.get("evidence") or {}
            for _plat, ev in evid.items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    if not is_openalex_stub(person):
                        continue
                    # Skip if already richly enriched unless --force
                    existing = person.get("correspondingPapers") or []
                    if (
                        not args.force
                        and any(p.get("pmid") for p in existing)
                        and person.get("hIndex") is not None
                    ):
                        continue
                    scanned += 1
                    if args.limit and touched >= args.limit:
                        break
                    name = person.get("name")
                    log(f"  enrich {lane.get('id')} · {node.get('institute')} · {name}")
                    if enrich_person(person, founders, args.works):
                        touched += 1
                if args.limit and touched >= args.limit:
                    break
            if args.limit and touched >= args.limit:
                break
        if args.limit and touched >= args.limit:
            break

    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"\nDone. scanned stubs={scanned} enriched={touched} → {SCOUT}")


if __name__ == "__main__":
    main()
