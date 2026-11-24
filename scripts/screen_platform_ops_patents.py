"""Run 2 — university deep search on EPO OPS (one family per filing).

After Run 1 (keyword-first), query each UK/IT university assignee with the
platform keyword groups. Keep a row only when the applicant matches the
university and title/abstract match a keyword.

Flags:
  --platform-unis  only universities already on the Platforms desk, plus any
                   discovered in _platform_keyword_first_hits.json
  --fresh          ignore prior OPS hit cache

This file is a review list, not the desk.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import enrich_patents_ops as ops  # noqa: E402
from platform_family_keywords import (  # noqa: E402
    FAMILIES,
    has_composition_of_matter,
    keep_for_com_screen,
    match_modalities,
)
from platform_activity import is_therapeutics  # noqa: E402
from platform_universities import (  # noqa: E402
    OPS_ASSIGNEES,
    PLATFORM_DESK_NAMES,
    ops_rows_for_desk_names,
    patent_min_year,
    patent_min_ymd,
)

OUT = ROOT / "scripts" / "_platform_ops_hits.json"
RUN1 = ROOT / "scripts" / "_platform_keyword_first_hits.json"
ASSIGNEES = OPS_ASSIGNEES

# Classifier uses FAMILIES from platform_family_keywords. Hyphens become spaces.
# Tokens shorter than 4 letters are dropped unless listed in ALLOW_SHORT.
ALLOW_SHORT = {"fcrn", "xten", "dbco", "pabc", "tco", "amt", "cmt", "abd", "aoc", "pmo", "sso", "sln", "dar"}
ANCHOR = re.compile(
    r"conjugat|antibody|nanobody|affibody|darpin|immunoconjugate|galnac|sirna|oligonucleotide|"
    r"lipid nanoparticle|liposome|endosomal|transcytosis|blood[- ]brain|exosome|albumin|"
    r"fcrn|half-life|pegylat|protac|degrader|ubiquitin ligase|auristatin|maytansinoid|"
    r"camptothecin|exatecan|payload|cleavable linker|drug delivery|targeted delivery|"
    r"nanoparticle|micelle|dendrimer|nucleic acid|antisense",
    re.I,
)
FOREIGN_CENTRE = re.compile(r"nanjing|suzhou|shenzhen|shanghai|beijing", re.I)
SUBJECT_ORDER = ["barrier", "carrier", "half_life", "conjugate", "linker", "payload"]


def words_of(phrase: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9]+", phrase)


def usable(phrase: str) -> list[str] | None:
    words = words_of(phrase)
    if len(words) == 1 and len(words[0]) < 4 and words[0].lower() not in ALLOW_SHORT:
        return None
    if len(words) == 1 and len(words[0]) < 5 and words[0].lower() not in ALLOW_SHORT and len(words[0]) < 4:
        return None
    if not words:
        return None
    return words[:8]


def cql_clause(phrase: str) -> str | None:
    words = usable(phrase)
    if not words:
        return None
    if len(words) == 1:
        return f"ta={words[0]}"
    return 'ta all "' + " ".join(words) + '"'


def compiled() -> dict[str, list[tuple[str, re.Pattern[str]]]]:
    out: dict[str, list[tuple[str, re.Pattern[str]]]] = {}
    for family, phrases in FAMILIES.items():
        regs = []
        for phrase in phrases:
            words = usable(phrase)
            if not words:
                continue
            body = r"\W+".join(re.escape(w) for w in words)
            regs.append((phrase, re.compile(r"(?<!\w)" + body + r"s?(?!\w)", re.I)))
        out[family] = regs
    return out


COMPILED = compiled()


def chunks_for(family: str, width: int = 4200) -> list[str]:
    parts: list[str] = []
    seen = set()
    for phrase in FAMILIES[family]:
        clause = cql_clause(phrase)
        if not clause or clause in seen:
            continue
        seen.add(clause)
        parts.append(clause)
    groups: list[str] = []
    buf: list[str] = []
    size = 0
    for part in parts:
        extra = len(part) + 4
        if buf and size + extra > width:
            groups.append(" or ".join(buf))
            buf, size = [], 0
        buf.append(part)
        size += extra
    if buf:
        groups.append(" or ".join(buf))
    return groups


def match_families(blob: str) -> dict[str, list[str]]:
    found: dict[str, list[str]] = {}
    for family, regs in COMPILED.items():
        hits = []
        for phrase, reg in regs:
            if reg.search(blob) and phrase not in hits:
                hits.append(phrase)
        if hits:
            found[family] = hits[:8]
    return found


def choose_family(found: dict[str, list[str]]) -> str:
    keys = set(found)
    if not keys:
        return ""
    if "conjugate" in keys and keys <= {"conjugate", "linker", "payload"}:
        return "conjugate"
    if "barrier" in keys and "conjugate" not in keys:
        return "barrier"
    if "carrier" in keys and "conjugate" not in keys and "barrier" not in keys:
        if "half_life" in keys and len(found["half_life"]) > len(found["carrier"]):
            return "half_life"
        return "carrier"
    return max(keys, key=lambda family: (len(found[family]), -SUBJECT_ORDER.index(family)))


def stem(number: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (number or "").upper())[:14]


def applicant_ok(applicants: list[str], needles: list[str]) -> bool:
    blob = " ".join(applicants).lower()
    if FOREIGN_CENTRE.search(blob):
        return False
    return any(needle in blob for needle in needles)


def english_abstract(el: ET.Element) -> str:
    english = ""
    fallback = ""
    for node in el.iter():
        if ops._local(node.tag) != "abstract":
            continue
        text = re.sub(r"\s+", " ", " ".join(node.itertext())).strip()
        if not text:
            continue
        lang = (node.attrib.get("lang") or "").lower()
        if lang == "en" and len(text) > len(english):
            english = text
        elif len(text) > len(fallback):
            fallback = text
    return (english or fallback)[:1500]


def priority_year(el: ET.Element) -> int:
    years: list[int] = []
    for node in el.iter():
        if ops._local(node.tag) != "priority-claim":
            continue
        for child in node.iter():
            if ops._local(child.tag) == "date" and child.text and len(child.text) >= 4:
                try:
                    years.append(int(child.text[:4]))
                except ValueError:
                    continue
    return min(years) if years else 0


def search_biblio(client: ops.OpsClient, cql: str, start: int, end: int) -> tuple[int, list[dict]]:
    url = client.SEARCH_BIBLIO_URL + "?" + urllib.parse.urlencode({"q": cql})
    raw = client._get(url, extra_headers={"X-OPS-Range": f"{start}-{end}"})
    if not raw:
        return 0, []
    text = raw.decode("utf-8", "replace")
    total_match = re.search(r'total-result-count="(\d+)"', text)
    total = int(total_match.group(1)) if total_match else 0
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return total, []
    rows: list[dict] = []
    for el in root.iter():
        if ops._local(el.tag) != "exchange-document":
            continue
        country = el.attrib.get("country") or ""
        doc = el.attrib.get("doc-number") or ""
        kind = el.attrib.get("kind") or ""
        number = f"{country}{doc}{kind}".strip()
        pub_year = 0
        pub_date = ""
        for node in el.iter():
            if ops._local(node.tag) != "publication-reference":
                continue
            for child in node.iter():
                if ops._local(child.tag) == "date" and child.text and len(child.text) >= 4:
                    raw = re.sub(r"\D", "", child.text.strip())
                    if len(raw) >= 8:
                        pub_date = f"{raw[:4]}-{raw[4:6]}-{raw[6:8]}"
                        try:
                            pub_year = int(raw[:4])
                        except ValueError:
                            pub_year = 0
                    else:
                        try:
                            pub_year = int(raw[:4])
                        except ValueError:
                            pub_year = 0
                    break
            break
        biblio = ops.parse_biblio(ET.tostring(el, encoding="utf-8"), number)
        biblio["number"] = number
        biblio["abstract"] = english_abstract(el)
        biblio["year"] = pub_year or biblio.get("year") or 0
        if pub_date:
            biblio["publishedDate"] = pub_date
            biblio["publication_date"] = pub_date
        biblio["priority_year"] = priority_year(el)
        biblio["family_id"] = el.attrib.get("family-id") or ""
        rows.append(biblio)
    return total, rows


def assignees_for_run() -> list[tuple[str, str, str, str, list[str]]]:
    # Default: full UK/IT institute roster. --platform-unis keeps the old desk subset.
    if "--platform-unis" not in sys.argv or "--all-unis" in sys.argv:
        rows = list(ASSIGNEES)
        print(f"run2 all-institutes | {len(rows)} universities", flush=True)
        return rows
    names = set(PLATFORM_DESK_NAMES)
    if RUN1.exists():
        prior = json.loads(RUN1.read_text(encoding="utf-8"))
        for row in prior.get("universities_discovered") or []:
            if row.get("university"):
                names.add(str(row["university"]))
        for hit in prior.get("hits") or []:
            if hit.get("university"):
                names.add(str(hit["university"]))
    rows = ops_rows_for_desk_names(names)
    print(f"run2 platform-unis | {len(rows)} universities", flush=True)
    return rows


def _cli_days() -> int | None:
    """Optional ``--days N`` lookback (biweekly = 14)."""
    argv = sys.argv[1:]
    for i, arg in enumerate(argv):
        if arg == "--days" and i + 1 < len(argv):
            try:
                return max(1, int(argv[i + 1]))
            except ValueError:
                return None
        if arg.startswith("--days="):
            try:
                return max(1, int(arg.split("=", 1)[1]))
            except ValueError:
                return None
    return None


def main() -> None:
    fresh = "--fresh" in sys.argv
    therapeutics_only = "--therapeutics-only" in sys.argv or "--all-unis" in sys.argv
    days = _cli_days()
    only = {
        arg
        for arg in sys.argv[1:]
        if not arg.startswith("--") and not (arg.isdigit() and "--days" in sys.argv)
    }
    # Drop the N after --days from positional-only set.
    if days is not None and str(days) in only and "--days" in sys.argv:
        only.discard(str(days))
    pd_min = patent_min_ymd(days=days)
    year_min = int(pd_min[:4]) if days else patent_min_year()
    ops._bootstrap_env()
    key, secret = ops.ops_credentials()
    if len(key) < 8 or len(secret) < 8:
        print("NO OPS CREDENTIALS")
        return
    client = ops.OpsClient(key, secret)
    client.min_interval = 3.0
    kept: list[dict] = []
    seen: set[str] = set()
    # Biweekly narrow window always starts fresh — do not merge a 5y cache.
    if OUT.exists() and not only and not fresh and days is None:
        prior = json.loads(OUT.read_text(encoding="utf-8"))
        kept = prior.get("hits") or []
        seen = {stem(row.get("number") or "") for row in kept}
    queries = 0
    skipped_non_tx = 0
    asof = date.today().isoformat()
    print(f"run2 ops | pd>={pd_min} days={days} year_min={year_min}", flush=True)
    for country, city, desk, applicant, needles in assignees_for_run():
        if only and desk not in only and city not in only:
            continue
        for family in FAMILIES:
            for group in chunks_for(family):
                cql = f"{applicant} and pd>={pd_min} and ({group})"
                queries += 1
                total, rows = search_biblio(client, cql, 1, 25)
                page = rows
                if total > 25:
                    more_total, more = search_biblio(client, cql, 26, 50)
                    page.extend(more)
                    total = more_total or total
                added = 0
                for row in page:
                    number = row.get("number") or ""
                    family_id = str(row.get("family_id") or "")
                    key_num = family_id or stem(number)
                    applicants = row.get("applicants") or []
                    if not key_num or key_num in seen:
                        continue
                    if not applicant_ok(applicants, needles):
                        continue
                    title = row.get("title") or ""
                    abstract = row.get("abstract") or ""
                    blob = f"{title}\n{abstract}"
                    if not keep_for_com_screen(title, abstract):
                        continue
                    if re.search(r"\bvaccin", blob, re.I) and not re.search(
                        r"conjugat|nanoparticle|liposome|galnac|lipid nanoparticle", blob, re.I
                    ):
                        continue
                    if re.search(r"\b(identifying|screening)\b", title, re.I) and not re.search(
                        r"drug conjugate|liposome|nanoparticle|cleavable linker", blob, re.I
                    ):
                        continue
                    if not ANCHOR.search(blob):
                        continue
                    found = match_families(blob)
                    if not found and re.search(r"conjugat", blob, re.I) and re.search(
                        r"linker|antibody|ligand|antigen-binding|antigen binding|payload", blob, re.I
                    ):
                        found = {"conjugate": ["conjugate"]}
                    chosen = choose_family(found) or family
                    if not found:
                        continue
                    year = row.get("year") or 0
                    priority = row.get("priority_year") or 0
                    if year and year < year_min:
                        continue
                    if priority and priority < year_min and days is None:
                        continue
                    if therapeutics_only and not is_therapeutics(blob):
                        skipped_non_tx += 1
                        continue
                    seen.add(key_num)
                    pub = str(row.get("publishedDate") or row.get("publication_date") or "").strip()
                    hit = {
                        "number": number,
                        "year": year,
                        "priority_year": priority,
                        "family_id": family_id,
                        "title": title[:240],
                        "abstract": abstract[:4000],
                        "applicants": applicants[:6],
                        "inventors": (row.get("inventors") or [])[:8],
                        "family": chosen,
                        "also": sorted(set(found) - {chosen}),
                        "terms": found.get(chosen) or [],
                        "modalities": match_modalities(blob),
                        "composition_of_matter": has_composition_of_matter(blob),
                        "country": country,
                        "city": city,
                        "university": desk,
                    }
                    if pub:
                        hit["publishedDate"] = pub[:10]
                    if therapeutics_only:
                        hit["activityKind"] = "therapeutics"
                    kept.append(hit)
                    added += 1
                print(f"{desk} | {family} | ops {total} | new {added} | kept {len(kept)}", flush=True)
                OUT.write_text(
                    json.dumps(
                        {
                            "asof": asof,
                            "pdMin": pd_min,
                            "days": days,
                            "queries": queries,
                            "therapeuticsOnly": therapeutics_only,
                            "skippedNonTherapeutics": skipped_non_tx,
                            "hits": kept,
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )
    print(
        "WROTE",
        len(kept),
        "queries",
        queries,
        "skipped_non_tx",
        skipped_non_tx,
        "pd_min",
        pd_min,
        flush=True,
    )


if __name__ == "__main__":
    main()
