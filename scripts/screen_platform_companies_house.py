"""Watch newly incorporated UK biotech companies (Companies House).

Writes ``scripts/_platform_company_hits.json`` for biweekly ingest into
``data/platforms_desk.json`` → ``companies``.

Requires a free Companies House API key in the environment:
  COMPANIES_HOUSE_API_KEY=...

Usage:
  py -u scripts/screen_platform_companies_house.py
  py -u scripts/screen_platform_companies_house.py --days 60
  py -u scripts/screen_platform_companies_house.py --dry-run
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from platform_companies_house import (  # noqa: E402
    ch_api_key,
    ch_env,
    keep_company,
    row_to_hit,
    search_biotech_incorporations,
)

OUT = ROOT / "scripts" / "_platform_company_hits.json"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--days", type=int, default=45, help="Lookback window for incorporation date")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    key = ch_api_key()
    batch_id = date.today().isoformat()
    since = (date.today() - timedelta(days=max(args.days, 1))).isoformat()

    if len(key) < 8:
        print(
            "NO COMPANIES_HOUSE_API_KEY — set a free key from "
            "https://developer.company-information.service.gov.uk/ then re-run.",
            flush=True,
        )
        payload = {
            "asof": batch_id,
            "incorporatedFrom": since,
            "queries": 0,
            "hits": [],
            "note": "missing COMPANIES_HOUSE_API_KEY",
        }
        if not args.dry_run:
            OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print("WROTE empty stub →", OUT, flush=True)
        return 0

    print(
        f"Companies House search env={ch_env()} incorporated_from={since}",
        flush=True,
    )
    rows = search_biotech_incorporations(key=key, incorporated_from=since)
    print(f"raw rows={len(rows)}", flush=True)

    hits: list[dict] = []
    seen: set[str] = set()
    for row in rows:
        if not keep_company(row):
            continue
        hit = row_to_hit(row, batch_id=batch_id)
        if not hit:
            continue
        cid = str(hit.get("id") or "")
        if not cid or cid in seen:
            continue
        seen.add(cid)
        hits.append(hit)

    hits.sort(key=lambda h: str(h.get("incorporatedOn") or ""), reverse=True)
    print(f"kept={len(hits)} (SIC biotech ± platform-ish name)", flush=True)
    for hit in hits[:15]:
        print(
            f"  {hit.get('incorporatedOn')} {hit.get('companyNumber')} · {hit.get('name')} · "
            f"SIC {','.join(hit.get('sicCodes') or [])} · hints={hit.get('techHints')}",
            flush=True,
        )

    payload = {
        "asof": batch_id,
        "incorporatedFrom": since,
        "queries": 2,
        "hits": hits,
    }
    if args.dry_run:
        print("dry-run — not writing", OUT, flush=True)
        return 0
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("WROTE", len(hits), "→", OUT, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
