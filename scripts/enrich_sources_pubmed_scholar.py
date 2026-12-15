#!/usr/bin/env python3
"""
Secondary literature sources for deep-dive enrich:
  - PubMed (NCBI E-utilities) — PMIDs, abstracts, author-position filter
  - Google Scholar — best-effort HTML / SerpAPI; Semantic Scholar graph as fallback

Used by enrich_dossier_oa_gemini.py. Does not write the scout dataset itself.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any

UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def http_get_bytes(url: str, timeout: int = 45, retries: int = 5) -> bytes | None:
    delay = 1.2
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                time.sleep(delay)
                delay = min(delay * 1.8, 25.0)
                continue
            log(f"  HTTP {e.code} {url[:90]}")
            return None
        except Exception as e:
            log(f"  err {e}")
            time.sleep(delay)
            delay = min(delay * 1.8, 25.0)
    return None


def http_get_json(url: str, timeout: int = 45) -> Any:
    raw = http_get_bytes(url, timeout=timeout)
    if not raw:
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception:
        return None


def norm_title(s: str) -> str:
    s = (s or "").lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def name_parts(full_name: str) -> tuple[str, str, str]:
    # Normalise unicode hyphens / accents for PubMed matching (e.g. Marzo‐Ortega)
    s = (full_name or "").strip()
    s = s.replace("\u2010", "-").replace("\u2011", "-").replace("\u2013", "-").replace("\u2014", "-")
    s = re.sub(r"\s+", " ", s)
    parts = [p for p in s.split() if p.lower() not in {"sir", "dr", "prof"}]
    if not parts:
        return "", "", ""
    last = parts[-1].lower()
    # drop hyphenated particle noise for matching: keep full last token lowercased
    first = parts[0].lower()
    return last, first[0], first


def _text(el: ET.Element | None) -> str:
    if el is None:
        return ""
    return "".join(el.itertext()).strip()


# ── PubMed ──────────────────────────────────────────────────────────────


def pubmed_author_term(full_name: str) -> str | None:
    s = (full_name or "").strip()
    s = s.replace("\u2010", "-").replace("\u2011", "-").replace("\u2013", "-").replace("\u2014", "-")
    parts = [p for p in s.split() if p.lower() not in {"sir", "dr", "prof"}]
    if len(parts) >= 2:
        # PubMed: Lastname Initial[Author] — strip diacritics for recall
        last = parts[-1]
        last_ascii = (
            last.encode("ascii", "ignore").decode("ascii") or last
        )
        return f"{last_ascii} {parts[0][0]}[Author]"
    if parts:
        return f"{parts[0]}[Author]"
    return None


def pubmed_esearch(term: str, retmax: int = 40) -> list[str]:
    params = {
        "db": "pubmed",
        "term": term,
        "retmax": str(retmax),
        "retmode": "json",
        "sort": "relevance",
    }
    key = os.environ.get("NCBI_API_KEY") or os.environ.get("PUBMED_API_KEY")
    if key:
        params["api_key"] = key
    url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?" + urllib.parse.urlencode(params)
    data = http_get_json(url)
    time.sleep(0.35 if key else 0.7)
    if not isinstance(data, dict):
        return []
    return list((data.get("esearchresult") or {}).get("idlist") or [])


def _author_matches(author_el: ET.Element, last: str, first_initial: str, first: str) -> bool:
    ln = _text(author_el.find("LastName")).lower()
    if not ln:
        return False
    if ln != last and last not in ln and ln not in last:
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


def _role_for_positions(indices: list[int], n_authors: int) -> str | None:
    if n_authors <= 0 or not indices:
        return None
    last3 = set(range(max(0, n_authors - 3), n_authors))
    is_first = 0 in indices
    is_last3 = any(i in last3 for i in indices)
    if is_first:
        return "first"
    if is_last3:
        return "last3"
    # still keep middle-author hits for dossier context (tagged)
    return "middle"


# PubMed often writes "Electronic address: name@uni.it." — trailing period must
# not kill the match (lookbehind/lookahead on '.' is unsafe because '.' is valid in domains).
EMAIL_RE = re.compile(
    r"([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})",
)
# Drop publisher / system / guidelines addresses
EMAIL_BLOCK = re.compile(
    r"(noreply|no-reply|editorialoffice|editor@|permissions@|support@|helpdesk|"
    r"customerservice|clinicalguidelines@|guidelines@|copyright@|"
    r"wiley\.com|elsevier\.com|springer\.com|nature\.com|"
    r"plos\.org|bmc\.com|frontiersin\.org|mdpi\.com|esmo\.org)",
    re.I,
)


def extract_emails_from_text(text: str) -> list[str]:
    out: list[str] = []
    for m in EMAIL_RE.finditer(text or ""):
        em = m.group(1).rstrip(".,;:)>\"'")
        # trim trailing punctuation glued by OCR / XML
        while em and em[-1] in ".,;:":
            em = em[:-1]
        if len(em) < 6 or "@" not in em or EMAIL_BLOCK.search(em):
            continue
        if em.lower() not in {x.lower() for x in out}:
            out.append(em)
    return out


def _author_affiliation_blob(author_el: ET.Element) -> str:
    bits = []
    for aff in author_el.findall("AffiliationInfo"):
        bits.append(_text(aff))
    return " ".join(bits)


def emails_for_matched_authors(
    authors: list[ET.Element],
    matched_idx: list[int],
    n_authors: int,
) -> list[dict]:
    """
    Prefer emails on the matched person when they are first / last-3
    (typical corresponding / senior author). Also accept email on the same
    author even if middle — still attribute only to matched indices.
    """
    last3 = set(range(max(0, n_authors - 3), n_authors))
    hits: list[dict] = []
    for i in matched_idx:
        if i < 0 or i >= len(authors):
            continue
        blob = _author_affiliation_blob(authors[i])
        for em in extract_emails_from_text(blob):
            role = "first" if i == 0 else ("last3" if i in last3 else "middle")
            # corresponding heuristic: first or last author with email in affiliation
            corresponding = i == 0 or i == n_authors - 1 or i in last3
            hits.append(
                {
                    "email": em,
                    "authorRole": role,
                    "correspondingLikely": corresponding,
                    "authorIndex": i,
                    "nAuthors": n_authors,
                }
            )
    return hits

def pubmed_efetch(pmids: list[str], full_name: str, year_from: int = 2015) -> list[dict]:
    if not pmids:
        return []
    last, first_initial, first = name_parts(full_name)
    if not last:
        return []
    params = {"db": "pubmed", "id": ",".join(pmids), "retmode": "xml"}
    key = os.environ.get("NCBI_API_KEY") or os.environ.get("PUBMED_API_KEY")
    if key:
        params["api_key"] = key
    url = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?" + urllib.parse.urlencode(params)
    raw = http_get_bytes(url)
    time.sleep(0.35 if key else 0.7)
    if not raw:
        return []
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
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
        year_txt = _text(article.find("Journal/JournalIssue/PubDate/Year")) or _text(
            article.find("Journal/JournalIssue/PubDate/MedlineDate")
        )
        year = None
        m = re.search(r"(20\d{2}|19\d{2})", year_txt or "")
        if m:
            year = int(m.group(1))
        if year is not None and year < year_from:
            continue
        authors = list(article.findall("AuthorList/Author"))
        matched_idx = [
            i for i, a in enumerate(authors) if _author_matches(a, last, first_initial, first)
        ]
        role = _role_for_positions(matched_idx, len(authors))
        if not role:
            continue
        abs_el = article.find("Abstract")
        abstract = ""
        if abs_el is not None:
            abstract = " ".join(
                p for p in (_text(t) for t in abs_el.findall("AbstractText")) if p
            ).strip()
        email_hits = emails_for_matched_authors(authors, matched_idx, len(authors))
        row: dict = {
            "pmid": pmid,
            "year": year,
            "title": title[:240],
            "journal": journal or None,
            "href": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/" if pmid else None,
            "authorRole": role,
            "by": full_name,
            "source": "pubmed",
        }
        if abstract:
            row["abstract"] = {"en": abstract[:1800], "it": abstract[:1800]}
        if email_hits:
            # best email on this paper for the matched person
            email_hits.sort(
                key=lambda h: (
                    0 if h.get("correspondingLikely") else 1,
                    0 if h.get("authorRole") in ("last3", "first") else 1,
                )
            )
            row["authorEmail"] = email_hits[0]["email"]
            row["authorEmails"] = email_hits
        out.append(row)
    return out


def fetch_europepmc_emails(pmids: list[str]) -> dict[str, list[str]]:
    """Fallback: scrape emails embedded in Europe PMC core JSON for given PMIDs."""
    out: dict[str, list[str]] = {}
    for pmid in pmids:
        if not pmid:
            continue
        url = (
            "https://www.ebi.ac.uk/europepmc/webservices/rest/search?"
            + urllib.parse.urlencode(
                {
                    "query": f"EXT_ID:{pmid}",
                    "format": "json",
                    "resultType": "core",
                }
            )
        )
        data = http_get_json(url)
        time.sleep(0.25)
        results = ((data or {}).get("resultList") or {}).get("result") or []
        if not results:
            continue
        blob = json.dumps(results[0])
        emails = extract_emails_from_text(blob)
        if emails:
            out[str(pmid)] = emails
    return out


def _email_matches_person(email: str, full_name: str) -> bool:
    """
    Require last name as a full local-part token (split on . _ + - digits).
    Avoids co-author leaks and substring traps (rose⊂derose, mauro⊂demauro).
    """
    last, first_initial, first = name_parts(full_name)
    if not last or "@" not in (email or ""):
        return False
    local = email.split("@", 1)[0].lower()
    tokens = [t for t in re.split(r"[._+\-0-9]+", local) if t]
    last_norm = re.sub(r"[^a-z0-9]", "", last)
    first_norm = re.sub(r"[^a-z0-9]", "", first or "")
    if not last_norm or len(last_norm) < 3:
        return False
    if last_norm in tokens:
        return True
    # last + initials glued in one token: choyeh, mcinnesib
    if any(
        t.startswith(last_norm) and 0 < len(t) - len(last_norm) <= 3
        for t in tokens
    ):
        return True
    local_norm = re.sub(r"[^a-z0-9]", "", local)
    # glued first+last: iainmcinnes / annamariaiagnocco
    if first_norm and len(first_norm) >= 3 and local_norm == first_norm + last_norm:
        return True
    # initial+last glued: imcinnes / dgmcgonagle
    if first_initial and local_norm == first_initial + last_norm:
        return True
    return False


def pick_contact_email(
    papers: list[dict],
    full_name: str = "",
) -> dict | None:
    """
    Choose best contact email from paper-level authorEmail hits.
    Prefer PubMed affiliation on the matched author; Europe PMC only if
    the local-part clearly matches the person name (no co-author leak).
    """
    # Optionally fill gaps via Europe PMC for papers missing authorEmail
    need = [str(p["pmid"]) for p in papers if p.get("pmid") and not p.get("authorEmail")]
    epmc: dict[str, list[str]] = {}
    if need:
        epmc = fetch_europepmc_emails(need[:8])
        for p in papers:
            pmid = str(p.get("pmid") or "")
            if p.get("authorEmail") or pmid not in epmc:
                continue
            candidates = [e for e in epmc[pmid] if _email_matches_person(e, full_name)]
            if not candidates:
                continue
            ranked = sorted(candidates, key=lambda e: (0 if name_parts(full_name)[0] in e.lower() else 1, len(e)))
            p["authorEmail"] = ranked[0]
            p["emailSource"] = "europepmc"

    scores: dict[str, float] = {}
    meta: dict[str, dict] = {}
    for p in papers:
        em = (p.get("authorEmail") or "").strip()
        if not em or EMAIL_BLOCK.search(em):
            continue
        # Hard gate: email must look like it belongs to this person
        if full_name and not _email_matches_person(em, full_name):
            continue
        role = p.get("authorRole") or ""
        score = 1.0
        if role in ("last3", "last", "corresponding", "first_last3"):
            score += 3.0
        elif role == "first":
            score += 2.5
        if p.get("correspondingLikely"):
            score += 1.0
        if (p.get("emailSource") or p.get("source")) == "pubmed":
            score += 1.5
        scores[em] = scores.get(em, 0) + score
        prev = meta.get(em)
        if not prev or score > prev.get("score", 0):
            meta[em] = {
                "email": em,
                "pmid": p.get("pmid"),
                "year": p.get("year"),
                "title": p.get("title"),
                "authorRole": role,
                "score": score,
                "source": p.get("emailSource") or p.get("source") or "pubmed",
            }
    if not scores:
        return None
    best = max(scores.items(), key=lambda kv: kv[1])[0]
    return meta[best]

def fetch_pubmed_papers(full_name: str, context: str = "", retmax: int = 40) -> list[dict]:
    aq = pubmed_author_term(full_name)
    if not aq:
        return []
    # Prefer hits that also match desk focus keywords when available
    focus_toks = [
        t
        for t in re.split(r"[^a-zA-Z0-9]+", context or "")
        if len(t) >= 4 and t.lower() not in {"openalex", "researcher", "programme", "program"}
    ][:4]
    terms = [f"{aq} AND 2015:3000[dp]"]
    if focus_toks:
        kw = " OR ".join(focus_toks[:3])
        terms.insert(0, f"({aq}) AND ({kw}) AND 2015:3000[dp]")
    ids: list[str] = []
    seen: set[str] = set()
    for term in terms:
        for pmid in pubmed_esearch(term, retmax=retmax):
            if pmid not in seen:
                seen.add(pmid)
                ids.append(pmid)
        if len(ids) >= retmax:
            break
    papers: list[dict] = []
    for i in range(0, len(ids), 20):
        papers.extend(pubmed_efetch(ids[i : i + 20], full_name))
    # Prefer first/last3, then middle
    rank = {"first": 0, "last3": 1, "middle": 2}
    papers.sort(key=lambda p: (rank.get(p.get("authorRole") or "", 9), -(p.get("year") or 0)))
    return papers[:12]


# ── Google Scholar (+ Semantic Scholar fallback) ─────────────────────────


def scholar_search_url(full_name: str) -> str:
    q = f'author:"{full_name}"'
    return "https://scholar.google.com/scholar?" + urllib.parse.urlencode({"q": q, "hl": "en"})


def fetch_scholar_serpapi(full_name: str) -> dict:
    """Optional SerpAPI Google Scholar engine if SERPAPI_API_KEY is set."""
    key = os.environ.get("SERPAPI_API_KEY") or os.environ.get("SERP_API_KEY")
    if not key:
        return {"papers": [], "citedBy": None, "error": "no_serpapi_key"}
    params = {
        "engine": "google_scholar",
        "q": f'author:"{full_name}"',
        "api_key": key,
        "num": "10",
    }
    url = "https://serpapi.com/search.json?" + urllib.parse.urlencode(params)
    data = http_get_json(url)
    if not isinstance(data, dict):
        return {"papers": [], "citedBy": None, "error": "serpapi_fail"}
    papers = []
    for row in data.get("organic_results") or []:
        title = (row.get("title") or "").strip()
        if not title:
            continue
        link = row.get("link") or ""
        pmid = None
        m = re.search(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", link)
        if m:
            pmid = m.group(1)
        cited = None
        inline = row.get("inline_links") or {}
        cited_block = inline.get("cited_by") or {}
        if isinstance(cited_block, dict) and cited_block.get("total") is not None:
            try:
                cited = int(cited_block["total"])
            except (TypeError, ValueError):
                cited = None
        year = None
        pub = row.get("publication_info") or {}
        summary = pub.get("summary") or ""
        ym = re.search(r"\b(20\d{2}|19\d{2})\b", summary)
        if ym:
            year = int(ym.group(1))
        papers.append(
            {
                "title": title[:240],
                "year": year,
                "href": link or None,
                "pmid": pmid,
                "citedBy": cited,
                "journal": summary[:120] if summary else None,
                "authorRole": "scholar",
                "by": full_name,
                "source": "google_scholar",
                "abstract": {
                    "en": (row.get("snippet") or "")[:800],
                    "it": (row.get("snippet") or "")[:800],
                }
                if row.get("snippet")
                else None,
            }
        )
    return {"papers": papers, "citedBy": None, "profileHref": scholar_search_url(full_name), "via": "serpapi"}


def fetch_scholar_html(full_name: str) -> dict:
    """Best-effort parse of public Scholar HTML (often blocked)."""
    url = scholar_search_url(full_name) + "&as_ylo=2015"
    raw = http_get_bytes(url, timeout=30, retries=2)
    if not raw:
        return {"papers": [], "error": "blocked_or_empty", "profileHref": scholar_search_url(full_name)}
    html = raw.decode("utf-8", errors="ignore")
    if "unusual traffic" in html.lower() or "captcha" in html.lower():
        return {"papers": [], "error": "captcha", "profileHref": scholar_search_url(full_name)}
    papers = []
    # gs_rt titles
    for m in re.finditer(
        r'<h3[^>]*class="gs_rt"[^>]*>\s*(?:<a[^>]*href="([^"]+)"[^>]*>)?([^<]+)',
        html,
        re.I,
    ):
        href, title = m.group(1) or "", re.sub(r"<[^>]+>", "", m.group(2) or "").strip()
        title = re.sub(r"^\[[^\]]+\]\s*", "", title).strip()
        if len(title) < 12:
            continue
        pmid = None
        pm = re.search(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", href)
        if pm:
            pmid = pm.group(1)
        papers.append(
            {
                "title": title[:240],
                "year": None,
                "href": href or None,
                "pmid": pmid,
                "authorRole": "scholar",
                "by": full_name,
                "source": "google_scholar",
            }
        )
        if len(papers) >= 10:
            break
    return {
        "papers": papers,
        "profileHref": scholar_search_url(full_name),
        "via": "html" if papers else "html_empty",
        "error": None if papers else "parse_empty",
    }


def fetch_semantic_scholar(full_name: str) -> dict:
    """Reliable scholar-graph fallback (not Google, but fills titles/h-index/citations)."""
    q = urllib.parse.quote(full_name)
    url = (
        "https://api.semanticscholar.org/graph/v1/author/search"
        f"?query={q}&limit=5&fields=name,affiliations,paperCount,citationCount,hIndex,externalIds"
    )
    data = http_get_json(url)
    time.sleep(0.4)
    if not isinstance(data, dict):
        return {"papers": [], "error": "s2_search_fail"}
    authors = data.get("data") or []
    if not authors:
        return {"papers": [], "error": "s2_no_author"}
    # pick closest name match
    target = full_name.strip().lower()
    author = None
    for a in authors:
        if (a.get("name") or "").strip().lower() == target:
            author = a
            break
    if author is None:
        # last-name match
        last = name_parts(full_name)[0]
        for a in authors:
            if last and last in (a.get("name") or "").lower():
                author = a
                break
    if author is None:
        author = authors[0]
    aid = author.get("authorId")
    meta = {
        "hIndex": author.get("hIndex"),
        "publications": author.get("paperCount"),
        "citedBy": author.get("citationCount"),
        "s2AuthorId": aid,
        "via": "semantic_scholar",
        "profileHref": scholar_search_url(full_name),
    }
    if not aid:
        return {**meta, "papers": []}
    papers_url = (
        f"https://api.semanticscholar.org/graph/v1/author/{aid}/papers"
        "?limit=12&fields=title,year,abstract,externalIds,citationCount,url,venue"
    )
    pdata = http_get_json(papers_url)
    time.sleep(0.4)
    papers = []
    for row in (pdata or {}).get("data") or [] if isinstance(pdata, dict) else []:
        title = (row.get("title") or "").strip()
        if not title:
            continue
        ext = row.get("externalIds") or {}
        pmid = str(ext["PubMed"]) if ext.get("PubMed") else None
        href = None
        if pmid:
            href = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
        elif row.get("url"):
            href = row["url"]
        abs_txt = (row.get("abstract") or "")[:1600]
        papers.append(
            {
                "title": title[:240],
                "year": row.get("year"),
                "href": href,
                "pmid": pmid,
                "citedBy": row.get("citationCount"),
                "journal": row.get("venue"),
                "authorRole": "scholar",
                "by": full_name,
                "source": "semantic_scholar",
                "abstract": {"en": abs_txt, "it": abs_txt} if abs_txt else None,
            }
        )
    return {**meta, "papers": papers}


def fetch_google_scholar(full_name: str) -> dict:
    """
    Google Scholar first (SerpAPI → HTML), then Semantic Scholar graph fallback.
    Always returns a Google Scholar search profileHref for the UI.
    If Scholar HTML/SerpAPI returns titles but no h-index, still pull metrics from S2.
    """
    out: dict = {"papers": [], "profileHref": scholar_search_url(full_name), "via": None}
    # 1) SerpAPI
    serp = fetch_scholar_serpapi(full_name)
    if serp.get("papers"):
        out.update(serp)
    else:
        # 2) HTML scrape
        html = fetch_scholar_html(full_name)
        if html.get("papers"):
            out.update(html)
        else:
            out["scholarNote"] = (
                f"Google Scholar HTML blocked ({html.get('error') or serp.get('error')}); "
                f"used Semantic Scholar graph for titles/metrics."
            )
    # 3) Semantic Scholar for h-index / works when Scholar path did not provide metrics
    if out.get("hIndex") is None:
        s2 = fetch_semantic_scholar(full_name)
        if s2.get("hIndex") is not None:
            out["hIndex"] = s2.get("hIndex")
        if out.get("publications") is None and s2.get("publications") is not None:
            out["publications"] = s2.get("publications")
        if out.get("citedBy") is None and s2.get("citedBy") is not None:
            out["citedBy"] = s2.get("citedBy")
        if not out.get("papers") and s2.get("papers"):
            out["papers"] = s2.get("papers")
        out["via"] = out.get("via") or s2.get("via") or "semantic_scholar"
        if s2.get("via"):
            out["scholarViaMetrics"] = s2.get("via")
    out["profileHref"] = scholar_search_url(full_name)
    return out


# ── Merge ───────────────────────────────────────────────────────────────


def merge_papers(*lists: list[dict], cap: int = 14) -> list[dict]:
    """Dedupe by PMID then normalised title; prefer pubmed abstracts/hrefs."""
    by_pmid: dict[str, dict] = {}
    by_title: dict[str, dict] = {}
    order: list[dict] = []

    def prefer(old: dict, new: dict) -> dict:
        merged = dict(old)
        for k, v in new.items():
            if v in (None, "", {}, []):
                continue
            if k == "abstract":
                old_abs = ((old.get("abstract") or {}).get("en") or "")
                new_abs = ((v or {}).get("en") or "") if isinstance(v, dict) else ""
                if len(new_abs) > len(old_abs):
                    merged["abstract"] = v
            elif k == "source":
                srcs = set(filter(None, [old.get("source"), new.get("source")]))
                # keep primary as pubmed if present
                if "pubmed" in srcs:
                    merged["source"] = "pubmed"
                else:
                    merged["source"] = new.get("source") or old.get("source")
            elif k == "authorEmail":
                if not merged.get("authorEmail"):
                    merged["authorEmail"] = v
            elif not merged.get(k):
                merged[k] = v
            elif k in ("pmid", "href", "year", "journal") and not old.get(k):
                merged[k] = v
        # track all sources
        all_src = []
        for s in (old.get("sources") or [], [old.get("source")], [new.get("source")]):
            for x in s:
                if x and x not in all_src:
                    all_src.append(x)
        if all_src:
            merged["sources"] = all_src
        return merged

    for lst in lists:
        for p in lst or []:
            if not isinstance(p, dict) or not (p.get("title") or "").strip():
                continue
            pmid = str(p["pmid"]) if p.get("pmid") else ""
            nt = norm_title(p.get("title") or "")
            if pmid and pmid in by_pmid:
                by_pmid[pmid] = prefer(by_pmid[pmid], p)
                continue
            if nt and nt in by_title:
                merged = prefer(by_title[nt], p)
                by_title[nt] = merged
                if pmid:
                    by_pmid[pmid] = merged
                continue
            row = dict(p)
            if pmid:
                by_pmid[pmid] = row
            if nt:
                by_title[nt] = row
            order.append(row)

    # rebuild unique preserving order of first appearance
    seen: set[int] = set()
    out: list[dict] = []
    for p in order:
        ident = id(by_pmid.get(str(p.get("pmid") or ""), by_title.get(norm_title(p.get("title") or ""), p)))
        # resolve to preferred object
        pmid = str(p.get("pmid") or "")
        final = by_pmid.get(pmid) if pmid else by_title.get(norm_title(p.get("title") or ""))
        if final is None:
            final = p
        fid = id(final)
        if fid in seen:
            continue
        seen.add(fid)
        # drop empty abstract dicts
        if final.get("abstract") is None:
            final.pop("abstract", None)
        out.append(final)
        if len(out) >= cap:
            break
    return out


def is_clone_programme_product(name: str) -> bool:
    n = (name or "").strip()
    if re.search(r"programme$|program$", n, re.I) and ("·" in n or re.match(r"^[A-Z0-9][\w/-]* programme$", n, re.I)):
        return True
    if re.match(r"^[A-Z0-9][\w/-]{1,20} programme$", n, re.I):
        return True
    return False
