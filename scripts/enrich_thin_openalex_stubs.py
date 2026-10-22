#!/usr/bin/env python3
"""Enrich thin OpenAlex deep-dive stubs (works + optional Gemini products)."""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))


def _bootstrap_keys() -> None:
    import os

    env_path = ROOT / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            if not line.strip() or line.strip().startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception as exc:
        print(f"[warn] ai_secrets_store: {exc}", flush=True)


_bootstrap_keys()
import enrich_openalex_deepdive as oa  # noqa: E402
import extract_nextgen_products as ex  # noqa: E402
import ai_provider  # noqa: E402


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def is_thin(person: dict) -> bool:
    if not oa.is_openalex_stub(person):
        return False
    if not oa.oa_author_id(person.get("openalexId") or ""):
        return False
    papers = person.get("correspondingPapers") or []
    has_pmid = any(p.get("pmid") or p.get("href") for p in papers)
    has_abs = any(((p.get("abstract") or {}).get("en") or "").strip() for p in papers)
    products = person.get("products") or []
    stub_prod = not products or any(
        "programme" in (p.get("name") or "").lower()
        or "Academic" in ((p.get("technology") or {}).get("en") or "")
        for p in products
    )
    return person.get("hIndex") is None or not has_pmid or not has_abs or stub_prod or len(papers) < 2


def improve_cv(person: dict) -> None:
    papers = person.get("correspondingPapers") or []
    titles = [p.get("title") for p in papers[:3] if p.get("title")]
    bits = [
        person.get("role") or "Researcher",
        f"h-index {person['hIndex']}" if person.get("hIndex") is not None else "",
        f"{person['publications']} works" if person.get("publications") is not None else "",
    ]
    focus = (person.get("focus") or "").strip()
    if focus:
        bits.append(f"Focus: {focus[:160]}")
    if titles:
        bits.append("Key papers: " + "; ".join(t[:90] for t in titles if t))
    person["cvSummary"] = {"en": ". ".join(b for b in bits if b) + ".", "it": ". ".join(b for b in bits if b) + "."}


def upgrade_stub_product(person: dict) -> None:
    papers = person.get("correspondingPapers") or []
    titles = [p.get("title") or "" for p in papers if p.get("title")]
    pmids = [str(p["pmid"]) for p in papers if p.get("pmid")]
    focus = (person.get("focus") or "").strip()
    # Prefer a real paper title over the LOE target label (e.g. "PDE4 · TNF") which
    # was cloned onto every OpenAlex stub and made dossiers look identical.
    paper_head = (titles[0][:90] if titles else "").strip()
    focus_head = focus.split(":")[0].strip()[:80] if focus else ""
    head = paper_head or focus_head or "Therapeutic programme"
    stage = oa.infer_stage(titles)
    modality = oa.infer_modality(titles, head)
    moa_bits = []
    for p in papers[:2]:
        abs_en = ((p.get("abstract") or {}).get("en") or "").strip()
        if abs_en:
            moa_bits.append(abs_en[:220])
    moa = " ".join(moa_bits) if moa_bits else (focus[:200] or (titles[0][:160] if titles else ""))
    # Indication from papers/focus, not the desk target slug when we have titles
    indication = ""
    blob = f"{focus} {' '.join(titles[:3])}".lower()
    if re.search(r"psoriasis|psoriatic", blob):
        indication = "Psoriasis / PsA"
    elif re.search(r"atopic|dermatitis|eczema", blob):
        indication = "Atopic dermatitis"
    elif re.search(r"rheumatoid|\bra\b", blob):
        indication = "Rheumatoid arthritis"
    elif focus_head and "·" not in focus_head:
        indication = focus_head
    else:
        indication = "See linked papers"
    person["products"] = [
        {
            "name": head,
            "technology": modality,
            "indication": {"en": indication, "it": indication},
            "moa": {"en": moa, "it": moa},
            "targetProtein": {"en": focus_head or head[:60], "it": focus_head or head[:60]},
            "pathway": {"en": (titles[1][:120] if len(titles) > 1 else focus[:160]), "it": (titles[1][:120] if len(titles) > 1 else focus[:160])},
            "biologicalProcess": {"en": "Academic / translational research", "it": "Ricerca accademica / traslazionale"},
            "stage": stage,
            "sourcePmids": pmids[:5],
        }
    ]


def gemini_products_for(person: dict, cache: dict, force: bool) -> list[dict]:
    papers = person.get("correspondingPapers") or []
    usable = [p for p in papers if (p.get("title") or "").strip()]
    if not usable:
        return []
    try:
        patents = person.get("inventorPatents") or []
        return ex.extract_for_person(
            person.get("name") or "", usable, patents, force=force, cache=cache
        )
    except Exception as e:
        log(f"    gemini fail: {e}")
        return []


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lane", default="")
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--works", type=int, default=8)
    ap.add_argument("--names", nargs="*")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--no-gemini", action="store_true")
    ap.add_argument("--gemini-sleep", type=float, default=1.1)
    args = ap.parse_args()

    name_filter = {oa.norm_name(n) for n in (args.names or []) if n}
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = oa.load_founders_by_name()
    cache = ex.load_cache() if not args.no_gemini else {}

    if not args.no_gemini and "gemini" in ai_provider.configured_providers():
        try:
            ai_provider.set_active_provider("gemini")
        except ValueError:
            pass
        log(f"AI active={ai_provider.get_active_provider()}")
    else:
        args.no_gemini = True

    # Collect unique thin people
    seen: set[str] = set()
    unique: list[tuple[str, str, dict]] = []
    for lane in scout.get("lanes") or []:
        lid = lane.get("id") or ""
        if args.lane and lid != args.lane:
            continue
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    nm = person.get("name") or ""
                    if name_filter and oa.norm_name(nm) not in name_filter:
                        continue
                    if not args.force and not is_thin(person):
                        continue
                    if not oa.is_openalex_stub(person) and not name_filter:
                        continue
                    key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(nm)
                    if not key or key in seen:
                        continue
                    seen.add(key)
                    unique.append((lid, node.get("institute") or "", person))

    log(f"thin_candidates={len(unique)} limit={args.limit}")
    enriched: dict[str, dict] = {}
    oa_ok = gem_ok = scanned = 0

    for lid, inst, person in unique:
        if args.limit and scanned >= args.limit:
            break
        scanned += 1
        name = person.get("name") or ""
        key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(name)
        log(f"[{scanned}] {lid} · {inst} · {name}")
        blob = json.loads(json.dumps(person))
        if oa.enrich_person(blob, founders, args.works):
            oa_ok += 1
        improve_cv(blob)
        if not args.no_gemini:
            prods = gemini_products_for(blob, cache, force=args.force)
            time.sleep(args.gemini_sleep)
            if prods:
                blob["products"] = prods
                pmids = [str(p["pmid"]) for p in (blob.get("correspondingPapers") or []) if p.get("pmid")]
                for prod in blob["products"]:
                    if not prod.get("sourcePmids") and pmids:
                        prod["sourcePmids"] = pmids[:5]
                gem_ok += 1
                log(f"    gemini products={[p.get('name') for p in prods[:3]]}")
            else:
                upgrade_stub_product(blob)
                log("    gemini=0 → paper-based dossier")
        else:
            upgrade_stub_product(blob)
        enriched[key] = blob

    applied = 0
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = oa.oa_author_id(person.get("openalexId") or "") or oa.norm_name(person.get("name") or "")
                    src = enriched.get(key)
                    if not src:
                        continue
                    for field in (
                        "hIndex", "publications", "patents", "startups", "profileHref",
                        "cvSummary", "role", "correspondingPapers", "products", "inventorPatents",
                    ):
                        if field in src:
                            person[field] = src[field]
                    applied += 1

    if not args.no_gemini:
        ex.save_cache(cache)
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"done scanned={scanned} openalex_ok={oa_ok} gemini_ok={gem_ok} instances={applied}")


if __name__ == "__main__":
    main()
