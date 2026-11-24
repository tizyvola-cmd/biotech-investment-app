"""Backfill real inventor names onto Platforms desk patents.

Google institute ingest left ``inventors: []``, so the desk attached a stub
person named "Screened inventor". This script scrapes Google Patents HTML for
each stub-only filing, attaches real inventors, stores ``patent.inventors``,
and drops the stub link when real names land.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import platforms_desk as pd  # noqa: E402

STUB_NAME_RE = re.compile(r"^screened\s+inventor$", re.I)
CACHE_PATH = ROOT / "data" / "platforms_desk_inventor_cache.json"


def clean(value: str, limit: int = 120) -> str:
    import html as _html

    text = _html.unescape(re.sub(r"<[^>]+>", " ", value or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def inventors_from_html(page: str) -> list[str]:
    names: list[str] = []
    for chunk in re.findall(r'<dd itemprop="inventor"[^>]*>(.*?)</dd>', page, re.S):
        name = clean(chunk)
        if not name:
            continue
        # Title-case ALL CAPS EPO-style names
        if name.isupper():
            name = name.title()
        if name not in names:
            names.append(name)
    return names[:8]


def fetch_inventors(number: str, *, timeout: int = 40) -> list[str]:
    url = f"https://patents.google.com/patent/{number}/en"
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (compatible; SuperNova/1.0)",
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
        names = inventors_from_html(raw)
        if names:
            return names
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError):
        pass
    # VPS often gets Google 503 — fall back to EPO OPS biblio.
    try:
        return pd._inventors_from_ops(number)
    except Exception:
        return []


def load_cache() -> dict[str, list[str]]:
    if not CACHE_PATH.exists():
        return {}
    try:
        data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}
    out: dict[str, list[str]] = {}
    for key, value in (data or {}).items():
        if isinstance(value, list):
            out[str(key)] = [str(x) for x in value if str(x).strip()]
    return out


def save_cache(cache: dict[str, list[str]]) -> None:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


def is_stub_name(name: str) -> bool:
    return bool(STUB_NAME_RE.match(str(name or "").strip()))


def patent_uni_links(desk: dict) -> dict[str, tuple[dict, list[dict]]]:
    """patent number → (university, inventor rows that reference it)."""
    by_num: dict[str, tuple[dict, list[dict]]] = {}
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            for raw in inv.get("patentNumbers") or []:
                number = pd.normalize_patent_number(str(raw or ""))
                if not number:
                    continue
                cur = by_num.get(number)
                if cur is None:
                    by_num[number] = (uni, [inv])
                else:
                    cur[1].append(inv)
    return by_num


def strip_stub_links(uni: dict, number: str) -> None:
    inventors = list(uni.get("inventors") or [])
    kept = []
    for inv in inventors:
        if not isinstance(inv, dict):
            continue
        name = str(inv.get("name") or "")
        nums = [pd.normalize_patent_number(str(x)) for x in (inv.get("patentNumbers") or [])]
        nums = [n for n in nums if n]
        if is_stub_name(name):
            nums = [n for n in nums if n != number]
            inv["patentNumbers"] = nums
            # Drop empty stub people (no patents, no papers).
            if nums or inv.get("papers"):
                kept.append(inv)
            continue
        kept.append(inv)
    uni["inventors"] = kept


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="Max patents to fetch (0 = all stubs)")
    ap.add_argument("--sleep", type=float, default=0.35)
    ap.add_argument("--force", action="store_true", help="Re-fetch even when patent.inventors exists")
    args = ap.parse_args()

    desk = pd.load_desk()
    cache = load_cache()
    links = patent_uni_links(desk)
    patents = [p for p in (desk.get("patents") or []) if isinstance(p, dict)]

    todo: list[dict] = []
    for patent in patents:
        number = pd.normalize_patent_number(str(patent.get("number") or ""))
        if not number:
            continue
        existing = [str(x) for x in (patent.get("inventors") or []) if str(x).strip()]
        if existing and not args.force:
            # Still ensure university people are linked.
            uni_pair = links.get(number)
            if uni_pair:
                uni, invs = uni_pair
                real = [i for i in invs if not is_stub_name(str(i.get("name") or ""))]
                if not real:
                    todo.append(patent)
            continue
        uni_pair = links.get(number)
        if uni_pair:
            _uni, invs = uni_pair
            real = [i for i in invs if not is_stub_name(str(i.get("name") or ""))]
            if real and not args.force:
                patent["inventors"] = [str(i.get("name") or "") for i in real if i.get("name")]
                continue
        todo.append(patent)

    if args.limit:
        todo = todo[: args.limit]

    print(f"desk patents={len(patents)} todo={len(todo)} cache={len(cache)}", flush=True)

    fetched = 0
    attached = 0
    failed = 0
    for i, patent in enumerate(todo, 1):
        number = pd.normalize_patent_number(str(patent.get("number") or ""))
        names = cache.get(number) if not args.force else None
        if not names:
            try:
                names = fetch_inventors(number)
                cache[number] = names
                fetched += 1
                if fetched % 25 == 0:
                    save_cache(cache)
                    pd.save_desk(desk)
                    print(f"… checkpoint {i}/{len(todo)} fetched={fetched} attached={attached}", flush=True)
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
                failed += 1
                print(f"FAIL {number} {type(exc).__name__}", flush=True)
                time.sleep(max(args.sleep, 1.0))
                continue
            time.sleep(args.sleep)

        if not names:
            print(f"EMPTY {number}", flush=True)
            continue

        patent["inventors"] = names
        uni_pair = links.get(number)
        if not uni_pair:
            # Infer university from first matching owner / leave unlinked.
            print(f"NO_UNI {number} inventors={names[:3]}", flush=True)
            continue
        uni, _ = uni_pair
        for name in names:
            pd._attach_inventor(uni, name=name, patent_number=number)
            attached += 1
        strip_stub_links(uni, number)
        # Refresh link map entry after mutations
        links = patent_uni_links(desk)
        if i % 50 == 0:
            print(f"{i}/{len(todo)} {number} → {', '.join(names[:4])}", flush=True)

    save_cache(cache)
    pd.save_desk(desk)
    # Recount
    desk2 = pd.load_desk()
    stub_only = 0
    named = 0
    links2 = patent_uni_links(desk2)
    for patent in desk2.get("patents") or []:
        number = pd.normalize_patent_number(str(patent.get("number") or ""))
        pair = links2.get(number)
        if not pair:
            continue
        real = [i for i in pair[1] if not is_stub_name(str(i.get("name") or ""))]
        if real:
            named += 1
        else:
            stub_only += 1
    print(
        json.dumps(
            {
                "ok": True,
                "todo": len(todo),
                "fetched": fetched,
                "attachedLinks": attached,
                "failed": failed,
                "namedPatents": named,
                "stubOnlyPatents": stub_only,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
