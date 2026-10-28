#!/usr/bin/env python3
"""Rewrite Next Gen Scout deep-dive products from the patent-first rule.

Public patent: one product per filing (innovation + indication from the
patent). Papers stay only when they were already cited for that patent, or
when the paper text shares the patent's distinctive anchors. If none match,
papersStatus is "none".

Public patents older than 5 years (year-only) are ignored for product cards.
No public patent in-window: keep projects only from papers up to 2 years old.
"""
from __future__ import annotations

import copy
import json
import re
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

STUB_RE = re.compile(
    r"google patents|espacenet search|inventor portfolio|filings reported",
    re.I,
)
DISEASE_RE = re.compile(
    r"\b(cancer|tumou?r|oncolog|melanoma|leukemia|leukaemia|lymphoma|myeloma|"
    r"nsclc|breast cancer|diabetes|obesit|lupus|arthritis|psoriasis|asthma|"
    r"copd|multiple sclerosis|\bms\b|depression|schizophrenia|bipolar|"
    r"parkinson|alzheimer|amyloid|hypertension|atrial fibrillation|vte|"
    r"thrombosis|heart failure|ckd|kidney|renal|cardio|atherosclerosis|"
    r"inflammation|autoimmune|fibrosis|ibd|crohn|colitis)\b",
    re.I,
)
ASSET_RE = re.compile(
    r"\b(inhibitor|agonist|antagonist|modulator|antibody|mab\b|bispecific|"
    r"car-?t|adc\b|vaccine|peptide|small[- ]molecule|gene therap|gene edit|"
    r"crispr|siRNA|aso\b|antisense|oligonucleotide|therapeutic|treatment of|"
    r"treat(?:ing|ment)|patients with|phase\s*[i1-3]|clinical trial|receptor|"
    r"kinase|ligand|target(?:ing|ed)?|payload|linker|nanobody|protac|degrader)\b",
    re.I,
)
INDICATION_RE = re.compile(
    r"(?:methods?\s+(?:of\s+|for\s+)?treating|treatment of|for treating|"
    r"useful (?:in|for) (?:the )?treatment of|indicated for|in patients with)\s+"
    r"([A-Za-z0-9][^.;]{5,90})",
    re.I,
)
GENERIC = {
    "response", "method", "methods", "treatment", "treating", "composition",
    "compositions", "antibody", "antibodies", "cancer", "disease", "diseases",
    "patient", "patients", "inhibitor", "inhibitors", "molecule", "molecules",
    "protein", "proteins", "nucleic", "vector", "sequence", "compound",
    "compounds", "therapy", "therapeutic", "therapeutics", "human", "mouse",
    "cell", "cells", "tumor", "tumour", "using", "based", "novel", "improved",
    "thereof", "comprising", "comprises", "related", "use", "uses", "process",
    "system", "systems", "assay", "model", "models", "expression", "delivery",
}
YEAR_NOW = time.localtime().tm_year
# Year-only dates (aligned with desktop-ui nextGenAssetSignal):
# - papers: up to 2 years old → year >= NOW-2
# - public patents for product cards: up to 5 years old → year >= NOW-5
PAPER_YEAR_MIN = YEAR_NOW - 2
PATENT_YEAR_MIN = YEAR_NOW - 5
MAX_PROJECTS = 3


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def patent_key(raw: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (raw or "").lower())


def is_public_patent(pat: dict) -> bool:
    number = str(pat.get("number") or "").strip()
    title = str(pat.get("title") or "").strip()
    if not number or not title:
        return False
    blob = f"{title} {pat.get('note') or ''} {number}"
    return not STUB_RE.search(blob)


def patent_year(pat: dict) -> int | None:
    try:
        y = int(pat.get("year") or 0)
    except (TypeError, ValueError):
        return None
    return y if y > 0 else None


def is_recent_public_patent(pat: dict) -> bool:
    """Numbered filing within the 5-year product-card window."""
    if not is_public_patent(pat):
        return False
    y = patent_year(pat)
    if y is None:
        return False
    return y >= PATENT_YEAR_MIN


def lang(en: str, it: str | None = None) -> dict:
    text_en = (en or "").strip()
    text_it = (it if it is not None else text_en).strip()
    return {"en": text_en, "it": text_it or text_en}


def clean_text(raw: str, limit: int = 900) -> str:
    text = re.sub(r"\[\d{3,5}\]", " ", raw or "")
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].strip()
    return f"{cut}…"


NON_EN_RE = re.compile(
    r"\b(l['’]invention|la pr[eé]sente invention|biomarqueurs?|polyarthrite|"
    r"die vorliegende erfindung|la presente invención|la presente invenzione)\b",
    re.I,
)


def looks_non_english(text: str) -> bool:
    return bool(NON_EN_RE.search(text or ""))


def abstract_en(obj: dict) -> str:
    abstract = obj.get("abstract") or obj.get("abstractSummary") or {}
    if isinstance(abstract, str):
        return abstract
    if isinstance(abstract, dict):
        return str(abstract.get("en") or abstract.get("it") or "")
    return ""


def paper_blob(paper: dict) -> str:
    return f"{paper.get('title') or ''} {abstract_en(paper)}"


def is_thin(prod: dict) -> bool:
    name = str(prod.get("name") or "")
    tech = str((prod.get("technology") or {}).get("en") or "")
    if re.search(r"programme$", name, re.I) and re.search(
        r"academic\s*/\s*translational", tech, re.I
    ):
        return True
    return False


def keys_overlap(a: str, b: str) -> bool:
    if len(a) < 4 or len(b) < 4:
        return False
    return a in b or b in a


def product_cites_patent(prod: dict, pat: dict) -> bool:
    cited = [patent_key(str(s)) for s in (prod.get("sourcePatents") or [])]
    cited = [c for c in cited if len(c) >= 4]
    if not cited:
        return False
    keys = [patent_key(str(pat.get("number") or "")), patent_key(str(pat.get("title") or ""))]
    keys = [k for k in keys if len(k) >= 4]
    return any(keys_overlap(c, k) for c in cited for k in keys)


def extract_indication(title: str, abstract: str) -> str | None:
    for blob in (abstract, title):
        m = INDICATION_RE.search(blob or "")
        if not m:
            continue
        phrase = re.sub(r"\s+", " ", m.group(1)).strip(" -,:;")
        phrase = re.split(r"\b(?:comprising|wherein|by administering|in a subject)\b", phrase, maxsplit=1, flags=re.I)[0]
        phrase = phrase.strip(" -,:;")
        if len(phrase) >= 6:
            return phrase[:90]
    return None


def modality_sentence(title: str, abstract: str) -> tuple[str, str]:
    blob = f"{title} {abstract}".lower()
    checks = [
        (r"\b(car-?t|car-?nk|gene therap|aav|lentivir|crispr|gene edit)\b", "Cell or gene therapy claimed in the patent.", "Terapia cellulare o genica rivendicata nel brevetto."),
        (r"\b(antibody|mab\b|nanobod|bispecific)\b", "Antibody claimed in the patent.", "Anticorpo rivendicato nel brevetto."),
        (r"\b(sirna|aso\b|antisense|oligonucleotide)\b", "Oligonucleotide claimed in the patent.", "Oligonucleotide rivendicato nel brevetto."),
        (r"\b(small molecule|inhibitor|kinase|agonist|antagonist)\b", "Small molecule claimed in the patent.", "Small molecule rivendicata nel brevetto."),
        (r"\b(peptide|protein|fusion)\b", "Peptide or protein claimed in the patent.", "Peptide o proteina rivendicata nel brevetto."),
    ]
    for pattern, en, it in checks:
        if re.search(pattern, blob):
            return en, it
    return (
        "Composition of matter claimed in the patent.",
        "Composizione di materia rivendicata nel brevetto.",
    )


def title_anchors(title: str) -> tuple[list[str], list[str]]:
    acronyms = [a.lower() for a in re.findall(r"\b[A-Z][A-Z0-9]{2,}\b", title or "")]
    words = [w.lower() for w in re.findall(r"[A-Za-z][A-Za-z0-9]{5,}", title or "")]
    words = [w for w in words if w not in GENERIC and w not in acronyms]
    return acronyms, words


def paper_matches_patent(pat: dict, paper: dict, indication: str | None) -> bool:
    title = str(paper.get("title") or "")
    if re.match(r"^(author )?correction\b|^erratum\b|^retraction\b", title, re.I):
        return False
    acronyms, words = title_anchors(str(pat.get("title") or ""))
    if not acronyms and not words:
        return False
    title_hay = title.lower()
    body = paper_blob(paper).lower()
    # Anchors must sit in the paper title. An abstract mention is not enough
    # to call the paper a publication of this patent's product.
    if acronyms and not all(a in title_hay for a in acronyms):
        return False
    if words and not any(w in title_hay for w in words):
        return False
    if not acronyms and not words:
        return False
    if indication:
        tokens = [
            t.lower()
            for t in re.findall(r"[A-Za-z][A-Za-z0-9-]{4,}", indication)
            if t.lower() not in GENERIC
        ]
        if tokens and not any(t in body for t in tokens[:4]):
            return False
    return True


def paper_index(papers: list[dict]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for paper in papers:
        pmid = str(paper.get("pmid") or "").strip()
        if pmid:
            out[pmid] = paper
    return out


def refine_existing(prod: dict, pat: dict, papers_by_pmid: dict[str, dict]) -> dict:
    out = copy.deepcopy(prod)
    number = str(pat.get("number") or "").strip()
    out["sourcePatents"] = [number] if number else list(out.get("sourcePatents") or [])
    out["evidenceOrigin"] = "public_patent"
    kept: list[str] = []
    for raw in out.get("sourcePmids") or []:
        pmid = str(raw).strip()
        if pmid and pmid in papers_by_pmid:
            kept.append(pmid)
    titles = []
    for title in out.get("sourcePaperTitles") or []:
        needle = str(title).strip().lower()
        if not needle:
            continue
        if any(needle == (p.get("title") or "").strip().lower() for p in papers_by_pmid.values()):
            titles.append(str(title).strip())
    out["sourcePmids"] = kept
    out["sourcePaperTitles"] = titles
    out["papersStatus"] = "found" if kept or titles else "none"
    return out


def synth_from_patent(pat: dict, papers: list[dict]) -> dict:
    title = re.sub(r"\s+", " ", str(pat.get("title") or "")).strip()
    abstract_full = re.sub(r"\s+", " ", abstract_en(pat)).strip()
    # Skip non-English scrapes (FR Espacenet / wrong language block) — UI expects EN.
    if looks_non_english(abstract_full):
        abstract_full = ""
    abstract = clean_text(abstract_full) if abstract_full else ""
    indication = extract_indication(title, abstract)
    if indication:
        ind = lang(indication, indication)
    else:
        ind = lang(
            "Indication not stated in the available patent text.",
            "Indicazione non indicata nel testo disponibile del brevetto.",
        )
    if abstract_full:
        innovation = lang(abstract_full, abstract_full)
    else:
        innovation = lang(
            "Innovation characteristic not available: use the English abstract on Google Patents (/en).",
            "Caratteristica di innovazione non disponibile: usare l'abstract inglese su Google Patents (/en).",
        )
    tech_en, tech_it = modality_sentence(title, abstract)
    matched = [
        p
        for p in papers
        if paper_matches_patent(pat, p, indication)
    ]
    matched.sort(key=lambda p: int(p.get("year") or 0), reverse=True)
    pmids = []
    for paper in matched:
        pmid = str(paper.get("pmid") or "").strip()
        if pmid and pmid not in pmids:
            pmids.append(pmid)
        if len(pmids) >= 3:
            break
    number = str(pat.get("number") or "").strip()
    name = title if len(title) <= 140 else title[:137].rstrip() + "…"
    return {
        "name": name or number or "Patent product",
        "technology": lang(tech_en, tech_it),
        "indication": ind,
        "moa": lang(""),
        "targetProtein": lang(""),
        "pathway": lang(""),
        "biologicalProcess": lang(""),
        "valueProposition": innovation,
        "approachKind": "innovative",
        "stage": {
            "id": "discovery",
            "label": lang("Discovery", "Discovery"),
        },
        "sourcePmids": pmids,
        "sourcePatents": [number] if number else [],
        "sourcePaperTitles": [],
        "evidenceOrigin": "public_patent",
        "papersStatus": "found" if pmids else "none",
    }


def is_high_impact_journal(journal: str | None) -> bool:
    j = (journal or "").strip().lower()
    if not j or j in {"cells", "cancers", "life science alliance"}:
        return False
    if re.search(r"\bpnas\b", j) or re.search(r"proc(?:eedings)?\.?\s+nat(?:iona)?l\.?\s+acad", j):
        return True
    if re.match(r"^nature\b", j) or re.match(r"^nat[\.\s]", j):
        return True
    if re.match(r"^science\b", j) or re.match(r"^sci[\.\s](transl|immunol|adv|signal)", j):
        return True
    if re.match(r"^cell\b", j):
        return True
    if re.match(r"^(cancer|molecular|developmental)\s+cell\b", j):
        return True
    if re.match(r"^immunity\b", j) or re.match(r"^neuron\b", j):
        return True
    return False


def asset_paper(paper: dict) -> bool:
    """Keep paper-derived projects: high-IF venue or disease+asset text."""
    if is_high_impact_journal(str(paper.get("journal") or paper.get("venue") or "")):
        return True
    text = paper_blob(paper)
    if not text.strip():
        return False
    return bool(DISEASE_RE.search(text) and ASSET_RE.search(text))


def project_from_paper(paper: dict) -> dict:
    title = re.sub(r"\s+", " ", str(paper.get("title") or "")).strip()
    abstract_full = re.sub(r"\s+", " ", abstract_en(paper)).strip()
    abstract = clean_text(abstract_full, 700)
    indication = extract_indication(title, abstract)
    if indication:
        ind = lang(indication, indication)
    else:
        ind = lang(
            "Indication not stated in the paper.",
            "Indicazione non indicata nel paper.",
        )
    # Keep the full abstract for Innovation characteristic; the UI clamps with Read more.
    if abstract_full:
        innovation = lang(abstract_full, abstract_full)
    else:
        innovation = lang(
            "Innovation characteristic limited to the paper title; no abstract is stored.",
            "Caratteristica di innovazione limitata al titolo del paper; abstract non presente.",
        )
    tech_en = "Research project described in a paper from the last 2 years."
    tech_it = "Progetto descritto in un paper degli ultimi 2 anni."
    pmid = str(paper.get("pmid") or "").strip()
    name = title if len(title) <= 160 else title[:157].rstrip() + "…"
    return {
        "name": name or "Untitled project",
        "technology": lang(tech_en, tech_it),
        "indication": ind,
        "moa": lang(""),
        "targetProtein": lang(""),
        "pathway": lang(""),
        "biologicalProcess": lang(""),
        "valueProposition": innovation,
        "approachKind": "innovative",
        "stage": {"id": "discovery", "label": lang("Discovery", "Discovery")},
        "sourcePmids": [pmid] if pmid else [],
        "sourcePatents": [],
        "sourcePaperTitles": [] if pmid else ([title] if title else []),
        "evidenceOrigin": "unpublished_project",
        "papersStatus": "found",
    }


def keep_recent_product(prod: dict, papers_by_pmid: dict[str, dict]) -> dict | None:
    if is_thin(prod):
        return None
    recent: list[str] = []
    for raw in prod.get("sourcePmids") or []:
        pmid = str(raw).strip()
        paper = papers_by_pmid.get(pmid)
        if not paper:
            continue
        try:
            year = int(paper.get("year") or 0)
        except (TypeError, ValueError):
            year = 0
        if year >= PAPER_YEAR_MIN:
            recent.append(pmid)
    if not recent:
        return None
    out = copy.deepcopy(prod)
    out["sourcePmids"] = recent
    out["sourcePatents"] = []
    out["sourcePaperTitles"] = []
    out["evidenceOrigin"] = "unpublished_project"
    out["papersStatus"] = "found"
    return out


def products_from_public(patents: list[dict], products: list[dict], papers: list[dict]) -> list[dict]:
    by_pmid = paper_index(papers)
    used: set[int] = set()
    ordered = sorted(patents, key=lambda p: int(p.get("year") or 0), reverse=True)
    out: list[dict] = []
    for pat in ordered:
        matched = [
            i
            for i, prod in enumerate(products)
            if i not in used and not is_thin(prod) and product_cites_patent(prod, pat)
        ]
        if matched:
            for i in matched:
                used.add(i)
                out.append(refine_existing(products[i], pat, by_pmid))
        else:
            out.append(synth_from_patent(pat, papers))
    return out


def products_from_recent_papers(products: list[dict], papers: list[dict]) -> list[dict]:
    by_pmid = paper_index(papers)
    out: list[dict] = []
    used: set[str] = set()
    for prod in products:
        kept = keep_recent_product(prod, by_pmid)
        if not kept:
            continue
        out.append(kept)
        used.update(kept.get("sourcePmids") or [])
        if len(out) >= MAX_PROJECTS:
            return out[:MAX_PROJECTS]
    candidates = []
    for paper in papers:
        try:
            year = int(paper.get("year") or 0)
        except (TypeError, ValueError):
            year = 0
        pmid = str(paper.get("pmid") or "").strip()
        if year < PAPER_YEAR_MIN or (pmid and pmid in used):
            continue
        if not asset_paper(paper):
            continue
        candidates.append(paper)
    candidates.sort(key=lambda p: int(p.get("year") or 0), reverse=True)
    for paper in candidates:
        if len(out) >= MAX_PROJECTS:
            break
        out.append(project_from_paper(paper))
    return out


def richer_patent(a: dict, b: dict) -> dict:
    return a if len(abstract_en(a)) >= len(abstract_en(b)) else b


def collect(data: dict) -> dict[str, dict]:
    buckets: dict[str, dict] = {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    if not key:
                        continue
                    slot = buckets.setdefault(
                        key,
                        {"patents": {}, "papers": {}, "products": []},
                    )
                    for pat in person.get("inventorPatents") or []:
                        if not is_recent_public_patent(pat):
                            continue
                        pk = patent_key(str(pat.get("number") or "")) or patent_key(str(pat.get("title") or ""))
                        if not pk:
                            continue
                        prev = slot["patents"].get(pk)
                        slot["patents"][pk] = richer_patent(prev, pat) if prev else pat
                    for paper in person.get("correspondingPapers") or []:
                        pmid = str(paper.get("pmid") or "").strip()
                        title = str(paper.get("title") or "").strip().lower()
                        ik = pmid or title
                        if ik and ik not in slot["papers"]:
                            slot["papers"][ik] = paper
                    seen_prod = slot.setdefault("seen_prod", set())
                    for prod in person.get("products") or []:
                        pid = (
                            str(prod.get("name") or ""),
                            tuple(str(x) for x in (prod.get("sourcePatents") or [])),
                            tuple(str(x) for x in (prod.get("sourcePmids") or [])),
                            str(prod.get("evidenceOrigin") or ""),
                        )
                        if pid in seen_prod:
                            continue
                        seen_prod.add(pid)
                        slot["products"].append(prod)
    built: dict[str, dict] = {}
    for key, slot in buckets.items():
        patents = list(slot["patents"].values())
        papers = list(slot["papers"].values())
        if patents:
            products = products_from_public(patents, slot["products"], papers)
        else:
            products = products_from_recent_papers(slot["products"], papers)
        built[key] = {"patents": patents, "papers": papers, "products": products}
    return built


def attach_missing_papers(person: dict, papers: list[dict], products: list[dict]) -> None:
    wanted = {str(pid).strip() for prod in products for pid in (prod.get("sourcePmids") or [])}
    wanted.discard("")
    if not wanted:
        return
    have = {
        str(p.get("pmid") or "").strip()
        for p in (person.get("correspondingPapers") or [])
        if p.get("pmid")
    }
    by_pmid = paper_index(papers)
    extra = [by_pmid[pmid] for pmid in wanted if pmid not in have and pmid in by_pmid]
    if not extra:
        return
    person["correspondingPapers"] = list(person.get("correspondingPapers") or []) + extra


def apply(data: dict, built: dict[str, dict]) -> dict[str, int]:
    stats = {
        "people": 0,
        "with_products": 0,
        "public_products": 0,
        "projects": 0,
        "no_paper": 0,
    }
    seen: set[str] = set()
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    pack = built.get(key)
                    if not pack:
                        continue
                    stats["people"] += 1
                    products = copy.deepcopy(pack["products"])
                    person["products"] = products
                    if pack["patents"]:
                        person["inventorPatents"] = copy.deepcopy(pack["patents"])
                    attach_missing_papers(person, pack["papers"], products)
                    if key in seen:
                        continue
                    seen.add(key)
                    if products:
                        stats["with_products"] += 1
                    for prod in products:
                        if prod.get("evidenceOrigin") == "public_patent":
                            stats["public_products"] += 1
                            if prod.get("papersStatus") == "none":
                                stats["no_paper"] += 1
                        else:
                            stats["projects"] += 1
    return stats


def main() -> None:
    data = json.loads(DATASET.read_text(encoding="utf-8"))
    built = collect(data)
    stats = apply(data, built)
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    tmp = DATASET.with_suffix(".json.tmp")
    tmp.write_text(payload, encoding="utf-8")
    try:
        tmp.replace(DATASET)
    except OSError:
        DATASET.write_text(payload, encoding="utf-8")
        tmp.unlink(missing_ok=True)
    print(
        f"[done] copies touched={stats['people']} unique with products={stats['with_products']} "
        f"public products={stats['public_products']} of which no paper={stats['no_paper']} "
        f"unpublished projects={stats['projects']}",
        flush=True,
    )


if __name__ == "__main__":
    main()
