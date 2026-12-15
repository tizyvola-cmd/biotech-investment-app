#!/usr/bin/env python3
"""
Discover new researchers per Founders institute (IT + UK) who have:
  - high-IF papers in Nature / Science / Cell / PNAS families (≤2y), and/or
  - patents as inventor with the institute as applicant (OPS, ≤5y).

Auto-merges into vi26FoundersDataset.json (expands beyond the old top-20 cap
for gate-passing candidates only).

Usage:
  py -u scripts/discover_institute_researchers.py
  py -u scripts/discover_institute_researchers.py --limit 2
  py -u scripts/discover_institute_researchers.py --no-ops
  py -u scripts/discover_institute_researchers.py --institute "IEO, Milano"
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "desktop-ui" / "src" / "sheet"
FOUNDERS = SHEET / "vi26FoundersDataset.json"
UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"

YEAR = time.localtime().tm_year
PAPER_MIN = YEAR - 2
PATENT_MIN = YEAR - 5

# Soft caps so Oxford/Cambridge do not explode the desk lists
MAX_NEW_PER_INST = 25
MAX_EXPERTS_PER_INST = 45
WORKS_PAGES = 8  # 8 * 50 = 400 recent works scanned per institute
OPS_RANGE = 25

sys.path.insert(0, str(ROOT / "scripts"))
# Reuse OpenAlex institute resolution overrides from expand_founders_top20
from expand_founders_top20 import (  # noqa: E402
    ID_OVERRIDE,
    SEARCH_OVERRIDE,
    resolve_institution_id,
)

AREA_TOPIC_RE: dict[str, re.Pattern[str]] = {
    "Oncology & haem-onc": re.compile(
        r"\b(cancer|tumou?r|oncolog|melanoma|leukemia|leukaemia|lymphoma|myeloma|"
        r"carcinoma|sarcoma|nsclc|breast|colorectal|immuno-?onc|checkpoint|car-?t|"
        r"adc\b|metastat)\b",
        re.I,
    ),
    "Cardiovascular & renal": re.compile(
        r"\b(cardio|heart|vascular|atheroscler|hypertens|renal|kidney|ckd|"
        r"heart failure|atrial|thrombo|lipid|cholesterol|pcsk9|pah\b)\b",
        re.I,
    ),
    "Immunology & dermatology": re.compile(
        r"\b(immun|autoimmune|psoria|dermat|lupus|arthritis|ibd|crohn|colitis|"
        r"asthma|atopic|eczema|cytokine|il-1[0-9]|il-[0-9])\b",
        re.I,
    ),
    "Diabetes & obesity": re.compile(
        r"\b(diabet|obesit|glp-?1|incretin|insulin|metabolic|glycaem|glycemic|"
        r"adipos|endocrin)\b",
        re.I,
    ),
    "Neuroscience & psychiatry": re.compile(
        r"\b(neuro|alzheimer|parkinson|amyloid|schizophren|bipolar|depression|"
        r"psychiatr|multiple sclerosis|\bms\b|brain|cns\b|synapse|neuron)\b",
        re.I,
    ),
}


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def slug(s: str) -> str:
    s = (s or "").lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:64]


def norm_name(s: str) -> str:
    s = (s or "").lower()
    s = s.replace("\u2010", "-").replace("\u2011", "-").replace("\u2013", "-")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def is_high_impact_journal(journal: str | None) -> bool:
    j = (journal or "").strip().lower()
    if not j or j in {"cells", "cancers", "life science alliance"}:
        return False
    if re.search(r"\bpnas\b", j) or re.search(
        r"proc(?:eedings)?\.?\s+nat(?:iona)?l\.?\s+acad", j
    ):
        return True
    if re.match(r"^nature\b", j) or re.match(r"^nat[\.\s]", j):
        return True
    if re.match(r"^science\b", j) or re.match(
        r"^sci[\.\s](transl|immunol|adv|signal)", j
    ):
        return True
    if re.match(r"^cell\b", j):
        return True
    if re.match(r"^(cancer|molecular|developmental)\s+cell\b", j):
        return True
    if re.match(r"^immunity\b", j) or re.match(r"^neuron\b", j):
        return True
    return False


def http_get(url: str, retries: int = 8) -> dict | list | None:
    # OpenAlex polite pool: mailto as query param reduces 401/429
    if "openalex.org" in url and "mailto=" not in url:
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}mailto=supernova-desk@proton.me"
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (401, 429):
                wait = min(90, 5 * (2**attempt))
                log(f"  OA {e.code} backoff {wait}s")
                time.sleep(wait)
                continue
            log(f"  OA HTTP {e.code} {url[:120]}")
            return None
        except Exception as e:
            log(f"  OA err {e}")
            time.sleep(2)
    return None


def venue_of_work(work: dict) -> str:
    loc = work.get("primary_location") or {}
    src = loc.get("source") or {}
    if isinstance(src, dict) and src.get("display_name"):
        return str(src["display_name"])
    hv = work.get("host_venue") or {}
    if isinstance(hv, dict) and hv.get("display_name"):
        return str(hv["display_name"])
    return ""


def year_of_work(work: dict) -> int:
    y = work.get("publication_year")
    if y:
        try:
            return int(y)
        except (TypeError, ValueError):
            pass
    d = (work.get("publication_date") or "")[:4]
    try:
        return int(d)
    except ValueError:
        return 0


def work_on_topic(work: dict, areas: list[str]) -> bool:
    """For large unis, keep only works that match institute excellence areas."""
    if not areas:
        return True
    title = work.get("display_name") or work.get("title") or ""
    abstract = ""
    inv = work.get("abstract_inverted_index") or {}
    if isinstance(inv, dict) and inv:
        # rebuild roughly
        positions: dict[int, str] = {}
        for word, idxs in inv.items():
            for i in idxs:
                positions[int(i)] = word
        abstract = " ".join(positions[i] for i in sorted(positions)[:80])
    blob = f"{title} {abstract}"
    for area in areas:
        rx = AREA_TOPIC_RE.get(area)
        if rx and rx.search(blob):
            return True
    # No area regex matched — still accept high-IF if institute is specialized
    # (≤2 excellence areas) to avoid over-filtering IEO/Candiolo.
    return len(areas) <= 2


def fetch_high_if_authors(
    inst_oa_id: str, areas: list[str], pages: int = WORKS_PAGES
) -> dict[str, dict]:
    """
    Scan recent works at institution; return authors with ≥1 high-IF paper ≤2y.
    key = norm_name → {name, openalex, orcid, papers[], hIndex?}
    """
    oid = inst_oa_id.split("/")[-1]
    by: dict[str, dict] = {}
    cursor = "*"
    for page in range(pages):
        # type:article only — pipe filters have been flaky with some OA edge caches
        filt = (
            f"institutions.id:{oid},"
            f"from_publication_date:{PAPER_MIN}-01-01,"
            f"type:article"
        )
        url = (
            "https://api.openalex.org/works"
            f"?filter={urllib.parse.quote(filt, safe=':,')}"
            f"&per_page=50&cursor={urllib.parse.quote(cursor)}"
            "&select=id,display_name,publication_year,publication_date,"
            "primary_location,authorships,abstract_inverted_index,doi"
        )
        data = http_get(url)
        if not data:
            break
        results = data.get("results") or []
        if not results:
            break
        for work in results:
            if year_of_work(work) < PAPER_MIN:
                continue
            venue = venue_of_work(work) or ""
            if not is_high_impact_journal(venue):
                continue
            if not work_on_topic(work, areas):
                continue
            title = (work.get("display_name") or "").strip()
            year = year_of_work(work)
            doi = (work.get("doi") or "").replace("https://doi.org/", "")
            href = f"https://doi.org/{doi}" if doi else (work.get("id") or "")
            paper = {
                "year": year,
                "title": title,
                "venue": venue,
                "href": href,
                "note": "high-IF ≤2y (OpenAlex)",
            }
            authorships = work.get("authorships") or []
            n_auth = len(authorships)
            for ai, auth in enumerate(authorships):
                # Must list this institution on the paper (no empty-affiliation free pass)
                inst_hit = False
                for inst in auth.get("institutions") or []:
                    iid = (inst.get("id") or "").split("/")[-1]
                    if iid == oid:
                        inst_hit = True
                        break
                if not inst_hit:
                    continue
                # Mega-author trials: keep corresponding / first / last only
                if n_auth > 20:
                    is_corr = bool(auth.get("is_corresponding"))
                    is_edge = ai == 0 or ai >= n_auth - 3
                    if not (is_corr or is_edge):
                        continue
                author = auth.get("author") or {}
                name = (author.get("display_name") or "").strip()
                if not name or len(name) < 3:
                    continue
                low = name.lower()
                if any(
                    x in low
                    for x in (
                        "consortium",
                        "collaboration",
                        "group author",
                        "et al",
                        "study group",
                        "investigators",
                        "working group",
                    )
                ):
                    continue
                key = norm_name(name)
                cur = by.get(key)
                if not cur:
                    by[key] = {
                        "name": name,
                        "openalex": author.get("id"),
                        "orcid": author.get("orcid"),
                        "papers": [paper],
                        "source": "openalex_high_if",
                    }
                else:
                    titles = {p.get("title") for p in cur["papers"]}
                    if title not in titles:
                        cur["papers"].append(paper)
        meta = data.get("meta") or {}
        nxt = meta.get("next_cursor")
        if not nxt or nxt == cursor:
            break
        cursor = nxt
        time.sleep(0.15)
    return by


def enrich_author_stats(candidates: dict[str, dict], sleep: float = 0.12) -> None:
    """Optional h-index / works_count from OpenAlex author id."""
    for row in candidates.values():
        aid = (row.get("openalex") or "").split("/")[-1]
        if not aid.startswith("A"):
            continue
        if row.get("hIndex") is not None:
            continue
        data = http_get(
            f"https://api.openalex.org/authors/{aid}"
            "?select=id,display_name,orcid,works_count,summary_stats"
        )
        time.sleep(sleep)
        if not isinstance(data, dict):
            continue
        stats = data.get("summary_stats") or {}
        row["hIndex"] = stats.get("h_index")
        row["publications"] = data.get("works_count")
        if data.get("orcid") and not row.get("orcid"):
            row["orcid"] = data["orcid"]


# Never use these as OPS pa= queries (too broad → industry noise)
_OPS_QUERY_STOP = {
    "milan",
    "milano",
    "roma",
    "rome",
    "london",
    "oxford",
    "cambridge",
    "edinburgh",
    "exeter",
    "genova",
    "genoa",
    "napoli",
    "naples",
    "pisa",
    "padova",
    "padua",
    "torino",
    "turin",
    "bergamo",
    "rovereto",
    "cancer",
    "college",
    "university",
    "universita",
    "institute",
    "istituto",
    "hospital",
    "ospedale",
    "national",
    "imperial",
    "francis",
    "king",
    "kings",
    "raffaele",
    "square",
    "centre",
    "center",
    "research",
    "irccs",
    "nhs",
    "uk",
    "italy",
    "italia",
}


def _ops_query_phrases(institute_name: str) -> list[str]:
    """Tight applicant phrases only — never city / generic tokens."""
    phrases: list[str] = []
    override = SEARCH_OVERRIDE.get(institute_name)
    if override:
        phrases.append(override.strip())
    # Desk display name before · or ,
    head = institute_name.split("·")[0].split(",")[0].strip()
    head = re.sub(r"\s+", " ", head)
    if head and head not in phrases:
        phrases.append(head)
    # Drop anything that collapses to a stop token or is too short
    out: list[str] = []
    for p in phrases:
        compact = re.sub(r"[^a-zA-Z0-9]+", " ", p).strip().lower()
        toks = [t for t in compact.split() if t and t not in _OPS_QUERY_STOP]
        if len(compact) < 8:
            continue
        # Reject if only stopwords remain (e.g. "University of Oxford" → oxford alone)
        if len(toks) < 1:
            continue
        # Require at least one distinctive token ≥5 chars
        if not any(len(t) >= 5 for t in toks):
            continue
        # Prefer multi-word distinctive phrases
        if p not in out:
            out.append(p)
    return out[:2]


def _normalize_inventor_name(raw: str) -> str:
    raw = (raw or "").strip()
    raw = re.sub(r"\[[A-Z]{2}\]\s*$", "", raw).strip()
    if not raw:
        return ""
    if "," in raw:
        last, first = [x.strip() for x in raw.split(",", 1)]
        name = f"{first} {last}".strip()
    else:
        # EPO sometimes "LAST FIRST MIDDLE" all-caps
        parts = raw.split()
        if len(parts) >= 2 and raw.isupper():
            name = f"{' '.join(p.title() for p in parts[1:])} {parts[0].title()}"
        else:
            name = raw
    name = re.sub(r"\s+", " ", name).strip()
    if len(name) < 5 or re.search(r"\d", name):
        return ""
    return name


def skip_ops_for_large_uni(institute_name: str) -> bool:
    """Large multi-faculty unis: OpenAlex high-IF only (OPS pa= is too noisy)."""
    q = (SEARCH_OVERRIDE.get(institute_name) or institute_name).lower()
    if q.startswith("university of") or "university college london" in q:
        return True
    if "imperial college" in q:
        return True
    if "king's college" in q or "kings college" in q:
        return True
    return False


def ops_inventors_for_institute(
    institute_name: str, ops_client, range_end: int = OPS_RANGE
) -> dict[str, dict]:
    """
    OPS applicant search → inventors with patent stubs.
    Only keeps hits whose applicants match the institute (not city-wide noise).
    """
    from enrich_patents_ops import applicant_matches_institute

    if skip_ops_for_large_uni(institute_name):
        log("    OPS skip — large university (OA high-IF only)")
        return {}
    phrases = _ops_query_phrases(institute_name)
    if not phrases:
        log("    OPS skip — no safe applicant phrase")
        return {}
    by: dict[str, dict] = {}
    for phrase in phrases:
        cql = f'pa="{phrase}" AND pd>={PATENT_MIN}'
        log(f"    OPS {cql}")
        try:
            hits = ops_client.search_biblio(cql, range_end=range_end)
        except Exception as e:
            log(f"    OPS err {e}")
            hits = []
        for b in hits:
            apps = b.get("applicants") or []
            if not _applicants_match_phrase(apps, phrase) and not applicant_matches_institute(
                apps, institute_name
            ):
                continue
            # Extra guard: city-only token match is not enough
            if not _applicants_match_phrase(apps, phrase):
                # institute_tokens may hit on "milano" — reject unless phrase toks also hit
                continue
            year = b.get("year")
            if year and int(year) < PATENT_MIN:
                continue
            title = (b.get("title") or "").strip()
            number = (b.get("number") or "").strip()
            if not title and not number:
                continue
            pat = {
                "title": title or f"Patent {number}",
                "year": year,
                "number": number,
                "href": (
                    f"https://worldwide.espacenet.com/patent/search?q={urllib.parse.quote(number)}"
                    if number
                    else ""
                ),
                "note": f"OPS applicant match: {phrase}",
            }
            for inv in b.get("inventors") or []:
                name = _normalize_inventor_name(inv)
                if not name:
                    continue
                key = norm_name(name)
                cur = by.get(key)
                if not cur:
                    by[key] = {
                        "name": name,
                        "patents_list": [pat],
                        "source": "ops_applicant",
                    }
                else:
                    nums = {p.get("number") for p in cur["patents_list"]}
                    if number and number not in nums:
                        cur["patents_list"].append(pat)
                    elif not number:
                        titles = {p.get("title") for p in cur["patents_list"]}
                        if pat["title"] not in titles:
                            cur["patents_list"].append(pat)
        log(f"    OPS inventors so far {len(by)}")
    return by


def _applicants_match_phrase(applicants: list[str], phrase: str) -> bool:
    """Require distinctive non-stop tokens from the search phrase in assignee text."""
    blob = " ".join(applicants or []).lower()
    if not blob or not phrase:
        return False
    toks = [
        t
        for t in re.split(r"[^a-z0-9]+", phrase.lower())
        if len(t) >= 5 and t not in _OPS_QUERY_STOP
    ]
    if not toks:
        return False
    # All distinctive tokens must appear (tight match)
    return all(t in blob for t in toks)


def expert_from_candidate(row: dict, areas: list[str], reason: str) -> dict:
    orcid = row.get("orcid") or ""
    if orcid and not str(orcid).startswith("http"):
        profile = f"https://orcid.org/{orcid}"
    elif orcid:
        profile = orcid
    else:
        profile = row.get("openalex") or ""
    papers = list(row.get("papers") or [])[:5]
    patents_list = list(row.get("patents_list") or [])[:8]
    patent_n = len(patents_list) if patents_list else None
    out: dict = {
        "id": slug(row["name"]),
        "name": row["name"],
        "title": "Researcher (institute search)",
        "focus": "",
        "areas": areas[:2] if areas else [],
        "hIndex": row.get("hIndex"),
        "publications": row.get("publications"),
        "patents": patent_n,
        "startups": [],
        "achievements": [
            f"Discovered via institute search: {reason}.",
        ],
        "recentPublications": [
            {
                "year": p.get("year"),
                "title": p.get("title"),
                "venue": p.get("venue"),
                "note": p.get("note") or "",
                "href": p.get("href") or "",
            }
            for p in papers
        ],
        "profileHref": profile,
        "source": "institute_search",
    }
    if patents_list:
        out["patentList"] = patents_list
    return out


def merge_into_expert(expert: dict, row: dict) -> bool:
    """Enrich existing expert with new high-IF papers / patents. Return True if changed."""
    changed = False
    papers = list(row.get("papers") or [])
    if papers:
        existing = list(expert.get("recentPublications") or [])
        titles = {(p.get("title") or "").strip().lower() for p in existing}
        for p in papers:
            t = (p.get("title") or "").strip()
            if not t or t.lower() in titles:
                continue
            existing.insert(
                0,
                {
                    "year": p.get("year"),
                    "title": t,
                    "venue": p.get("venue"),
                    "note": p.get("note") or "high-IF ≤2y (OpenAlex)",
                    "href": p.get("href") or "",
                },
            )
            titles.add(t.lower())
            changed = True
        expert["recentPublications"] = existing[:8]

    patents_list = list(row.get("patents_list") or [])
    if patents_list:
        existing_p = list(expert.get("patentList") or [])
        # Drop stub portfolio rows when we have real numbers
        real_new = [p for p in patents_list if p.get("number")]
        if real_new:
            nums = {
                (p.get("number") or "").strip()
                for p in existing_p
                if p.get("number")
            }
            for p in real_new:
                n = (p.get("number") or "").strip()
                if n and n not in nums:
                    existing_p.insert(0, p)
                    nums.add(n)
                    changed = True
            # Remove google-patents stubs if we now have real filings
            cleaned = []
            for p in existing_p:
                title = p.get("title") or ""
                if re.search(
                    r"google patents|inventor portfolio|espacenet search", title, re.I
                ) and not p.get("number"):
                    changed = True
                    continue
                cleaned.append(p)
            expert["patentList"] = cleaned[:12]
            expert["patents"] = max(
                int(expert.get("patents") or 0),
                len([p for p in expert["patentList"] if p.get("number")]),
            )
    if row.get("hIndex") is not None and expert.get("hIndex") is None:
        expert["hIndex"] = row["hIndex"]
        changed = True
    if row.get("publications") is not None and expert.get("publications") is None:
        expert["publications"] = row["publications"]
        changed = True
    return changed


def candidate_score(row: dict) -> tuple:
    n_pat = len(row.get("patents_list") or [])
    n_pap = len(row.get("papers") or [])
    h = row.get("hIndex") or 0
    return (n_pat, n_pap, h)


def process_institute(
    inst: dict,
    ops_client,
    use_ops: bool,
    sleep: float,
    enrich_stats: bool,
) -> dict:
    name = inst["name"]
    country = inst.get("country")
    areas = [e.get("area") for e in (inst.get("excellence") or []) if e.get("area")]
    experts = list(inst.get("experts") or [])
    by_norm = {norm_name(e["name"]): e for e in experts if e.get("name")}
    before = len(experts)

    query = SEARCH_OVERRIDE.get(name) or name.split("·")[0].split(",")[0].strip()
    log(f"  resolve {query!r}")
    try:
        iid = ID_OVERRIDE.get(name) or resolve_institution_id(query, country)
    except Exception as e:
        log(f"  resolve ERROR {e}")
        iid = None
    if not iid:
        log("  no OpenAlex institution — skip OA works")
        oa_authors: dict[str, dict] = {}
    else:
        log(f"  OA {iid.split('/')[-1]} — scan works ≥{PAPER_MIN}")
        oa_authors = fetch_high_if_authors(iid, areas)
        log(f"  high-IF authors {len(oa_authors)}")
        if enrich_stats and oa_authors:
            # Stats only for new names (cheaper)
            need = {
                k: v
                for k, v in oa_authors.items()
                if k not in by_norm and v.get("openalex")
            }
            # Cap stats fetches
            limited = dict(list(sorted(need.items(), key=lambda kv: -len(kv[1].get("papers") or []))[:40]))
            enrich_author_stats(limited, sleep=sleep)
            for k, v in limited.items():
                oa_authors[k].update(v)

    ops_authors: dict[str, dict] = {}
    if use_ops and ops_client is not None:
        ops_authors = ops_inventors_for_institute(name, ops_client)
        log(f"  OPS inventors {len(ops_authors)}")

    # Merge OA + OPS into unified candidates
    unified: dict[str, dict] = {}
    for k, v in oa_authors.items():
        unified[k] = dict(v)
    for k, v in ops_authors.items():
        if k in unified:
            unified[k].setdefault("patents_list", [])
            seen = {p.get("number") for p in unified[k]["patents_list"]}
            for p in v.get("patents_list") or []:
                if p.get("number") and p["number"] not in seen:
                    unified[k]["patents_list"].append(p)
                    seen.add(p["number"])
            unified[k]["source"] = "openalex_high_if+ops"
        else:
            unified[k] = dict(v)

    enriched = 0
    new_rows: list[dict] = []
    for key, row in unified.items():
        n_pap = len(row.get("papers") or [])
        n_pat = len(row.get("patents_list") or [])
        # OPS-only: require ≥2 matched patents (filters one-off co-inventors)
        if n_pap == 0 and n_pat < 2:
            continue
        if n_pap == 0 and n_pat == 0:
            continue
        if key in by_norm:
            if merge_into_expert(by_norm[key], row):
                enriched += 1
            continue
        new_rows.append(row)

    new_rows.sort(key=candidate_score, reverse=True)
    added = 0
    for row in new_rows:
        if len(experts) >= MAX_EXPERTS_PER_INST:
            break
        if added >= MAX_NEW_PER_INST:
            break
        reason_bits = []
        if row.get("papers"):
            reason_bits.append(f"{len(row['papers'])} high-IF paper(s) ≤2y")
        if row.get("patents_list"):
            reason_bits.append(f"{len(row['patents_list'])} patent(s) ≤5y")
        reason = " + ".join(reason_bits) or "signal"
        # Build expert without empty patentList key pollution
        ex = expert_from_candidate(row, areas, reason)
        if not ex.get("patentList"):
            ex.pop("patentList", None)
        if not ex.get("recentPublications"):
            ex["recentPublications"] = []
        experts.append(ex)
        by_norm[norm_name(ex["name"])] = ex
        added += 1

    inst["experts"] = experts
    return {
        "institute": name,
        "before": before,
        "after": len(experts),
        "added": added,
        "enriched": enriched,
        "oa_hits": len(oa_authors),
        "ops_hits": len(ops_authors),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--institute", type=str, default="", help="Substring match on name")
    ap.add_argument("--no-ops", action="store_true")
    ap.add_argument("--no-stats", action="store_true", help="Skip per-author h-index fetch")
    ap.add_argument("--sleep", type=float, default=0.12)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    data = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    institutes = [
        i
        for i in (data.get("institutes") or [])
        if (i.get("country") or "").lower() in {"it", "uk", "gb"}
    ]
    if args.institute:
        q = args.institute.lower()
        institutes = [i for i in institutes if q in (i.get("name") or "").lower()]
    if args.limit:
        institutes = institutes[: args.limit]

    ops_client = None
    use_ops = not args.no_ops
    if use_ops:
        try:
            from enrich_patents_ops import OpsClient, _bootstrap_env, ops_credentials

            _bootstrap_env()
            key, secret = ops_credentials()
            if key and secret:
                ops_client = OpsClient(key, secret)
                log("[ops] credentials loaded")
            else:
                log("[ops] no credentials — OpenAlex only")
                use_ops = False
        except Exception as e:
            log(f"[ops] unavailable ({e}) — OpenAlex only")
            use_ops = False

    log(
        f"[start] institutes={len(institutes)} paper≥{PAPER_MIN} patent≥{PATENT_MIN} "
        f"ops={use_ops}"
    )
    summary = []
    for i, inst in enumerate(institutes, 1):
        log(f"\n[{i}/{len(institutes)}] {inst['name']}")
        stats = process_institute(
            inst,
            ops_client=ops_client,
            use_ops=use_ops,
            sleep=args.sleep,
            enrich_stats=not args.no_stats,
        )
        summary.append(stats)
        log(
            f"  → experts {stats['before']}→{stats['after']} "
            f"(+{stats['added']} new, ~{stats['enriched']} enriched)"
        )
        # Checkpoint save every institute so long OPS runs are safe
        if not args.dry_run:
            data["asof"] = time.strftime("%Y-%m-%d")
            FOUNDERS.write_text(
                json.dumps(data, indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )

    added_total = sum(s["added"] for s in summary)
    enriched_total = sum(s["enriched"] for s in summary)
    after_total = sum(len(i.get("experts") or []) for i in data.get("institutes") or [])
    log(
        f"\n[done] added={added_total} enriched={enriched_total} "
        f"experts_total={after_total} file={FOUNDERS}"
    )
    # Compact table
    for s in summary:
        if s["added"] or s["enriched"]:
            log(
                f"  {s['institute']}: +{s['added']} new / {s['enriched']} enriched "
                f"(oa={s['oa_hits']} ops={s['ops_hits']})"
            )


if __name__ == "__main__":
    main()
