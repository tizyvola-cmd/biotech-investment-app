"""Fill missing h-index for named paper authors via Scholar → Semantic Scholar."""
from __future__ import annotations

import importlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import platforms_desk as pd  # noqa: E402

src = importlib.import_module("enrich_sources_pubmed_scholar")
importlib.reload(src)

TARGETS = [
    "federico2-giuseppe-de-rosa",
    "federico2-arianna-de-chiara",
]


def main() -> None:
    desk = pd.load_desk()
    profiles = dict(desk.get("profiles") or {})
    people = {p["id"]: p for p in pd.list_desk_inventors(desk)}
    updated = 0
    for pid in TARGETS:
        person = people.get(pid)
        if not person:
            print("missing person", pid, flush=True)
            continue
        name = person["name"]
        print("fetch", pid, name, flush=True)
        # Prefer Semantic Scholar metrics; keep Google Scholar profile link.
        s2 = src.fetch_semantic_scholar(name)
        scholar = src.fetch_google_scholar(name)
        h = s2.get("hIndex")
        if h is None:
            h = scholar.get("hIndex")
        works = s2.get("publications")
        if works is None:
            works = scholar.get("publications")
        via = s2.get("via") or scholar.get("via")
        href = scholar.get("profileHref") or src.scholar_search_url(name)
        print("  s2", {k: s2.get(k) for k in ("hIndex", "publications", "via", "error")}, flush=True)
        print("  scholar", {k: scholar.get(k) for k in ("hIndex", "publications", "via")}, flush=True)
        prev = profiles.get(pid) if isinstance(profiles.get(pid), dict) else {}
        bio = prev.get("bio") if isinstance(prev.get("bio"), dict) else {"en": "", "it": ""}
        en = str(bio.get("en") or "").strip()
        it = str(bio.get("it") or "").strip()
        src_label = "Semantic Scholar + Google Scholar search"
        if h is not None:
            en = (
                f"{name} — h-index {h}"
                + (f" across {works} works" if works is not None else "")
                + f" ({src_label}). "
                + en
            ).strip()
            it = (
                f"{name} — h-index {h}"
                + (f" su {works} lavori" if works is not None else "")
                + f" ({src_label}). "
                + it
            ).strip()
        profiles[pid] = {
            **prev,
            "hIndex": int(h) if h is not None else prev.get("hIndex"),
            "works": int(works) if works is not None else prev.get("works"),
            "bio": {"en": en[:1200], "it": it[:1200]},
            "profileHref": href or prev.get("profileHref"),
            "scholarVia": via,
        }
        updated += 1
        print("  saved hIndex", profiles[pid].get("hIndex"), flush=True)
    desk["profiles"] = profiles
    pd.save_desk(desk)
    print(json.dumps({"ok": True, "updated": updated}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
