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

SYSTEM = """You are a biotech VC analyst. From the researcher's PubMed papers (title + abstract),
identify concrete PRODUCTS / platforms / therapeutic assets they are developing.
Do NOT invent lane-level PD-1 boilerplate. Only extract what the papers actually describe.
If a paper is pure clinical/epidemiology/methods with no asset, skip it.
Return ONLY valid JSON (no markdown) with this schema:
{
  "products": [
    {
      "name": "string — asset / platform name",
      "technology": {"en": "...", "it": "..."},
      "indication": {"en": "...", "it": "..."},
      "moa": {"en": "...", "it": "..."},
      "targetProtein": {"en": "...", "it": "..."},
      "pathway": {"en": "...", "it": "..."},
      "biologicalProcess": {"en": "...", "it": "..."},
      "stage": {"id": "discovery|preclinical|translational|clinical|licensed", "label": {"en": "...", "it": "..."}},
      "sourcePmids": ["123"]
    }
  ]
}
If nothing product-like is present, return {"products": []}.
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


def collect_people(data: dict) -> dict[str, dict]:
    """name_key -> {name, papers[]} unique."""
    out: dict[str, dict] = {}
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            for block in (node.get("evidence") or {}).values():
                for person in block.get("people") or []:
                    key = norm_name(person.get("name") or "")
                    if not key:
                        continue
                    papers = person.get("correspondingPapers") or []
                    if key not in out:
                        out[key] = {"name": person["name"], "papers": papers}
                    elif len(papers) > len(out[key]["papers"]):
                        out[key]["papers"] = papers
    return out


def papers_prompt(name: str, papers: list[dict]) -> str:
    lines = [f"Researcher: {name}", "Papers (first author or last-3, last 5 years):", ""]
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
        ):
            val = p.get(field)
            if isinstance(val, str):
                p[field] = {"en": val, "it": val}
            elif not isinstance(val, dict) or "en" not in val:
                continue
        cleaned.append(p)
    return cleaned


def extract_for_person(name: str, papers: list[dict], *, force: bool, cache: dict) -> list[dict]:
    key = norm_name(name)
    paper_ids = [str(p.get("pmid") or p.get("title") or "") for p in papers[:12]]
    cache_key = key + "|" + "|".join(paper_ids)
    if not force and cache_key in cache:
        return cache[cache_key]
    if not papers:
        cache[cache_key] = []
        return []

    # Prefer Gemini when configured
    if "gemini" in ai_provider.configured_providers():
        try:
            ai_provider.set_active_provider("gemini")
        except ValueError:
            pass

    raw = ai_provider.call_ai(
        papers_prompt(name, papers),
        system=SYSTEM,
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
        try:
            products = extract_for_person(name, papers, force=args.force, cache=cache)
            products_by_name[key] = products
            consecutive_fail = 0
            print(
                f"  [{i}/{len(names)}] {name}: {len(products)} products from {len(papers)} papers",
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
        paper_ids = [str(p.get("pmid") or p.get("title") or "") for p in (info["papers"] or [])[:12]]
        ck = key + "|" + "|".join(paper_ids)
        if ck in cache:
            products_by_name[key] = cache[ck]

    n = apply_products(data, products_by_name)
    data["asof"] = time.strftime("%Y-%m-%d")
    DATASET.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[done] people with products written: {n}", flush=True)
    print(f"[done] {DATASET}", flush=True)


if __name__ == "__main__":
    main()
