#!/usr/bin/env python3
"""
Bridge UKRI Gateway to Research IP outcomes → Next Gen Scout people.

GtR exposes ~5k intellectual-property outcomes (many with patentId) linked to
projects and people. Free, no key. OGL licence.

Usage:
  py -u scripts/enrich_patents_gtr.py --dry-run --limit-pages 2
  py -u scripts/enrich_patents_gtr.py --uk-only --max-patents 4
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
CACHE = ROOT / "data" / "gtr_patent_cache.json"

UK_INST_RE = re.compile(
    r"ucl|oxford|cambridge|imperial|king.?s|edinburgh|glasgow|manchester|"
    r"birmingham|leeds|nottingham|southampton|newcastle|cardiff|nhs|"
    r"queen.?s|crick|sanger|wellcome|uk dri|london|sheffield|bristol|"
    r"warwick|liverpool|durham|york|exeter|bath|reading|surrey|dundee|"
    r"aberdeen|st andrews|ulster|belfast|swansea|francis crick|babraham|"
    r"sanger institute|mrc\b|ukri|nihr",
    re.I,
)

GTR = "https://gtr.ukri.org/gtr/api"


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def norm_name(s: str) -> str:
    s = (s or "").lower()
    s = s.replace("\u2010", "-").replace("\u2011", "-").replace("\u2013", "-")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def gtr_get(path: str, retries: int = 3) -> dict | None:
    url = path if path.startswith("http") else f"{GTR}/{path.lstrip('/')}"
    url = url.replace("http://gtr.ukri.org", "https://gtr.ukri.org")
    delay = 1.5
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "Accept": "application/json",
                    "User-Agent": "SuperNovaDesk/1.0 (research; mailto:supernova-desk@proton.me)",
                },
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(delay)
                delay = min(delay * 1.8, 40)
                continue
            log(f"  GTR HTTP {e.code} {url}")
            return None
        except Exception as e:
            log(f"  GTR err {e}")
            time.sleep(delay)
            delay = min(delay * 1.8, 40)
    return None


def load_cache() -> dict:
    if CACHE.is_file():
        try:
            return json.loads(CACHE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(c: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def person_key_variants(first: str, surname: str) -> list[str]:
    first = (first or "").strip()
    surname = (surname or "").strip()
    out = []
    if first and surname:
        out.append(norm_name(f"{first} {surname}"))
        out.append(norm_name(f"{surname} {first}"))
        if " " in first:
            out.append(norm_name(f"{first.split()[0]} {surname}"))
        out.append(norm_name(f"{first[0]} {surname}"))
    return [x for x in out if x]


def to_desk_patent(ip: dict, person_name: str) -> dict:
    patent_id = (ip.get("patentId") or "").strip()
    title = (ip.get("title") or "").strip() or patent_id or "UKRI GtR IP"
    year = ip.get("yearProtectionGranted")
    try:
        year_i = int(year) if year not in (None, "") else None
    except Exception:
        year_i = None
    href = (ip.get("patentUrl") or "").strip()
    if not href and patent_id:
        href = (
            "https://worldwide.espacenet.com/patent/search?q=pn%3D"
            + urllib.parse.quote(patent_id)
        )
    prot = (ip.get("protection") or "").strip()
    note = f"UKRI GtR · {prot}" if prot else "UKRI GtR IP outcome"
    return {
        "title": title[:240],
        "year": year_i,
        "number": patent_id or "",
        "href": href or None,
        "by": person_name,
        "note": note[:180],
        "source": "gtr.ukri.org",
    }


def harvest_name_to_patents(
    *,
    max_pages: int | None,
    sleep_s: float,
    project_cache: dict,
) -> dict[str, list[dict]]:
    """Return norm_name → list of raw IP dicts (project people matched)."""
    first = gtr_get("outcomes/intellectualproperties?s=100&p=1")
    if not first:
        return {}
    total_pages = int(first.get("totalPages") or 1)
    if max_pages:
        total_pages = min(total_pages, max_pages)
    out: dict[str, list[dict]] = {}

    def ingest_page(payload: dict, page_i: int) -> None:
        items = payload.get("intellectualProperty") or []
        with_id = 0
        matched = 0
        for ip in items:
            if not (ip.get("patentId") or "").strip():
                continue
            with_id += 1
            links = (ip.get("links") or {}).get("link") or []
            proj_href = next((l.get("href") for l in links if l.get("rel") == "PROJECT"), None)
            if not proj_href:
                continue
            proj_id = proj_href.rstrip("/").split("/")[-1]
            if proj_id in project_cache:
                people = project_cache[proj_id]
            else:
                pdata = gtr_get(f"projects/{proj_id}/persons")
                people = []
                if pdata:
                    for person in pdata.get("person") or []:
                        people.append(
                            {
                                "first": person.get("firstName") or "",
                                "surname": person.get("surname") or "",
                                "keys": person_key_variants(
                                    person.get("firstName") or "",
                                    person.get("surname") or "",
                                ),
                            }
                        )
                project_cache[proj_id] = people
                time.sleep(sleep_s * 0.4)
            for person in people:
                for key in person["keys"]:
                    out.setdefault(key, []).append(ip)
                    matched += 1
        log(f"  page {page_i}/{total_pages}: ip={len(items)} patentId={with_id} name_links+={matched}")

    ingest_page(first, 1)
    for page in range(2, total_pages + 1):
        time.sleep(sleep_s)
        payload = gtr_get(f"outcomes/intellectualproperties?s=100&p={page}")
        if not payload:
            continue
        ingest_page(payload, page)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--uk-only", action="store_true", default=True)
    ap.add_argument("--all-institutes", action="store_true")
    ap.add_argument("--max-patents", type=int, default=4)
    ap.add_argument("--limit-pages", type=int, default=0, help="0 = all pages")
    ap.add_argument("--sleep", type=float, default=0.35)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    uk_only = args.uk_only and not args.all_institutes

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    cache = load_cache()
    project_cache = cache.setdefault("projects", {})
    name_index_cache = cache.get("name_to_ips")

    targets: list[tuple[str, dict]] = []
    seen: set[str] = set()
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            inst = node.get("institute") or ""
            if uk_only and not UK_INST_RE.search(inst):
                continue
            for ev in (node.get("evidence") or {}).values():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    name = (person.get("name") or "").strip()
                    key = norm_name(name)
                    if not key or key in seen:
                        continue
                    seen.add(key)
                    # Only fill empty dossiers unless --force (never clobber EPO OPS rows)
                    cur = person.get("inventorPatents") or []
                    if cur and not args.force:
                        continue
                    if cur and any(
                        (p.get("source") or "") not in ("gtr.ukri.org", "") for p in cur
                    ):
                        # keep non-GtR (e.g. EPO OPS) even with --force
                        continue
                    targets.append((inst, person))

    log(f"targets_empty_or_force={len(targets)} uk_only={uk_only} dry_run={args.dry_run}")
    if not targets:
        log("nothing to do")
        return

    if args.dry_run and not name_index_cache:
        log("dry-run without harvest cache — listing targets only")
        for i, (inst, person) in enumerate(targets[:15], 1):
            log(f"  [{i}] {inst[:40]} · {person.get('name')}")
        return

    if not name_index_cache or args.force or args.limit_pages:
        log("harvesting GtR IP → project people …")
        harvested = harvest_name_to_patents(
            max_pages=args.limit_pages or None,
            sleep_s=args.sleep,
            project_cache=project_cache,
        )
        # store compact: name → list of patentId/title/year/url
        compact: dict[str, list[dict]] = {}
        for k, ips in harvested.items():
            seen_pid: set[str] = set()
            rows = []
            for ip in ips:
                pid = (ip.get("patentId") or "").strip()
                if not pid or pid in seen_pid:
                    continue
                seen_pid.add(pid)
                rows.append(
                    {
                        "patentId": pid,
                        "title": ip.get("title") or "",
                        "yearProtectionGranted": ip.get("yearProtectionGranted"),
                        "patentUrl": ip.get("patentUrl") or "",
                        "protection": ip.get("protection") or ip.get("type") or "",
                    }
                )
            if rows:
                compact[k] = rows
        cache["name_to_ips"] = compact
        cache["projects"] = project_cache
        save_cache(cache)
        name_index = compact
        log(f"harvest names_with_ip={len(name_index)}")
    else:
        name_index = name_index_cache
        log(f"using cache names_with_ip={len(name_index)}")

    if args.dry_run:
        hits = 0
        for _inst, person in targets:
            key = norm_name(person.get("name") or "")
            if name_index.get(key):
                hits += 1
                log(f"  HIT {person.get('name')} → {len(name_index[key])} ip")
        log(f"dry-run hits={hits}/{len(targets)}")
        return

    applied = 0
    filled = 0
    for lane in scout.get("lanes") or []:
        for node in lane.get("supply") or []:
            inst = node.get("institute") or ""
            if uk_only and not UK_INST_RE.search(inst):
                continue
            for ev in (node.get("evidence") or {}).values():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    name = (person.get("name") or "").strip()
                    key = norm_name(name)
                    if not key:
                        continue
                    cur = person.get("inventorPatents") or []
                    if cur and not args.force:
                        continue
                    if cur and any(
                        (p.get("source") or "") not in ("gtr.ukri.org", "") for p in cur
                    ):
                        continue
                    raw = name_index.get(key) or []
                    if not raw:
                        continue
                    patents = [
                        to_desk_patent(ip, name) for ip in raw[: args.max_patents]
                    ]
                    person["inventorPatents"] = patents
                    person["patents"] = len(patents)
                    filled += 1
                    applied += 1

    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    save_cache(cache)
    log(f"done filled_people={filled} instances={applied} cache={CACHE}")


if __name__ == "__main__":
    main()
