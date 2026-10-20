#!/usr/bin/env python3
"""
Fill or remove empty Next Gen Scout deep-dive people:
  - no real product, no paper, no patent filing
  1) merge founders recentPublications / patentList / metrics
  2) OpenAlex enrich when openalexId present
  3) drop remaining empties (and collaborator/network placeholders)

Usage:
  py -u scripts/cleanup_empty_deepdives.py
  py -u scripts/cleanup_empty_deepdives.py --lane alz-neuro --dry-run
  py -u scripts/cleanup_empty_deepdives.py --no-openalex   # founders + delete only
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

PLACEHOLDER_RE = re.compile(
    r"\b(collaborator|network|lab\b|programme[s]?|ecosystem|initiative)\b",
    re.I,
)


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def norm_name(s: str) -> str:
    s = (s or "").lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def oa_author_id(raw: str) -> str:
    m = re.search(r"(A\d+)", raw or "")
    return m.group(1) if m else ""


def http_get(url: str, retries: int = 6) -> dict | list | None:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = min(60, 4 * (2**attempt))
                log(f"  429 backoff {wait}s")
                time.sleep(wait)
                continue
            return None
        except Exception:
            time.sleep(1.5)
    return None


def real_products(person: dict) -> list:
    return [p for p in (person.get("products") or []) if (p.get("name") or "").strip()]


def real_papers(person: dict) -> list:
    return [p for p in (person.get("correspondingPapers") or []) if (p.get("title") or "").strip()]


def real_patents(person: dict) -> list:
    out = []
    for p in person.get("inventorPatents") or []:
        title = (p.get("title") or "").lower()
        if "google patents" in title or "espacenet" in title:
            continue
        if p.get("number") or (p.get("title") or "").strip():
            out.append(p)
    return out


def is_empty(person: dict) -> bool:
    return not real_products(person) and not real_papers(person) and not real_patents(person)


def is_placeholder_name(name: str) -> bool:
    return bool(PLACEHOLDER_RE.search(name or ""))


def load_founders() -> dict[str, dict]:
    data = json.loads(FOUNDERS.read_text(encoding="utf-8"))
    out: dict[str, dict] = {}
    for inst in data.get("institutes") or []:
        for e in inst.get("experts") or []:
            key = norm_name(e.get("name") or "")
            if not key:
                continue
            prev = out.get(key)
            score = (e.get("hIndex") or 0) + (e.get("publications") or 0) / 100
            prev_score = ((prev or {}).get("hIndex") or 0) + ((prev or {}).get("publications") or 0) / 100
            if not prev or score >= prev_score:
                out[key] = e
    return out


def fill_from_founders(person: dict, fe: dict) -> bool:
    changed = False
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

    if not real_papers(person):
        papers = []
        for rp in fe.get("recentPublications") or []:
            title = (rp.get("title") or "").strip()
            if not title:
                continue
            papers.append(
                {
                    "title": title,
                    "year": rp.get("year"),
                    "href": rp.get("href"),
                    "journal": rp.get("venue") or "",
                    "note": rp.get("note") or "",
                }
            )
        if papers:
            person["correspondingPapers"] = papers[:8]
            changed = True

    if not real_patents(person):
        patents = []
        for pat in fe.get("patentList") or []:
            title = (pat.get("title") or "").strip()
            if not title:
                continue
            # skip pure search stubs unless we have nothing else and want a link
            if "google patents" in title.lower() or "espacenet" in title.lower():
                continue
            patents.append(
                {
                    "title": title,
                    "year": pat.get("year"),
                    "number": pat.get("number") or "",
                    "href": pat.get("href"),
                    "note": pat.get("note") or "",
                }
            )
        if patents:
            person["inventorPatents"] = patents[:8]
            changed = True

    if not real_products(person) and (real_papers(person) or real_patents(person) or fe.get("focus")):
        focus = (fe.get("focus") or person.get("focus") or "Therapeutic programme").strip()
        head = focus.split(";")[0].strip()[:80] or "Therapeutic programme"
        person["products"] = [
            {
                "name": f"{head} programme",
                "technology": {"en": "Academic / translational", "it": "Accademico / traslazionale"},
                "indication": {"en": focus[:120], "it": focus[:120]},
                "moa": {"en": focus[:160], "it": focus[:160]},
                "targetProtein": {"en": "", "it": ""},
                "pathway": {"en": "", "it": ""},
                "biologicalProcess": {
                    "en": "Therapeutic targeting",
                    "it": "Targeting terapeutico",
                },
                "stage": {
                    "id": "translational",
                    "label": {
                        "en": "Translational / academic",
                        "it": "Traslazionale / accademico",
                    },
                },
            }
        ]
        # link paper PMIDs if any
        pmids = [p.get("pmid") for p in real_papers(person) if p.get("pmid")]
        if pmids:
            person["products"][0]["sourcePmids"] = [str(x) for x in pmids[:5]]
        changed = True

    if not (person.get("cvSummary") or {}).get("en") and fe.get("title"):
        cv = f"{fe.get('title')}. Focus: {fe.get('focus') or ''}."
        if fe.get("hIndex") is not None:
            cv += f" H-index {fe['hIndex']}."
        person["cvSummary"] = {"en": cv, "it": cv}
        changed = True

    return changed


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
    year = None
    try:
        year = int(str(w.get("publication_year") or "")[:4])
    except ValueError:
        year = None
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
    return paper


def enrich_openalex(person: dict, works_n: int = 6) -> bool:
    aid = oa_author_id(person.get("openalexId") or "")
    if not aid:
        return False
    author = http_get(f"https://api.openalex.org/authors/{aid}")
    time.sleep(0.25)
    filt = f"author.id:{aid},from_publication_date:2018-01-01,type:article"
    url = (
        "https://api.openalex.org/works?"
        + urllib.parse.urlencode(
            {"filter": filt, "per_page": str(works_n), "sort": "cited_by_count:desc"}
        )
    )
    data = http_get(url)
    time.sleep(0.3)
    works = list((data or {}).get("results") or []) if isinstance(data, dict) else []
    papers = [p for p in (work_to_paper(w) for w in works) if p]
    if not papers:
        return False

    person["correspondingPapers"] = papers[:8]
    stats = (author or {}).get("summary_stats") or {} if isinstance(author, dict) else {}
    if person.get("hIndex") is None and stats.get("h_index") is not None:
        person["hIndex"] = int(stats["h_index"])
    if person.get("publications") is None and isinstance(author, dict) and author.get("works_count") is not None:
        person["publications"] = int(author["works_count"])

    focus = (person.get("focus") or papers[0]["title"][:80]).strip()
    head = focus.split(":")[0].strip()[:80] or "Therapeutic programme"
    pmids = [p["pmid"] for p in papers if p.get("pmid")]
    person["products"] = [
        {
            "name": f"{head} programme",
            "technology": {"en": "Academic / translational", "it": "Accademico / traslazionale"},
            "indication": {"en": focus[:120], "it": focus[:120]},
            "moa": {"en": focus[:160], "it": focus[:160]},
            "targetProtein": {"en": "", "it": ""},
            "pathway": {"en": "", "it": ""},
            "biologicalProcess": {
                "en": "Therapeutic targeting",
                "it": "Targeting terapeutico",
            },
            "stage": {
                "id": "discovery",
                "label": {"en": "Discovery / academic", "it": "Discovery / accademico"},
            },
            "sourcePmids": [str(x) for x in pmids[:5]],
        }
    ]
    return True


def resolve_openalex_by_name(name: str) -> str | None:
    """Best-effort author id lookup."""
    url = (
        "https://api.openalex.org/authors?"
        + urllib.parse.urlencode({"search": name, "per_page": "3"})
    )
    data = http_get(url)
    time.sleep(0.3)
    if not isinstance(data, dict):
        return None
    results = data.get("results") or []
    if not results:
        return None
    want = norm_name(name)
    for r in results:
        dn = norm_name(r.get("display_name") or "")
        if dn == want or want in dn or dn in want:
            return r.get("id") or ""
    return results[0].get("id")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lane", default="", help="Only this lane id")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-openalex", action="store_true")
    ap.add_argument("--oa-limit", type=int, default=400, help="Max OpenAlex enrich calls")
    ap.add_argument("--resolve-names", action="store_true", help="Resolve OA id by name when missing")
    args = ap.parse_args()

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = load_founders()

    filled_founders = 0
    filled_oa = 0
    removed = 0
    oa_calls = 0
    scanned_empty = 0

    for lane in scout.get("lanes") or []:
        if args.lane and lane.get("id") != args.lane:
            continue
        for node in lane.get("supply") or []:
            evid = node.get("evidence") or {}
            for plat, ev in list(evid.items()):
                if not isinstance(ev, dict):
                    continue
                people = ev.get("people") or []
                keep: list[dict] = []
                for person in people:
                    if not is_empty(person):
                        keep.append(person)
                        continue
                    scanned_empty += 1
                    name = person.get("name") or ""

                    # Drop obvious placeholders
                    if is_placeholder_name(name):
                        removed += 1
                        log(f"  DROP placeholder {lane.get('id')} · {name}")
                        continue

                    # 1) Founders fill
                    fe = founders.get(norm_name(name))
                    if fe and fill_from_founders(person, fe):
                        if not is_empty(person):
                            filled_founders += 1
                            keep.append(person)
                            log(f"  FILL founders {lane.get('id')} · {name}")
                            continue

                    # 2) OpenAlex
                    if not args.no_openalex and oa_calls < args.oa_limit:
                        if not oa_author_id(person.get("openalexId") or "") and args.resolve_names:
                            oid = resolve_openalex_by_name(name)
                            oa_calls += 1
                            if oid:
                                person["openalexId"] = oid
                        if oa_author_id(person.get("openalexId") or ""):
                            oa_calls += 1
                            if enrich_openalex(person):
                                filled_oa += 1
                                keep.append(person)
                                log(f"  FILL openalex {lane.get('id')} · {name}")
                                continue

                    # 3) Still empty → remove
                    removed += 1
                    log(f"  DROP empty {lane.get('id')} · {node.get('institute')} · {name}")

                ev["people"] = keep

    log(
        f"\nscanned_empty={scanned_empty} filled_founders={filled_founders} "
        f"filled_oa={filled_oa} removed={removed} oa_calls={oa_calls}"
    )
    if args.dry_run:
        log("dry-run — not writing")
        return
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"saved {SCOUT}")


if __name__ == "__main__":
    main()
