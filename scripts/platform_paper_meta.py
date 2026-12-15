"""
Fetch paper metadata (abstract, authors, date, citations) from Crossref + PubMed + OpenAlex.

Used by desk paper enrichment so Patents deep-dive cards are not empty stubs.
OpenAlex is the fallback when PubMed/Crossref only expose a graphical abstract stub
("[Image: see text]").
"""
from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

MAILTO = "mailto:tizyvola@gmail.com"
UA = {"User-Agent": MAILTO}

# Compact journal IF table for venues we see often on the Platforms desk.
JOURNAL_IF: dict[str, float] = {
    "communications biology": 5.9,
    "blood cancer journal": 12.9,
    "nature communications": 14.7,
    "nature biotechnology": 33.1,
    "chemical science": 7.6,
    "chemical communications": 4.3,
    "nanoscale advances": 4.7,
    "acs omega": 4.3,
    "biomaterials science": 5.8,
    "drug delivery and translational research": 5.7,
    "journal of controlled release": 10.5,
    "acs pharmacology & translational science": 5.2,
    "international journal of biological macromolecules": 8.5,
    "esmo rare cancers": 0.0,
}


def doi_from_href(href: str) -> str:
    raw = str(href or "").strip()
    if not raw:
        return ""
    raw = re.sub(r"^https?://(dx\.)?doi\.org/", "", raw, flags=re.I)
    if raw.lower().startswith("doi:"):
        raw = raw[4:]
    return raw.strip()


def _get_json(url: str, timeout: float = 30.0) -> dict[str, Any] | None:
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError):
        return None


def _strip_html(value: str) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"^(abstract)\s+", "", text, flags=re.I).strip()
    return text


def _is_stub_abstract(value: str) -> bool:
    s = (value or "").strip().lower()
    if not s:
        return True
    if s.startswith("auto-ingested") or s.startswith("inserito automaticamente"):
        return True
    # Crossref sometimes returns a figure placeholder instead of text.
    if s in {"[image: see text]", "image: see text", "[image]", "see text"}:
        return True
    if "image: see text" in s and len(s) < 40:
        return True
    return False


def crossref_meta(doi: str) -> dict[str, Any]:
    doi = doi_from_href(doi)
    if not doi:
        return {}
    data = _get_json(f"https://api.crossref.org/works/{urllib.parse.quote(doi)}")
    if not data or not isinstance(data.get("message"), dict):
        return {}
    msg = data["message"]
    authors = []
    for row in msg.get("author") or []:
        if not isinstance(row, dict):
            continue
        given = str(row.get("given") or "").strip()
        family = str(row.get("family") or "").strip()
        name = f"{given} {family}".strip() or str(row.get("name") or "").strip()
        if not name:
            continue
        authors.append(
            {
                "name": name,
                "position": "first"
                if row.get("sequence") == "first"
                else ("last" if row.get("sequence") == "additional" else "middle"),
                "corresponding": bool(row.get("corresponding")),
            }
        )
    if authors:
        # Crossref marks only first as sequence=first; treat last listed as corresponding/last.
        authors[0]["position"] = "first"
        authors[-1]["position"] = "last"
    date_parts = None
    for key in ("published-print", "published-online", "created"):
        block = msg.get(key) or {}
        if isinstance(block, dict) and block.get("date-parts"):
            date_parts = block["date-parts"][0]
            break
    published = ""
    year = None
    if date_parts:
        year = int(date_parts[0]) if date_parts else None
        if len(date_parts) >= 3:
            published = f"{int(date_parts[0]):04d}-{int(date_parts[1]):02d}-{int(date_parts[2]):02d}"
        elif len(date_parts) == 2:
            published = f"{int(date_parts[0]):04d}-{int(date_parts[1]):02d}-01"
        elif len(date_parts) == 1:
            published = f"{int(date_parts[0]):04d}-01-01"
    venue = ""
    container = msg.get("container-title") or []
    if isinstance(container, list) and container:
        venue = str(container[0])
    elif isinstance(container, str):
        venue = container
    abstract = _strip_html(str(msg.get("abstract") or ""))
    if _is_stub_abstract(abstract):
        abstract = ""
    # Prefer explicit corresponding flag; otherwise first + last author ends.
    corresponding = next((a["name"] for a in authors if a.get("corresponding")), "")
    if not corresponding and authors:
        corresponding = authors[-1]["name"]
    return {
        "title": (msg.get("title") or [""])[0] if isinstance(msg.get("title"), list) else str(msg.get("title") or ""),
        "venue": venue,
        "year": year,
        "publishedDate": published,
        "citations": msg.get("is-referenced-by-count"),
        "abstract": abstract,
        "authors": authors,
        "firstAuthor": authors[0]["name"] if authors else "",
        "correspondingAuthor": corresponding,
    }


def pubmed_id_for_doi(doi: str) -> str:
    doi = doi_from_href(doi)
    if not doi:
        return ""
    data = _get_json(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?"
        + urllib.parse.urlencode({"db": "pubmed", "term": f"{doi}[doi]", "retmode": "json"})
    )
    if not data:
        return ""
    ids = ((data.get("esearchresult") or {}).get("idlist")) or []
    return str(ids[0]) if ids else ""


def pubmed_meta(pmid: str) -> dict[str, Any]:
    pmid = str(pmid or "").strip()
    if not pmid:
        return {}
    req = urllib.request.Request(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?"
        + urllib.parse.urlencode({"db": "pubmed", "id": pmid, "retmode": "xml"}),
        headers=UA,
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            xml = resp.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError):
        return {}
    abstract = " ".join(re.findall(r"<AbstractText[^>]*>(.*?)</AbstractText>", xml, flags=re.S))
    abstract = _strip_html(abstract.replace("&#xe3;", "ã"))
    authors = []
    for block in re.findall(r"<Author[^>]*>(.*?)</Author>", xml, flags=re.S):
        last = re.search(r"<LastName>(.*?)</LastName>", block)
        fore = re.search(r"<ForeName>(.*?)</ForeName>", block)
        if not last:
            continue
        family = _strip_html(last.group(1)).replace("&#xe3;", "ã")
        given = _strip_html(fore.group(1)).replace("&#xe3;", "ã") if fore else ""
        name = f"{given} {family}".strip()
        if name:
            authors.append({"name": name})
    if authors:
        authors[0]["position"] = "first"
        authors[-1]["position"] = "last"
    year = None
    y = re.search(r"<PubDate>.*?<Year>(\d{4})</Year>", xml, flags=re.S)
    if y:
        year = int(y.group(1))
    month = re.search(r"<PubDate>.*?<Month>(\w+)</Month>", xml, flags=re.S)
    day = re.search(r"<PubDate>.*?<Day>(\d{1,2})</Day>", xml, flags=re.S)
    published = ""
    if year:
        mon = month.group(1) if month else "1"
        if mon.isdigit():
            mm = int(mon)
        else:
            try:
                mm = time.strptime(mon[:3], "%b").tm_mon
            except ValueError:
                mm = 1
        dd = int(day.group(1)) if day else 1
        published = f"{year:04d}-{mm:02d}-{dd:02d}"
    journal = ""
    j = re.search(r"<Title>(.*?)</Title>", xml)
    if j:
        journal = _strip_html(j.group(1))
    # PubMed PublicationTypeList — e.g. Journal Article, Review, Systematic Review.
    publication_types: list[str] = []
    for raw_type in re.findall(
        r"<PublicationType(?:\s[^>]*)?>(.*?)</PublicationType>",
        xml,
        flags=re.S | re.I,
    ):
        label = _strip_html(raw_type)
        if label and label not in publication_types:
            publication_types.append(label)
    is_review = any(re.search(r"\breview\b", t, flags=re.I) for t in publication_types)
    return {
        "pmid": pmid,
        "abstract": abstract,
        "authors": authors,
        "firstAuthor": authors[0]["name"] if authors else "",
        "correspondingAuthor": authors[-1]["name"] if authors else "",
        "year": year,
        "publishedDate": published,
        "venue": journal,
        "publicationTypes": publication_types,
        "isReview": is_review,
    }


def impact_factor_for_venue(venue: str) -> float | None:
    key = re.sub(r"\s+", " ", (venue or "").strip().lower())
    if not key:
        return None
    if key in JOURNAL_IF:
        val = JOURNAL_IF[key]
        return None if val == 0.0 else val
    for name, val in JOURNAL_IF.items():
        if name in key or key in name:
            return None if val == 0.0 else val
    return None


def _openalex_rebuild_abstract(inverted: dict[str, Any]) -> str:
    positions: dict[int, str] = {}
    for word, idxs in (inverted or {}).items():
        if not isinstance(idxs, list):
            continue
        for i in idxs:
            try:
                positions[int(i)] = str(word)
            except (TypeError, ValueError):
                continue
    if not positions:
        return ""
    return " ".join(positions[i] for i in sorted(positions))


def openalex_meta(doi: str) -> dict[str, Any]:
    """OpenAlex fallback — often has the prose abstract when PubMed only has a figure stub."""
    doi = doi_from_href(doi)
    if not doi:
        return {}
    data = _get_json(f"https://api.openalex.org/works/https://doi.org/{urllib.parse.quote(doi)}")
    if not data or not isinstance(data, dict):
        return {}
    abstract = _openalex_rebuild_abstract(data.get("abstract_inverted_index") or {})
    if _is_stub_abstract(abstract):
        abstract = ""
    authors: list[dict[str, Any]] = []
    for row in data.get("authorships") or []:
        if not isinstance(row, dict):
            continue
        author = row.get("author") if isinstance(row.get("author"), dict) else {}
        name = str(author.get("display_name") or "").strip()
        if not name:
            continue
        authors.append(
            {
                "name": name,
                "position": "first" if row.get("author_position") == "first" else "middle",
                "corresponding": bool(row.get("is_corresponding")),
            }
        )
    if authors:
        authors[0]["position"] = "first"
        authors[-1]["position"] = "last"
    corresponding = next((a["name"] for a in authors if a.get("corresponding")), "")
    if not corresponding and authors:
        corresponding = authors[-1]["name"]
    venue = ""
    primary = data.get("primary_location") if isinstance(data.get("primary_location"), dict) else {}
    source = primary.get("source") if isinstance(primary.get("source"), dict) else {}
    venue = str(source.get("display_name") or "").strip()
    year = data.get("publication_year")
    published = str(data.get("publication_date") or "").strip()
    cites = data.get("cited_by_count")
    oa_type = str(data.get("type") or "").strip().lower()
    is_review = oa_type in {"review", "systematic-review"} or "review" in oa_type
    publication_types = [oa_type] if oa_type else []
    return {
        "abstract": abstract,
        "authors": authors,
        "firstAuthor": authors[0]["name"] if authors else "",
        "correspondingAuthor": corresponding,
        "venue": venue,
        "year": int(year) if year else None,
        "publishedDate": published,
        "citations": int(cites) if cites is not None else None,
        "openalexId": data.get("id"),
        "publicationTypes": publication_types,
        "isReview": is_review,
    }


def fetch_paper_meta(doi_or_href: str) -> dict[str, Any]:
    doi = doi_from_href(doi_or_href)
    out: dict[str, Any] = {"doi": doi, "href": f"https://doi.org/{doi}" if doi else str(doi_or_href or "")}
    cr = crossref_meta(doi) if doi else {}
    out.update({k: v for k, v in cr.items() if v not in (None, "", [], {})})
    pmid = pubmed_id_for_doi(doi) if doi else ""
    if pmid:
        time.sleep(0.12)
        pm = pubmed_meta(pmid)
        # Prefer a real PubMed abstract over Crossref placeholders — but skip figure stubs.
        pm_abs = str(pm.get("abstract") or "")
        if pm_abs and not _is_stub_abstract(pm_abs) and (
            _is_stub_abstract(str(out.get("abstract") or ""))
            or len(pm_abs) > len(str(out.get("abstract") or ""))
        ):
            out["abstract"] = pm_abs
        if pm.get("authors"):
            # Desk often stores only the UK/IT endpoint author; replace with full list.
            if (not out.get("authors")) or len(out.get("authors") or []) <= 2:
                out["authors"] = pm["authors"]
                out["firstAuthor"] = pm.get("firstAuthor") or out.get("firstAuthor") or ""
                out["correspondingAuthor"] = (
                    pm.get("correspondingAuthor") or out.get("correspondingAuthor") or ""
                )
        if not out.get("publishedDate") and pm.get("publishedDate"):
            out["publishedDate"] = pm["publishedDate"]
        if not out.get("year") and pm.get("year"):
            out["year"] = pm["year"]
        if (not out.get("venue") or str(out.get("venue", "")).startswith("10.")) and pm.get("venue"):
            out["venue"] = pm["venue"]
        out["pmid"] = pmid
        # PubMed PublicationType is authoritative for Review tagging on the desk.
        if pm.get("publicationTypes"):
            out["publicationTypes"] = list(pm["publicationTypes"])
        if pm.get("isReview"):
            out["isReview"] = True
    if (_is_stub_abstract(str(out.get("abstract") or "")) or not out.get("publicationTypes")) and doi:
        time.sleep(0.05)
        oa = openalex_meta(doi)
        if oa.get("abstract") and _is_stub_abstract(str(out.get("abstract") or "")):
            out["abstract"] = oa["abstract"]
        if oa.get("citations") is not None and out.get("citations") is None:
            out["citations"] = oa["citations"]
        if (not out.get("authors")) and oa.get("authors"):
            out["authors"] = oa["authors"]
            out["firstAuthor"] = oa.get("firstAuthor") or ""
            out["correspondingAuthor"] = oa.get("correspondingAuthor") or ""
        if (not out.get("venue") or str(out.get("venue", "")).startswith("10.")) and oa.get("venue"):
            out["venue"] = oa["venue"]
        if not out.get("publishedDate") and oa.get("publishedDate"):
            out["publishedDate"] = oa["publishedDate"]
        if not out.get("year") and oa.get("year"):
            out["year"] = oa["year"]
        if oa.get("openalexId"):
            out["openalexId"] = oa["openalexId"]
        if not out.get("publicationTypes") and oa.get("publicationTypes"):
            out["publicationTypes"] = list(oa["publicationTypes"])
        if oa.get("isReview"):
            out["isReview"] = True
    if out.get("venue"):
        iff = impact_factor_for_venue(str(out["venue"]))
        if iff is not None:
            out["impactFactor"] = iff
    if _is_stub_abstract(str(out.get("abstract") or "")):
        out["abstract"] = ""
    if "isReview" not in out:
        out["isReview"] = any(
            re.search(r"\breview\b", str(t), flags=re.I) for t in (out.get("publicationTypes") or [])
        )
    else:
        out["isReview"] = bool(out.get("isReview"))
    return out


def merge_paper_meta(paper: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    out = dict(paper)
    if meta.get("title") and not str(out.get("title") or "").strip():
        out["title"] = meta["title"]
    if meta.get("venue") and (
        not str(out.get("venue") or "").strip() or str(out.get("venue") or "").startswith("10.")
    ):
        out["venue"] = meta["venue"]
    if meta.get("year"):
        out["year"] = meta["year"]
    if meta.get("publishedDate"):
        out["publishedDate"] = meta["publishedDate"]
    if meta.get("citations") is not None:
        out["citations"] = meta["citations"]
    if meta.get("impactFactor") is not None:
        out["impactFactor"] = meta["impactFactor"]
    if meta.get("abstract") and _is_stub_abstract(str(out.get("abstract") or "")):
        out["abstract"] = meta["abstract"]
        # Keep ingest provenance in note, but do not overwrite a real note.
        note = out.get("note") if isinstance(out.get("note"), dict) else {}
        note_en = str((note or {}).get("en") or "")
        if _is_stub_abstract(note_en):
            out["note"] = {"en": meta["abstract"][:500], "it": meta["abstract"][:500]}
    authors = meta.get("authors")
    if authors and not out.get("authors"):
        out["authors"] = authors
    if meta.get("firstAuthor"):
        out["firstAuthor"] = meta["firstAuthor"]
    elif isinstance(out.get("authors"), list) and out["authors"]:
        first = out["authors"][0]
        out["firstAuthor"] = first.get("name") if isinstance(first, dict) else str(first)
    if meta.get("correspondingAuthor"):
        out["correspondingAuthor"] = meta["correspondingAuthor"]
    elif isinstance(out.get("authors"), list) and out["authors"]:
        last = out["authors"][-1]
        out["correspondingAuthor"] = last.get("name") if isinstance(last, dict) else str(last)
    if meta.get("pmid"):
        out["pmid"] = meta["pmid"]
    if meta.get("publicationTypes"):
        out["publicationTypes"] = list(meta["publicationTypes"])
    if "isReview" in meta:
        out["isReview"] = bool(meta.get("isReview"))
    elif meta.get("publicationTypes"):
        out["isReview"] = any(
            re.search(r"\breview\b", str(t), flags=re.I) for t in (meta.get("publicationTypes") or [])
        )
    return out
