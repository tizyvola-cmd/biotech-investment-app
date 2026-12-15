#!/usr/bin/env python3
"""
Multi-source deep-dive enrich:
  1) OpenAlex  — h-index, works_count, works
  2) PubMed    — PMIDs + full abstracts (author match)
  3) Google Scholar (SerpAPI/HTML) + Semantic Scholar fallback — titles/citations
  4) Gemini    — unique dossier JSON (CV + products with stage/MoA + sourcePmids)

Usage:
  py -u scripts/enrich_dossier_oa_gemini.py --names "Antonio Vita"
  py -u scripts/enrich_dossier_oa_gemini.py --lane ra --limit 20
  py -u scripts/enrich_dossier_oa_gemini.py --lane ra --limit 20 --retries 4
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
CACHE = ROOT / "data" / "dossier_oa_gemini_cache.json"

sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))


def _bootstrap() -> None:
    import os

    env = ROOT / ".env"
    if env.is_file():
        for line in env.read_text(encoding="utf-8", errors="ignore").splitlines():
            if not line.strip() or line.strip().startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception as e:
        print(f"[warn] secrets: {e}", flush=True)


_bootstrap()
import enrich_openalex_deepdive as oa  # noqa: E402
import enrich_sources_pubmed_scholar as src  # noqa: E402
import ai_provider  # noqa: E402

SYSTEM = """You are a biotech investment research desk analyst.
You receive a researcher profile merged from OpenAlex + PubMed + Google Scholar / Semantic Scholar,
plus recent papers (with PMIDs and abstracts when available).
Build a UNIQUE researcher dossier — never copy a desk target label like "PDE4 · TNF programme"
or "TAAR1 programme" onto the person.

Rules:
- Only claim products/assets supported by the papers (named drugs, modalities, platforms, assays).
- Every product MUST include sourcePmids drawn from the provided PMID list when PMIDs exist.
- If papers are reviews of class drugs (e.g. upadacitinib, ulotaront, tralokinumab), list those as products
  with stage/modality inferred from the paper, and note they are discussed/reviewed — not that
  the author invented them.
- CV must mention h-index (if known), works/pubs count, and 1–2 concrete research themes from the paper titles.
- Prefer concrete drug/asset names over vague "X programme" labels.
- Return ONLY valid JSON (no markdown):
{
  "cvSummary": {"en": "...", "it": "..."},
  "role": "short role string",
  "products": [
    {
      "name": "string",
      "technology": {"en": "...", "it": "..."},
      "indication": {"en": "...", "it": "..."},
      "moa": {"en": "...", "it": "..."},
      "targetProtein": {"en": "...", "it": "..."},
      "pathway": {"en": "...", "it": "..."},
      "biologicalProcess": {"en": "...", "it": "..."},
      "stage": {"id": "discovery|preclinical|translational|clinical|licensed", "label": {"en": "...", "it": "..."}},
      "sourcePmids": ["12345678"]
    }
  ]
}
If nothing product-like appears, still return cvSummary + products: []
(papers alone will still show in the UI via correspondingPapers).
"""

def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def load_cache() -> dict:
    if CACHE.is_file():
        try:
            return json.loads(CACHE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(c: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding="utf-8")


def lang_pair(s: str) -> dict:
    s = (s or "").strip()
    return {"en": s, "it": s}


def normalize_products(raw_products: list, pmids: list[str]) -> list[dict]:
    out: list[dict] = []
    pmid_set = {str(x) for x in pmids}
    for p in raw_products:
        if not isinstance(p, dict) or not (p.get("name") or "").strip():
            continue
        # reject desk-clone names
        name = str(p["name"]).strip()
        if re.search(r"programme$|program$", name, re.I) and "·" in name:
            # allow only if not the classic target clone pattern "X · Y programme"
            if re.match(r"^[\w\s/+.-]+·[\w\s/+.-]+ programme$", name, re.I):
                continue
        for field in (
            "technology",
            "indication",
            "moa",
            "targetProtein",
            "pathway",
            "biologicalProcess",
        ):
            val = p.get(field)
            if isinstance(val, str):
                p[field] = lang_pair(val)
            elif not isinstance(val, dict):
                p[field] = lang_pair("")
            else:
                p[field] = {
                    "en": str(val.get("en") or val.get("it") or ""),
                    "it": str(val.get("it") or val.get("en") or ""),
                }
        stage = p.get("stage")
        if not isinstance(stage, dict):
            stage = {"id": "translational", "label": lang_pair("Translational / academic")}
        elif not isinstance(stage.get("label"), dict):
            stage["label"] = lang_pair(str(stage.get("label") or stage.get("id") or "academic"))
        p["stage"] = stage
        src = [str(x) for x in (p.get("sourcePmids") or []) if str(x) in pmid_set]
        if not src and pmids:
            src = pmids[:3]
        p["sourcePmids"] = src
        out.append(p)
    return out


def build_prompt(person: dict, context: str, source_note: str = "") -> str:
    papers = person.get("correspondingPapers") or []
    lines = [
        f"Researcher: {person.get('name')}",
        f"Desk context (indication/target — do NOT copy verbatim as product name): {context}",
        f"H-index: {person.get('hIndex')}",
        f"Publications / works_count: {person.get('publications')}",
        f"Cited-by (if known): {person.get('citedBy')}",
        f"Focus hint: {person.get('focus') or '—'}",
        f"Sources used: {source_note or 'openalex+pubmed+scholar'}",
        f"Scholar profile: {person.get('profileHref') or '—'}",
        "",
        "Papers (merged OpenAlex / PubMed / Scholar):",
    ]
    for i, p in enumerate(papers[:12], 1):
        abs_en = ((p.get("abstract") or {}).get("en") or "")[:1600]
        srcs = p.get("sources") or ([p.get("source")] if p.get("source") else [])
        lines.append(
            f"{i}. PMID {p.get('pmid') or 'n/a'} ({p.get('year') or '?'}) "
            f"{p.get('journal') or ''} [{','.join(str(s) for s in srcs if s)}]"
        )
        lines.append(f"   Title: {p.get('title')}")
        if p.get("citedBy") is not None:
            lines.append(f"   Citations: {p.get('citedBy')}")
        lines.append(f"   Abstract: {abs_en or '(no abstract)'}")
        lines.append("")
    lines.append("Return the dossier JSON now.")
    return "\n".join(lines)

def call_gemini_dossier(prompt: str, retries: int) -> dict | None:
    if "gemini" in ai_provider.configured_providers():
        try:
            ai_provider.set_active_provider("gemini")
        except ValueError:
            pass
    last_err = None
    for attempt in range(max(1, retries)):
        raw = ai_provider.call_ai(prompt, system=SYSTEM, max_tokens=4096, task="summary")
        if raw:
            text = raw.strip()
            if text.startswith("```"):
                text = re.sub(r"^```(?:json)?\s*", "", text)
                text = re.sub(r"\s*```$", "", text)
            try:
                data = json.loads(text)
                if isinstance(data, dict):
                    return data
            except json.JSONDecodeError:
                m = re.search(r"\{[\s\S]*\}", text)
                if m:
                    try:
                        data = json.loads(m.group(0))
                        if isinstance(data, dict):
                            return data
                    except json.JSONDecodeError as e:
                        last_err = e
        else:
            last_err = ai_provider._LAST_ERRORS
        wait = min(45, 4 * (2**attempt))
        log(f"    AI retry {attempt + 1}/{retries} wait {wait}s ({last_err})")
        time.sleep(wait)
    return None


def paper_fallback_product(person: dict) -> list[dict]:
    papers = person.get("correspondingPapers") or []
    if not papers:
        return []
    titles = [p.get("title") or "" for p in papers if p.get("title")]
    pmids = [str(p["pmid"]) for p in papers if p.get("pmid")]
    abs0 = ((papers[0].get("abstract") or {}).get("en") or "")[:280]
    name = titles[0][:100] if titles else "Research programme"
    stage = oa.infer_stage(titles)
    tech = oa.infer_modality(titles, name)
    return [
        {
            "name": name,
            "technology": tech,
            "indication": lang_pair("From author papers"),
            "moa": lang_pair(abs0 or (titles[1][:160] if len(titles) > 1 else "")),
            "targetProtein": lang_pair(""),
            "pathway": lang_pair(titles[1][:120] if len(titles) > 1 else ""),
            "biologicalProcess": lang_pair("Academic / translational research"),
            "stage": stage,
            "sourcePmids": pmids[:5],
        }
    ]


def strip_clone_products(person: dict) -> None:
    products = person.get("products") or []
    cleaned = [p for p in products if isinstance(p, dict) and not src.is_clone_programme_product(p.get("name") or "")]
    person["products"] = cleaned


def enrich_one(person: dict, founders: dict, works_n: int, context: str, retries: int, cache: dict, force: bool) -> bool:
    name = (person.get("name") or "").strip()
    if not name:
        return False
    aid = oa.oa_author_id(person.get("openalexId") or "")
    cache_key = f"{aid or oa.norm_name(name)}|ms|{works_n}"
    if not force and cache_key in cache and cache[cache_key].get("products") is not None:
        cached = cache[cache_key]
        for k, v in cached.items():
            person[k] = v
        return True

    source_bits: list[str] = []
    oa_papers: list[dict] = []

    # 1) OpenAlex
    if aid:
        if oa.enrich_person(person, founders, works_n):
            source_bits.append("openalex")
        oa_papers = list(person.get("correspondingPapers") or [])
        for p in oa_papers:
            p.setdefault("source", "openalex")
        log(f"    OpenAlex papers={len(oa_papers)} h={person.get('hIndex')} pubs={person.get('publications')}")
    else:
        log("    OpenAlex: no author id — skip")

    # Drop desk-clone products before multi-source merge / Gemini
    strip_clone_products(person)

    ctx = context or (person.get("focus") or "")

    # 2) PubMed
    pm_papers = src.fetch_pubmed_papers(name, context=ctx, retmax=40)
    if pm_papers:
        source_bits.append("pubmed")
    log(f"    PubMed papers={len(pm_papers)}")

    # 3) Google Scholar (+ S2 fallback)
    scholar = src.fetch_google_scholar(name)
    sch_papers = list(scholar.get("papers") or [])
    if sch_papers:
        source_bits.append(str(scholar.get("via") or "google_scholar"))
    if scholar.get("profileHref") and not person.get("profileHref"):
        person["profileHref"] = scholar["profileHref"]
    # Anti-homonym: never let Scholar/S2 overwrite OpenAlex metrics when we
    # already resolved a trusted openalexId.
    if not aid:
        if scholar.get("hIndex") is not None and person.get("hIndex") is None:
            person["hIndex"] = int(scholar["hIndex"])
        if scholar.get("publications") is not None and person.get("publications") is None:
            person["publications"] = int(scholar["publications"])
        if scholar.get("citedBy") is not None and person.get("citedBy") is None:
            person["citedBy"] = scholar["citedBy"]
    elif scholar.get("citedBy") is not None and person.get("citedBy") is None:
        person["citedBy"] = scholar["citedBy"]
    if scholar.get("scholarNote"):
        log(f"    Scholar note: {scholar['scholarNote']}")
    log(f"    Scholar papers={len(sch_papers)} via={scholar.get('via')}")

    # Merge papers
    merged = src.merge_papers(pm_papers, oa_papers, sch_papers, cap=14)
    person["correspondingPapers"] = merged
    pmids = [str(p["pmid"]) for p in merged if p.get("pmid")]
    person["enrichSources"] = source_bits
    if not merged:
        log("    no papers from OA/PubMed/Scholar")
        return False

    # Contact email from PubMed affiliations (first/last/corresponding) + Europe PMC fallback
    contact = src.pick_contact_email(merged, full_name=name)
    if contact:
        person["email"] = contact["email"]
        person["emailSource"] = contact.get("source") or "pubmed"
        person["emailMeta"] = {
            "pmid": contact.get("pmid"),
            "year": contact.get("year"),
            "authorRole": contact.get("authorRole"),
            "source": contact.get("source"),
            "title": (contact.get("title") or "")[:160],
        }
        log(f"    email={contact['email']} via {contact.get('source')} pmid={contact.get('pmid')}")
    else:
        log("    email=not found on first/last/corresponding affiliations")

    # 4) Gemini
    prompt = build_prompt(person, ctx, source_note="+".join(source_bits) or "merged")
    dossier = call_gemini_dossier(prompt, retries=retries)
    if dossier:
        cv = dossier.get("cvSummary")
        if isinstance(cv, dict) and (cv.get("en") or cv.get("it")):
            person["cvSummary"] = {
                "en": str(cv.get("en") or cv.get("it") or ""),
                "it": str(cv.get("it") or cv.get("en") or ""),
            }
        if dossier.get("role"):
            person["role"] = str(dossier["role"])[:120]
        products = normalize_products(list(dossier.get("products") or []), pmids)
        products = [p for p in products if not src.is_clone_programme_product(p.get("name") or "")]
        if products:
            person["products"] = products
        else:
            person["products"] = paper_fallback_product(person)
        log(f"    OA+PubMed+Scholar+Gemini products={len(person.get('products') or [])}")
    else:
        person["products"] = paper_fallback_product(person)
        titles = [p.get("title") for p in merged[:3] if p.get("title")]
        cv = (
            f"Researcher · h-index {person.get('hIndex')}"
            f" · {person.get('publications')} works"
            f" · sources: {', '.join(source_bits) or 'literature'}. "
            f"Key papers: {'; '.join(t[:80] for t in titles if t)}."
        )
        person["cvSummary"] = lang_pair(cv)
        log("    Gemini failed → paper-based products")

    # Ensure every product has stage + sourcePmids when possible
    stage = oa.infer_stage([p.get("title") or "" for p in merged])
    for prod in person.get("products") or []:
        if not prod.get("stage"):
            prod["stage"] = stage
        if pmids and not prod.get("sourcePmids"):
            prod["sourcePmids"] = pmids[:5]

    cache[cache_key] = {
        "hIndex": person.get("hIndex"),
        "publications": person.get("publications"),
        "citedBy": person.get("citedBy"),
        "cvSummary": person.get("cvSummary"),
        "role": person.get("role"),
        "correspondingPapers": person.get("correspondingPapers"),
        "products": person.get("products"),
        "inventorPatents": person.get("inventorPatents"),
        "patents": person.get("patents"),
        "startups": person.get("startups"),
        "profileHref": person.get("profileHref"),
        "enrichSources": person.get("enrichSources"),
        "email": person.get("email"),
        "emailSource": person.get("emailSource"),
        "emailMeta": person.get("emailMeta"),
    }
    return True

def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lane", default="")
    ap.add_argument("--limit", type=int, default=25)
    ap.add_argument("--works", type=int, default=8)
    ap.add_argument("--names", nargs="*")
    ap.add_argument(
        "--names-file",
        default="",
        help="Text file with one researcher name per line (for batch waves)",
    )
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--retries", type=int, default=3)
    ap.add_argument("--sleep", type=float, default=1.2)
    ap.add_argument("--context", default="", help="Desk indication/target context for Gemini")
    args = ap.parse_args()

    log(f"providers={ai_provider.configured_providers()} active={ai_provider.get_active_provider()}")
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    founders = oa.load_founders_by_name()
    cache = load_cache()
    names_from_file: list[str] = []
    if args.names_file:
        p = Path(args.names_file)
        if not p.is_file():
            raise SystemExit(f"names-file not found: {p}")
        names_from_file = [
            ln.strip()
            for ln in p.read_text(encoding="utf-8").splitlines()
            if ln.strip() and not ln.strip().startswith("#")
        ]
    name_filter = {oa.norm_name(n) for n in (*(args.names or []), *names_from_file) if n}
    if name_filter and args.limit == 25:
        # Named batch runs should not be capped by the default demo limit.
        args.limit = max(len(name_filter) + 5, 25)

    def person_key(person: dict) -> str:
        aid = oa.oa_author_id(person.get("openalexId") or "")
        if aid:
            return f"oa:{aid}"
        return f"nm:{oa.norm_name(person.get('name') or '')}"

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
                    has_oa = bool(oa.oa_author_id(person.get("openalexId") or ""))
                    # Named runs can proceed without OA id (PubMed/Scholar by name).
                    if not name_filter and not has_oa:
                        continue
                    if not name_filter and not oa.is_openalex_stub(person):
                        continue
                    key = person_key(person)
                    if key in seen:
                        continue
                    # skip already rich unless force / explicit names
                    papers = person.get("correspondingPapers") or []
                    rich = (
                        person.get("hIndex") is not None
                        and any(p.get("pmid") for p in papers)
                        and any(
                            p.get("name")
                            and not src.is_clone_programme_product(p.get("name") or "")
                            for p in (person.get("products") or [])
                        )
                    )
                    if rich and not args.force and not name_filter:
                        continue
                    seen.add(key)
                    unique.append((lid, node.get("institute") or "", person))

    log(f"candidates={len(unique)} limit={args.limit}")
    enriched: dict[str, dict] = {}
    ok = 0
    for i, (lid, inst, person) in enumerate(unique, 1):
        if args.limit and i > args.limit:
            break
        name = person.get("name") or ""
        key = person_key(person)
        ctx = args.context or f"{lid} · {person.get('focus') or ''}"
        log(f"[{i}] {lid} · {inst} · {name}")
        blob = json.loads(json.dumps(person))
        if enrich_one(blob, founders, args.works, ctx, args.retries, cache, args.force):
            enriched[key] = blob
            # also index by name for duplicate stubs without shared OA id
            enriched[f"nm:{oa.norm_name(name)}"] = blob
            ok += 1
        time.sleep(args.sleep)

    applied = 0
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    key = person_key(person)
                    blob = enriched.get(key) or enriched.get(f"nm:{oa.norm_name(person.get('name') or '')}")
                    if not blob:
                        continue
                    for field in (
                        "hIndex",
                        "publications",
                        "citedBy",
                        "patents",
                        "startups",
                        "profileHref",
                        "cvSummary",
                        "role",
                        "correspondingPapers",
                        "products",
                        "inventorPatents",
                        "enrichSources",
                        "email",
                        "emailSource",
                        "emailMeta",
                    ):
                        if field in blob:
                            person[field] = blob[field]
                    applied += 1

    save_cache(cache)
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log(f"done enriched={ok} instances={applied}")


if __name__ == "__main__":
    main()
