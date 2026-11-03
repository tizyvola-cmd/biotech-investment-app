"""
Enrich platforms_desk.json papers with PubMed/Crossref metadata.

Fills abstract, first/corresponding authors, publication date, citations,
journal name and impact factor when missing or still on the auto-ingest stub.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from platform_paper_meta import (  # noqa: E402
    _is_stub_abstract,
    doi_from_href,
    fetch_paper_meta,
    merge_paper_meta,
)
import platforms_desk as pd  # noqa: E402


def paper_needs_enrich(paper: dict) -> bool:
    if not isinstance(paper, dict):
        return False
    href = str(paper.get("href") or "")
    if not doi_from_href(href) and not str(paper.get("doi") or "").strip():
        return False
    if _is_stub_abstract(str(paper.get("abstract") or "")):
        return True
    if _is_stub_abstract(str((paper.get("note") or {}).get("en") or "")):
        return True
    if not paper.get("firstAuthor") or not paper.get("correspondingAuthor"):
        return True
    if paper.get("citations") is None:
        return True
    venue = str(paper.get("venue") or "")
    if not venue or venue.startswith("10."):
        return True
    if not paper.get("publishedDate"):
        return True
    return False


def enrich_inventor_papers(desk: dict, by_href: dict[str, dict]) -> int:
    touched = 0
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            papers = list(inv.get("papers") or [])
            changed = False
            for i, paper in enumerate(papers):
                if not isinstance(paper, dict):
                    continue
                href = str(paper.get("href") or "").rstrip("/").lower()
                meta = by_href.get(href)
                if not meta:
                    continue
                merged = merge_paper_meta(paper, meta)
                if merged != paper:
                    papers[i] = merged
                    changed = True
                    touched += 1
            if changed:
                inv["papers"] = papers
    return touched


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="Max papers to fetch (0 = all needing enrich)")
    ap.add_argument("--sleep", type=float, default=0.25)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    desk = pd.load_desk()
    papers = [p for p in (desk.get("papers") or []) if isinstance(p, dict)]
    todo = [p for p in papers if paper_needs_enrich(p)]
    if args.limit and args.limit > 0:
        todo = todo[: args.limit]
    print(f"papers={len(papers)} need_enrich={len(todo)}", flush=True)

    by_href: dict[str, dict] = {}
    enriched = 0
    for i, paper in enumerate(todo, 1):
        href = str(paper.get("href") or paper.get("doi") or "")
        print(f"[{i}/{len(todo)}] {href}", flush=True)
        try:
            meta = fetch_paper_meta(href)
        except Exception as exc:  # noqa: BLE001
            print(f"  ERR {type(exc).__name__}: {exc}", flush=True)
            continue
        if not meta.get("abstract") and meta.get("citations") is None:
            print("  skip: no meta", flush=True)
            continue
        merged = merge_paper_meta(paper, meta)
        href_key = str(merged.get("href") or "").rstrip("/").lower()
        by_href[href_key] = merged
        # write back into desk.papers list object
        paper.clear()
        paper.update(merged)
        enriched += 1
        safe = (
            f"  ok authors={merged.get('firstAuthor')} / {merged.get('correspondingAuthor')} "
            f"cites={merged.get('citations')} if={merged.get('impactFactor')} "
            f"abs={len(str(merged.get('abstract') or ''))}"
        )
        print(safe.encode("ascii", "replace").decode("ascii"), flush=True)
        time.sleep(max(0.0, args.sleep))

    inv_touched = enrich_inventor_papers(desk, by_href)
    # Also refresh newHits paper stubs when possible.
    hit_n = 0
    for hit in desk.get("newHits") or []:
        if not isinstance(hit, dict) or hit.get("kind") != "paper":
            continue
        href = str(hit.get("paperHref") or "").rstrip("/").lower()
        meta = by_href.get(href)
        if not meta:
            continue
        hit["abstract"] = meta.get("abstract") or hit.get("abstract")
        hit["authors"] = meta.get("authors") or hit.get("authors")
        hit["firstAuthor"] = meta.get("firstAuthor") or hit.get("firstAuthor")
        hit["correspondingAuthor"] = meta.get("correspondingAuthor") or hit.get("correspondingAuthor")
        hit["venue"] = meta.get("venue") or hit.get("venue")
        hit["year"] = meta.get("year") or hit.get("year")
        hit["publishedDate"] = meta.get("publishedDate") or hit.get("publishedDate")
        hit["citations"] = meta.get("citations", hit.get("citations"))
        hit["impactFactor"] = meta.get("impactFactor", hit.get("impactFactor"))
        hit_n += 1

    print(f"enriched={enriched} inventor_papers={inv_touched} newHits={hit_n}", flush=True)
    if not args.dry_run and (enriched or inv_touched or hit_n):
        pd.save_desk(desk)
        print(f"wrote {pd.DATA_PATH}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
