#!/usr/bin/env python3
"""Pull Google Patents text for every numbered filing, then cross-check PubMed.

For each public patent number in the Next Gen Scout dataset:
  - resolve the publication on Google Patents (application numbers included)
  - read abstract, independent claims, background, summary, CPC, assignee
  - classify composition of matter vs repositioning vs method
  - write the technology, how it advances the art, and the declared indications
  - search PubMed by inventor plus the patent's distinctive terms and keep a
    paper only when the author matches and the title shares those terms

Cache: data/google_patent_extracts.json (safe to resume).
"""
from __future__ import annotations

import html
import json
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import enrich_sources_pubmed_scholar as pubmed  # noqa: E402

DATASET = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
CACHE = ROOT / "data" / "google_patent_extracts.json"
UA = "Mozilla/5.0 (compatible; SuperNovaDesk/1.0; patent-research)"
STUB_RE = re.compile(
    r"google patents|espacenet search|inventor portfolio|filings reported",
    re.I,
)
STOP = {
    "response", "method", "methods", "treatment", "treating", "composition",
    "compositions", "antibody", "antibodies", "cancer", "disease", "diseases",
    "patient", "patients", "inhibitor", "inhibitors", "molecule", "molecules",
    "protein", "proteins", "nucleic", "vector", "sequence", "compound",
    "compounds", "therapy", "therapeutic", "therapeutics", "human", "mouse",
    "cell", "cells", "tumor", "tumour", "using", "based", "novel", "improved",
    "thereof", "comprising", "comprises", "related", "process", "system",
    "systems", "assay", "model", "models", "expression", "delivery", "materials",
    "relating", "uses", "useful", "invention", "present", "provides", "provide",
    "including", "wherein", "selected", "pharmaceutical", "medicament", "agent",
    "agents", "derivative", "derivatives", "formulation", "formulations",
    "combination", "combinational", "therapy", "diagnosis", "prognosis",
    "detection", "screening", "modulating", "modulation", "activity", "thereof",
    "abstract", "claim", "claims", "patent", "patents", "application",
    "international", "publication", "priority", "filed", "inventor", "assignee",
    "triple", "negative", "breast", "colon", "colorectal", "rectal", "specific",
    "genes", "clinical", "lines", "mutated", "alleles", "allele", "mutations",
    "mutation", "resistance", "sensitivity", "prognostic", "diagnostic",
    "neoplasie", "neoplasia", "rilevare", "metodo", "prognosi", "tumore",
    "pazienti", "cancro", "associated", "characterized", "characterised",
}
ACRONYM_STOP = {
    "DNA", "RNA", "THE", "AND", "FOR", "USE", "PCT", "FIG", "FIGS", "METHOD",
    "CELL", "CELLS", "DRUG", "DRUGS", "HUMAN", "NOVEL", "ACID", "GENE", "GENES",
    "TUMOR", "TUMOUR", "WITH", "FROM", "THIS", "THAT", "INTO", "SUCH", "ALSO",
    "NOT", "ARE", "WAS", "HAS", "HAVE", "BEEN", "EACH", "BOTH", "MORE", "MOST",
    "ONLY", "SAME", "THAN", "THEN", "THEM", "THEY", "WILL", "SAID", "STEP",
    "CLAIM", "GROUP", "FORM", "TYPE", "NEW", "NON", "ANTI", "PRO", "PRE", "USA",
    "WIPO", "USPTO", "EPO", "HIV", "ALL", "ANY", "CAN", "MAY", "ITS", "VIA",
    "PER", "INC", "LTD", "LLC", "WHO", "FDA", "IND", "LOE", "CAR", "ADC",
}
KNOWN_AGENT = re.compile(
    r"\b(valproic acid|paclitaxel|taxol|doxorubicin|adriamycin|metformin|"
    r"aspirin|imatinib|erlotinib|gefitinib|cetuximab|panitumumab|nivolumab|"
    r"pembrolizumab|atezolizumab|cisplatin|carboplatin|oxaliplatin|methotrexate|"
    r"rituximab|trastuzumab|bevacizumab|lenalidomide|thalidomide|rapamycin|"
    r"sirolimus|everolimus|bortezomib|dexamethasone|tamoxifen|letrozole|"
    r"vorinostat|romidepsin|azacitidine|decitabine|5-fluorouracil|fluorouracil|"
    r"gemcitabine|irinotecan|docetaxel|vinblastine|vincristine|cyclophosphamide|"
    r"ipilimumab|olaparib|rucaparib|palbociclib|ibrutinib|venetoclax|"
    r"epirubicin|mitoxantrone|topotecan|bisantrene|valspodar)\b",
    re.I,
)
NOVEL_MATTER = re.compile(
    r"formula\s*\(?\s*[IVX0-9]|SEQ\s*ID|CDR[1-3]|isolated antibody|"
    r"compound of formula|nucleic acid (?:molecule |sequence )?encoding|"
    r"vector comprising|antibody or antigen-binding|heavy chain|"
    r"light chain|complementarity determining",
    re.I,
)
COMP_START = re.compile(
    r"^(?:an?\s+)?(?:isolated\s+|purified\s+|recombinant\s+|synthetic\s+)?"
    r"(compound|composition|antibody|antigen-binding fragment|nucleic acid|"
    r"polynucleotide|oligonucleotide|polypeptide|peptide|vector|plasmid|"
    r"host cell|cell(?: line)?|conjugate|protein|sirna|shrna|vaccine|"
    r"virion|virus|particle|crystal|formulation|inhibitor compound|"
    r"small molecule)\b",
    re.I,
)
USE_START = re.compile(
    r"^(?:the\s+)?use of\b|for use in\b|in the manufacture of a medicament",
    re.I,
)
METHOD_TREAT = re.compile(
    r"^a method (?:of|for) (?:treating|preventing|ameliorat|reducing|inhibiting the growth)",
    re.I,
)
METHOD_DX = re.compile(
    r"^a method (?:of|for) (?:detect|diagnos|screen|determin|prognos|identify|"
    r"predict|monitor|select|assess|measur|profil)",
    re.I,
)
DEPEND_RE = re.compile(r"\b(?:of|in|to|according to)\s+claims?\s+\d+", re.I)
DISEASE_RE = re.compile(
    r"\b((?:breast|lung|colon|colorectal|prostate|ovarian|pancreatic|gastric|"
    r"liver|hepatic|renal|kidney|bladder|uterine|cervical|thyroid|ovarian|"
    r"head and neck|non-small cell lung|small cell lung|triple[- ]negative breast)"
    r"\s+(?:cancer|tumou?rs?|carcinoma|neoplasm)s?|"
    r"(?:melanoma|glioblastoma|leuk[ae]mia|lymphoma|myeloma|nsclc|hiv|"
    r"alzheimer(?:'s)?|parkinson(?:'s)?|diabetes|psoriasis|fibrosis|"
    r"multiple sclerosis|heart failure|viral infection|skin disorder|arthritis|"
    r"inflammatory bowel|crohn(?:'s)?|colitis|solid tumou?r|carcinoma|"
    r"neuroblastoma|sarcoma|hepatocellular carcinoma|"
    r"acute myeloid leuk[ae]mia|\baml\b|\bcll\b)\b)",
    re.I,
)
TREAT_RE = re.compile(
    r"(?:treatment|treating|prevention|preventing|diagnosis|diagnosing|prognosis) of "
    r"([A-Za-z][^.;:]{4,70})",
    re.I,
)


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def patent_key(raw: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (raw or "").lower())


def lang(en: str, it: str | None = None) -> dict:
    text_en = re.sub(r"\s+", " ", (en or "")).strip()
    text_it = re.sub(r"\s+", " ", (it if it is not None else text_en)).strip()
    return {"en": text_en, "it": text_it or text_en}


def clean(raw: str, limit: int = 900) -> str:
    text = html.unescape(raw or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("\xa0", " ").replace("\u00ad", "")
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].strip()
    return f"{cut}…"


def clean_full(raw: str) -> str:
    """Strip HTML/whitespace without truncating concepts mid-sentence."""
    text = html.unescape(raw or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("\xa0", " ").replace("\u00ad", "")
    return re.sub(r"\s+", " ", text).strip()


NON_EN_RE = re.compile(
    r"\b(l['’]invention|la pr[eé]sente invention|l['’]utilisation|proc[eé]d[eé]|"
    r"biomarqueurs?|polyarthrite|concerne de[s]? |des lign[eé]es|"
    r"die vorliegende erfindung|die erfindung betrifft|"
    r"la presente invención|la invención se refiere|"
    r"la presente invenzione|l['’]invenzione riguarda)\b",
    re.I,
)


def looks_non_english(text: str) -> bool:
    return bool(NON_EN_RE.search(text or ""))


def sentences(text: str, n: int = 3, limit: int = 650) -> str:
    parts = re.split(r"(?<=[.!?])\s+", text or "")
    out: list[str] = []
    total = 0
    for part in parts:
        part = part.strip()
        if len(part) < 40:
            continue
        if re.match(r"^it is (?:an|a further|another) object\b", part, re.I):
            continue
        out.append(part)
        total += len(part)
        if len(out) >= n or total >= limit:
            break
    blob = " ".join(out) if out else (text or "")
    return clean(blob, limit)


def is_public(pat: dict) -> bool:
    number = str(pat.get("number") or "").strip()
    title = str(pat.get("title") or "").strip()
    if not number or not title:
        return False
    blob = f"{title} {pat.get('note') or ''} {number}"
    return not STUB_RE.search(blob)


TRANSIENT = {0, 429, 500, 502, 503}


def http_get(url: str, timeout: int = 25) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            body = resp.read()
        time.sleep(1.1)
        return status, body
    except Exception as e:
        code = int(getattr(e, "code", 0) or 0)
        if code in TRANSIENT or code == 0:
            log(f"  HTTP {code or type(e).__name__}")
        return code, b""


def xhr_search(query: str) -> list[dict] | None:
    url = "https://patents.google.com/xhr/query?url=" + urllib.parse.quote(f"q={query}") + "&exp="
    status, raw = http_get(url, timeout=25)
    if status in TRANSIENT or not raw:
        return None
    if status != 200:
        return []
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except json.JSONDecodeError:
        return None
    hits = []
    for cluster in (data.get("results") or {}).get("cluster") or []:
        for hit in cluster.get("result") or []:
            patent = hit.get("patent") or {}
            pub = str(patent.get("publication_number") or "").strip()
            ident = str(hit.get("id") or "")
            if not pub and ident.startswith("patent/"):
                parts = ident.split("/")
                pub = parts[1] if len(parts) > 1 else ""
            if not pub:
                continue
            hits.append(
                {
                    "pub": pub,
                    "title": str(patent.get("title") or ""),
                    "inventor": str(patent.get("inventor") or ""),
                    "assignee": str(patent.get("assignee") or ""),
                }
            )
    return hits


def content_tokens(text: str) -> list[str]:
    words = []
    for word in re.findall(r"[A-Za-z][A-Za-z0-9-]{5,}", text or ""):
        low = word.lower()
        if low in STOP or low in words:
            continue
        words.append(low)
    return words


def strong_tokens(text: str) -> list[str]:
    """Gene-like symbols. All-caps titles would otherwise mark every word as an acronym."""
    letters = [c for c in text or "" if c.isalpha()]
    shouted = bool(letters) and (sum(1 for c in letters if c.isupper()) / len(letters) > 0.65)
    found = []
    for token in re.findall(r"\b([A-Z][A-Z0-9]{2,}|\b[A-Z]{2,}\d+[A-Z0-9]*)\b", text or ""):
        if token in ACRONYM_STOP or token in found:
            continue
        if shouted and not re.search(r"\d", token):
            continue
        if len(token) < 4 and not re.search(r"\d", token):
            continue
        found.append(token)
    return found


def jaccard(a: str, b: str) -> float:
    ta = set(content_tokens(a)) | {t.lower() for t in strong_tokens(a)}
    tb = set(content_tokens(b)) | {t.lower() for t in strong_tokens(b)}
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def digit_core(number: str) -> str:
    digits = re.sub(r"\D", "", number or "")
    return digits if len(digits) >= 6 else ""


def choose_hit(hits: list[dict], title: str, number: str, people: list[str]) -> dict | None:
    if not hits:
        return None
    core = digit_core(number)
    lasts = []
    for name in people:
        last, _initial, _first = pubmed.name_parts(name)
        if last:
            lasts.append(last)
    ranked = []
    for hit in hits:
        score = jaccard(title, hit["title"])
        blob = f"{hit['inventor']} {hit['assignee']} {hit['title']}".lower()
        inventor_ok = any(last in blob for last in lasts) if lasts else False
        digits_ok = bool(core and core in re.sub(r"\D", "", hit["pub"]))
        ranked.append((score, digits_ok, inventor_ok, hit))
    ranked.sort(key=lambda row: (row[0], row[1], row[2]), reverse=True)
    score, digits_ok, inventor_ok, hit = ranked[0]
    if digits_ok and score >= 0.15:
        return hit
    if len(hits) == 1 and score >= 0.45:
        return hit
    if score >= 0.72:
        return hit
    if score >= 0.5 and inventor_ok:
        return hit
    return None


def resolve_publication(number: str, title: str, people: list[str]) -> dict | None:
    number = number.strip()
    queries = [number]
    if re.fullmatch(r"(?:WO|EP|CN|AU|GB|FR|IT)\d{6,14}|US\d{7,8}", number):
        queries.extend(number + suffix for suffix in ("A1", "A2", "B1", "B2"))
    short_title = " ".join((title or "").split()[:12])
    if len(short_title) >= 12:
        queries.append(f'"{short_title}"')
    saw_results = False
    for query in queries:
        hits = xhr_search(query)
        if hits is None:
            return {"_transient": True}
        if not hits:
            continue
        saw_results = True
        hit = choose_hit(hits, title, number, people)
        if hit:
            return hit
        if query == number or query.startswith('"'):
            continue
        break
    if saw_results:
        return None
    return None


def section_html(page: str, name: str) -> str:
    match = re.search(
        rf'<section itemprop="{name}".*?</section>',
        page,
        re.S,
    )
    return match.group(0) if match else ""


def claim_bodies(page: str) -> list[str]:
    block = section_html(page, "claims")
    chunks = re.findall(r'<div class="claim-text">(.*?)</div>', block, re.S)
    out = []
    for chunk in chunks:
        text = clean(chunk, 4000)
        if text:
            out.append(text)
    return out


def abstract_text(page: str) -> str:
    """Prefer the English abstract on Google Patents; never truncate mid-concept."""
    en_hits: list[str] = []
    other_hits: list[str] = []
    for match in re.finditer(
        r'<abstract[^>]*\blang="([^"]+)"[^>]*>(.*?)</abstract>',
        page or "",
        re.S | re.I,
    ):
        lang_code = (match.group(1) or "").strip().upper()
        body = clean_full(match.group(2))
        if len(body) < 40:
            continue
        if lang_code.startswith("EN"):
            en_hits.append(body)
        else:
            other_hits.append(body)
    if en_hits:
        # Longest English block — usually the full abstract, not a stub.
        return max(en_hits, key=len)
    block = section_html(page, "abstract")
    match = re.search(r'<div[^>]*class="abstract">(.*?)</div>', block, re.S)
    if match:
        body = clean_full(match.group(1))
        if body and not looks_non_english(body):
            return body
        if body:
            other_hits.append(body)
    # Last resort: keep non-English only when no EN block exists (caller may translate).
    return max(other_hits, key=len) if other_hits else ""


def description_sections(page: str) -> dict[str, str]:
    block = section_html(page, "description")
    paragraphs = [
        clean(chunk, 5000)
        for chunk in re.findall(r'class="description-paragraph">(.*?)</div>', block, re.S)
    ]
    headings = {
        "FIELD OF THE INVENTION": "field",
        "BACKGROUND OF THE INVENTION": "background",
        "BACKGROUND": "background",
        "SUMMARY OF THE INVENTION": "summary",
        "SUMMARY": "summary",
        "BRIEF DESCRIPTION OF THE DRAWINGS": "stop",
        "DETAILED DESCRIPTION": "stop",
        "DETAILED DESCRIPTION OF THE INVENTION": "stop",
    }
    buckets: dict[str, list[str]] = {"field": [], "background": [], "summary": []}
    current = ""
    for para in paragraphs:
        upper = para.strip().upper()
        if upper in headings:
            current = headings[upper]
            continue
        pieces = re.split(
            r"\b(FIELD OF THE INVENTION|BACKGROUND OF THE INVENTION|SUMMARY OF THE INVENTION|"
            r"BRIEF DESCRIPTION OF THE DRAWINGS|DETAILED DESCRIPTION OF THE INVENTION)\b",
            para,
        )
        idx = 0
        while idx < len(pieces):
            piece = pieces[idx].strip()
            key = headings.get(piece.upper())
            if key:
                current = key
                idx += 1
                continue
            if current in buckets and piece and len(piece) > 40:
                buckets[current].append(piece)
            idx += 1
        if current == "stop":
            break
    return {key: clean(" ".join(parts), 1400) for key, parts in buckets.items()}


def cpc_codes(page: str) -> list[str]:
    head = page.split('itemprop="abstract"', 1)[0]
    codes = []
    for code in re.findall(r'itemprop="Code">([A-HY]\d{2}[A-Z0-9]*/\d+)', head):
        if code not in codes:
            codes.append(code)
    return codes[:6]


def meta_field(page: str, name: str) -> str:
    match = re.search(rf'<dd itemprop="{name}"[^>]*>(.*?)</dd>', page, re.S)
    return clean(match.group(1), 240) if match else ""


def inventors(page: str) -> list[str]:
    return [
        clean(chunk, 120)
        for chunk in re.findall(r'<dd itemprop="inventor"[^>]*>(.*?)</dd>', page, re.S)
    ][:8]


def claim_body(text: str) -> str:
    return re.sub(r"^\d+\s*[\.\)]\s*", "", text or "").strip()


def is_independent(text: str) -> bool:
    body = claim_body(text)
    return not DEPEND_RE.search(body[:220])


def declared_indications(*blobs: str) -> list[str]:
    found: list[str] = []

    def add(phrase: str) -> None:
        phrase = re.sub(r"\s+", " ", phrase).strip(" -,:;.")
        phrase = re.split(
            r"\b(?:comprising|wherein|by administering|selected from|in a subject|in the subject)\b",
            phrase,
            maxsplit=1,
            flags=re.I,
        )[0].strip(" -,:;.")
        if len(phrase) < 8 or len(phrase) > 80:
            return
        if not re.search(
            r"cancer|tumou?r|leuk|lymphoma|melanoma|carcinoma|disease|disorder|"
            r"infection|syndrome|hiv|diabetes|fibrosis|alzheimer|parkinson|"
            r"psoriasis|arthritis|sclerosis|failure|neoplasm",
            phrase,
            re.I,
        ):
            return
        key = phrase.lower()
        if key not in {item.lower() for item in found}:
            found.append(phrase)

    blob = " ".join(blobs)
    for match in re.finditer(
        r"\b([A-Za-z]+(?:\s+[A-Za-z]+){0,2})\s+and\s+([A-Za-z]+(?:\s+[A-Za-z]+){0,2})\s+(cancers?|tumou?rs?|carcinomas?)",
        blob,
        re.I,
    ):
        add(f"{match.group(1)} {match.group(3)}")
        add(f"{match.group(2)} {match.group(3)}")
    for match in DISEASE_RE.finditer(blob):
        add(match.group(1))
        if len(found) >= 6:
            return found
    for match in TREAT_RE.finditer(blob):
        phrase = match.group(1)
        if re.search(r"cancer|tumou?r|disease|disorder|infection|syndrome|leuk|melanoma|fibrosis|diabetes|virus|carcinoma", phrase, re.I):
            add(phrase)
        if len(found) >= 6:
            break
    return found


def classify_claims(claims: list[str]) -> tuple[str, str, str]:
    """Return matter kind, basis sentence, and the claim excerpt to display."""
    independent = [(i + 1, text) for i, text in enumerate(claims[:18]) if is_independent(text)]
    if not independent and claims:
        independent = [(1, claims[0])]
    composition = None
    reposition = None
    method = None
    for number, text in independent:
        body = claim_body(text)
        head = body[:240]
        excerpt = clean(body, 320)
        novel = bool(NOVEL_MATTER.search(body[:800]))
        known = bool(KNOWN_AGENT.search(body[:500]))
        if re.match(r"^a panel\b", head, re.I) and re.search(r"\bcell", body[:350], re.I):
            composition = (number, excerpt, "panel")
            break
        if COMP_START.search(head):
            if known and not novel:
                reposition = reposition or (number, excerpt)
                continue
            composition = (number, excerpt, "composition")
            break
        if novel and not METHOD_DX.search(head):
            composition = (number, excerpt, "novel")
            break
        if re.search(r"\b(prognosis|prognostic|diagnosis|diagnos|detecting|detection|screening)\b", head, re.I):
            method = method or (number, excerpt, "method")
            continue
        if (USE_START.search(head) or METHOD_TREAT.search(head)) and known and not novel:
            reposition = reposition or (number, excerpt)
            continue
        if METHOD_TREAT.search(head) and not novel:
            method = method or (number, excerpt, "treatment")
            continue
        if METHOD_DX.search(head) or re.match(r"^a method\b", head, re.I):
            method = method or (number, excerpt, "method")
            continue
        if USE_START.search(head):
            reposition = reposition or (number, excerpt)
    if composition:
        number, excerpt, _why = composition
        basis = (
            f"New composition of matter. Independent claim {number} claims: {excerpt}"
        )
        return "composition_of_matter", basis, excerpt
    if reposition:
        number, excerpt = reposition
        basis = (
            f"Repositioning. Independent claim {number} is a new use of a known agent, "
            f"without a new composition of matter: {excerpt}"
        )
        return "repositioning", basis, excerpt
    if method:
        number, excerpt, _why = method
        basis = (
            f"Method. Independent claim {number} is a method of detection, screening, "
            f"prognosis, or a process, and no composition-of-matter claim was found: {excerpt}"
        )
        return "method", basis, excerpt
    if claims:
        excerpt = clean(claim_body(claims[0]), 320)
        return (
            "unclassified",
            f"Claims were read but did not match a composition, a repositioning use, or a method. First claim: {excerpt}",
            excerpt,
        )
    return (
        "unclassified",
        "Google Patents did not expose claims for this filing.",
        "",
    )


def build_narratives(kind: str, abstract: str, sections: dict[str, str], indications: list[str]) -> dict:
    summary = sections.get("summary") or ""
    background = sections.get("background") or ""
    technology = sentences(summary or abstract, n=3, limit=650)
    if not technology:
        technology = "The filing text on Google Patents has no summary and no abstract."
    advance = sentences(summary or abstract, n=2, limit=480)
    prior = sentences(background, n=2, limit=480)
    if prior and advance:
        state = f"Prior art: {prior} Advance claimed by the filing: {advance}"
    elif advance:
        state = (
            "Google Patents has no background section for this filing. "
            f"The document describes the invention as: {advance}"
        )
    else:
        state = "State of the art was not available in the Google Patents text."
    if indications:
        indication = "; ".join(indications)
    else:
        indication = "No disease indication is declared in the claims or abstract."
    approach = {
        "composition_of_matter": "innovative",
        "repositioning": "soc_repositioning",
    }.get(kind)
    return {
        "technology": technology,
        "stateOfArt": clean(state, 1100),
        "indication": indication,
        "approachKind": approach,
    }


def parse_patent_html(page: str) -> dict:
    claims = claim_bodies(page)
    kind, basis, excerpt = classify_claims(claims)
    abstract = abstract_text(page)
    sections = description_sections(page)
    indications = declared_indications(
        abstract,
        " ".join(claim_body(c) for c in claims[:18]),
        sections.get("summary") or "",
    )
    narratives = build_narratives(kind, abstract, sections, indications)
    assignee = meta_field(page, "assigneeOriginal") or meta_field(page, "assigneeCurrent")
    pub = meta_field(page, "publicationNumber")
    genes = strong_tokens(f"{abstract} {excerpt}")[:3]
    return {
        "publicationNumber": pub,
        "abstract": abstract,
        "claim1": excerpt,
        "matterKind": kind,
        "matterBasis": basis,
        "background": sections.get("background") or "",
        "summary": sections.get("summary") or "",
        "cpc": cpc_codes(page),
        "indications": indications,
        "assignee": assignee,
        "inventors": inventors(page),
        "genes": genes,
        **narratives,
    }


def fetch_patent(number: str, title: str, people: list[str]) -> dict:
    hit = resolve_publication(number, title, people)
    if hit and hit.get("_transient"):
        return {"status": "retry", "storedNumber": number, "storedTitle": title}
    if not hit:
        return {
            "status": "unresolved",
            "matterKind": "unclassified",
            "matterBasis": "Google Patents did not resolve this number to a publication.",
            "technology": "",
            "stateOfArt": "",
            "indication": "",
            "storedNumber": number,
            "storedTitle": title,
        }
    pub = hit["pub"]
    status, raw = http_get(f"https://patents.google.com/patent/{pub}/en", timeout=30)
    if status in TRANSIENT or not raw:
        return {"status": "retry", "storedNumber": number, "storedTitle": title}
    if status != 200:
        return {
            "status": "fetch_failed",
            "publicationNumber": pub,
            "matterKind": "unclassified",
            "matterBasis": f"Google Patents resolved {pub} but the document page did not load.",
            "technology": "",
            "stateOfArt": "",
            "indication": "",
            "storedNumber": number,
            "storedTitle": title,
        }
    page = raw.decode("utf-8", "replace")
    parsed = parse_patent_html(page)
    parsed["status"] = "ok"
    parsed["publicationNumber"] = parsed.get("publicationNumber") or pub
    parsed["href"] = f"https://patents.google.com/patent/{parsed['publicationNumber']}/en"
    parsed["storedNumber"] = number
    parsed["storedTitle"] = title
    parsed["resolvedTitle"] = clean(hit.get("title") or "", 240)
    if not parsed.get("assignee"):
        parsed["assignee"] = clean(hit.get("assignee") or "", 160)
    return parsed


def paper_overlap(title: str, abstract: str, strong: list[str], words: list[str]) -> int:
    """Score only the paper title. One rare word, or a gene symbol plus another title word."""
    del abstract
    hay_title = (title or "").lower()
    word_hits = [word for word in words if word in hay_title]
    long_hits = [word for word in word_hits if len(word) >= 8]
    strong_hit = any(token.lower() in hay_title for token in strong)
    if long_hits:
        return 4
    if strong_hit and word_hits:
        return 4
    return 0


def paper_is_correction(title: str) -> bool:
    return bool(re.match(r"^(author )?correction\b|^erratum\b|^retraction\b", title or "", re.I))


def match_local_papers(papers: list[dict], strong: list[str], words: list[str]) -> list[dict]:
    ranked = []
    for paper in papers:
        title = str(paper.get("title") or "")
        if paper_is_correction(title):
            continue
        abstract = ""
        abs_field = paper.get("abstract") or paper.get("abstractSummary") or {}
        if isinstance(abs_field, dict):
            abstract = str(abs_field.get("en") or abs_field.get("it") or "")
        elif isinstance(abs_field, str):
            abstract = abs_field
        score = paper_overlap(title, abstract, strong, words)
        if score < 2:
            continue
        ranked.append((score, int(paper.get("year") or 0), paper))
    ranked.sort(key=lambda row: (row[0], row[1]), reverse=True)
    return [row[2] for row in ranked[:3]]


def pubmed_papers(person: str, strong: list[str], words: list[str]) -> list[dict]:
    author = pubmed.pubmed_author_term(person)
    if not author:
        return []
    terms = []
    for token in strong[:3]:
        terms.append(f"{token}[Title]")
    for word in words[:3]:
        if word not in {t.lower() for t in strong}:
            terms.append(f"{word}[Title/Abstract]")
    if not terms:
        return []
    query = f"({author}) AND ({' OR '.join(terms)})"
    ids = pubmed.pubmed_esearch(query, retmax=8)
    if not ids:
        return []
    rows = pubmed.pubmed_efetch(ids[:8], person, year_from=1990)
    kept = []
    for row in rows:
        if paper_is_correction(str(row.get("title") or "")):
            continue
        abstract = ""
        abs_field = row.get("abstract") or {}
        if isinstance(abs_field, dict):
            abstract = str(abs_field.get("en") or "")
        score = paper_overlap(str(row.get("title") or ""), abstract, strong, words)
        if score < 2:
            continue
        if isinstance(abs_field, dict) and abs_field.get("en"):
            trimmed = clean(str(abs_field.get("en")), 900)
            row["abstract"] = {"en": trimmed, "it": trimmed}
        kept.append((score, int(row.get("year") or 0), row))
    kept.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in kept[:3]]


def load_cache() -> dict:
    if not CACHE.exists():
        return {"patents": {}, "papers": {}}
    try:
        data = json.loads(CACHE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {"patents": {}, "papers": {}}
    data.setdefault("patents", {})
    data.setdefault("papers", {})
    return data


def save_cache(cache: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        tmp.replace(CACHE)
    except OSError:
        shutil.copyfile(tmp, CACHE)
        tmp.unlink(missing_ok=True)


def collect(data: dict) -> tuple[dict[str, dict], dict[str, dict]]:
    patents: dict[str, dict] = {}
    people: dict[str, dict] = {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    name = str(person.get("name") or "").strip()
                    key = norm_name(name)
                    if not key:
                        continue
                    slot = people.setdefault(key, {"name": name, "patents": set(), "papers": []})
                    seen_pmid = {str(p.get("pmid") or "") for p in slot["papers"]}
                    for paper in person.get("correspondingPapers") or []:
                        pmid = str(paper.get("pmid") or "").strip()
                        if pmid and pmid in seen_pmid:
                            continue
                        if pmid:
                            seen_pmid.add(pmid)
                        slot["papers"].append(paper)
                    for pat in person.get("inventorPatents") or []:
                        if not is_public(pat):
                            continue
                        number = str(pat.get("number") or "").strip()
                        pk = patent_key(number)
                        if not pk:
                            continue
                        slot["patents"].add(pk)
                        entry = patents.setdefault(
                            pk,
                            {
                                "number": number,
                                "title": str(pat.get("title") or ""),
                                "people": [],
                            },
                        )
                        if name not in entry["people"]:
                            entry["people"].append(name)
                        if len(str(pat.get("title") or "")) > len(entry["title"]):
                            entry["title"] = str(pat.get("title") or "")
    return patents, people


def anchors_for(extract: dict, title: str) -> tuple[list[str], list[str]]:
    blob = " ".join(
        [
            title,
            str(extract.get("storedTitle") or ""),
            str(extract.get("claim1") or ""),
            str(extract.get("abstract") or ""),
        ]
    )
    strong = strong_tokens(title) or strong_tokens(blob)
    words = content_tokens(title) or content_tokens(str(extract.get("claim1") or ""))
    return strong[:5], words[:6]


def merge_papers(local: list[dict], remote: list[dict]) -> list[dict]:
    out = []
    seen = set()
    for paper in remote + local:
        pmid = str(paper.get("pmid") or "").strip()
        title = str(paper.get("title") or "").strip().lower()
        key = pmid or title
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(paper)
        if len(out) >= 3:
            break
    return out


def apply(data: dict, cache: dict, people: dict[str, dict]) -> dict[str, int]:
    stats = {
        "patents_ok": 0,
        "patents_unresolved": 0,
        "products": 0,
        "with_papers": 0,
        "papers_added": 0,
    }
    patent_cache: dict = cache.get("patents") or {}
    paper_cache: dict = cache.get("papers") or {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    pack = people.get(key)
                    if not pack:
                        continue
                    by_pk = {}
                    updated_patents = []
                    for pat in person.get("inventorPatents") or []:
                        if not is_public(pat):
                            updated_patents.append(pat)
                            continue
                        pk = patent_key(str(pat.get("number") or ""))
                        extract = patent_cache.get(pk) or {}
                        by_pk[pk] = extract
                        if extract.get("status") == "ok":
                            pat = dict(pat)
                            if extract.get("abstract"):
                                pat["abstract"] = lang(extract["abstract"])
                            if extract.get("href"):
                                pat["href"] = extract["href"]
                            for field in (
                                "publicationNumber",
                                "matterKind",
                                "matterBasis",
                                "claim1",
                                "cpc",
                                "assignee",
                            ):
                                if extract.get(field):
                                    pat[field] = extract[field]
                            if extract.get("background"):
                                pat["background"] = lang(extract["background"])
                            if extract.get("summary"):
                                pat["summaryOfInvention"] = lang(extract["summary"])
                            if extract.get("indications"):
                                pat["declaredIndications"] = extract["indications"]
                        updated_patents.append(pat)
                    if updated_patents:
                        person["inventorPatents"] = updated_patents
                    products = []
                    for prod in person.get("products") or []:
                        if prod.get("evidenceOrigin") != "public_patent":
                            products.append(prod)
                            continue
                        cited = [patent_key(str(s)) for s in (prod.get("sourcePatents") or [])]
                        extract = {}
                        pk_hit = ""
                        for pk, item in by_pk.items():
                            if any(pk and c and (pk in c or c in pk) for c in cited):
                                extract = item
                                pk_hit = pk
                                break
                        paper_key = f"{key}|{pk_hit}" if pk_hit else ""
                        in_cache = paper_key in paper_cache
                        matched = (paper_cache.get(paper_key) or []) if in_cache else []
                        if not in_cache and not extract:
                            products.append(prod)
                            continue
                        prod = dict(prod)
                        stats["products"] += 1
                        if extract.get("matterKind"):
                            prod["matterKind"] = extract["matterKind"]
                        if extract.get("matterBasis"):
                            prod["matterBasis"] = extract["matterBasis"]
                        if extract.get("technology"):
                            prod["technology"] = lang(extract["technology"])
                        if extract.get("stateOfArt"):
                            prod["stateOfArt"] = lang(extract["stateOfArt"])
                        # Innovation characteristic: full English abstract when available.
                        vp_src = ""
                        if extract.get("abstract") and not looks_non_english(
                            str(extract.get("abstract") or "")
                        ):
                            vp_src = str(extract.get("abstract") or "")
                        elif extract.get("stateOfArt") and not looks_non_english(
                            str(extract.get("stateOfArt") or "")
                        ):
                            vp_src = str(extract.get("stateOfArt") or "")
                        elif extract.get("abstract"):
                            vp_src = str(extract.get("abstract") or "")
                        if vp_src:
                            prod["valueProposition"] = lang(vp_src)
                        if extract.get("indication"):
                            prod["indication"] = lang(extract["indication"])
                        if extract.get("approachKind"):
                            prod["approachKind"] = extract["approachKind"]
                        if extract.get("claim1"):
                            composition = dict(prod.get("composition") or {})
                            composition["description"] = lang(extract["claim1"])
                            composition["kind"] = extract.get("matterKind") or composition.get("kind") or ""
                            prod["composition"] = composition
                        genes = extract.get("genes") or []
                        target = ((prod.get("targetProtein") or {}) if isinstance(prod.get("targetProtein"), dict) else {})
                        if genes and not str(target.get("en") or "").strip():
                            prod["targetProtein"] = lang(", ".join(genes))
                        paper_key = f"{key}|{pk_hit}"
                        if in_cache:
                            matched = paper_cache.get(paper_key) or []
                            pmids = []
                            for paper in matched:
                                pmid = str(paper.get("pmid") or "").strip()
                                if pmid and pmid not in pmids:
                                    pmids.append(pmid)
                            prod["sourcePmids"] = pmids
                            prod["sourcePaperTitles"] = [] if pmids else [
                                str(p.get("title")) for p in matched if p.get("title")
                            ][:3]
                            prod["papersStatus"] = "found" if pmids or prod["sourcePaperTitles"] else "none"
                            if pmids:
                                stats["with_papers"] += 1
                            have = {
                                str(p.get("pmid") or "").strip()
                                for p in (person.get("correspondingPapers") or [])
                            }
                            extra = [
                                p for p in matched
                                if str(p.get("pmid") or "").strip()
                                and str(p.get("pmid")).strip() not in have
                            ]
                            if extra:
                                person["correspondingPapers"] = list(person.get("correspondingPapers") or []) + extra
                                stats["papers_added"] += len(extra)
                        products.append(prod)
                    person["products"] = products
    for item in patent_cache.values():
        if item.get("status") == "ok":
            stats["patents_ok"] += 1
        else:
            stats["patents_unresolved"] += 1
    return stats


def main() -> None:
    if "--self-test" in sys.argv:
        sample = Path(__file__).with_name("_gp_sample.html")
        page = sample.read_text(encoding="utf-8", errors="replace")
        parsed = parse_patent_html(page)
        log(json.dumps({k: parsed[k] for k in ("matterKind", "matterBasis", "indications", "cpc", "technology", "stateOfArt")}, ensure_ascii=False, indent=2)[:2500])
        return
    data = json.loads(DATASET.read_text(encoding="utf-8"))
    patents, people = collect(data)
    cache = load_cache()
    log(f"[collect] patents={len(patents)} people={len(people)} cached={len(cache['patents'])}")
    if "--skip-google" not in sys.argv:
        items = list(patents.items())
    else:
        items = []
    index = 0
    strikes = 0
    while index < len(items):
        pk, entry = items[index]
        cached = cache["patents"].get(pk) or {}
        if cached.get("status") in {"ok", "unresolved", "fetch_failed"}:
            index += 1
            continue
        log(f"[google] {index + 1}/{len(items)} {entry['number']} {entry['title'][:70]}")
        try:
            result = fetch_patent(entry["number"], entry["title"], entry["people"])
        except Exception as exc:
            log(f"  fail {exc}")
            result = {"status": "retry", "storedNumber": entry["number"], "storedTitle": entry["title"]}
        if result.get("status") == "retry":
            strikes += 1
            if strikes >= 6:
                log("[google] still unavailable after repeated pauses; keeping what is cached")
                break
            wait = min(12 * strikes, 75)
            log(f"  pause {wait}s")
            time.sleep(wait)
            continue
        strikes = 0
        cache["patents"][pk] = result
        save_cache(cache)
        index += 1
    save_cache(cache)
    paper_jobs = 0
    for key, slot in people.items():
        for pk in slot["patents"]:
            paper_key = f"{key}|{pk}"
            if paper_key in cache["papers"]:
                continue
            extract = cache["patents"].get(pk) or {}
            entry = patents.get(pk) or {}
            title = str(
                extract.get("resolvedTitle")
                or extract.get("storedTitle")
                or entry.get("title")
                or ""
            )
            strong, words = anchors_for(extract, title)
            local = match_local_papers(slot["papers"], strong, words)
            remote: list[dict] = []
            if strong or words:
                paper_jobs += 1
                log(f"[pubmed] {slot['name']} · {entry.get('number') or pk}")
                try:
                    remote = pubmed_papers(slot["name"], strong, words)
                except Exception as exc:
                    log(f"  pubmed fail {exc}")
                    remote = []
            cache["papers"][paper_key] = merge_papers(local, remote)
            if paper_jobs and paper_jobs % 10 == 0:
                save_cache(cache)
    save_cache(cache)
    stats = apply(data, cache, people)
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    tmp = DATASET.with_suffix(".json.tmp")
    tmp.write_text(payload, encoding="utf-8")
    try:
        tmp.replace(DATASET)
    except OSError:
        shutil.copyfile(tmp, DATASET)
        tmp.unlink(missing_ok=True)
    log(
        "[done] "
        f"ok={stats['patents_ok']} unresolved={stats['patents_unresolved']} "
        f"products={stats['products']} with_papers={stats['with_papers']} "
        f"papers_added={stats['papers_added']}"
    )


if __name__ == "__main__":
    main()
