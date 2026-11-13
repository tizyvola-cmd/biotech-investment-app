"""Bridge desk companies → OPS filings (pa= cleaned company name).

Updates ``data/platforms_desk.json`` companies with patentNumbers / families /
indication hints when a public filing matches. Newcos often have 0 hits — that
is recorded via ``opsCheckedAt`` so we do not re-query every run.

Usage:
  py -u scripts/enrich_platforms_desk_companies_ops.py
  py -u scripts/enrich_platforms_desk_companies_ops.py --limit 40
  py -u scripts/enrich_platforms_desk_companies_ops.py --only-hinted
  py -u scripts/enrich_platforms_desk_companies_ops.py --fresh
"""
from __future__ import annotations

import argparse
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import platforms_desk as pd  # noqa: E402

# Broad therapeutics filter — Gate 2 needs A61P/CPC, not only delivery keywords.
# (Previous PLATFORM-only CQL explains most opsHitTotal=0 on techHints rows.)
THERAPEUTICS_CQL = (
    "("
    "ta=therapeut or ta=biotech or ta=pharma or ta=vaccine or ta=oncolog "
    "or ta=antibody or ta=peptide or ta=conjugat or ta all \"drug delivery\" "
    "or cpc=/low A61P or cpc=/low A61K or cpc=/low C07K or cpc=/low C12N "
    'or ta all "antibody drug" or ta=immunoconjugate or ta=nanobody '
    "or ta=sirna or ta=oligonucleotide or ta=protac or ta=degrader"
    ")"
)
PLATFORM_CQL = THERAPEUTICS_CQL  # backward-compatible name


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def ops_pa_needle(name: str) -> str:
    n = (name or "").casefold()
    n = re.sub(r"\b(limited|ltd\.?|plc|llp|inc\.?|corp\.?|corporation|company|co\.?)\b", " ", n)
    n = re.sub(r"[^a-z0-9\s]+", " ", n)
    n = re.sub(r"\s+", " ", n).strip()
    return n


def company_sort_key(row: dict[str, Any]) -> tuple:
    hints = 1 if row.get("techHints") else 0
    sic = set(str(x) for x in (row.get("sicCodes") or []))
    core = 1 if "72110" in sic else 0
    date_s = str(row.get("incorporatedOn") or "")
    return (-hints, -core, -len(date_s), date_s)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--limit", type=int, default=40, help="Max companies to query this run")
    ap.add_argument("--only-hinted", action="store_true", help="Only rows with techHints")
    ap.add_argument("--fresh", action="store_true", help="Re-query even if opsCheckedAt set")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    import enrich_patents_ops as ops
    from screen_platform_ops_patents import choose_family, match_families, search_biblio, stem

    ops._bootstrap_env()
    key, secret = ops.ops_credentials()
    if len(key) < 8 or len(secret) < 8:
        print("NO OPS CREDENTIALS — skip company patent bridge", flush=True)
        return 0

    client = ops.OpsClient(key, secret)
    # Gate 2: conservative — EPO robot throttle hits hard above ~3s bursts.
    client.min_interval = 5.5

    desk = pd.load_desk()
    companies = list(desk.get("companies") or [])
    queue = [c for c in companies if isinstance(c, dict)]
    if args.only_hinted:
        queue = [c for c in queue if c.get("techHints")]
    if not args.fresh:
        queue = [c for c in queue if not c.get("opsCheckedAt")]
    queue.sort(key=company_sort_key)
    if args.limit > 0:
        queue = queue[: args.limit]

    print(f"to query: {len(queue)} / desk={len(companies)}", flush=True)
    matched = 0
    by_id = {str(c.get("id")): c for c in companies if isinstance(c, dict)}

    for i, row in enumerate(queue, 1):
        cid = str(row.get("id") or "")
        name = str(row.get("name") or "")
        needle = ops_pa_needle(name)
        print(f"[{i}/{len(queue)}] {name} → pa=\"{needle}\"", flush=True)
        if len(needle) < 4:
            row["opsCheckedAt"] = _utc_now()
            row["opsNote"] = "name too short for OPS pa= query"
            continue
        needles = [needle]
        if needle.endswith(" uk") and len(needle) > 7:
            needles.append(needle[: -len(" uk")].strip())
        total = 0
        page: list[dict[str, Any]] = []
        used_needle = needle
        try:
            for cand in needles:
                cql = f'pa all "{cand}" and pd>=20180101 and {PLATFORM_CQL}'
                total, page = search_biblio(client, cql, 1, 12)
                used_needle = cand
                if total or page:
                    if cand != needle:
                        print(f"  retry pa=\"{cand}\" → total {total}", flush=True)
                    break
                if cand != needles[-1]:
                    time.sleep(0.3)
        except Exception as exc:
            print(f"  OPS err {exc}", flush=True)
            row["opsCheckedAt"] = _utc_now()
            row["opsNote"] = f"OPS error: {exc}"
            continue
        row["opsPaNeedle"] = used_needle
        patents: list[str] = []
        families: list[str] = []
        titles: list[str] = []
        cpcs: list[str] = []
        for hit in page:
            number = pd.normalize_patent_number(str(hit.get("number") or ""))
            if not number:
                continue
            title = str(hit.get("title") or "")
            abstract = str(hit.get("abstract") or "")
            blob = f"{title}\n{abstract}"
            found = match_families(blob)
            fam = choose_family(found) if found else None
            if number not in patents:
                patents.append(number)
            if fam and fam not in families:
                families.append(fam)
            if title and title not in titles:
                titles.append(title[:120])
            cl_list = list(hit.get("classifications") or [])
            # Search/biblio often omits CPC — one biblio fetch per hit when missing.
            if not cl_list and number:
                try:
                    full = client.biblio({"number": number})
                    if full:
                        cl_list = list(full.get("classifications") or [])
                        time.sleep(0.4)
                except Exception as exc:  # noqa: BLE001
                    print(f"  biblio CPC miss {number}: {exc}", flush=True)
            try:
                from gate2_evidence import normalize_cpc
            except Exception:  # noqa: BLE001
                normalize_cpc = lambda x: None  # type: ignore
            for raw_cl in cl_list:
                code = normalize_cpc(str(raw_cl))
                if code and code not in cpcs:
                    cpcs.append(code)
        row["opsCheckedAt"] = _utc_now()
        row["opsHitTotal"] = int(total or 0)
        row["patentNumbers"] = patents[:8]
        # Persist CPC/IPC into existing families[] (Gate 2 — no new top-level field).
        merged = list(row.get("families") or [])
        for fam in families:
            if fam not in merged:
                merged.append(fam)
        for code in cpcs:
            if code not in merged:
                merged.append(code)
        if merged:
            row["families"] = merged
        if titles:
            row["patentTitles"] = titles[:3]
            if not row.get("indication"):
                row["indication"] = {
                    "en": f"Linked filing(s): {titles[0]}",
                    "it": f"Filing collegato/i: {titles[0]}",
                }
            row["opsNote"] = (
                f"OPS pa hit total={total} kept={len(patents)} cpc={len(cpcs)}"
            )
        else:
            row["opsNote"] = f"OPS pa hit total={total} after therapeutics filter kept=0"
        if patents:
            matched += 1
            print(
                f"  → {len(patents)} patents (ops total {total}) cpc={cpcs[:6]}: {', '.join(patents[:4])}",
                flush=True,
            )
        else:
            print(f"  → none (ops total {total})", flush=True)
        by_id[cid] = row
        # Incremental save — avoid losing Gate 2 flags if OPS is killed mid-run.
        if not args.dry_run and i % 5 == 0:
            desk["companies"] = list(by_id.values())
            desk["companies"].sort(
                key=lambda r: str(r.get("incorporatedOn") or ""), reverse=True
            )
            pd.save_desk(desk)
            print(f"  checkpoint saved ({i}/{len(queue)})", flush=True)
        time.sleep(0.35)

    desk["companies"] = list(by_id.values())
    desk["companies"].sort(key=lambda r: str(r.get("incorporatedOn") or ""), reverse=True)
    if args.dry_run:
        print(f"dry-run matched={matched}/{len(queue)}", flush=True)
        return 0
    pd.save_desk(desk)
    print(f"saved matched={matched}/{len(queue)} → {pd.DATA_PATH}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
