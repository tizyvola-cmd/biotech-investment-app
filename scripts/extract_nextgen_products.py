#!/usr/bin/env python3
"""
Extract development products from Next Gen Scout correspondingPapers via AI.

Prefers Gemini (free Flash). Falls back through ai_provider order.

Usage:
  py scripts/extract_nextgen_products.py
  py scripts/extract_nextgen_products.py --limit 20
  py scripts/extract_nextgen_products.py --names "Luigi Naldini" "Chiara Bonini"
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
CACHE = ROOT / "data" / "nextgen_product_extract_cache.json"

sys.path.insert(0, str(ROOT))

# Load .env + secrets before ai_provider
def _bootstrap_keys() -> None:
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
import ai_provider  # noqa: E402

SYSTEM_PUBLIC = """You are a biotech VC analyst. START FROM EACH PUBLIC PATENT.
Identify the products claimed in that patent. Do not invent a product that
appears only in a paper. For each product state:
- innovation characteristic (valueProposition): 1–3 sentences from the patent
  abstract or claims. NEVER concatenate modality · MoA · indication tags.
- indication: the disease named in that patent
- composition of matter when the patent discloses it
Papers are attached afterwards, and only when the paper is about THAT product
(same asset and the same indication). If no paper matches, set sourcePmids to []
and papersStatus to "none". Do not attach a paper just because it shares a
disease area or the same author.
Set evidenceOrigin to "public_patent" and sourcePatents to the patent number.
Skip epidemiology / methods / corrections with no asset.

For each product extract:
- composition: what the invention *is* (chemical formula, protein/NA sequence, vector
  when disclosed; otherwise a one-sentence composition-of-matter description)
- indication (disease named in the patent; paper must be the same indication)
- development stage: discovery | preclinical | clinical
- valueProposition: advancement of the field / invention — 1–3 sentences from the
  patent abstract or claims. NEVER concatenate modality · MoA · indication tags.
- cliffPosition + cliffAssets: which MARKETED products used in that indication will
  lose exclusivity, LOE year when known, pharma company, and revenue at risk if known
Return ONLY valid JSON (no markdown) with this schema:
{
  "products": [
    {
      "name": "string — asset / INN / chemical name",
      "technology": {"en": "modality sentence", "it": "..."},
      "indication": {"en": "...", "it": "..."},
      "moa": {"en": "...", "it": "..."},
      "targetProtein": {"en": "...", "it": "..."},
      "pathway": {"en": "...", "it": "..."},
      "biologicalProcess": {"en": "...", "it": "..."},
      "composition": {
        "kind": "small_molecule|biologic|cell_gene|oligonucleotide|other",
        "chemicalName": {"en": "...", "it": "..."},
        "chemicalFormula": "optional empirical formula",
        "sequence": "optional protein or nucleic-acid sequence",
        "vector": {"en": "optional AAV / plasmid / cell backbone", "it": "..."},
        "description": {"en": "composition of matter from the patent", "it": "..."}
      },
      "valueProposition": {"en": "invention / field advancement from patent", "it": "..."},
      "cliffPosition": {"en": "narrative: brands, LOE years, pharma, revenue", "it": "..."},
      "cliffAssets": [
        {"brand": "Xeloda", "company": "Roche", "indication": "CRC", "loeYear": 2013, "revenueUsdM": null, "note": "already generic"}
      ],
      "approachKind": "innovative|improving|soc_combination|soc_repositioning",
      "stage": {"id": "discovery|preclinical|clinical", "label": {"en": "Discovery|Preclinical|Clinical", "it": "Discovery|Preclinico|Clinico"}},
      "sourcePmids": ["123"],
      "sourcePatents": ["US20240043467"],
      "evidenceOrigin": "public_patent",
      "papersStatus": "found"
    }
  ]
}
If nothing product-like is present, return {"products": []}.
papersStatus is "none" when sourcePmids and sourcePaperTitles are empty.
"""

SYSTEM_UNPUBLISHED = """You are a biotech VC analyst. No public patent text is available
(the filing is not published yet, or only a search stub exists).
Do NOT invent a product from a patent you cannot read.
Identify PROJECTS only from the papers provided. Those papers are already
limited to the last 12 months — ignore anything older.
Each project needs the innovation characteristic and the indication stated
in the paper. Set evidenceOrigin to "unpublished_project", sourcePatents to [],
and papersStatus to "found". sourcePmids must be papers from the list.
Skip epidemiology / methods / corrections with no asset.
Return ONLY valid JSON (no markdown) with this schema:
{
  "products": [
    {
      "name": "string — project / asset name from the paper",
      "technology": {"en": "modality sentence", "it": "..."},
      "indication": {"en": "...", "it": "..."},
      "moa": {"en": "...", "it": "..."},
      "targetProtein": {"en": "...", "it": "..."},
      "pathway": {"en": "...", "it": "..."},
      "biologicalProcess": {"en": "...", "it": "..."},
      "valueProposition": {"en": "innovation characteristic from the paper", "it": "..."},
      "approachKind": "innovative|improving|soc_combination|soc_repositioning",
      "stage": {"id": "discovery|preclinical|clinical", "label": {"en": "Discovery|Preclinical|Clinical", "it": "Discovery|Preclinico|Clinico"}},
      "sourcePmids": ["123"],
      "sourcePatents": [],
      "evidenceOrigin": "unpublished_project",
      "papersStatus": "found"
    }
  ]
}
If nothing project-like is present, return {"products": []}.
"""


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def load_cache() -> dict:
    if CACHE.is_file():
        try:
            return json.loads(CACHE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(cache: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


STUB_RE = re.compile(
    r"inventor portfolio|espacenet search|google patents|filings reported",
    re.I,
)


def is_public_patent(pat: dict) -> bool:
    number = str(pat.get("number") or "").strip()
    title = str(pat.get("title") or "").strip()
    if not number or not title:
        return False
    blob = f"{title} {pat.get('note') or ''} {number}"
    return not STUB_RE.search(blob)


def papers_last_12_months(papers: list[dict]) -> list[dict]:
    """Publication year == current calendar year. Older years sit outside 12 months."""
    year_now = time.localtime().tm_year
    out = []
    for p in papers:
        try:
            year = int(p.get("year") or 0)
        except (TypeError, ValueError):
            year = 0
        if year >= year_now:
            out.append(p)
    return out


def collect_people(data: dict) -> dict[str, dict]:
    """name_key -> {name, papers[], patents[]}.

    Public patents keep the full paper list so a product can be linked to any
    published paper about that asset. With no public patent, only papers from
    the last 12 months are eligible as projects.
    """
    out: dict[str, dict] = {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    if not key:
                        continue
                    papers = list(person.get("correspondingPapers") or [])
                    patents = list(person.get("inventorPatents") or [])
                    if key not in out:
                        out[key] = {
                            "name": person["name"],
                            "papers": papers,
                            "patents": patents,
                        }
                    else:
                        if len(papers) > len(out[key]["papers"]):
                            out[key]["papers"] = papers
                        if len(patents) > len(out[key]["patents"]):
                            out[key]["patents"] = patents
    for info in out.values():
        if any(is_public_patent(p) for p in info["patents"]):
            continue
        info["papers"] = papers_last_12_months(info["papers"])
    return out


def sources_prompt(name: str, papers: list[dict], patents: list[dict]) -> str:
    real_patents = [p for p in patents if is_public_patent(p)]
    if real_patents:
        lines = [
            f"Researcher: {name}",
            "PUBLIC PATENTS — identify one or more products from EACH patent.",
            "Then attach a paper only if it describes that same product.",
            "",
        ]
    else:
        lines = [
            f"Researcher: {name}",
            "NO PUBLIC PATENT. Identify projects only from the papers below",
            "(already limited to the last 12 months).",
            "",
            "Patents: (none public)",
            "",
        ]
    for i, p in enumerate(real_patents[:12], 1):
        abs_en = ((p.get("abstract") or {}).get("en") or "")[:1200]
        lines.append(f"P{i}. {p.get('number')} ({p.get('year')}) {p.get('title')}")
        lines.append(
            f"   Abstract: {abs_en or '(no abstract — do not invent a value proposition)'}"
        )
        lines.append("")
    if real_patents:
        lines.append(
            "Papers (candidates to attach to a patent product — any year; "
            "leave sourcePmids empty when none describe that product):"
        )
    else:
        lines.append("Papers (last 12 months only — these are the only source):")
    lines.append("")
    if not papers:
        lines.append("(none)")
        lines.append("")
    for i, p in enumerate(papers[:12], 1):
        abs_en = ((p.get("abstract") or {}).get("en") or "")[:1800]
        lines.append(f"{i}. PMID {p.get('pmid')} ({p.get('year')}) [{p.get('authorRole')}]")
        lines.append(f"   Title: {p.get('title')}")
        if p.get("journal"):
            lines.append(f"   Journal: {p.get('journal')}")
        lines.append(f"   Abstract: {abs_en or '(no abstract)'}")
        lines.append("")
    lines.append("Extract products now as JSON.")
    return "\n".join(lines)


def parse_products(raw: str) -> list[dict]:
    if not raw:
        return []
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{[\s\S]*\}", text)
        if not m:
            return []
        try:
            data = json.loads(m.group(0))
        except json.JSONDecodeError:
            return []
    products = data.get("products") if isinstance(data, dict) else None
    if not isinstance(products, list):
        return []
    cleaned: list[dict] = []
    for p in products:
        if not isinstance(p, dict) or not p.get("name"):
            continue
        for field in (
            "technology",
            "indication",
            "moa",
            "targetProtein",
            "pathway",
            "biologicalProcess",
            "valueProposition",
            "cliffPosition",
        ):
            val = p.get(field)
            if isinstance(val, str):
                p[field] = {"en": val, "it": val}
            elif not isinstance(val, dict) or "en" not in val:
                continue
        comp = p.get("composition")
        if isinstance(comp, dict):
            for cf in ("chemicalName", "vector", "description"):
                cv = comp.get(cf)
                if isinstance(cv, str):
                    comp[cf] = {"en": cv, "it": cv}
            p["composition"] = comp
        assets = p.get("cliffAssets")
        if isinstance(assets, list):
            p["cliffAssets"] = [a for a in assets if isinstance(a, dict) and a.get("brand")]
        origin = p.get("evidenceOrigin")
        if origin not in ("public_patent", "unpublished_project"):
            p.pop("evidenceOrigin", None)
        status = p.get("papersStatus")
        if status not in ("found", "none"):
            p["papersStatus"] = (
                "found"
                if (p.get("sourcePmids") or p.get("sourcePaperTitles"))
                else "none"
            )
        if p.get("evidenceOrigin") == "unpublished_project":
            p["sourcePatents"] = []
            p["papersStatus"] = "found" if (p.get("sourcePmids") or p.get("sourcePaperTitles")) else "none"
        cleaned.append(p)
    return cleaned


def extract_for_person(
    name: str,
    papers: list[dict],
    patents: list[dict],
    *,
    force: bool,
    cache: dict,
) -> list[dict]:
    key = norm_name(name)
    real = [p for p in (patents or []) if is_public_patent(p)]
    link_papers = papers if real else papers_last_12_months(papers)
    paper_ids = [str(p.get("pmid") or p.get("title") or "") for p in link_papers[:12]]
    patent_ids = [str(p.get("number") or "") for p in real[:12]]
    mode = "public" if real else "unpublished"
    cache_key = "v3|" + mode + "|" + key + "|" + "|".join(paper_ids) + "|pat|" + "|".join(patent_ids)
    if not force and cache_key in cache:
        return cache[cache_key]
    if not link_papers and not real:
        cache[cache_key] = []
        return []

    # Prefer Gemini when configured
    if "gemini" in ai_provider.configured_providers():
        try:
            ai_provider.set_active_provider("gemini")
        except ValueError:
            pass

    raw = ai_provider.call_ai(
        sources_prompt(name, link_papers, real if real else patents),
        system=SYSTEM_PUBLIC if real else SYSTEM_UNPUBLISHED,
        max_tokens=4096,
        task="summary",
    )
    if not raw:
        err = ai_provider._LAST_ERRORS
        raise RuntimeError(f"AI returned empty ({err})")
    products = parse_products(raw)
    cache[cache_key] = products
    return products


def apply_products(data: dict, products_by_name: dict[str, list[dict]]) -> int:
    n = 0
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    if key in products_by_name:
                        prods = products_by_name[key]
                        if prods:
                            person["products"] = prods
                            n += 1
                        else:
                            person.pop("products", None)
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--names", nargs="*")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--sleep", type=float, default=1.2)
    args = ap.parse_args()

    print("configured:", ai_provider.configured_providers(), flush=True)
    print("active:", ai_provider.active_provider(), flush=True)
    if not ai_provider.configured_providers():
        print("ERROR: no AI provider configured", flush=True)
        sys.exit(1)
    gem_err = ai_provider._LAST_ERRORS.get("gemini")
    # Probe gemini validity early
    if "gemini" in ai_provider.configured_providers():
        gkey = ai_provider.get_api_key("gemini") or ""
        if not (gkey.startswith("AIza") or gkey.startswith("AQ.")):
            print(
                "WARNING: GEMINI_API_KEY format unexpected — expect AIza… or AQ.…",
                flush=True,
            )

    data = json.loads(DATASET.read_text(encoding="utf-8"))
    people = collect_people(data)
    names = args.names or [v["name"] for v in people.values()]
    if args.limit:
        names = names[: args.limit]

    cache = load_cache()
    products_by_name: dict[str, list[dict]] = {}
    consecutive_fail = 0
    for i, name in enumerate(names, 1):
        key = norm_name(name)
        info = people.get(key)
        if not info:
            print(f"  [{i}/{len(names)}] {name}: not in dataset", flush=True)
            continue
        papers = info["papers"]
        patents = info.get("patents") or []
        try:
            products = extract_for_person(
                name, papers, patents, force=args.force, cache=cache
            )
            products_by_name[key] = products
            consecutive_fail = 0
            print(
                f"  [{i}/{len(names)}] {name}: {len(products)} products from {len(papers)} papers / {len(patents)} patents",
                flush=True,
            )
        except Exception as e:
            consecutive_fail += 1
            print(f"  [{i}/{len(names)}] {name}: ERROR {e}", flush=True)
            print("  last errors:", ai_provider._LAST_ERRORS, flush=True)
            if consecutive_fail >= 3:
                print("[abort] 3 consecutive AI failures — stopping to preserve cache", flush=True)
                break
        save_cache(cache)
        time.sleep(args.sleep)

    # Merge any prior cache hits for names we skipped/aborted mid-run
    for name in names:
        key = norm_name(name)
        if key in products_by_name:
            continue
        info = people.get(key)
        if not info:
            continue
        real = [p for p in (info.get("patents") or []) if is_public_patent(p)]
        link_papers = info["papers"] if real else papers_last_12_months(info["papers"] or [])
        paper_ids = [str(p.get("pmid") or p.get("title") or "") for p in link_papers[:12]]
        patent_ids = [str(p.get("number") or "") for p in real[:12]]
        mode = "public" if real else "unpublished"
        ck = "v3|" + mode + "|" + key + "|" + "|".join(paper_ids) + "|pat|" + "|".join(patent_ids)
        if ck in cache:
            products_by_name[key] = cache[ck]

    n = apply_products(data, products_by_name)
    data["asof"] = time.strftime("%Y-%m-%d")
    DATASET.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[done] people with products written: {n}", flush=True)
    print(f"[done] {DATASET}", flush=True)


if __name__ == "__main__":
    main()
