"""Fill Platforms deep-dive researcher profiles from OpenAlex.

For every inventor on ``data/platforms_desk.json`` without a rich bio, resolve an
OpenAlex author (preferring the desk university), then store h-index, works
count and a bilingual bio under ``desk.profiles[inventorId]``.

Usage:
  py -u scripts/enrich_platforms_desk_profiles.py
  py -u scripts/enrich_platforms_desk_profiles.py --only-missing
  py -u scripts/enrich_platforms_desk_profiles.py --limit 20
  py -u scripts/enrich_platforms_desk_profiles.py --person firenze-casula-luca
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
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import platforms_desk as pd  # noqa: E402

UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"
_INST_CACHE: dict[str, str | None] = {}


def http_get(url: str, retries: int = 5) -> dict[str, Any] | None:
    delay = 1.5
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            body = ""
            try:
                body = exc.read().decode("utf-8", "replace")[:200]
            except Exception:
                pass
            if exc.code == 429:
                wait = 45.0 + attempt * 25.0
                print(f"  OpenAlex 429 — wait {wait:.0f}s", flush=True)
                time.sleep(wait)
                continue
            print(f"  WARN GET HTTP {exc.code}: {body}", flush=True)
            if attempt + 1 >= retries:
                return None
            time.sleep(delay)
            delay = min(delay * 1.8, 20)
        except Exception as exc:
            if attempt + 1 >= retries:
                print(f"  WARN GET fail {exc}", flush=True)
                return None
            time.sleep(delay)
            delay = min(delay * 1.8, 20)
    return None


def name_tokens(name: str) -> set[str]:
    return {t for t in re.findall(r"[a-zà-ÿ]{2,}", (name or "").casefold()) if t not in {"di", "de", "da", "del", "della", "van", "von"}}


def names_compatible(query: str, candidate: str) -> bool:
    q, c = name_tokens(query), name_tokens(candidate)
    if not q or not c:
        return False
    shared = q & c
    if len(shared) >= 2:
        return True
    if len(shared) == 1 and (len(q) <= 2 or len(c) <= 2):
        return True
    # Surname-first OPS style vs given-first OpenAlex
    if len(q) >= 2 and len(c) >= 2:
        return q <= c or c <= q
    return False


def resolve_institution_id(uni_name: str, country: str) -> str | None:
    key = f"{uni_name.casefold()}|{country.casefold()}"
    if key in _INST_CACHE:
        return _INST_CACHE[key]
    q = urllib.parse.quote(uni_name)
    data = http_get(f"https://api.openalex.org/institutions?search={q}&per_page=8")
    time.sleep(0.35)
    results = (data or {}).get("results") or [] if isinstance(data, dict) else []
    prefer = "GB" if country.lower() in ("uk", "gb") else ("IT" if country.lower() == "it" else None)
    chosen: str | None = None
    if prefer:
        for row in results:
            if row.get("country_code") == prefer:
                chosen = row.get("id")
                break
    if not chosen and results:
        chosen = results[0].get("id")
    _INST_CACHE[key] = chosen
    return chosen


def pick_author(name: str, *, uni_name: str, country: str) -> dict[str, Any] | None:
    inst = resolve_institution_id(uni_name, country)
    searches = [
        name,
        " ".join(reversed(name.split())) if len(name.split()) == 2 else name,
    ]
    # Drop middle initials noise: "Foppoli Anastasia A" → "Foppoli Anastasia"
    parts = name.split()
    if len(parts) >= 3 and len(parts[-1]) <= 2:
        searches.append(" ".join(parts[:-1]))

    candidates: list[dict[str, Any]] = []
    for q in searches:
        q = q.strip()
        if len(q) < 3:
            continue
        params = {"search": q, "per_page": "10"}
        if inst:
            oid = str(inst).rstrip("/").split("/")[-1]
            params["filter"] = f"affiliations.institution.id:{oid}"
        url = "https://api.openalex.org/authors?" + urllib.parse.urlencode(params)
        data = http_get(url)
        time.sleep(0.45)
        for row in (data or {}).get("results") or [] if isinstance(data, dict) else []:
            dn = str(row.get("display_name") or "")
            if names_compatible(name, dn):
                candidates.append(row)
        if candidates:
            break
        # Fallback without institution filter
        if inst:
            url2 = "https://api.openalex.org/authors?" + urllib.parse.urlencode(
                {"search": q, "per_page": "8"}
            )
            data2 = http_get(url2)
            time.sleep(0.45)
            for row in (data2 or {}).get("results") or [] if isinstance(data2, dict) else []:
                dn = str(row.get("display_name") or "")
                if not names_compatible(name, dn):
                    continue
                # Prefer country match when no institution filter hit
                last = row.get("last_known_institutions") or row.get("last_known_institution") or []
                if isinstance(last, dict):
                    last = [last]
                codes = {(x.get("country_code") or "") for x in last if isinstance(x, dict)}
                prefer = "GB" if country.lower() in ("uk", "gb") else ("IT" if country.lower() == "it" else "")
                if prefer and prefer not in codes and codes:
                    continue
                candidates.append(row)
            if candidates:
                break

    if not candidates:
        return None

    def score(row: dict[str, Any]) -> tuple[int, int, int]:
        stats = row.get("summary_stats") or {}
        h = int(stats.get("h_index") or 0)
        w = int(row.get("works_count") or 0)
        dn = str(row.get("display_name") or "")
        exact = 1 if name_tokens(name) == name_tokens(dn) else 0
        return (exact, h, w)

    candidates.sort(key=score, reverse=True)
    return candidates[0]


def topics_line(author: dict[str, Any], n: int = 4) -> str:
    names: list[str] = []
    for t in author.get("topics") or []:
        label = str((t or {}).get("display_name") or "").strip()
        if label and label not in names:
            names.append(label)
        if len(names) >= n:
            break
    return "; ".join(names)


def affiliation_line(author: dict[str, Any], fallback: str) -> str:
    last = author.get("last_known_institutions") or []
    if isinstance(last, dict):
        last = [last]
    for row in last:
        if isinstance(row, dict) and row.get("display_name"):
            return str(row["display_name"])
    single = author.get("last_known_institution")
    if isinstance(single, dict) and single.get("display_name"):
        return str(single["display_name"])
    return fallback


def build_profile(
    person: dict[str, Any],
    author: dict[str, Any] | None,
    *,
    patent_titles: dict[str, str],
) -> dict[str, Any]:
    uni = person["universityName"]
    patents = [str(x) for x in person.get("patentNumbers") or [] if x]
    papers = person.get("papers") or []
    patent_bits = []
    for num in patents[:3]:
        title = patent_titles.get(pd.normalize_patent_number(num), "")
        patent_bits.append(f"{num}" + (f" ({title[:70]})" if title else ""))
    paper_n = len(papers)

    if author:
        stats = author.get("summary_stats") or {}
        h_index = stats.get("h_index")
        works = author.get("works_count")
        oa_id = str(author.get("id") or "").rstrip("/").split("/")[-1]
        topics = topics_line(author)
        aff = affiliation_line(author, uni)
        orcid = str(author.get("orcid") or "").strip()
        display = str(author.get("display_name") or person["name"])
        en_parts = [
            f"{display} is matched on OpenAlex"
            + (f" ({oa_id})" if oa_id else "")
            + f" with a last known affiliation at {aff}."
        ]
        if topics:
            en_parts.append(f"Main OpenAlex topics: {topics}.")
        if h_index is not None or works is not None:
            en_parts.append(
                f"OpenAlex summary: h-index {h_index if h_index is not None else '—'} "
                f"across {works if works is not None else '—'} works."
            )
        if patent_bits:
            en_parts.append("Named inventor on this Platforms screen: " + "; ".join(patent_bits) + ".")
        elif paper_n:
            en_parts.append(
                f"Author on {paper_n} screened paper{'s' if paper_n != 1 else ''} on this Platforms desk."
            )
        en_parts.append("No named start-up is recorded on this desk.")
        it_parts = [
            f"{display} è associato su OpenAlex"
            + (f" ({oa_id})" if oa_id else "")
            + f" con affiliazione recente a {aff}."
        ]
        if topics:
            it_parts.append(f"Topic OpenAlex principali: {topics}.")
        if h_index is not None or works is not None:
            it_parts.append(
                f"Sintesi OpenAlex: h-index {h_index if h_index is not None else '—'} "
                f"su {works if works is not None else '—'} lavori."
            )
        if patent_bits:
            it_parts.append("Inventore nei filing di questo screening Platforms: " + "; ".join(patent_bits) + ".")
        elif paper_n:
            it_parts.append(
                f"Autore di {paper_n} paper screening su questo desk Platforms."
            )
        it_parts.append("Nessuna start-up nominata su questo desk.")
        if h_index is None:
            try:
                scripts = str(ROOT / "scripts")
                if scripts not in sys.path:
                    sys.path.insert(0, scripts)
                import enrich_sources_pubmed_scholar as scholar_src  # type: ignore

                scholar = scholar_src.fetch_google_scholar(str(person.get("name") or display))
                if isinstance(scholar, dict) and scholar.get("hIndex") is not None:
                    h_index = int(scholar["hIndex"])
                    if works is None and scholar.get("publications") is not None:
                        works = int(scholar["publications"])
                    via = str(scholar.get("via") or "scholar")
                    en_parts.append(f"h-index filled via Scholar stack ({via}).")
                    it_parts.append(f"h-index da Scholar stack ({via}).")
                    if scholar.get("profileHref"):
                        # kept below on profile
                        pass
            except Exception as exc:  # noqa: BLE001
                print(f"  scholar fill fail {person.get('id')}: {type(exc).__name__}", flush=True)
        profile: dict[str, Any] = {
            "openAlexId": oa_id,
            "hIndex": int(h_index) if h_index is not None else None,
            "works": int(works) if works is not None else None,
            "bio": {"en": " ".join(en_parts), "it": " ".join(it_parts)},
            "startups": [],
        }
        if orcid:
            oid = orcid.rstrip("/").split("/")[-1]
            profile["orcid"] = oid
        return profile

    # No OpenAlex match — try Google Scholar (SerpAPI/HTML) then Semantic Scholar.
    scholar_h = None
    scholar_works = None
    scholar_href = ""
    scholar_via = ""
    try:
        scripts = str(ROOT / "scripts")
        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        import enrich_sources_pubmed_scholar as scholar_src  # type: ignore

        scholar = scholar_src.fetch_google_scholar(str(person.get("name") or ""))
        if isinstance(scholar, dict):
            if scholar.get("hIndex") is not None:
                scholar_h = int(scholar["hIndex"])
            if scholar.get("publications") is not None:
                scholar_works = int(scholar["publications"])
            scholar_href = str(scholar.get("profileHref") or "")
            scholar_via = str(scholar.get("via") or "")
    except Exception as exc:  # noqa: BLE001
        print(f"  scholar fallback fail {person.get('id')}: {type(exc).__name__}", flush=True)

    # Still give a usable deep-dive bio.
    en = (
        f"{person['name']} appears on the Platforms desk at {uni} as an inventor/author "
        f"from the biweekly screen."
    )
    it = (
        f"{person['name']} compare sul desk Platforms presso {uni} come inventore/autore "
        f"dallo screening biweekly."
    )
    if patent_bits:
        en += " Named on: " + "; ".join(patent_bits) + "."
        it += " Presente su: " + "; ".join(patent_bits) + "."
    elif paper_n:
        en += f" Linked to {paper_n} screened paper(s)."
        it += f" Collegato a {paper_n} paper screening."
    if scholar_h is not None:
        src_label = (
            "Google Scholar"
            if scholar_via in ("serpapi", "html")
            else "Semantic Scholar (Google Scholar search link kept)"
        )
        en += f" h-index {scholar_h}" + (f" / {scholar_works} works" if scholar_works is not None else "") + f" via {src_label}."
        it += f" h-index {scholar_h}" + (f" / {scholar_works} lavori" if scholar_works is not None else "") + f" via {src_label}."
    else:
        en += " OpenAlex did not return a unique author match for this name at the desk university, so h-index and works stay blank."
        it += " OpenAlex non ha restituito un autore univoco per questo nome presso l’università del desk, quindi h-index e lavori restano vuoti."
    en += " No named start-up is recorded on this desk."
    it += " Nessuna start-up nominata su questo desk."
    profile = {
        "openAlexId": "",
        "hIndex": scholar_h,
        "works": scholar_works,
        "bio": {"en": en, "it": it},
        "startups": [],
    }
    if scholar_href:
        profile["profileHref"] = scholar_href
    if scholar_via:
        profile["scholarVia"] = scholar_via
    return profile


def profile_is_rich(profile: dict[str, Any] | None) -> bool:
    if not isinstance(profile, dict):
        return False
    bio = profile.get("bio") if isinstance(profile.get("bio"), dict) else {}
    en = str((bio or {}).get("en") or "").strip()
    if len(en) < 80:
        return False
    if en.startswith("Inventor / author"):
        return False
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--only-missing", action="store_true", default=True)
    ap.add_argument("--refresh-all", action="store_true", help="Rebuild every desk profile")
    ap.add_argument(
        "--unmatched-only",
        action="store_true",
        help="Only people whose profile has no OpenAlex id yet",
    )
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--person", default="", help="Only this inventor id")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    only_missing = not args.refresh_all and not args.unmatched_only

    desk = pd.load_desk()
    people = pd.list_desk_inventors(desk)
    profiles = dict(desk.get("profiles") or {})
    patent_titles = {
        pd.normalize_patent_number(str(p.get("number") or "")): str(p.get("title") or "")
        for p in desk.get("patents") or []
        if isinstance(p, dict)
    }

    if args.person:
        people = [p for p in people if p["id"] == args.person]
    if args.unmatched_only:
        people = [
            p
            for p in people
            if not str((profiles.get(p["id"]) or {}).get("openAlexId") or "").strip()
        ]
    elif only_missing:
        people = [p for p in people if not profile_is_rich(profiles.get(p["id"]))]
    if args.limit > 0:
        people = people[: args.limit]

    print(f"to enrich: {len(people)} (desk inventors={len(pd.list_desk_inventors(desk))})", flush=True)
    updated = 0
    matched = 0
    for i, person in enumerate(people, 1):
        print(f"[{i}/{len(people)}] {person['id']} · {person['name']} @ {person['universityName']}", flush=True)
        author = pick_author(
            person["name"],
            uni_name=person["universityName"],
            country=person.get("country") or "",
        )
        if author:
            matched += 1
            print(
                f"  → {(author.get('display_name') or '')} h={((author.get('summary_stats') or {}).get('h_index'))} works={author.get('works_count')}",
                flush=True,
            )
        else:
            print("  → no OpenAlex match", flush=True)
        profile = build_profile(person, author, patent_titles=patent_titles)
        if args.dry_run:
            print(f"  bio: {profile['bio']['en'][:160]}…", flush=True)
            continue
        profiles[person["id"]] = profile
        # Improve generic role when we have OpenAlex topics.
        if author:
            topics = topics_line(author, n=2)
            for uni in desk.get("universities") or []:
                for inv in uni.get("inventors") or []:
                    if str(inv.get("id")) != person["id"]:
                        continue
                    role = inv.get("role") if isinstance(inv.get("role"), dict) else {}
                    en_role = str((role or {}).get("en") or "")
                    if en_role.startswith("Inventor / author on a biweekly"):
                        label = topics.split(";")[0].strip() if topics else "Platform screening"
                        inv["role"] = {
                            "en": f"Inventor / author · {label}",
                            "it": f"Inventore / autore · {label}",
                        }
                    if author.get("id"):
                        inv["profileHref"] = str(author["id"])
        updated += 1
        if updated % 10 == 0:
            desk["profiles"] = profiles
            pd.save_desk(desk)

    if not args.dry_run:
        desk["profiles"] = profiles
        pd.save_desk(desk)

    rich = sum(1 for p in pd.list_desk_inventors() if profile_is_rich(profiles.get(p["id"])))
    total = len(pd.list_desk_inventors())
    print(
        f"DONE updated={updated} openalex_matched={matched} rich_profiles={rich}/{total}",
        flush=True,
    )
    missing = [p["id"] for p in pd.list_desk_inventors() if not profile_is_rich(profiles.get(p["id"]))]
    if missing:
        print(f"still thin/missing ({len(missing)}): " + ", ".join(missing[:25]), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
