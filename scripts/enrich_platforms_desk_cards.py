"""Enrich Platforms desk product cards with filing / owners / indication / claims.

Merges OPS hit biblio (``scripts/_platform_ops_hits.json`` and optional extras)
into ``data/platforms_desk.json`` patents. When EPO OPS credentials are set,
also tries to pull independent claim text.

Usage:
  py -u scripts/enrich_platforms_desk_cards.py
  py -u scripts/enrich_platforms_desk_cards.py --hits scripts/_platform_ops_hits.json
  py -u scripts/enrich_platforms_desk_cards.py --fetch-claims
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import platforms_desk as pd  # noqa: E402

DEFAULT_HITS = ROOT / "scripts" / "_platform_ops_hits.json"


def _load_dotenv() -> None:
    env_path = ROOT / ".env"
    if not env_path.is_file():
        return
    for line in env_path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and val and key not in os.environ:
            os.environ[key] = val


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _load_hits(paths: list[Path]) -> dict[str, dict[str, Any]]:
    by_num: dict[str, dict[str, Any]] = {}
    for path in paths:
        if not path.is_file():
            print(f"skip missing hits {path}", flush=True)
            continue
        raw = json.loads(path.read_text(encoding="utf-8-sig"))
        rows = raw.get("hits") if isinstance(raw, dict) else raw
        if not isinstance(rows, list):
            continue
        for hit in rows:
            if not isinstance(hit, dict):
                continue
            num = pd.normalize_patent_number(str(hit.get("number") or ""))
            if not num:
                continue
            prev = by_num.get(num)
            # Prefer rows that already carry abstract + applicants.
            score = int(bool(hit.get("abstract"))) * 2 + int(bool(hit.get("applicants")))
            prev_score = (
                int(bool(prev.get("abstract"))) * 2 + int(bool(prev.get("applicants")))
                if prev
                else -1
            )
            if score >= prev_score:
                by_num[num] = hit
    return by_num


def _epodoc_candidates(number: str) -> list[str]:
    n = re.sub(r"\s+", "", (number or "").upper())
    out: list[str] = []
    m = re.match(r"^([A-Z]{2})(\d{6,})([A-Z]\d?)?$", n)
    if not m:
        return [n] if n else []
    cc, doc, kind = m.group(1), m.group(2), m.group(3) or ""
    if kind:
        out.append(f"{cc}.{doc}.{kind}")
        out.append(f"{cc}{doc}{kind}")
    out.append(f"{cc}.{doc}")
    out.append(f"{cc}{doc}")
    # unique preserve order
    seen: set[str] = set()
    uniq: list[str] = []
    for row in out:
        if row not in seen:
            seen.add(row)
            uniq.append(row)
    return uniq


def fetch_claims_text(number: str) -> str | None:
    """Best-effort OPS claims pull. Returns independent-claim summary or None."""
    key = (
        os.environ.get("EPO_OPS_KEY")
        or os.environ.get("EPO_OPS_CONSUMER_KEY")
        or os.environ.get("OPS_KEY")
        or ""
    )
    secret = (
        os.environ.get("EPO_OPS_SECRET")
        or os.environ.get("EPO_OPS_CONSUMER_SECRET")
        or os.environ.get("OPS_SECRET")
        or ""
    )
    if not key or not secret:
        return None
    try:
        import enrich_patents_ops as ops
    except ImportError:
        return None
    client = ops.OpsClient(key, secret)
    for cand in _epodoc_candidates(number):
        url = (
            "https://ops.epo.org/3.2/rest-services/published-data/publication/epodoc/"
            + urllib.parse.quote(cand, safe="")
            + "/claims"
        )
        raw = client._get(url)
        if not raw:
            continue
        try:
            root = ET.fromstring(raw)
        except ET.ParseError:
            continue
        texts: list[str] = []
        for el in root.iter():
            if _local(el.tag) != "claim-text":
                continue
            txt = " ".join((el.text or "").split()).strip()
            if txt:
                texts.append(txt)
        if not texts:
            continue
        # Keep claim 1 (+ short continuation if claim 1 is tiny).
        claim1 = texts[0]
        if len(claim1) < 80 and len(texts) > 1:
            claim1 = f"{claim1} {texts[1]}".strip()
        return claim1[:1200]
    return None


def enrich_patent(patent: dict[str, Any], hit: dict[str, Any] | None, *, fetch_claims: bool) -> bool:
    changed = False
    merged_hit = dict(hit or {})
    # Prefer existing abstract on the patent card when hit abstract is empty.
    if not merged_hit.get("abstract"):
        tech = patent.get("technology") or {}
        vp = patent.get("valueProposition") or {}
        abstract = (
            (vp.get("en") if isinstance(vp, dict) else "")
            or (tech.get("en") if isinstance(tech, dict) else "")
            or ""
        )
        if abstract and not str(abstract).startswith("Auto-"):
            merged_hit["abstract"] = abstract
    if not merged_hit.get("title"):
        merged_hit["title"] = patent.get("title") or patent.get("number")
    if not merged_hit.get("number"):
        merged_hit["number"] = patent.get("number")

    if fetch_claims and not (isinstance(patent.get("claims"), dict) and "OPS claim" in str((patent.get("claims") or {}).get("en") or "")):
        claim_txt = fetch_claims_text(str(patent.get("number") or merged_hit.get("number") or ""))
        if claim_txt:
            merged_hit["claims"] = {
                "en": f"1. {claim_txt}",
                "it": f"1. {claim_txt}",
            }

    fields = pd.patent_card_fields_from_hit(merged_hit)
    for key in ("filingYear", "ipLifeTo", "filingDate", "owners", "indication", "claims"):
        if key not in fields:
            continue
        new_val = fields[key]
        old_val = patent.get(key)
        # Always refresh placeholder indications / abstract-proxy claims when we have better data.
        if key == "indication" and isinstance(old_val, dict):
            old_en = str(old_val.get("en") or "")
            if old_en.startswith("Auto-screened") or old_val != new_val:
                patent[key] = new_val
                changed = True
            continue
        if key == "claims" and isinstance(old_val, dict):
            old_en = str(old_val.get("en") or "")
            new_en = str((new_val or {}).get("en") or "") if isinstance(new_val, dict) else ""
            if (not old_en) or old_en.startswith("Subject matter (from abstract") or (
                new_en.startswith("1.") and not old_en.startswith("1.")
            ):
                patent[key] = new_val
                changed = True
            continue
        if old_val != new_val and new_val not in (None, [], ""):
            patent[key] = new_val
            changed = True

    # Prefer hit abstract on empty / truncated technology / valueProposition / claims.
    abstract = str(merged_hit.get("abstract") or "").strip()
    title = str(merged_hit.get("title") or patent.get("title") or "").strip()
    if abstract:
        from platforms_desk import finish_prose, prose_clip  # local import

        def _needs_refresh(raw: str) -> bool:
            text = str(raw or "").strip()
            if not text or text == title:
                return True
            if text.endswith("…") or text.endswith("..."):
                return True
            if "..." in text[-8:] or "…" in text[-4:]:
                return True
            # Mid-word / unfinished clause (no sentence stop).
            if len(text) >= 80 and not re.search(r"[.!?]" + r'["\')\]]*$', text):
                return True
            return False

        tech = patent.get("technology") if isinstance(patent.get("technology"), dict) else {}
        if _needs_refresh(str(tech.get("en") or "")):
            clipped = prose_clip(abstract, max_chars=1800, max_sentences=3)
            patent["technology"] = {"en": clipped, "it": clipped}
            changed = True
        vp = patent.get("valueProposition") if isinstance(patent.get("valueProposition"), dict) else {}
        if _needs_refresh(str(vp.get("en") or "")):
            clipped = prose_clip(abstract, max_chars=2500, max_sentences=5)
            patent["valueProposition"] = {"en": clipped, "it": clipped}
            changed = True
        claims = patent.get("claims") if isinstance(patent.get("claims"), dict) else {}
        claims_en = str(claims.get("en") or "")
        if _needs_refresh(claims_en) or claims_en.startswith("Subject matter (from abstract"):
            from platforms_desk import claims_from_abstract  # local import

            patent["claims"] = claims_from_abstract(title=title, abstract=abstract)
            changed = True
        # Always strip leftover ellipsis tails even when we keep existing text.
        for key in ("technology", "valueProposition", "indication", "claims", "note"):
            block = patent.get(key)
            if not isinstance(block, dict):
                continue
            cleaned = {
                "en": finish_prose(str(block.get("en") or "")),
                "it": finish_prose(str(block.get("it") or "")),
            }
            if cleaned != {"en": str(block.get("en") or ""), "it": str(block.get("it") or "")}:
                patent[key] = cleaned
                changed = True
    if title and title != patent.get("title"):
        # Keep desk title unless empty.
        pass
    return changed


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--hits", action="append", default=[], help="OPS hits JSON (repeatable)")
    ap.add_argument("--fetch-claims", action="store_true", help="Try OPS claims endpoint")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    _load_dotenv()

    hit_paths = [Path(p) for p in args.hits] if args.hits else [DEFAULT_HITS]
    by_num = _load_hits(hit_paths)
    print(f"hits indexed: {len(by_num)}", flush=True)

    desk = pd.load_desk()
    patents = list(desk.get("patents") or [])
    updated = 0
    for patent in patents:
        if not isinstance(patent, dict):
            continue
        num = pd.normalize_patent_number(str(patent.get("number") or ""))
        hit = by_num.get(num)
        if enrich_patent(patent, hit, fetch_claims=bool(args.fetch_claims)):
            updated += 1
            owners = ", ".join(patent.get("owners") or []) or "—"
            print(
                f"  {num} filing={patent.get('filingYear')} ip~{patent.get('ipLifeTo')} owners={owners}",
                flush=True,
            )

    desk["patents"] = patents
    if args.dry_run:
        print(f"dry-run: would update {updated}/{len(patents)} patents", flush=True)
        return 0
    pd.save_desk(desk)
    print(f"updated {updated}/{len(patents)} patents → {pd.DATA_PATH}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
