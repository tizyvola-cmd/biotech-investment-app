#!/usr/bin/env python3
"""
Backfill person.email from PubMed / Europe PMC affiliations
(first / last-3 / corresponding-like), without full Gemini dossier rebuild.

Usage:
  py -u scripts/backfill_contact_emails.py --names "Antonio Vita" "Iain B. McInnes"
  py -u scripts/backfill_contact_emails.py --limit 40
  py -u scripts/backfill_contact_emails.py --only-missing --limit 100
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
sys.path.insert(0, str(ROOT / "scripts"))

import enrich_openalex_deepdive as oa  # noqa: E402
import enrich_sources_pubmed_scholar as src  # noqa: E402


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def ensure_paper_emails(person: dict) -> list[dict]:
    """Attach authorEmail onto existing PMID papers via PubMed efetch (+ EPMC fallback)."""
    papers = list(person.get("correspondingPapers") or [])
    pmids = [str(p["pmid"]) for p in papers if p.get("pmid") and not p.get("authorEmail")]
    name = person.get("name") or ""
    if pmids:
        fetched = src.pubmed_efetch(pmids, name, year_from=2000)
        by_pmid = {str(p["pmid"]): p for p in fetched if p.get("pmid")}
        for p in papers:
            pmid = str(p.get("pmid") or "")
            hit = by_pmid.get(pmid)
            if hit and hit.get("authorEmail"):
                p["authorEmail"] = hit["authorEmail"]
                if hit.get("authorRole") and not p.get("authorRole"):
                    p["authorRole"] = hit["authorRole"]
    # If still few emails / few pmids, broaden with a fresh PubMed author search
    if not any(p.get("authorEmail") for p in papers) or len(pmids) < 2:
        fresh = src.fetch_pubmed_papers(name, context=person.get("focus") or "", retmax=25)
        if fresh:
            papers = src.merge_papers(fresh, papers, cap=14)
    return papers


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--names", nargs="*")
    ap.add_argument("--lane", default="")
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--only-missing", action="store_true")
    ap.add_argument("--sleep", type=float, default=0.4)
    args = ap.parse_args()

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    name_filter = {oa.norm_name(n) for n in (args.names or []) if n}

    seen: set[str] = set()
    targets: list[dict] = []
    for lane in scout.get("lanes") or []:
        if args.lane and lane.get("id") != args.lane:
            continue
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    nm = person.get("name") or ""
                    if name_filter and oa.norm_name(nm) not in name_filter:
                        continue
                    if args.only_missing and person.get("email"):
                        continue
                    key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(nm)
                    if key in seen:
                        continue
                    seen.add(key)
                    targets.append(person)

    log(f"candidates={len(targets)} limit={args.limit}")
    enriched: dict[str, dict] = {}
    ok = 0
    for i, person in enumerate(targets, 1):
        if args.limit and i > args.limit:
            break
        name = person.get("name") or ""
        key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(name)
        log(f"[{i}] {name}")
        papers = ensure_paper_emails(person)
        contact = src.pick_contact_email(papers, full_name=name)
        blob = {
            "correspondingPapers": papers,
            "email": contact["email"] if contact else None,
            "emailMeta": (
                {
                    "pmid": contact.get("pmid"),
                    "year": contact.get("year"),
                    "authorRole": contact.get("authorRole"),
                    "source": contact.get("source"),
                    "title": (contact.get("title") or "")[:160],
                }
                if contact
                else None
            ),
        }
        if contact:
            ok += 1
            log(f"    -> {contact['email']} (pmid={contact.get('pmid')})")
        else:
            log("    -> no email")
        enriched[key] = blob
        enriched[f"nm:{oa.norm_name(name)}"] = blob
        time.sleep(args.sleep)

    applied = 0
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(
                        person.get("name") or ""
                    )
                    blob = enriched.get(key) or enriched.get(
                        f"nm:{oa.norm_name(person.get('name') or '')}"
                    )
                    if not blob:
                        continue
                    if blob.get("correspondingPapers"):
                        person["correspondingPapers"] = blob["correspondingPapers"]
                    if blob.get("email"):
                        person["email"] = blob["email"]
                        person["emailMeta"] = blob["emailMeta"]
                    applied += 1

    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"done found={ok} applied={applied}")


if __name__ == "__main__":
    main()
