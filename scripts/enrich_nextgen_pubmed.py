#!/usr/bin/env python3
"""
Enrich Next Gen Scout researcher dossiers:
  - strip lane copy-paste fields (whyInPlatform, fake MoA/target, etc.)
  - fetch PubMed papers (last 5 years) where the person is FIRST author
    OR among the LAST THREE author names — + full PubMed abstract
  - attach correspondingPapers on each person
  - seed curated products only where papers/patents clearly describe an asset

Usage:
  py scripts/enrich_nextgen_pubmed.py
  py scripts/enrich_nextgen_pubmed.py --limit-people 30
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

FAKE_PERSON_KEYS = (
    "whyInPlatform",
    "technology",
    "valueProposition",
    "indication",
    "stage",
    "moa",
    "targetProtein",
    "pathway",
)

SCREENING_NOTE = {
    "en": "Screening: papers where this researcher is first author or among the last three authors — last 5 years. Abstracts from PubMed. Products only from what those sources describe.",
    "it": "Screening: papers in cui il ricercatore è primo autore oppure tra gli ultimi tre nomi — ultimi 5 anni. Abstract da PubMed. Prodotti solo da quanto descritto in quelle fonti.",
}

SKIP_NAME_RE = re.compile(
    r"\b(lab|collaborator|programmes?|group)\b",
    re.I,
)

# Curated products keyed by normalised researcher name — only when papers clearly
# describe a named product / platform (not lane cliff boilerplate).
CURATED_PRODUCTS: dict[str, list[dict]] = {
    "luigi naldini": [
        {
            "name": "Temferon (IFN-α gene therapy)",
            "technology": {
                "en": "Autologous HSPC gene therapy: lentiviral vector encoding interferon-α under a tumour-myeloid promoter (TEMferon platform).",
                "it": "Gene therapy HSPC autologhe: vettore lentivirale che esprime interferon-α sotto promotore mieloide tumorale (piattaforma TEMferon).",
            },
            "indication": {
                "en": "Glioblastoma (phase 1/2a first-in-human); tumour-targeted cytokine delivery in immunologically cold brain tumours.",
                "it": "Glioblastoma (fase 1/2a first-in-human); delivery mirato di citochine in tumori cerebrali immunologicamente freddi.",
            },
            "moa": {
                "en": "Engineered myeloid progeny deliver interferon-α into the tumour microenvironment, unlocking endogenous T-cell responses and supporting CAR-T efficacy.",
                "it": "La progenie mieloide engineered rilascia interferon-α nel microambiente tumorale, sbloccando risposte T endogene e supportando l'efficacia CAR-T.",
            },
            "targetProtein": {
                "en": "IFN-α / type-I interferon receptor (IFNAR) pathway in tumour-infiltrating myeloid and immune compartments.",
                "it": "Pathway IFN-α / recettore interferon di tipo I (IFNAR) nei compartimenti mieloidi e immuni infiltranti il tumore.",
            },
            "pathway": {
                "en": "Type-I interferon signalling reshapes the myeloid-driven immunosuppressive niche of GBM.",
                "it": "Il signalling interferon di tipo I rimodella la nicchia immunosoppressiva mieloide del GBM.",
            },
            "biologicalProcess": {
                "en": "Anti-tumour immunity / myeloid reprogramming / local cytokine gene delivery.",
                "it": "Immunità anti-tumorale / riprogrammazione mieloide / gene delivery locale di citochine.",
            },
            "stage": {
                "id": "clinical",
                "label": {"en": "Clinical (phase 1/2a)", "it": "Clinico (fase 1/2a)"},
            },
            "sourcePmids": ["42225991", "40730181"],
        },
        {
            "name": "HSPC gene editing selection (AND-gate reporters)",
            "technology": {
                "en": "Transient AND-gate reporter selection of human HSPCs bearing intended functional genomic edits (HDR enrichment).",
                "it": "Selezione con reporter AND-gate transienti di HSPC umane con edit genomico funzionale intenzionale (arricchimento HDR).",
            },
            "indication": {
                "en": "Enabling platform for genetic diseases treated by HSPC gene therapy / editing (haematologic and inborn errors).",
                "it": "Piattaforma enabling per malattie genetiche trattate con gene therapy / editing su HSPC (ematologiche e errori congeniti).",
            },
            "moa": {
                "en": "Select cells that completed the intended homology-directed repair event, reducing unintended on-target outcomes before transplant.",
                "it": "Seleziona cellule che hanno completato l'evento HDR intenzionale, riducendo esiti on-target indesiderati prima del trapianto.",
            },
            "targetProtein": {
                "en": "Programme-dependent therapeutic gene / locus (platform-level; disease gene varies).",
                "it": "Gene / locus terapeutico dipendente dal programma (livello piattaforma; il gene di malattia varia).",
            },
            "pathway": {
                "en": "Homology-directed repair and hematopoietic stem-cell engraftment biology.",
                "it": "Homology-directed repair e biologia dell'engraftment delle cellule staminali ematopoietiche.",
            },
            "biologicalProcess": {
                "en": "Genome editing quality control / HSPC manufacturing for curative gene therapy.",
                "it": "Controllo qualità del genome editing / manufacturing HSPC per gene therapy curativa.",
            },
            "stage": {
                "id": "preclinical",
                "label": {
                    "en": "Preclinical / enabling platform",
                    "it": "Preclinico / piattaforma enabling",
                },
            },
            "sourcePmids": ["42225947"],
        },
    ],
}


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def pubmed_author_query(full_name: str) -> str | None:
    """Broad author search; position filter happens after efetch."""
    if SKIP_NAME_RE.search(full_name or ""):
        return None
    parts = [p for p in full_name.strip().split() if p.lower() not in {"sir", "dr", "prof"}]
    if len(parts) >= 2:
        last = parts[-1]
        # drop particles glued oddly; keep compound last names as last token
        initial = parts[0][0]
        return f"{last} {initial}[Author]"
    if parts:
        return f"{parts[0]}[Author]"
    return None


def _text(el: ET.Element | None) -> str:
    if el is None:
        return ""
    return "".join(el.itertext()).strip()


def name_match_keys(full_name: str) -> tuple[str, str, str]:
    parts = [p for p in full_name.strip().split() if p.lower() not in {"sir", "dr", "prof"}]
    if not parts:
        return "", "", ""
    last = parts[-1].lower()
    first = parts[0].lower()
    return last, first[0], first


def author_matches(author_el: ET.Element, last: str, first_initial: str, first: str) -> bool:
    ln = _text(author_el.find("LastName")).lower()
    if not ln or ln != last:
        # hyphenated / multi-part last names (ffrench-Constant)
        if last not in ln and ln not in last:
            return False
    fore = _text(author_el.find("ForeName")).lower() or _text(author_el.find("FirstName")).lower()
    initials = _text(author_el.find("Initials")).lower()
    if fore:
        if fore.startswith(first) or first.startswith(fore.split()[0]):
            return True
        if first_initial and fore[0] == first_initial:
            return True
    if initials and first_initial and initials[0] == first_initial:
        return True
    return False


def role_for_positions(indices: list[int], n_authors: int) -> str | None:
    """Return authorRole if any matched index is first or in last three."""
    if n_authors <= 0 or not indices:
        return None
    last3 = set(range(max(0, n_authors - 3), n_authors))
    is_first = 0 in indices
    is_last3 = any(i in last3 for i in indices)
    if is_first and is_last3 and n_authors <= 3:
        return "first_last3"
    if is_first:
        return "first"
    if is_last3:
        return "last3"
    return None


def http_get(url: str, timeout: int = 60, retries: int = 5) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "SuperNovaNextGenScout/1.0 (research desk; mailto:desk@local)"},
    )
    delay = 1.2
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            last_err = e
            msg = str(e)
            # NCBI rate limit / transient
            if "429" in msg or "503" in msg or "timed out" in msg.lower():
                time.sleep(delay)
                delay = min(delay * 1.8, 20.0)
                continue
            raise
    assert last_err is not None
    raise last_err


def esearch_ids(term: str, retmax: int = 12) -> list[str]:
    q = urllib.parse.urlencode(
        {
            "db": "pubmed",
            "term": term,
            "retmax": str(retmax),
            "retmode": "json",
            "sort": "pub+date",
        }
    )
    raw = http_get(f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?{q}")
    data = json.loads(raw.decode("utf-8"))
    return list(data.get("esearchresult", {}).get("idlist") or [])


def efetch_papers_for_person(
    pmids: list[str],
    full_name: str,
    year_from: int,
) -> list[dict]:
    """Fetch PubMed XML and keep papers where person is first or last-3 author."""
    if not pmids:
        return []
    last, first_initial, first = name_match_keys(full_name)
    if not last:
        return []
    q = urllib.parse.urlencode(
        {"db": "pubmed", "id": ",".join(pmids), "retmode": "xml"}
    )
    xml = http_get(f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?{q}")
    root = ET.fromstring(xml)
    out: list[dict] = []
    for art in root.findall(".//PubmedArticle"):
        medline = art.find("MedlineCitation")
        if medline is None:
            continue
        pmid = _text(medline.find("PMID"))
        article = medline.find("Article")
        if article is None:
            continue
        title = _text(article.find("ArticleTitle"))
        if not title:
            continue
        journal = _text(article.find("Journal/Title"))
        year_el = article.find("Journal/JournalIssue/PubDate/Year")
        year_txt = _text(year_el) or _text(
            article.find("Journal/JournalIssue/PubDate/MedlineDate")
        )
        year = None
        m = re.search(r"(20\d{2})", year_txt or "")
        if m:
            year = int(m.group(1))
        if year is not None and year < year_from:
            continue

        authors = list(article.findall("AuthorList/Author"))
        if not authors:
            continue
        matched_idx = [
            i
            for i, a in enumerate(authors)
            if author_matches(a, last, first_initial, first)
        ]
        role = role_for_positions(matched_idx, len(authors))
        if not role:
            continue

        abs_el = article.find("Abstract")
        abstract = ""
        if abs_el is not None:
            parts = [_text(t) for t in abs_el.findall("AbstractText")]
            abstract = " ".join(p for p in parts if p).strip()
        if not abstract and len(title) < 40:
            continue

        row: dict = {
            "pmid": pmid,
            "year": year,
            "title": title,
            "journal": journal or None,
            "href": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else None,
            "authorRole": role,
            "by": full_name,
        }
        if abstract:
            row["abstract"] = {"en": abstract, "it": abstract}
        out.append(row)
    return out


def fetch_corresponding_papers(full_name: str, year_from: int = 2021) -> list[dict]:
    aq = pubmed_author_query(full_name)
    if not aq:
        return []
    # One broad author search; first vs last-3 decided from AuthorList in XML
    term_any = f"{aq} AND {year_from}:3000[dp]"
    ids = esearch_ids(term_any, retmax=40)
    time.sleep(0.7)
    papers: list[dict] = []
    for i in range(0, len(ids), 20):
        chunk = ids[i : i + 20]
        papers.extend(efetch_papers_for_person(chunk, full_name, year_from))
        time.sleep(0.7)
    # newest first, cap
    papers.sort(key=lambda p: p.get("year") or 0, reverse=True)
    return papers[:15]


def strip_fake_fields(person: dict) -> None:
    for k in FAKE_PERSON_KEYS:
        person.pop(k, None)
    person["screeningNote"] = dict(SCREENING_NOTE)
    # Keep factual cvSummary/role/focus only


def collect_unique_people(data: dict) -> list[str]:
    seen: dict[str, str] = {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            ev = node.get("evidence") or {}
            for block in ev.values():
                for person in block.get("people") or []:
                    name = person.get("name") or ""
                    key = norm_name(name)
                    if key and key not in seen:
                        seen[key] = name
    return list(seen.values())


def apply_enrichment(
    data: dict,
    papers_by_name: dict[str, list[dict]],
    products_by_name: dict[str, list[dict]],
    *,
    merge_only: bool = False,
) -> tuple[int, int]:
    """If merge_only, only overwrite people present in papers_by_name / products_by_name."""
    n_people = 0
    n_with_papers = 0
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            ev = node.get("evidence") or {}
            for block in ev.values():
                # Clear platform-level desk-junk papers; person.correspondingPapers is SoT.
                if isinstance(block.get("papers"), list) and not merge_only:
                    kept = [
                        p
                        for p in block["papers"]
                        if p.get("pmid")
                        or (
                            p.get("abstract")
                            and not (
                                (p.get("abstractSummary") or {})
                                .get("en", "")
                                .startswith("Desk abstract")
                            )
                        )
                    ]
                    block["papers"] = kept
                people = block.get("people") or []
                for person in people:
                    n_people += 1
                    strip_fake_fields(person)
                    key = norm_name(person.get("name") or "")
                    if key in papers_by_name:
                        papers = papers_by_name[key] or []
                        if papers:
                            person["correspondingPapers"] = papers
                            n_with_papers += 1
                        elif not merge_only:
                            person.pop("correspondingPapers", None)
                    elif person.get("correspondingPapers"):
                        n_with_papers += 1
                    if key in products_by_name:
                        prods = products_by_name[key]
                        if prods:
                            person["products"] = prods
                        elif not merge_only:
                            person.pop("products", None)
                    elif key in CURATED_PRODUCTS and not merge_only:
                        person["products"] = CURATED_PRODUCTS[key]
                    pats = person.get("inventorPatents")
                    if not pats:
                        person.pop("inventorPatents", None)
    return n_people, n_with_papers


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit-people", type=int, default=0, help="0 = all unique names")
    ap.add_argument("--skip-fetch", action="store_true", help="Only strip fake fields")
    ap.add_argument("--names", nargs="*", help="Optional subset of full names")
    args = ap.parse_args()

    data = json.loads(DATASET.read_text(encoding="utf-8"))
    names = args.names or collect_unique_people(data)
    if args.limit_people and args.limit_people > 0:
        names = names[: args.limit_people]

    papers_by_name: dict[str, list[dict]] = {}
    if not args.skip_fetch:
        print(f"[pubmed] fetching first/last-3 author papers for {len(names)} researchers…")
        for i, name in enumerate(names, 1):
            key = norm_name(name)
            try:
                papers = fetch_corresponding_papers(name)
                papers_by_name[key] = papers
                print(f"  [{i}/{len(names)}] {name}: {len(papers)} papers")
            except Exception as e:
                print(f"  [{i}/{len(names)}] {name}: ERROR {e}")
                papers_by_name[key] = []
                time.sleep(1.0)
    else:
        print("[pubmed] skip-fetch — stripping fake fields only")

    merge_only = bool(args.names) and not args.skip_fetch
    products_by_name = {k: v for k, v in CURATED_PRODUCTS.items()} if not merge_only else {}
    # On partial --names runs, still attach curated products for those names
    if merge_only:
        for name in names:
            key = norm_name(name)
            if key in CURATED_PRODUCTS:
                products_by_name[key] = CURATED_PRODUCTS[key]
    n_people, n_with = apply_enrichment(
        data, papers_by_name, products_by_name, merge_only=merge_only
    )
    data["asof"] = time.strftime("%Y-%m-%d")
    DATASET.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"[done] people touched≈{n_people}, with PubMed papers={n_with}")
    print(f"[done] wrote {DATASET}")


if __name__ == "__main__":
    main()
