#!/usr/bin/env python3
"""
Deep audit of Next Gen Scout researcher deep-dives.

Severity buckets (worst → best):
  empty      — no usable product / paper / patent
  clone      — only desk-clone "X programme" / "A · B programme" products, thin papers
  thin       — OpenAlex stub holes: no h-index OR no PMID papers OR stub CV / stage n/a
  partial    — has real products+papers but still missing metrics (h/pubs) or all stage n/a
  ok         — usable dossier for the desk

Usage:
  py -u scripts/audit_empty_deepdives.py
  py -u scripts/audit_empty_deepdives.py --json data/deepdive_audit.json
  py -u scripts/audit_empty_deepdives.py --names-only thin,clone,empty
"""
from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

def safe_print(msg: str = "") -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


CLONE_RE = re.compile(
    r"(programme|program)$",
    re.I,
)
CLONE_DOT_RE = re.compile(
    r"^[\w\s/+.-]+·[\w\s/+.-]+\s+programme$",
    re.I,
)
STUB_CV_RE = re.compile(
    r"openalex uk/it|dossier pending|dossier in arricchimento|author linked to|author on\s+\w+",
    re.I,
)


def is_clone_product(name: str) -> bool:
    n = (name or "").strip()
    if not n:
        return False
    if CLONE_DOT_RE.match(n):
        return True
    if CLONE_RE.search(n) and ("·" in n or re.match(r"^[A-Z0-9][\w/-]{1,24}\s+programme$", n, re.I)):
        return True
    return False


def real_patents(person: dict) -> list[dict]:
    out = []
    for p in person.get("inventorPatents") or []:
        title = (p.get("title") or "").lower()
        if p.get("number") or (
            p.get("title")
            and "google patents" not in title
            and "espacenet" not in title
        ):
            out.append(p)
    return out


def real_papers(person: dict) -> list[dict]:
    return [p for p in (person.get("correspondingPapers") or []) if (p.get("title") or "").strip()]


def pmid_papers(person: dict) -> list[dict]:
    return [p for p in real_papers(person) if p.get("pmid")]


def href_papers(person: dict) -> list[dict]:
    return [p for p in real_papers(person) if p.get("href") or p.get("pmid")]


def real_products(person: dict) -> list[dict]:
    return [p for p in (person.get("products") or []) if (p.get("name") or "").strip()]


def clone_products(person: dict) -> list[dict]:
    return [p for p in real_products(person) if is_clone_product(p.get("name") or "")]


def non_clone_products(person: dict) -> list[dict]:
    return [p for p in real_products(person) if not is_clone_product(p.get("name") or "")]


def products_missing_stage(person: dict) -> list[dict]:
    out = []
    for p in non_clone_products(person) or real_products(person):
        stage = p.get("stage")
        if not isinstance(stage, dict) or not (stage.get("id") or (stage.get("label") or {}).get("en")):
            out.append(p)
    return out


def cv_text(person: dict) -> str:
    cv = person.get("cvSummary") or {}
    if isinstance(cv, dict):
        return (cv.get("en") or cv.get("it") or "").strip()
    return str(cv or "").strip()


# Common last names where name-only OA/PubMed search is ambiguous (offline heuristic).
COMMON_LAST_NAMES = {
    "smith", "jones", "brown", "wilson", "taylor", "davis", "miller", "moore",
    "anderson", "thomas", "jackson", "white", "harris", "martin", "thompson",
    "garcia", "martinez", "robinson", "clark", "rodriguez", "lewis", "lee",
    "walker", "hall", "allen", "young", "king", "wright", "scott", "green",
    "baker", "adams", "nelson", "hill", "ramirez", "campbell", "mitchell",
    "roberts", "carter", "phillips", "evans", "turner", "torres", "parker",
    "collins", "edwards", "stewart", "flores", "morris", "nguyen", "murphy",
    "rivera", "cook", "rogers", "morgan", "peterson", "cooper", "reed",
    "bailey", "bell", "gomez", "kelly", "howard", "ward", "cox", "diaz",
    "richardson", "wood", "watson", "brooks", "bennett", "gray", "james",
    "reyes", "cruz", "hughes", "price", "myers", "long", "foster", "sanders",
    "ross", "morales", "powell", "sullivan", "russell", "ortiz", "jenkins",
    "gutierrez", "perry", "butler", "barnes", "fisher", "henderson", "coleman",
    "simmons", "patterson", "jordan", "reynolds", "hamilton", "graham", "kim",
    "gonzalez", "chen", "wang", "li", "zhang", "liu", "yang", "huang", "wu",
    "singh", "patel", "shah", "khan", "ali", "ahmed", "rossi", "russo",
    "ferrari", "esposito", "bianchi", "romano", "colombo", "ricci", "marino",
    "greco", "bruno", "gallo", "conte", "serra", "fontana", "caruso", "lombardi",
    "rose", "cohen", "levy", "klein", "schwartz",
}


def risk_homonym_tag(person: dict) -> str | None:
    """
    Offline anti-omonimi flag (no live OA search — that would be costly at audit scale).
    Flags people without a trusted openalexId when the last name is common / short,
    or when institute is missing so we cannot disambiguate.
    """
    if person.get("openalexId"):
        return None
    name = (person.get("name") or "").strip()
    parts = [p for p in name.split() if p.lower() not in {"sir", "dr", "prof", "md", "phd"}]
    if not parts:
        return None
    last = re.sub(r"[^a-z]", "", parts[-1].lower())
    if last in COMMON_LAST_NAMES or (len(last) <= 4 and last.isalpha()):
        return "risk_homonym"
    return None


def classify(person: dict) -> tuple[str, list[str]]:
    """Return (severity, list of hole tags)."""
    holes: list[str] = []
    products = real_products(person)
    papers = real_papers(person)
    patents = real_patents(person)
    clones = clone_products(person)
    good_prods = non_clone_products(person)
    pmids = pmid_papers(person)
    hrefs = href_papers(person)
    h = person.get("hIndex")
    pubs = person.get("publications")
    cv = cv_text(person)
    role = (person.get("role") or "").strip()

    if not products and not papers and not patents:
        holes.append("no_products_papers_patents")
        rh = risk_homonym_tag(person)
        if rh:
            holes.append(rh)
        return "empty", holes

    if products and not good_prods and clones:
        holes.append("clone_products_only")
    if not products:
        holes.append("no_products")
    if not papers:
        holes.append("no_papers")
    if not pmids:
        holes.append("no_pmid")
    if papers and not hrefs:
        holes.append("papers_no_href")
    if h is None:
        holes.append("no_hindex")
    if pubs is None:
        holes.append("no_pubs_count")
    if pubs == 1 and len(papers) <= 1 and not pmids:
        holes.append("pubs_stub_1")
    if not cv or STUB_CV_RE.search(cv) or len(cv) < 60:
        holes.append("stub_cv")
    if "OpenAlex" in role and h is None:
        holes.append("openalex_stub_role")
    if products_missing_stage(person):
        holes.append("stage_na")
    if not person.get("openalexId") and not pmids:
        holes.append("no_openalex_id")
    rh = risk_homonym_tag(person)
    if rh:
        holes.append(rh)

    # empty already handled
    if "clone_products_only" in holes and (
        "no_pmid" in holes or "stub_cv" in holes or "no_hindex" in holes or len(papers) <= 1
    ):
        return "clone", holes

    # thin: classic holes that break UI (Antonio Vita before enrich)
    thin_markers = {
        "no_hindex",
        "no_pmid",
        "stub_cv",
        "papers_no_href",
        "pubs_stub_1",
        "clone_products_only",
        "stage_na",
    }
    thin_hits = [h for h in holes if h in thin_markers]
    if not good_prods and ("no_products" in holes or "clone_products_only" in holes):
        if thin_hits or not pmids:
            return "thin", holes
    if len(thin_hits) >= 2:
        return "thin", holes
    if "no_hindex" in holes and "no_pmid" in holes:
        return "thin", holes
    if "stub_cv" in holes and ("no_hindex" in holes or "no_pmid" in holes):
        return "thin", holes

    if holes:
        # only soft holes left (e.g. no_pubs_count alone, stage_na alone with good rest)
        soft = set(holes) - {"no_pubs_count", "stage_na", "no_openalex_id"}
        if soft:
            return "partial", holes
        if "stage_na" in holes and good_prods:
            return "partial", holes
        return "partial", holes

    return "ok", []


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default="", help="Write full JSON report path")
    ap.add_argument(
        "--names-only",
        default="",
        help="Comma severities to list all names for (e.g. empty,clone,thin)",
    )
    ap.add_argument("--lane", default="")
    args = ap.parse_args()

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    rows: list[dict] = []
    total = 0
    seen_names: set[str] = set()

    for lane in scout.get("lanes") or []:
        lid = lane.get("id") or ""
        if args.lane and lid != args.lane:
            continue
        for node in lane.get("supply") or []:
            inst = node.get("institute") or ""
            country = node.get("country") or ""
            for plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    total += 1
                    sev, holes = classify(person)
                    name = person.get("name") or ""
                    row = {
                        "severity": sev,
                        "holes": holes,
                        "lane": lid,
                        "institute": inst,
                        "country": country,
                        "platform": plat,
                        "name": name,
                        "openalexId": person.get("openalexId") or "",
                        "hIndex": person.get("hIndex"),
                        "publications": person.get("publications"),
                        "n_products": len(real_products(person)),
                        "n_non_clone_products": len(non_clone_products(person)),
                        "n_clone_products": len(clone_products(person)),
                        "n_papers": len(real_papers(person)),
                        "n_pmid_papers": len(pmid_papers(person)),
                        "n_patents": len(real_patents(person)),
                        "enrichSources": person.get("enrichSources") or [],
                        "cv_len": len(cv_text(person)),
                    }
                    rows.append(row)

    by_sev = Counter(r["severity"] for r in rows)
    by_lane_sev: dict[str, Counter] = defaultdict(Counter)
    hole_counts = Counter()
    for r in rows:
        by_lane_sev[r["lane"]][r["severity"]] += 1
        for h in r["holes"]:
            hole_counts[h] += 1

    # unique people by name across instances (same author may appear in multiple nodes)
    by_name: dict[str, dict] = {}
    for r in rows:
        key = (r["name"] or "").strip().lower()
        if not key:
            continue
        prev = by_name.get(key)
        order = {"empty": 0, "clone": 1, "thin": 2, "partial": 3, "ok": 4}
        if not prev or order[r["severity"]] < order[prev["severity"]]:
            by_name[key] = r

    unique_by_sev = Counter(r["severity"] for r in by_name.values())

    safe_print("=" * 72)
    safe_print("DEEP DIVE AUDIT — nextGenScoutDataset.json")
    safe_print("=" * 72)
    safe_print(f"person_instances={total}  unique_names={len(by_name)}")
    safe_print()
    safe_print("By severity (instances):")
    for sev in ("empty", "clone", "thin", "partial", "ok"):
        n = by_sev.get(sev, 0)
        pct = 100.0 * n / total if total else 0
        safe_print(f"  {sev:8s}  {n:5d}  ({pct:5.1f}%)")
    safe_print()
    safe_print("By severity (unique names — worst instance wins):")
    for sev in ("empty", "clone", "thin", "partial", "ok"):
        n = unique_by_sev.get(sev, 0)
        pct = 100.0 * n / len(by_name) if by_name else 0
        safe_print(f"  {sev:8s}  {n:5d}  ({pct:5.1f}%)")
    safe_print()
    safe_print("Problem instances (empty+clone+thin):")
    problem = by_sev["empty"] + by_sev["clone"] + by_sev["thin"]
    safe_print(f"  {problem} / {total} ({100.0 * problem / total if total else 0:.1f}%)")
    safe_print()
    safe_print("Top hole tags (among non-ok):")
    for h, n in hole_counts.most_common(15):
        safe_print(f"  {h:28s}  {n}")
    safe_print()
    safe_print("By lane — empty / clone / thin / partial / ok:")
    for lid in sorted(by_lane_sev.keys(), key=lambda x: -(by_lane_sev[x]["empty"] + by_lane_sev[x]["clone"] + by_lane_sev[x]["thin"])):
        c = by_lane_sev[lid]
        bad = c["empty"] + c["clone"] + c["thin"]
        safe_print(
            f"  {lid:22s}  bad={bad:4d}  "
            f"E={c['empty']:3d} C={c['clone']:3d} T={c['thin']:3d} P={c['partial']:3d} OK={c['ok']:3d}"
        )

    # List problem names
    list_sevs = [s.strip() for s in (args.names_only or "empty,clone,thin").split(",") if s.strip()]
    safe_print()
    safe_print(f"Names for severities {list_sevs} (unique, worst first):")
    listed = [r for r in by_name.values() if r["severity"] in list_sevs]
    listed.sort(key=lambda r: ({"empty": 0, "clone": 1, "thin": 2, "partial": 3, "ok": 4}.get(r["severity"], 9), r["lane"], r["name"]))
    safe_print(f"  count={len(listed)}")
    for r in listed:
        safe_print(
            f"  [{r['severity']:5s}] {r['lane']:18s} | {r['name']:32s} | "
            f"h={r['hIndex']!s:>4} pubs={r['publications']!s:>4} "
            f"prod={r['n_non_clone_products']}/{r['n_products']} "
            f"pmid={r['n_pmid_papers']} | {','.join(r['holes'][:4])}"
        )

    # Top institutes with most bad
    safe_print()
    safe_print("Top 20 institutes by bad deep-dives (empty+clone+thin instances):")
    inst_bad: Counter = Counter()
    for r in rows:
        if r["severity"] in ("empty", "clone", "thin"):
            inst_bad[(r["lane"], r["institute"])] += 1
    for (lid, inst), n in inst_bad.most_common(20):
        safe_print(f"  {n:3d}  {lid:18s} | {inst[:60]}")

    out_path = Path(args.json) if args.json else ROOT / "data" / "deepdive_audit.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "total_instances": total,
        "unique_names": len(by_name),
        "by_severity_instances": dict(by_sev),
        "by_severity_unique": dict(unique_by_sev),
        "problem_instances": problem,
        "hole_tags": dict(hole_counts),
        "by_lane": {k: dict(v) for k, v in by_lane_sev.items()},
        "problem_unique": [
            {
                "severity": r["severity"],
                "lane": r["lane"],
                "institute": r["institute"],
                "name": r["name"],
                "openalexId": r["openalexId"],
                "holes": r["holes"],
                "hIndex": r["hIndex"],
                "publications": r["publications"],
                "n_pmid_papers": r["n_pmid_papers"],
                "n_non_clone_products": r["n_non_clone_products"],
            }
            for r in listed
        ],
        "all_rows": rows,
    }
    # Write JSON before name-list side files so a later print error cannot lose the audit.
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    safe_print()
    safe_print(f"wrote {out_path}")

    # Convenience name lists for enrich waves
    data_dir = ROOT / "data"
    for sev in ("empty", "clone", "thin"):
        names = sorted({r["name"] for r in by_name.values() if r["severity"] == sev and r["name"]})
        p = data_dir / f"deepdive_{sev}_names.txt"
        p.write_text("\n".join(names) + ("\n" if names else ""), encoding="utf-8")
        safe_print(f"wrote {p} ({len(names)})")


if __name__ == "__main__":
    main()
