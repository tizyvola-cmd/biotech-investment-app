"""Scan Top 6 scout patents for the platform keyword families.

Reads inventor filings already linked to UK/IT institutes in the scout desk.
Writes a compact hit list. Does not invent patents.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from platform_family_keywords import FAMILIES  # noqa: E402

SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
OUT = ROOT / "scripts" / "_platform_keyword_hits.json"

COMPILED = {
    family: [re.compile(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", re.I) for phrase in phrases]
    for family, phrases in FAMILIES.items()
}


def text_of(value) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return " ".join(str(v) for v in value.values() if isinstance(v, str))
    return ""


def match_families(blob: str) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    low = blob.lower()
    for family, regs in COMPILED.items():
        hits = []
        for phrase, reg in zip(FAMILIES[family], regs):
            if reg.search(low):
                hits.append(phrase)
                if len(hits) >= 6:
                    break
        if hits:
            found[family] = hits
    return found


def main() -> None:
    data = json.loads(SCOUT.read_text(encoding="utf-8"))
    rows = []
    seen = set()

    def walk(node, inst: str | None, country: str | None):
        if isinstance(node, dict):
            if isinstance(node.get("institute"), str) and node.get("country") in ("uk", "it"):
                inst = node["institute"]
                country = node["country"]
            patents = node.get("inventorPatents")
            name = node.get("name")
            if inst and country and isinstance(name, str) and isinstance(patents, list):
                for patent in patents:
                    if not isinstance(patent, dict):
                        continue
                    title = text_of(patent.get("title"))
                    abstract = text_of(patent.get("abstract"))
                    number = str(patent.get("number") or "").strip()
                    if not title or not number:
                        continue
                    families = match_families(f"{title}\n{abstract}")
                    if not families:
                        continue
                    key = (inst, name.lower(), number.upper())
                    if key in seen:
                        continue
                    seen.add(key)
                    rows.append(
                        {
                            "institute": inst,
                            "country": country,
                            "person": name,
                            "role": node.get("role") or "",
                            "hIndex": node.get("hIndex"),
                            "publications": node.get("publications"),
                            "email": node.get("email") or "",
                            "number": number,
                            "year": patent.get("year"),
                            "title": title[:220],
                            "href": patent.get("href") or "",
                            "families": sorted(families),
                            "terms": {k: v for k, v in families.items()},
                        }
                    )
            for value in node.values():
                walk(value, inst, country)
        elif isinstance(node, list):
            for value in node:
                walk(value, inst, country)

    walk(data, None, None)
    by_family: dict[str, int] = {k: 0 for k in FAMILIES}
    institutes = {}
    for row in rows:
        institutes.setdefault(row["country"], set()).add(row["institute"])
        for family in row["families"]:
            by_family[family] += 1
    print("hits", len(rows))
    print("institutes", {k: len(v) for k, v in institutes.items()})
    print("family patent-rows", by_family)
    for family in FAMILIES:
        sample = [r for r in rows if family in r["families"]][:4]
        print("---", family)
        for r in sample:
            print(f"  {r['country']} | {r['institute']} | {r['person']} | {r['year']} | {r['number']} | {r['title'][:90]}")
    OUT.write_text(json.dumps({"asof": "2026-10-26", "hits": rows}, ensure_ascii=False), encoding="utf-8")
    print("wrote", OUT, "bytes", OUT.stat().st_size)


if __name__ == "__main__":
    main()
