"""Enrich desk companies from public websites → vertical + indication.

Why platform dominates without this: Companies House names are often
``FOO THERAPEUTICS LTD`` with no disease token. The homepage / about copy
usually states oncology, CNS, cardio, etc.

Usage:
  py -u scripts/enrich_platforms_desk_company_websites.py --only-hinted --limit 40
  py -u scripts/enrich_platforms_desk_company_websites.py --limit 80
  py -u scripts/enrich_platforms_desk_company_websites.py --fresh --limit 20
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path = [
    str(ROOT),
    str(ROOT / "scripts"),
    *[p for p in sys.path if p not in {str(ROOT), str(ROOT / "scripts")}],
]

import platforms_desk as pd  # noqa: E402
from platform_company_web import classify_vertical, probe_website  # noqa: E402


def company_sort_key(row: dict[str, Any]) -> tuple:
    hints = 1 if row.get("techHints") else 0
    patents = 1 if row.get("patentNumbers") else 0
    date_s = str(row.get("incorporatedOn") or "")
    us = 0 if str(row.get("country") or "").lower() == "us" else 1
    return (us, -patents, -hints, -len(date_s), date_s)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--only-hinted", action="store_true")
    ap.add_argument("--fresh", action="store_true")
    ap.add_argument("--country", default="", help="Optional ISO filter (e.g. us)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    desk = pd.load_desk()
    companies = [c for c in (desk.get("companies") or []) if isinstance(c, dict)]
    queue = list(companies)
    country = (args.country or "").strip().lower()
    if country:
        queue = [c for c in queue if str(c.get("country") or "").lower() == country]
    if args.only_hinted:
        queue = [c for c in queue if c.get("techHints") or c.get("patentNumbers")]
    if not args.fresh:
        queue = [c for c in queue if not c.get("webCheckedAt")]
    queue.sort(key=company_sort_key)
    if args.limit > 0:
        queue = queue[: args.limit]

    print(f"to enrich web: {len(queue)} / desk={len(companies)}", flush=True)
    moved = 0
    found_site = 0

    for i, row in enumerate(queue, 1):
        name = str(row.get("name") or "")
        print(f"[{i}/{len(queue)}] {name}", flush=True)
        # Seed blob with patents we already linked
        seed = " ".join(
            [
                name,
                " ".join(str(x) for x in (row.get("patentTitles") or [])),
                str((row.get("indication") or {}).get("en") or ""),
            ]
        )
        seed_vertical = classify_vertical(seed)

        known_site = str(row.get("website") or "").strip()
        hit = probe_website(
            name,
            known_url=known_site or None,
            desk_country=str(row.get("country") or "") or None,
        )
        if str(hit.get("discovery") or "").startswith("rejected_hq:"):
            # Foreign HQ site was wrongly attached — clear contaminated web fields.
            row["website"] = None
            row.pop("webSnippet", None)
            if hit.get("rejectedWebsite"):
                row["rejectedWebsite"] = hit.get("rejectedWebsite")
                row["rejectedWebsiteHq"] = hit.get("rejectedHqCountry")
            print(
                f"  → rejected foreign HQ site ({hit.get('rejectedHqCountry')}) "
                f"{hit.get('rejectedWebsite')}",
                flush=True,
            )
        from datetime import datetime, timezone

        row["webCheckedAt"] = (
            datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        )
        if hit.get("website"):
            row["website"] = hit["website"]
            found_site += 1
        elif known_site:
            found_site += 1
        if hit.get("webText"):
            row["webSnippet"] = str(hit["webText"])[:1200]
        # Prefer disease vertical from web; never invent platform as silent fallback.
        web_vertical = str(hit.get("vertical") or "unknown")
        web_vsrc = str(hit.get("verticalSource") or "")
        vertical = web_vertical
        if web_vertical in ("platform", "unknown") and seed_vertical not in (
            "",
            "platform",
            "unknown",
        ):
            vertical = seed_vertical
        prev = str(row.get("vertical") or "")
        row["vertical"] = vertical
        if vertical == seed_vertical and seed_vertical not in ("", "platform", "unknown") and web_vertical in (
            "platform",
            "unknown",
        ):
            row["verticalSource"] = "disease_cue"
        elif web_vsrc in ("disease_cue", "platform_cue", "ateco", "none"):
            row["verticalSource"] = web_vsrc
        elif vertical == "platform":
            row["verticalSource"] = "platform_cue"
        elif vertical == "unknown":
            row["verticalSource"] = "none"
        else:
            row["verticalSource"] = "disease_cue"
        ind_en = str(hit.get("indicationEn") or "").strip()
        try:
            from platforms_desk_company_profile import _indication_is_scrap as _field_is_scrap
        except Exception:  # noqa: BLE001
            def _field_is_scrap(_v: Any) -> bool:  # noqa: ANN001
                return False

        if ind_en and not _field_is_scrap(ind_en):
            row["indication"] = {
                "en": ind_en,
                "it": ind_en,  # literal until IT translation pass
            }
        profile = hit.get("profile") if isinstance(hit.get("profile"), dict) else {}
        if profile:
            # Structured company card fields (team, tech, stage, funding, VP, IP, TA).
            # Never persist team/CV blurbs into indication/technology.
            for key in (
                "developmentStage",
                "therapeuticArea",
                "indications",
                "valueProposition",
                "technology",
                "ipSummary",
                "founders",
                "team",
                "investments",
                "investors",
                "totalRaised",
            ):
                val = profile.get(key)
                # Gate 1.5: never write technology / valueProposition when None.
                if val is None:
                    continue
                if not val:
                    continue
                if key in ("technology", "indication", "valueProposition") and _field_is_scrap(val):
                    continue
                row[key] = val
            if not row.get("therapeuticArea") and vertical and vertical not in (
                "platform",
                "unknown",
            ):
                row["therapeuticArea"] = vertical
            row["profileEnrichedAt"] = row["webCheckedAt"]
        # Drop already-persisted team bios mistaken for tech/indication.
        if _field_is_scrap(row.get("technology")):
            row.pop("technology", None)
        if _field_is_scrap(row.get("indication")):
            row.pop("indication", None)
        if _field_is_scrap(row.get("valueProposition")):
            row.pop("valueProposition", None)
        if prev != vertical and vertical not in ("platform", "unknown"):
            moved += 1
        stage = str(row.get("developmentStage") or "—")
        print(
            f"  → vertical={vertical} stage={stage} site={hit.get('website') or '—'} "
            f"via={hit.get('discovery')} ind={(ind_en[:70] + '…') if len(ind_en) > 70 else (ind_en or '—')} "
            f"team={len(row.get('team') or [])} investors={len(row.get('investors') or [])}",
            flush=True,
        )
        time.sleep(0.35)

    if args.dry_run:
        print(f"dry-run sites={found_site} disease_moves={moved}", flush=True)
        return 0
    desk["companies"] = companies
    pd.save_desk(desk)
    print(
        f"saved sites={found_site} disease_moves={moved} → {pd.DATA_PATH}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
