#!/usr/bin/env python3
"""Replace non-English patent abstracts / VPs with English.

1) Prefer Google Patents /en abstract (full, not truncated).
2) If Google is down / non-EN only: translate the stored prose FR/DE/ES/IT → EN
   via MyMemory (free) so the desk stays readable.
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
sys.path.insert(0, str(ROOT / "scripts"))
import enrich_google_patents_pubmed as gp  # noqa: E402

DATASET = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"

FR_HINT = re.compile(
    r"\b(l['’]invention|la pr[eé]sente invention|l['’]utilisation|proc[eé]d[eé]|"
    r"biomarqueurs?|polyarthrite|concerne de[s]? |des lign[eé]es)\b",
    re.I,
)
DE_HINT = re.compile(r"\b(die vorliegende erfindung|die erfindung betrifft)\b", re.I)
ES_HINT = re.compile(r"\b(la presente invención|la invención se refiere)\b", re.I)
IT_HINT = re.compile(r"\b(la presente invenzione|l['’]invenzione riguarda)\b", re.I)
NON_EN = re.compile(
    FR_HINT.pattern + r"|" + DE_HINT.pattern + r"|" + ES_HINT.pattern + r"|" + IT_HINT.pattern,
    re.I,
)


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def lang_en(text: str) -> dict:
    t = re.sub(r"\s+", " ", (text or "")).strip()
    return {"en": t, "it": t}


def text_of(field) -> str:
    if isinstance(field, dict):
        return str(field.get("en") or field.get("it") or "").strip()
    return str(field or "").strip()


def needs_english(text: str) -> bool:
    t = (text or "").strip()
    if not t:
        return False
    if NON_EN.search(t):
        return True
    if len(t) >= 280 and re.search(r"\b[a-zàâäéèêëïîôùûüç]{1,2}$", t) and " " in t[-12:]:
        return True
    return False


def lang_pair(text: str) -> str:
    if DE_HINT.search(text):
        return "de|en"
    if ES_HINT.search(text):
        return "es|en"
    if IT_HINT.search(text):
        return "it|en"
    return "fr|en"


def chunk_for_translate(text: str, limit: int = 420) -> list[str]:
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= limit:
        return [text] if text else []
    parts = re.split(r"(?<=[.!?…])\s+", text)
    out: list[str] = []
    buf = ""
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if not buf:
            buf = part
        elif len(buf) + 1 + len(part) <= limit:
            buf = f"{buf} {part}"
        else:
            out.append(buf)
            buf = part
    if buf:
        out.append(buf)
    # Hard-split leftovers that still exceed the limit.
    final: list[str] = []
    for chunk in out:
        while len(chunk) > limit:
            cut = chunk[:limit].rsplit(" ", 1)[0]
            if len(cut) < 40:
                cut = chunk[:limit]
            final.append(cut.strip())
            chunk = chunk[len(cut) :].strip()
        if chunk:
            final.append(chunk)
    return final


def translate_gtx(text: str, pair: str) -> str:
    """Unofficial Google Translate endpoint (client=gtx). Chunked; no API key."""
    sl, _, tl = pair.partition("|")
    sl = sl or "fr"
    tl = tl or "en"
    chunks = chunk_for_translate(text, limit=900)
    translated: list[str] = []
    for chunk in chunks:
        url = "https://translate.googleapis.com/translate_a/single?" + urllib.parse.urlencode(
            {"client": "gtx", "sl": sl, "tl": tl, "dt": "t", "q": chunk}
        )
        req = urllib.request.Request(
            url, headers={"User-Agent": "Mozilla/5.0 (compatible; SuperNovaDesk/1.0)"}
        )
        data = None
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=45) as resp:
                    data = json.loads(resp.read().decode("utf-8", "replace"))
                break
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503):
                    wait = 4 * (attempt + 1)
                    log(f"  translate HTTP {e.code}, sleep {wait}s")
                    time.sleep(wait)
                    continue
                log(f"  translate HTTP fail: {e}")
                return ""
            except Exception as e:
                log(f"  translate HTTP fail: {e}")
                return ""
        if not data:
            return ""
        try:
            piece = "".join(part[0] for part in data[0] if part and part[0])
        except (TypeError, IndexError, KeyError):
            log("  translate parse fail")
            return ""
        piece = re.sub(r"\s+", " ", piece or "").strip()
        if not piece:
            return ""
        translated.append(piece)
        time.sleep(0.45)
    return re.sub(r"\s+", " ", " ".join(translated)).strip()


def translate_mymemory(text: str, pair: str) -> str:
    """Prefer gtx; keep name for call sites."""
    return translate_gtx(text, pair)


def translation_ok(source: str, translated: str) -> bool:
    """Accept EN output even if a residual FR/IT legalism remains."""
    if not translated or len(translated) < 40:
        return False
    src_hits = len(NON_EN.findall(source or ""))
    out_hits = len(NON_EN.findall(translated))
    if out_hits == 0:
        return True
    # Improved a lot vs source, and looks mostly English.
    if out_hits <= max(1, src_hits // 3) and re.search(
        r"\b(the|invention|method|comprising|patients|disease|treatment)\b",
        translated,
        re.I,
    ):
        return True
    return False


def fetch_en_abstract(pub: str, retries: int = 2) -> tuple[str, str]:
    pub = (pub or "").strip()
    if not pub:
        return "", ""
    url = f"https://patents.google.com/patent/{urllib.parse.quote(pub)}/en"
    raw = b""
    status = 0
    for attempt in range(retries):
        status, raw = gp.http_get(url, timeout=30)
        if status == 200 and raw:
            break
        if status in (0, 429, 500, 502, 503):
            time.sleep(1.5 * (attempt + 1))
            continue
        break
    if status != 200 or not raw:
        return "", ""
    page = raw.decode("utf-8", "replace")
    abs_txt = gp.abstract_text(page)
    if not abs_txt or gp.looks_non_english(abs_txt):
        return "", ""
    meta = re.search(r'itemprop="publicationNumber"[^>]*>(.*?)</', page, re.S | re.I)
    canon = gp.clean_full(meta.group(1)) if meta else pub
    return abs_txt, canon or pub


def resolve_by_title(title: str) -> tuple[str, str]:
    title = re.sub(r"\s+", " ", (title or "")).strip()
    if len(title) < 16:
        return "", ""
    short = " ".join(title.split()[:14])
    hits = gp.xhr_search(f'"{short}"')
    if not hits:
        return "", ""
    hit = gp.choose_hit(hits, title, "", [])
    if not hit:
        ranked = sorted(((gp.jaccard(title, h["title"]), h) for h in hits), reverse=True)
        if ranked and ranked[0][0] >= 0.55:
            hit = ranked[0][1]
    if not hit:
        return "", ""
    return fetch_en_abstract(hit["pub"])


def resolve_from_google(number: str, title: str) -> tuple[str, str]:
    candidates = []
    n = (number or "").strip()
    if n:
        candidates.append(n)
        if re.fullmatch(r"(?:WO|EP|US|CN|AU|GB|FR|IT)\d{6,14}", n, re.I):
            for suffix in ("A1", "A2", "B1", "B2", "A"):
                candidates.append(n + suffix)
    for pub in candidates:
        abs_txt, canon = fetch_en_abstract(pub)
        if abs_txt:
            return abs_txt, canon
    return resolve_by_title(title)


def extract_indication(title: str, abstract: str) -> str:
    blob = f"{title} {abstract}"
    m = re.search(
        r"\b((?:rheumatoid arthritis|psoriatic arthritis|osteoarthritis|"
        r"breast cancer|lung cancer|colorectal cancer|prostate cancer|"
        r"melanoma|glioblastoma|multiple sclerosis|crohn(?:'s)? disease|"
        r"ulcerative colitis|psoriasis|lupus|asthma|copd|"
        r"non[- ]small cell lung cancer|nsclc|triple[- ]negative breast cancer)"
        r"(?:\s+[a-z]+){0,4})\b",
        blob,
        re.I,
    )
    return m.group(1).strip() if m else ""


def walk_people(data: dict):
    for lane in data.get("lanes") or []:
        for node in lane.get("supply") or []:
            evidence = node.get("evidence") or {}
            if not isinstance(evidence, dict):
                continue
            for plat in evidence.values():
                if not isinstance(plat, dict):
                    continue
                for person in plat.get("people") or []:
                    yield person


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="Max unique titles (0=all)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument(
        "--translate-only",
        action="store_true",
        help="Skip Google Patents; translate stored non-EN prose to English",
    )
    ap.add_argument(
        "--try-google",
        action="store_true",
        help="Try Google Patents /en before translating (default off while GP is 503)",
    )
    args = ap.parse_args()
    try_google = args.try_google and not args.translate_only

    data = json.loads(DATASET.read_text(encoding="utf-8"))
    if not args.dry_run:
        bak = DATASET.with_suffix(".json.bak_en_fix")
        bak.write_text(DATASET.read_text(encoding="utf-8"), encoding="utf-8")
        log(f"backup {bak.name}")
    cache: dict[str, tuple[str, str, str]] = {}  # en_text, canon, source
    updated_prod = 0
    updated_pat = 0
    fetched = 0
    failed = 0
    via_google = 0
    via_translate = 0

    # title, number, source_text
    jobs: list[tuple[str, str, str]] = []
    seen: set[tuple[str, str]] = set()
    for person in walk_people(data):
        for prod in person.get("products") or []:
            vp = text_of(prod.get("valueProposition"))
            if not needs_english(vp):
                continue
            title = str(prod.get("name") or "").strip()
            nums = [str(s).strip() for s in (prod.get("sourcePatents") or []) if str(s).strip()]
            key = (title.lower(), nums[0].lower() if nums else "")
            if key in seen:
                continue
            seen.add(key)
            jobs.append((title, nums[0] if nums else "", vp))
        for pat in person.get("inventorPatents") or []:
            abs_txt = text_of(pat.get("abstract"))
            if not needs_english(abs_txt):
                continue
            title = str(pat.get("title") or "").strip()
            num = str(pat.get("publicationNumber") or pat.get("number") or "").strip()
            key = (title.lower(), num.lower())
            if key in seen or not title:
                continue
            seen.add(key)
            jobs.append((title, num, abs_txt))

    if args.limit:
        jobs = jobs[: args.limit]
    log(f"jobs={len(jobs)} try_google={try_google}")

    for i, (title, number, source) in enumerate(jobs, 1):
        ck = f"{number}|{title}".lower()
        if ck not in cache:
            log(f"[{i}/{len(jobs)}] {number or '—'} · {title[:70]}")
            abs_txt, canon, how = "", "", ""
            if try_google:
                abs_txt, canon = resolve_from_google(number, title)
                if abs_txt:
                    how = "google"
                    via_google += 1
            if not abs_txt and source:
                pair = lang_pair(source)
                log(f"  translate {pair} chars={len(source)}")
                abs_txt = translate_mymemory(source, pair)
                if abs_txt and translation_ok(source, abs_txt):
                    how = "translate"
                    via_translate += 1
                    canon = canon or number
                elif abs_txt:
                    log("  translate still non-EN — discard")
                    abs_txt = ""
            cache[ck] = (abs_txt, canon, how)
            fetched += 1
            if not abs_txt:
                failed += 1
                log("  FAIL")
            else:
                log(f"  OK via={how} len={len(abs_txt)}")
            time.sleep(0.4)
        abs_txt, canon, _how = cache[ck]
        if not abs_txt:
            continue
        for person in walk_people(data):
            for prod in person.get("products") or []:
                if str(prod.get("name") or "").strip().lower() != title.lower():
                    continue
                if not needs_english(text_of(prod.get("valueProposition"))):
                    continue
                if not args.dry_run:
                    prod["valueProposition"] = lang_en(abs_txt)
                    ind = extract_indication(title, abs_txt)
                    if ind and (
                        "not stated" in text_of(prod.get("indication")).lower()
                        or needs_english(text_of(prod.get("indication")))
                    ):
                        prod["indication"] = lang_en(ind)
                    if canon and prod.get("sourcePatents"):
                        cited = [str(s) for s in prod["sourcePatents"]]
                        if canon not in cited and not any(
                            re.sub(r"\W", "", canon).lower()
                            in re.sub(r"\W", "", c).lower()
                            for c in cited
                        ):
                            prod["sourcePatents"] = [canon] + cited
                updated_prod += 1
            for pat in person.get("inventorPatents") or []:
                if str(pat.get("title") or "").strip().lower() != title.lower():
                    continue
                if text_of(pat.get("abstract")) and not needs_english(
                    text_of(pat.get("abstract"))
                ):
                    continue
                if not args.dry_run:
                    if needs_english(text_of(pat.get("abstract"))) or not text_of(
                        pat.get("abstract")
                    ):
                        pat["abstract"] = lang_en(abs_txt)
                    if canon:
                        pat["publicationNumber"] = canon
                        pat["href"] = f"https://patents.google.com/patent/{canon}/en"
                updated_pat += 1

        # Checkpoint every 10 successful cache fills so a crash does not lose work.
        if not args.dry_run and fetched % 10 == 0:
            DATASET.write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            log(f"  checkpoint wrote ({fetched}/{len(jobs)})")

    if not args.dry_run:
        bak = DATASET.with_suffix(".json.bak_en_fix")
        if not bak.exists():
            # Keep first backup from the start of this run if missing.
            pass
        DATASET.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        log(f"wrote {DATASET}")

    log(
        f"done fetched={fetched} failed={failed} google={via_google} "
        f"translate={via_translate} products_touched={updated_prod} "
        f"patents_touched={updated_pat}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
