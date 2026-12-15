"""Platforms desk runtime overlay — biweekly screen inserts + new-hit inbox.

Baseline curated patents/papers live in desktop-ui TypeScript.
This module persists *new* hits under ``data/platforms_desk.json`` (not git)
so the biweekly job can insert without rewriting the UI bundle.
"""
from __future__ import annotations

import json
import re
import sys
import threading
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "platforms_desk.json"
BASELINE_PATH = ROOT / "scripts" / "platforms_desk_baseline.json"

_LOCK = threading.RLock()

_EMPTY: dict[str, Any] = {
    "version": 1,
    "lastScreenAt": None,
    "lastBatchId": None,
    "patents": [],
    "papers": [],
    "universities": [],
    "newHits": [],
    # Deep-dive researcher cards (OpenAlex h-index / works / bio), keyed by inventor id.
    "profiles": {},
    # Newly incorporated biotech companies (UK Companies House watcher → later IT).
    "companies": [],
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _read_json(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        text = path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = path.read_text(encoding="utf-16")
        except (OSError, UnicodeDecodeError):
            return None
    except OSError:
        return None
    try:
        raw = json.loads(text)
    except json.JSONDecodeError:
        return None
    return raw if isinstance(raw, dict) else None


def load_baseline() -> dict[str, Any]:
    raw = _read_json(BASELINE_PATH) or {}
    return {
        "patentNumbers": [str(x) for x in (raw.get("patentNumbers") or [])],
        "paperHrefs": [str(x) for x in (raw.get("paperHrefs") or [])],
        "unis": list(raw.get("unis") or []),
    }


def load_desk() -> dict[str, Any]:
    with _LOCK:
        raw = _read_json(DATA_PATH)
        if not raw:
            return json.loads(json.dumps(_EMPTY))
        out = json.loads(json.dumps(_EMPTY))
        out.update({k: raw.get(k, out[k]) for k in out})
        out["patents"] = list(raw.get("patents") or [])
        out["papers"] = list(raw.get("papers") or [])
        out["universities"] = list(raw.get("universities") or [])
        out["newHits"] = list(raw.get("newHits") or [])
        out["companies"] = list(raw.get("companies") or [])
        profiles = raw.get("profiles") or {}
        out["profiles"] = profiles if isinstance(profiles, dict) else {}
        return out


def save_desk(desk: dict[str, Any]) -> None:
    with _LOCK:
        DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        payload = {**_EMPTY, **desk}
        tmp = DATA_PATH.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        tmp.replace(DATA_PATH)


def normalize_patent_number(number: str) -> str:
    n = re.sub(r"\s+", "", (number or "").upper())
    # Drop kind codes: WO2024052684A1 → WO2024052684
    n = re.sub(r"([A-Z]{2}\d{6,})[A-Z]\d?$", r"\1", n)
    return n


def known_patent_numbers(desk: dict[str, Any] | None = None) -> set[str]:
    desk = desk or load_desk()
    base = {normalize_patent_number(x) for x in load_baseline().get("patentNumbers") or []}
    runtime = {normalize_patent_number(str(p.get("number") or "")) for p in desk.get("patents") or []}
    return {x for x in base | runtime if x}


def known_paper_hrefs(desk: dict[str, Any] | None = None) -> set[str]:
    desk = desk or load_desk()
    base = {str(x).rstrip("/").lower() for x in load_baseline().get("paperHrefs") or []}
    runtime = {str(p.get("href") or "").rstrip("/").lower() for p in desk.get("papers") or []}
    return {x for x in base | runtime if x}


def unread_new_hits(desk: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    desk = desk or load_desk()
    return [h for h in (desk.get("newHits") or []) if isinstance(h, dict) and not h.get("seen")]


def _parse_day_iso(raw: str | None) -> date | None:
    """Parse YYYY-MM-DD (or YYYYMMDD). Year-only / padded dates are not day-precise → None."""
    s = str(raw or "").strip()
    if not s:
        return None
    digits = re.sub(r"\D", "", s)
    if len(digits) >= 8:
        try:
            return date(int(digits[:4]), int(digits[4:6]), int(digits[6:8]))
        except ValueError:
            return None
    return None


def _iso_within_days(iso: str | None, *, days: int = 14) -> bool:
    d = _parse_day_iso(iso)
    if d is None:
        return False
    return d >= date.today() - timedelta(days=days)


def hit_publication_iso(hit: dict[str, Any]) -> str | None:
    """Best day-precise publication / filing / incorporation date on a newHit."""
    kind = str(hit.get("kind") or "").lower()
    if kind == "company":
        for key in ("incorporatedOn", "incorporated_on", "detectedAt"):
            d = _parse_day_iso(str(hit.get(key) or ""))
            if d is not None:
                return d.isoformat()
        return None
    for key in (
        "publishedDate",
        "publication_date",
        "filingDate",
        "filing_date",
    ):
        d = _parse_day_iso(str(hit.get(key) or ""))
        if d is not None:
            return d.isoformat()
    return None


def _hit_in_fortnight(hit: dict[str, Any], *, days: int = 14) -> bool:
    """True when the opportunity was *published* (or incorporated) inside the biweekly window.

    Patents/papers: publishedDate / filingDate (day-precise). Companies: incorporatedOn.
    Historical backfill dumps are excluded. Year-only dates never qualify.
    """
    if hit.get("backfill"):
        return False
    pub = hit_publication_iso(hit)
    if pub:
        return _iso_within_days(pub, days=days)
    # Legacy company rows without incorporatedOn — fall back to detectedAt.
    if str(hit.get("kind") or "").lower() == "company":
        return _iso_within_days(str(hit.get("detectedAt") or ""), days=days)
    return False


def biweekly_notice(desk: dict[str, Any] | None = None) -> dict[str, Any]:
    """Fortnight new entries only (excl. bulk backfill), including seen so Patents can reopen."""
    desk = desk or load_desk()
    hits = [
        h
        for h in (desk.get("newHits") or [])
        if isinstance(h, dict) and _hit_in_fortnight(h)
    ]
    batch = str(desk.get("lastBatchId") or "")
    # Prefer the latest batch inside the window; else all fortnight hits.
    batch_hits = [h for h in hits if batch and h.get("batchId") == batch] or hits
    research = [h for h in batch_hits if h.get("kind") != "company"]
    startup_count = sum(1 for h in batch_hits if h.get("kind") == "company")
    return {
        "batchId": batch,
        "research": research,
        "startupCount": startup_count,
    }


def ack_new_hits(*, hit_ids: list[str] | None = None, batch_id: str | None = None, all_unread: bool = False) -> dict[str, Any]:
    desk = load_desk()
    hits = list(desk.get("newHits") or [])
    wanted = {str(x) for x in (hit_ids or [])}
    changed = 0
    for hit in hits:
        if not isinstance(hit, dict) or hit.get("seen"):
            continue
        if all_unread or (batch_id and hit.get("batchId") == batch_id) or (wanted and str(hit.get("id") or "") in wanted):
            hit["seen"] = True
            hit["seenAt"] = _utc_now()
            changed += 1
    desk["newHits"] = hits
    save_desk(desk)
    return {"ok": True, "acked": changed, "remaining": len(unread_new_hits(desk))}


def slug_token(value: str) -> str:
    text = (
        (value or "")
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text or "person"


def _slug_uni_id(name: str, place: str = "") -> str:
    base = slug_token(name)
    # Prefer compact city ids when the name is a long Italian/UK title.
    place_slug = slug_token(place)
    if place_slug and place_slug not in base and len(base) > 24:
        return place_slug
    # Common shortenings
    for needle, short in (
        ("cambridge", "cambridge"),
        ("oxford", "oxford"),
        ("imperial", "imperial"),
        ("liverpool", "liverpool"),
        ("edinburgh", "edinburgh"),
        ("birmingham", "birmingham"),
        ("manchester", "manchester"),
        ("glasgow", "glasgow"),
        ("nottingham", "nottingham"),
        ("bristol", "bristol"),
        ("newcastle", "newcastle"),
        ("southampton", "southampton"),
        ("cardiff", "cardiff"),
        ("dundee", "dundee"),
        ("queen-mary", "qmul"),
        ("ucl", "ucl"),
        ("college-london", "ucl"),
        ("francis-crick", "crick"),
        ("king-s-college", "kcl"),
        ("padova", "padova"),
        ("bologna", "bologna"),
        ("milano", "milano"),
        ("torino", "torino"),
        ("siena", "siena"),
        ("pisa", "pisa"),
        ("sapienza", "sapienza"),
        ("federico", "federico2"),
        ("firenze", "firenze"),
        ("genova", "genova"),
        ("tecnologia", "iit"),
        ("chieti", "chieti"),
        ("annunzio", "chieti"),
        ("catanzaro", "catanzaro"),
        ("aquila", "laquila"),
        ("pavia", "pavia"),
        ("parma", "parma"),
        ("verona", "verona"),
        ("raffaele", "sanraffaele"),
    ):
        if needle in base:
            return short
    return base or place_slug or "institute"


def _ops_assignees():
    try:
        from platform_universities import OPS_ASSIGNEES  # type: ignore

        return OPS_ASSIGNEES
    except ImportError:
        scripts = str(ROOT / "scripts")
        import sys

        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        try:
            from platform_universities import OPS_ASSIGNEES  # type: ignore

            return OPS_ASSIGNEES
        except ImportError:
            return []


def uni_id_for_name(name: str, *, soft: bool = True) -> str | None:
    want = (name or "").casefold().strip()
    if not want:
        return None
    for uni in load_baseline().get("unis") or []:
        if str(uni.get("name") or "").casefold() == want:
            return str(uni.get("id") or "") or None
    for uni in load_desk().get("universities") or []:
        if str(uni.get("name") or "").casefold() == want:
            return str(uni.get("id") or "") or None
    for _country, city, desk, _cql, needles in _ops_assignees():
        if desk.casefold() == want:
            return _slug_uni_id(desk, city)
        if soft and any(len(n) >= 5 and n in want for n in needles):
            return _slug_uni_id(desk, city)
    return None


def uni_id_for_paper_institution(name: str) -> str | None:
    """Stricter than patent assignee match — exact desk name or long unique needle."""
    want = (name or "").casefold().strip()
    if not want:
        return None
    exact = uni_id_for_name(name, soft=False)
    if exact:
        return exact
    # Accept only distinctive needles (≥8 chars) to avoid "milan"/"oxford" false friends.
    for _country, city, desk, _cql, needles in _ops_assignees():
        if any(len(n) >= 8 and n in want for n in needles):
            return _slug_uni_id(desk, city)
        # Full desk name contained in institution string
        if len(desk) >= 12 and desk.casefold() in want:
            return _slug_uni_id(desk, city)
    return None


def _short_en(title: str) -> str:
    t = re.sub(r"\s+", " ", (title or "").strip())
    if len(t) <= 42:
        return t or "Platform hit"
    return t[:39].rstrip() + "…"


def _owner_norm(name: str) -> str:
    """Compare key: strip accents/suffixes, expand OPS abbrevs, sort tokens."""
    import unicodedata

    s = unicodedata.normalize("NFKD", name)
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).casefold()
    s = re.sub(
        r"\b(limited|ltd\.?|s\.?r\.?l\.?|gmbh|inc\.?|corp\.?|corporation|llc|plc|co\.?|company)\b",
        " ",
        s,
    )
    s = re.sub(r"\buniv(?:ersit[eéaay]\w*)?\b", "university", s)
    s = re.sub(r"\bdegli studi(?: di)?\b", " ", s)
    s = re.sub(r"\bentpr\b", "enterprise", s)
    s = re.sub(r"\bconsiglio nazionale(?: delle)? ricerche\b", "cnr", s)
    s = re.sub(r"\bcentre nat rech scient\b", "cnrs", s)
    s = re.sub(r"\binst nat sante rech med\b", "inserm", s)
    stop = {"the", "of", "di", "de", "la", "le", "del", "della", "and", "und", "fur", "für"}
    tokens = [
        t
        for t in re.findall(r"[a-z0-9]{3,}", s)
        if t not in stop and not t.isdigit()
    ]
    return "".join(sorted(tokens))


def clean_owners(applicants: list[Any] | None) -> list[str]:
    """De-dupe applicants (UNI MILANO [IT] vs Università degli Studi di Milano)."""
    items: list[str] = []
    for raw in applicants or []:
        name = re.sub(r"\s*\[[A-Z]{2}\]\s*$", "", str(raw or "")).strip()
        name = re.sub(r"\s+", " ", name)
        if name:
            items.append(name)
    # Prefer longer / accented display forms first.
    keep: list[str] = []
    norms: list[str] = []
    for name in sorted(set(items), key=lambda s: (-len(s), s.casefold())):
        norm = _owner_norm(name)
        if len(norm) < 4:
            continue
        if any(norm in other or other in norm for other in norms if min(len(norm), len(other)) >= 6):
            continue
        keep.append(name)
        norms.append(norm)
    return keep


_INDICATION_HINTS: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"\bcolon\b|colorectal|ulcerative colitis|\bcrohn|\bibd\b", re.I), "Colon / GI tract", "Colon / tratto GI"),
    (re.compile(r"\bcancer\b|tumou?r|oncolog|neoplasm|carcinoma|melanoma|leukem", re.I), "Cancer / oncology", "Cancro / oncologia"),
    (re.compile(r"inflammat", re.I), "Inflammatory disease", "Malattia infiammatoria"),
    (re.compile(r"infecti|antiviral|antibacter|antimicro", re.I), "Infectious disease", "Malattia infettiva"),
    (re.compile(r"neurodegener|alzheimer|parkinson|CNS|central nervous", re.I), "CNS / neurodegeneration", "SNC / neurodegenerazione"),
    (re.compile(r"cardiovascul|atherosclero|heart failure|myocardial", re.I), "Cardiovascular", "Cardiovascolare"),
    (re.compile(r"\bdiabet|\bmetabolic\b|obesity|NASH|NAFLD", re.I), "Metabolic disease", "Malattia metabolica"),
    (re.compile(r"autoimmun|rheumatoid|lupus|psoria", re.I), "Autoimmune disease", "Malattia autoimmune"),
    (re.compile(r"vaccine|immunis|immuniz", re.I), "Vaccines / immunization", "Vaccini / immunizzazione"),
]

_USE_PHRASE_RE = re.compile(
    r"(?:treat(?:ment|ing)?(?:\s+of)?|prevent(?:ion|ing)?(?:\s+of)?|therap(?:y|eutic use)?"
    r"|for use in(?: the)?|useful (?:in|for)|indicated for|method of treating)\s+"
    r"([^.;]{6,140})",
    re.I,
)


def indication_from_text(*, title: str, abstract: str) -> dict[str, str]:
    blob = f"{title}\n{abstract}".strip()
    m = _USE_PHRASE_RE.search(blob)
    if m:
        phrase = finish_prose(re.sub(r"\s+", " ", m.group(1)).strip(" ,;:"))
        if len(phrase) >= 6:
            phrase = prose_clip(phrase, max_chars=320, max_sentences=2)
            return {"en": phrase, "it": phrase}
    for pat, en, it in _INDICATION_HINTS:
        if pat.search(blob):
            return {
                "en": f"{en} — inferred from title/abstract; no stronger use claim parsed.",
                "it": f"{it} — inferita da titolo/abstract; nessuna indicazione più specifica parsata.",
            }
    if abstract:
        return {
            "en": "No named disease in the abstract — platform / composition filing; review claims.",
            "it": "Nessuna malattia nominata nell’abstract — filing di piattaforma / composizione; rivedi i claim.",
        }
    return {
        "en": "Indication not stated in the screened abstract.",
        "it": "Indicazione non dichiarata nell’abstract screening.",
    }


def finish_prose(text: str) -> str:
    """Drop trailing ellipsis / stubs; end on a complete sentence (no mid-word cuts)."""
    s = re.sub(r"\s+", " ", str(text or "").strip())
    if not s:
        return ""
    had_ellipsis = bool(re.search(r"(?:\.{3,}|…+)\s*$", s))
    s = re.sub(r"(?:\s*\.{3,}|…+)\s*$", "", s).rstrip(" ,;:-")
    if not s:
        return ""
    if re.search(r'[.!?]$', s):
        return s
    # Drop truncated stubs (single letter, "wher", hanging claim verbs).
    s = re.sub(
        r"\s+(?:wher(?:e(?:in)?)?|antib(?:ody)?|directed|having|wherein|said|"
        r"comprising|including|starting|generated|using|and|or|to|from|"
        r"[a-z]{1,3})$",
        "",
        s,
        flags=re.I,
    ).rstrip(" ,;:-")
    # Cut unfinished trailing clause after last comma (claim / abstract dumps).
    if "," in s and not re.search(r'[.!?]$', s):
        head, tail = s.rsplit(",", 1)
        tail = tail.strip()
        if tail and (
            len(tail) < 48
            or re.match(
                r"^(?:wherein|having|directed|starting|generated|using|said|and|or)\b",
                tail,
                re.I,
            )
            or not re.search(r"[.!?]$", tail)
            and len(tail.split()) <= 8
            and had_ellipsis
        ):
            # Prefer dropping a clearly truncated last clause.
            if len(tail) < 90 or had_ellipsis or re.match(
                r"^(?:wherein|having|directed|starting|generated|using|said)\b",
                tail,
                re.I,
            ):
                s = head.rstrip(" ,;:-")
    last = max(s.rfind("."), s.rfind("!"), s.rfind("?"))
    if last >= 24:
        tail = s[last + 1 :].strip()
        if had_ellipsis or (tail and len(tail) < 80 and not re.search(r"[.!?]$", tail)):
            return s[: last + 1].strip()
    s = s.rstrip(" ,;:-")
    if s and not re.search(r'[.!?]$', s):
        # Close a finished-looking phrase so cards never trail mid-sentence.
        s = f"{s}."
    return s


def prose_clip(
    text: str,
    *,
    max_chars: int = 1200,
    max_sentences: int | None = None,
) -> str:
    """Keep whole sentences. Never mid-word cuts and never ``…`` / ``...``."""
    body = finish_prose(re.sub(r"\s+", " ", str(text or "").strip()))
    if not body:
        return ""
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", body) if p.strip()]
    if not parts:
        parts = [body]
    # One oversize sentence: keep it whole (no char slice, no ellipsis).
    if len(parts) == 1:
        return finish_prose(parts[0])
    out: list[str] = []
    for part in parts:
        candidate = f"{' '.join(out)} {part}".strip() if out else part
        if out and len(candidate) > max_chars:
            break
        out.append(part)
        if max_sentences and len(out) >= max_sentences:
            break
        if len(" ".join(out)) >= max_chars:
            break
    return finish_prose(" ".join(out))


def claims_from_abstract(*, title: str, abstract: str) -> dict[str, str]:
    body = (abstract or title or "").strip()
    first = prose_clip(body, max_chars=2000, max_sentences=2) if body else title
    first = finish_prose(first or title)
    return {
        "en": f"Subject matter (from abstract — claim text pending OPS): {first}",
        "it": f"Oggetto (da abstract — testo claim in attesa OPS): {first}",
    }


def patent_card_fields_from_hit(hit: dict[str, Any]) -> dict[str, Any]:
    """Structured card fields shared by ingest and desk re-enrichment."""
    title = str(hit.get("title") or hit.get("number") or "").strip()
    abstract = str(hit.get("abstract") or "").strip()
    filing_year = 0
    for key in ("priority_year", "filingYear", "filing_year"):
        try:
            filing_year = int(hit.get(key) or 0)
        except (TypeError, ValueError):
            filing_year = 0
        if filing_year >= 1980:
            break
    filing_date = str(hit.get("filingDate") or hit.get("filing_date") or "").strip() or None
    owners = clean_owners(hit.get("applicants") or hit.get("owners") or [])
    claims_raw = hit.get("claims")
    if isinstance(claims_raw, dict) and (claims_raw.get("en") or claims_raw.get("it")):
        claims = {
            "en": str(claims_raw.get("en") or claims_raw.get("it") or "").strip(),
            "it": str(claims_raw.get("it") or claims_raw.get("en") or "").strip(),
        }
    elif isinstance(claims_raw, str) and claims_raw.strip():
        txt = prose_clip(claims_raw.strip(), max_chars=2500, max_sentences=6)
        claims = {"en": txt, "it": txt}
    else:
        claims = claims_from_abstract(title=title, abstract=abstract)
    out: dict[str, Any] = {
        "owners": owners,
        "indication": indication_from_text(title=title, abstract=abstract),
        "claims": claims,
    }
    if filing_year >= 1980:
        out["filingYear"] = filing_year
        out["ipLifeTo"] = filing_year + 20
    if filing_date:
        out["filingDate"] = filing_date
    return out


def patent_from_ops_hit(hit: dict[str, Any], *, batch_id: str) -> dict[str, Any]:
    number = normalize_patent_number(str(hit.get("number") or ""))
    title = str(hit.get("title") or number).strip()
    abstract = str(hit.get("abstract") or "").strip()
    family = str(hit.get("family") or "").strip()
    year = int(hit.get("year") or hit.get("priority_year") or date.today().year)
    published = _parse_day_iso(
        str(hit.get("publishedDate") or hit.get("publication_date") or "")
    )
    if published:
        year = published.year
    tech = prose_clip(abstract, max_chars=1800, max_sentences=3) if abstract else title
    card = patent_card_fields_from_hit(hit)
    spinoff_ids: list[str] = []
    for raw in list(hit.get("spinoffIds") or []) + ([hit.get("spinoffId")] if hit.get("spinoffId") else []):
        sid = str(raw or "").strip()
        if sid and sid not in spinoff_ids:
            spinoff_ids.append(sid)
    # Also tag from applicant text when the seed list knows the company.
    try:
        from platform_spinoffs import match_spinoff_ids  # type: ignore

        for sid in match_spinoff_ids(*(card.get("owners") or []), title):
            if sid not in spinoff_ids:
                spinoff_ids.append(sid)
    except Exception:
        pass
    source = str(hit.get("source") or "").strip()
    note_en = f"Auto-ingested {batch_id} from Platforms biweekly screen."
    note_it = f"Inserito automaticamente {batch_id} dallo screening biweekly Platforms."
    if source == "spinoff_ops" or spinoff_ids:
        note_en = f"Auto-ingested {batch_id} from Platforms spin-off / uni screen."
        note_it = f"Inserito automaticamente {batch_id} dallo screening spin-off / uni Platforms."
    inventor_names = _pick_university_inventors(hit)
    inventor_names = [n for n in inventor_names if not re.match(r"^screened\s+inventor$", n, re.I)]
    return {
        "number": number,
        "year": year,
        "title": title,
        "short": {"en": _short_en(title), "it": _short_en(title)},
        "href": f"https://patents.google.com/patent/{number}",
        "families": [family] if family else [],
        "technology": {"en": tech, "it": tech},
        "indication": card["indication"],
        "valueProposition": {
            "en": (
                prose_clip(abstract, max_chars=1600, max_sentences=4)
                if abstract
                else title
            ),
            "it": (
                prose_clip(abstract, max_chars=1600, max_sentences=4)
                if abstract
                else title
            ),
        },
        "claims": card["claims"],
        "owners": card.get("owners") or [],
        **({"inventors": inventor_names} if inventor_names else {}),
        **({"spinoffIds": spinoff_ids} if spinoff_ids else {}),
        **({"filingYear": card["filingYear"]} if card.get("filingYear") else {}),
        **({"ipLifeTo": card["ipLifeTo"]} if card.get("ipLifeTo") else {}),
        **({"filingDate": card["filingDate"]} if card.get("filingDate") else {}),
        **({"publishedDate": published.isoformat()} if published else {}),
        "note": {
            "en": note_en,
            "it": note_it,
        },
    }


_PAPER_TECH_RE = re.compile(
    r"linker|lipid nanoparticle|\blnp\b|liposome|pegylat|cleavable|"
    r"payload|sirna|antisense oligonucleotide|polymersome|micelle|"
    r"brain.?blood|blood.?brain|transcytosis|endosomal|exosome|protac|"
    r"galnac|morpholino|formulation|site-specific conjugat|"
    r"drug delivery|gene delivery|rna delivery",
    re.I,
)
_CONJUGATE_TECH_RE = re.compile(
    r"linker|payload|platform|site-specific|cleavable|conjugat(?:ion|e) chemistry|"
    r"\bdar\b|stoichiometr|homogeneous conjugat|thiol|click chemistry",
    re.I,
)


def paper_is_platform_tech(hit: dict[str, Any]) -> bool:
    """Reach mode: any screened paper tied to an IT/UK screen institute is kept.

    Title-tech filters used to drop clinical reviews; the desk now prefers
    coverage and lets the biweekly popup scroll the full list.
    """
    _ = hit
    return True


def _paper_author_ends(authors: Any) -> tuple[str, str]:
    names: list[str] = []
    if isinstance(authors, list):
        for author in authors:
            if isinstance(author, dict) and author.get("name"):
                names.append(str(author["name"]).strip())
            elif isinstance(author, str) and author.strip():
                names.append(author.strip())
    elif isinstance(authors, str) and authors.strip():
        names = [part.strip() for part in authors.split(",") if part.strip()]
    if not names:
        return "", ""
    if len(names) == 1:
        return names[0], names[0]
    return names[0], names[-1]


def paper_from_hit(hit: dict[str, Any], *, batch_id: str) -> dict[str, Any]:
    href = str(hit.get("href") or "").strip()
    title = str(hit.get("title") or href).strip()
    year = int(hit.get("year") or date.today().year)
    venue = str(hit.get("venue") or hit.get("doi") or "Screened paper").strip()
    abstract = str(hit.get("abstract") or "").strip()
    # Keep ingest provenance out of the abstract field. Deep-dive cards read abstract first.
    note = {
        "en": abstract[:500] if abstract else "",
        "it": abstract[:500] if abstract else "",
    }
    if not abstract:
        # Provenance only — UI must not treat this as the paper abstract.
        note = {
            "en": f"Auto-ingested {batch_id} from Platforms biweekly paper screen.",
            "it": f"Inserito automaticamente {batch_id} dallo screening paper biweekly.",
        }
    authors = hit.get("authors") or []
    first_author = str(hit.get("firstAuthor") or "").strip()
    corresponding = str(hit.get("correspondingAuthor") or "").strip()
    if not first_author or not corresponding:
        ends = _paper_author_ends(authors)
        first_author = first_author or ends[0]
        corresponding = corresponding or ends[1]
    published = str(hit.get("publishedDate") or hit.get("publication_date") or "").strip()
    if not published and year:
        published = f"{year}-01-01"
    citations = hit.get("citations", hit.get("cited_by_count"))
    try:
        citations_n = int(citations) if citations is not None and str(citations) != "" else None
    except (TypeError, ValueError):
        citations_n = None
    impact = hit.get("impactFactor", hit.get("impact_factor"))
    try:
        impact_n = float(impact) if impact is not None and str(impact) != "" else None
    except (TypeError, ValueError):
        impact_n = None
    return {
        "year": year,
        "title": title,
        "venue": venue,
        "href": href,
        "note": note,
        "family": str(hit.get("family") or "").strip(),
        "authors": authors,
        "university": hit.get("university") or hit.get("institution"),
        "place": hit.get("place") or hit.get("city"),
        "country": hit.get("country"),
        "abstract": abstract,
        "firstAuthor": first_author,
        "correspondingAuthor": corresponding,
        "publishedDate": published,
        "citations": citations_n,
        "impactFactor": impact_n,
    }


def _ensure_university(
    desk: dict[str, Any],
    *,
    uni_id: str,
    name: str,
    country: str,
    place: str,
) -> dict[str, Any]:
    unis = list(desk.get("universities") or [])
    for uni in unis:
        if str(uni.get("id")) == uni_id:
            return uni
    # Prefer baseline metadata
    for base in load_baseline().get("unis") or []:
        if str(base.get("id")) == uni_id:
            row = {
                "id": uni_id,
                "name": str(base.get("name") or name),
                "country": str(base.get("country") or country),
                "place": str(base.get("place") or place),
                "href": "",
                "inventors": [],
            }
            unis.append(row)
            desk["universities"] = unis
            return row
    row = {
        "id": uni_id,
        "name": name,
        "country": country if country in ("it", "uk") else "uk",
        "place": place or name,
        "href": "",
        "inventors": [],
    }
    unis.append(row)
    desk["universities"] = unis
    return row


def _attach_inventor(
    uni: dict[str, Any],
    *,
    name: str,
    patent_number: str | None = None,
    paper: dict[str, Any] | None = None,
) -> str:
    inventors = list(uni.get("inventors") or [])
    want = name.casefold().strip()
    person = None
    for inv in inventors:
        if str(inv.get("name") or "").casefold().strip() == want:
            person = inv
            break
    if person is None:
        pid = f"{uni.get('id')}-{slug_token(name)}"
        person = {
            "id": pid,
            "name": name,
            "role": {
                "en": "Inventor / author on a biweekly screen hit",
                "it": "Inventore / autore da hit screening biweekly",
            },
            "patentNumbers": [],
            "papers": [],
        }
        inventors.append(person)
    if patent_number:
        nums = list(person.get("patentNumbers") or [])
        if patent_number not in nums:
            nums.append(patent_number)
        person["patentNumbers"] = nums
    if paper:
        papers = list(person.get("papers") or [])
        href = str(paper.get("href") or "")
        if href and not any(str(p.get("href")) == href for p in papers):
            papers.append(
                {
                    "year": paper.get("year"),
                    "title": paper.get("title"),
                    "venue": paper.get("venue"),
                    "href": href,
                    "note": paper.get("note"),
                    "abstract": paper.get("abstract") or "",
                    "authors": paper.get("authors") or [],
                    "firstAuthor": paper.get("firstAuthor") or "",
                    "correspondingAuthor": paper.get("correspondingAuthor") or "",
                    "publishedDate": paper.get("publishedDate") or "",
                    "citations": paper.get("citations"),
                    "impactFactor": paper.get("impactFactor"),
                }
            )
        person["papers"] = papers
    uni["inventors"] = inventors
    return str(person.get("id") or "")


def _pick_university_inventors(hit: dict[str, Any]) -> list[str]:
    names: list[str] = []
    for raw in hit.get("inventors") or []:
        if isinstance(raw, str):
            # "BERNARDES GONÇALO JOSE LOPES [GB]" → title-ish
            cleaned = re.sub(r"\[[A-Z]{2}\]\s*$", "", raw).strip()
            cleaned = re.sub(r",\s*", " ", cleaned)
            if cleaned and cleaned not in names:
                names.append(cleaned.title() if cleaned.isupper() else cleaned)
        elif isinstance(raw, dict) and raw.get("name"):
            names.append(str(raw["name"]))
    # Never invent a stub "Screened inventor" — leave empty so UI/enrich can fill.
    return names[:8]


def ingest_patent_hits(
    hits: list[dict[str, Any]],
    *,
    batch_id: str | None = None,
    backfill: bool = False,
) -> dict[str, Any]:
    desk = load_desk()
    batch = batch_id or date.today().isoformat()
    known = known_patent_numbers(desk)
    added = 0
    new_hits: list[dict[str, Any]] = list(desk.get("newHits") or [])

    for hit in hits:
        if not isinstance(hit, dict):
            continue
        number = normalize_patent_number(str(hit.get("number") or ""))
        if not number or number in known:
            continue
        patent = patent_from_ops_hit(hit, batch_id=batch)
        desk.setdefault("patents", []).append(patent)
        known.add(number)

        uni_name = str(hit.get("university") or "").strip()
        country = str(hit.get("country") or "uk")
        place = str(hit.get("city") or hit.get("place") or "")
        uni_id = uni_id_for_name(uni_name) or slug_token(uni_name or place or "institute")
        uni = _ensure_university(
            desk,
            uni_id=uni_id,
            name=uni_name or uni_id,
            country=country,
            place=place,
        )
        inventors = _pick_university_inventors(hit)
        person_ids: list[str] = []
        for inv_name in inventors:
            person_ids.append(_attach_inventor(uni, name=inv_name, patent_number=number))

        fams = list(patent.get("families") or [])
        family = str(fams[0]) if fams else ""
        primary = person_ids[0] if person_ids else f"{uni_id}-screened"
        year = patent.get("year")
        pub = str(
            hit.get("publishedDate")
            or hit.get("publication_date")
            or patent.get("filingDate")
            or ""
        ).strip()
        pub_day = _parse_day_iso(pub)
        pub_iso = pub_day.isoformat() if pub_day else ""
        # Biweekly inbox: only day-precise pubs inside the last 14 days (backfill skips gate).
        if not backfill and not _iso_within_days(pub_iso, days=14):
            # Still keep the patent on the desk catalog; omit from newHits popup.
            added += 1
            continue
        row = {
            "id": f"{batch}:{number}",
            "batchId": batch,
            "detectedAt": _utc_now(),
            "kind": "patent",
            "patentNumber": number,
            "title": patent.get("title"),
            "universityId": uni_id,
            "universityName": uni.get("name"),
            "personId": primary,
            "personName": inventors[0] if inventors else primary,
            "country": "it" if str(uni.get("country") or country).lower() == "it" else "uk",
            "axis": "family",
            "sliceId": family,
            "year": year,
            "publishedDate": pub_iso,
            "seen": bool(backfill),
            "backfill": bool(backfill),
        }
        if patent.get("filingDate"):
            row["filingDate"] = str(patent.get("filingDate"))[:10]
        new_hits.append(row)
        added += 1

    desk["newHits"] = new_hits
    desk["lastScreenAt"] = _utc_now()
    desk["lastBatchId"] = batch
    save_desk(desk)
    return {"ok": True, "addedPatents": added, "batchId": batch, "unread": len(unread_new_hits(desk))}


def ingest_paper_hits(
    hits: list[dict[str, Any]],
    *,
    batch_id: str | None = None,
    backfill: bool = False,
) -> dict[str, Any]:
    desk = load_desk()
    batch = batch_id or date.today().isoformat()
    known = known_paper_hrefs(desk)
    added = 0
    new_hits: list[dict[str, Any]] = list(desk.get("newHits") or [])

    for hit in hits:
        if not isinstance(hit, dict):
            continue
        # Prefer desk-aligned UK/IT uni papers when institution is present
        authors = hit.get("authors") or []
        country = str(hit.get("country") or "").lower()
        uni_name = str(hit.get("university") or "").strip()
        if not uni_name and isinstance(authors, list):
            for author in authors:
                if not isinstance(author, dict):
                    continue
                inst = str(author.get("institution") or "")
                acountry = str(author.get("country") or "").lower()
                if acountry in ("it", "uk") and uni_id_for_paper_institution(inst):
                    uni_name = inst
                    country = acountry or country
                    break
        if not uni_name:
            continue
        # Only attach papers to expanded IT/UK screen institutes (strict name match).
        uni_id = uni_id_for_paper_institution(uni_name)
        if not uni_id:
            continue
        if country and country not in ("it", "uk"):
            continue
        if not paper_is_platform_tech(hit):
            continue

        paper = paper_from_hit({**hit, "university": uni_name, "country": country or "uk"}, batch_id=batch)
        href = str(paper.get("href") or "").rstrip("/").lower()
        if not href or href in known:
            continue

        desk.setdefault("papers", []).append(paper)
        known.add(href)

        place = str(hit.get("place") or hit.get("city") or "")
        uni = _ensure_university(
            desk,
            uni_id=uni_id,
            name=uni_name,
            country=country if country in ("it", "uk") else "uk",
            place=place,
        )
        author_names: list[str] = []
        if isinstance(authors, list):
            for author in authors:
                if isinstance(author, dict) and author.get("name"):
                    author_names.append(str(author["name"]))
                elif isinstance(author, str):
                    author_names.append(author)
        if not author_names:
            author_names = ["Screened author"]
        person_ids = [
            _attach_inventor(uni, name=n, paper=paper) for n in author_names[:3]
        ]
        family = str(paper.get("family") or "conjugate")
        new_hits.append(
            {
                "id": f"{batch}:paper:{slug_token(href)[:48]}",
                "batchId": batch,
                "detectedAt": _utc_now(),
                "kind": "paper",
                "paperHref": paper.get("href"),
                "title": paper.get("title"),
                "universityId": uni_id,
                "universityName": uni.get("name"),
                "personId": person_ids[0],
                "personName": author_names[0],
                "country": "it" if str(uni.get("country") or country).lower() == "it" else "uk",
                "axis": "family",
                "sliceId": family,
                "seen": bool(backfill),
                "backfill": bool(backfill),
                "abstract": paper.get("abstract") or "",
                "authors": authors if isinstance(authors, list) else author_names,
                "firstAuthor": paper.get("firstAuthor") or (author_names[0] if author_names else ""),
                "correspondingAuthor": paper.get("correspondingAuthor")
                or (author_names[-1] if author_names else ""),
                "venue": paper.get("venue") or "",
                "year": paper.get("year"),
                "publishedDate": paper.get("publishedDate") or "",
                "citations": paper.get("citations"),
                "impactFactor": paper.get("impactFactor"),
            }
        )
        # Biweekly inbox: day-precise publication inside last 14 days (backfill skips gate).
        if not backfill and not _iso_within_days(str(paper.get("publishedDate") or ""), days=14):
            new_hits.pop()
        added += 1

    desk["newHits"] = new_hits
    desk["lastScreenAt"] = _utc_now()
    desk["lastBatchId"] = batch
    save_desk(desk)
    return {"ok": True, "addedPapers": added, "batchId": batch, "unread": len(unread_new_hits(desk))}


def _lang_pair(value: Any) -> dict[str, str]:
    """Bilingual text cleaned of truncation ellipsis / mid-word tails."""
    if isinstance(value, dict):
        return {
            "en": finish_prose(str(value.get("en") or "")),
            "it": finish_prose(str(value.get("it") or "")),
        }
    text = finish_prose(str(value or ""))
    return {"en": text, "it": text}


def _trunc_lang(value: Any, limit: int = 320) -> dict[str, str]:
    """Clip bilingual text at sentence boundary — never mid-word ``…``."""
    pair = _lang_pair(value)
    return {
        "en": prose_clip(pair["en"], max_chars=limit) if pair["en"] else "",
        "it": prose_clip(pair["it"], max_chars=limit) if pair["it"] else "",
    }


def infer_uk_it_country_from_owners(owners: list[Any] | None) -> str | None:
    """Infer UK/IT from assignee text when the desk row has no country."""
    blob = " ".join(str(x) for x in (owners or []) if x).lower()
    if not blob.strip():
        return None
    if re.search(
        r"\b(universit[aà]|universita'|univ\.?\s+degli|politecnico|istituto|"
        r"consiglio nazionale|san raffaele|humanitas|telethon|magna graecia|"
        r"sapienza|bocconi|fondazione|catanzaro)\b",
        blob,
        re.I,
    ):
        return "it"
    if re.search(
        r"\b(university of|oxford|cambridge|exeter|imperial|ucl\b|king'?s college|"
        r"edinburgh|manchester|birmingham|bristol|glasgow|leeds|sheffield|"
        r"nottingham|southampton|queen mary|innovation limited|college london|"
        r"francis crick|wellcome|babraham)\b",
        blob,
        re.I,
    ):
        return "uk"
    return None


def _patent_country_lookup(desk: dict[str, Any]) -> dict[str, str]:
    """Map normalized patent number → uk|it from uni inventors, roster needles, owners."""
    out: dict[str, str] = {}

    def key_of(raw: Any) -> str:
        return re.sub(r"[^A-Z0-9]", "", str(raw or "").upper())

    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        country = str(uni.get("country") or "").strip().lower()
        if country not in ("uk", "it"):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            for number in inv.get("patentNumbers") or []:
                key = key_of(number)
                if key and key not in out:
                    out[key] = country

    owner_needles: list[tuple[str, str]] = []
    try:
        scripts = str(ROOT / "scripts")
        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        from platform_universities import load_institute_rows  # type: ignore

        for inst in load_institute_rows():
            country = str(inst.get("country") or "").strip().lower()
            if country not in ("uk", "it"):
                continue
            for needle in inst.get("needles") or []:
                n = str(needle or "").strip().lower()
                if len(n) >= 6:
                    owner_needles.append((n, country))
            name = str(inst.get("name") or "").strip().lower()
            if len(name) >= 6:
                owner_needles.append((name, country))
    except Exception:
        pass

    for patent in desk.get("patents") or []:
        if not isinstance(patent, dict):
            continue
        key = key_of(patent.get("number") or patent.get("id"))
        if not key or key in out:
            continue
        existing = str(patent.get("country") or "").strip().lower()
        if existing in ("uk", "it"):
            out[key] = existing
            continue
        owners = [str(x) for x in (patent.get("owners") or []) if x]
        owners_blob = " ".join(owners).lower()
        if owners_blob and owner_needles:
            for needle, country in owner_needles:
                if needle in owners_blob:
                    out[key] = country
                    break
        if key in out:
            continue
        inferred = infer_uk_it_country_from_owners(owners)
        if inferred:
            out[key] = inferred
        elif key.startswith("IT"):
            out[key] = "it"
        elif key.startswith("GB"):
            out[key] = "uk"
    return out


def _slim_patent_for_desk(
    patent: dict[str, Any],
    *,
    country_by_number: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Desk card payload: full prose fields, ellipsis / mid-word tails stripped."""
    key = re.sub(r"[^A-Z0-9]", "", str(patent.get("number") or patent.get("id") or "").upper())
    country = str(patent.get("country") or "").strip().lower()
    if country not in ("uk", "it"):
        country = (country_by_number or {}).get(key) or ""
    if country not in ("uk", "it"):
        country = infer_uk_it_country_from_owners(patent.get("owners") or []) or ""
    if country not in ("uk", "it"):
        if key.startswith("IT"):
            country = "it"
        elif key.startswith("GB"):
            country = "uk"
        else:
            country = ""
    return {
        "number": patent.get("number"),
        "title": patent.get("title"),
        "year": patent.get("year"),
        "filingYear": patent.get("filingYear"),
        "filingDate": patent.get("filingDate"),
        "publishedDate": patent.get("publishedDate"),
        "families": patent.get("families") or [],
        "href": patent.get("href") or "",
        "short": _lang_pair(patent.get("short")),
        # Full statements on the deep-dive card — never ellipsis-truncated.
        "technology": _lang_pair(patent.get("technology")),
        "indication": _lang_pair(patent.get("indication")),
        "valueProposition": _lang_pair(patent.get("valueProposition")),
        "claims": _lang_pair(patent.get("claims")),
        "note": _lang_pair(patent.get("note")),
        "owners": patent.get("owners") or [],
        "country": country or None,
        "inventors": [
            str(x).strip()
            for x in (patent.get("inventors") or [])
            if str(x).strip()
        ][:8],
        "spinoffIds": patent.get("spinoffIds") or [],
        "modalities": patent.get("modalities"),
        "ipLifeTo": patent.get("ipLifeTo"),
    }


def _slim_university_for_desk(uni: dict[str, Any]) -> dict[str, Any]:
    """Keep inventor↔patent links; papers arrive via the top-level papers list."""
    inventors = []
    for inv in uni.get("inventors") or []:
        if not isinstance(inv, dict):
            continue
        inventors.append(
            {
                "id": inv.get("id"),
                "name": inv.get("name"),
                "role": inv.get("role") or {"en": "", "it": ""},
                "patentNumbers": list(inv.get("patentNumbers") or []),
                "papers": [],
                "profileHref": inv.get("profileHref") or "",
            }
        )
    return {
        "id": uni.get("id"),
        "name": uni.get("name"),
        "country": uni.get("country"),
        "place": uni.get("place") or "",
        "href": uni.get("href") or "",
        "inventors": inventors,
    }


def _uk_it_corpus_stats(desk: dict[str, Any]) -> dict[str, dict[str, int]]:
    """UK/IT comparison bars: totals + portion in the six patent-cliff areas.

    Patents: desk filings linked to a roster university (inventors or owners).
    Papers: desk papers with country set (≤2y screen).
    Clinical studies: CT.gov where a roster institute is lead sponsor
    (``data/platforms_university_clinical.json``).
    Start-ups: Companies House / newco desk rows.
    ``*InSix`` = title/indication/abstract matches Top 5 LOE + Alzheimer.
    """
    from platforms_desk_six_areas import (  # local — keep desk load light
        clinical_blob,
        company_blob,
        paper_blob,
        patent_blob,
        text_in_six_areas,
    )

    def empty() -> dict[str, int]:
        return {
            "patents": 0,
            "patentsInSix": 0,
            "papers": 0,
            "papersInSix": 0,
            "clinicalStudies": 0,
            "clinicalStudiesInSix": 0,
            "companies": 0,
            "companiesInSix": 0,
            # Legacy alias kept for older frontends until they reload.
            "clinicalCompanies": 0,
        }

    out = {"uk": empty(), "it": empty()}

    def country_of(row: dict[str, Any]) -> str | None:
        c = str(row.get("country") or "").strip().lower()
        return c if c in ("uk", "it") else None

    patents_by_number: dict[str, dict[str, Any]] = {}
    for patent in desk.get("patents") or []:
        if not isinstance(patent, dict):
            continue
        number = str(patent.get("number") or "").strip()
        if number:
            patents_by_number[number] = patent

    # Roster needles → country so owners can attribute patents not yet on a uni card.
    owner_needles: list[tuple[str, str]] = []
    try:
        scripts = str(ROOT / "scripts")
        if scripts not in sys.path:
            sys.path.insert(0, scripts)
        from platform_universities import load_institute_rows  # type: ignore

        for inst in load_institute_rows():
            country = str(inst.get("country") or "").strip().lower()
            if country not in ("uk", "it"):
                continue
            for needle in inst.get("needles") or []:
                n = str(needle or "").strip().lower()
                if len(n) >= 6:
                    owner_needles.append((n, country))
    except Exception:
        owner_needles = []

    patent_seen = {"uk": set(), "it": set()}

    def add_patent(country: str, number: str, patent: dict[str, Any] | None) -> None:
        if number in patent_seen[country]:
            return
        patent_seen[country].add(number)
        out[country]["patents"] += 1
        blob = patent_blob(patent) if patent else number
        if text_in_six_areas(blob):
            out[country]["patentsInSix"] += 1

    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        country = country_of(uni)
        if not country:
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            for number in inv.get("patentNumbers") or []:
                key = str(number or "").strip()
                if not key:
                    continue
                add_patent(country, key, patents_by_number.get(key))

    if owner_needles:
        for number, patent in patents_by_number.items():
            owners = " ".join(str(x).lower() for x in (patent.get("owners") or []) if x)
            if not owners:
                continue
            for needle, country in owner_needles:
                if needle in owners:
                    add_patent(country, number, patent)
                    break

    # Prefer OpenAlex roster census (all life-science papers ≤2y at institutes)
    # when present — desk papers alone are a platform-keyword screen and undercount.
    paper_census_path = ROOT / "data" / "uk_it_institute_paper_census.json"
    used_paper_census = False
    if paper_census_path.is_file():
        try:
            census = json.loads(paper_census_path.read_text(encoding="utf-8"))
            for country in ("uk", "it"):
                block = census.get(country) if isinstance(census, dict) else None
                if not isinstance(block, dict):
                    continue
                total = int(block.get("papers") or 0)
                in_six = int(block.get("papersInSix") or 0)
                if total > 0:
                    out[country]["papers"] = total
                    out[country]["papersInSix"] = min(in_six, total)
                    used_paper_census = True
        except (OSError, json.JSONDecodeError, TypeError, ValueError):
            used_paper_census = False
    if not used_paper_census:
        for paper in desk.get("papers") or []:
            if not isinstance(paper, dict):
                continue
            country = country_of(paper)
            if not country:
                continue
            out[country]["papers"] += 1
            if text_in_six_areas(paper_blob(paper)):
                out[country]["papersInSix"] += 1

    # Clinical studies = university lead-sponsor census (extended institute roster).
    try:
        from platforms_desk_university_clinical import load_corpus, keep_study_window

        clinical = load_corpus()
        for study in clinical.get("studies") or []:
            if not isinstance(study, dict) or not keep_study_window(study):
                continue
            country = str(study.get("universityCountry") or "").strip().lower()
            if country not in ("uk", "it"):
                continue
            out[country]["clinicalStudies"] += 1
            if text_in_six_areas(clinical_blob(study)):
                out[country]["clinicalStudiesInSix"] += 1
    except Exception:
        pass

    clinical_stages = {"clinical", "phase1", "phase2", "phase3", "approved"}
    for company in desk.get("companies") or []:
        if not isinstance(company, dict):
            continue
        country = country_of(company)
        if not country:
            continue
        out[country]["companies"] += 1
        stored = str(company.get("vertical") or company.get("therapeuticArea") or "").strip().lower()
        in_six = stored in {
            "oncology",
            "cardio_renal",
            "immuno_derm",
            "diabetes_obesity",
            "neuroscience",
            "alzheimer",
        } or text_in_six_areas(company_blob(company))
        if in_six:
            out[country]["companiesInSix"] += 1
        stage = str(company.get("developmentStage") or "").strip().lower().replace(" ", "")
        ct_n = int(company.get("clinicalCount") or 0)
        has_ct = ct_n > 0 or bool(company.get("clinicalPrimary"))
        if has_ct or stage in clinical_stages:
            out[country]["clinicalCompanies"] += 1

    return out


SPACE_YEAR_PAPER_CENSUS_PATH = ROOT / "data" / "space_year_paper_census.json"
SPACE_YEAR_PAPER_CENSUS_LEGACY_PATH = ROOT / "data" / "uk_it_space_year_paper_census.json"
SPACE_YEAR_PATENT_CENSUS_PATH = ROOT / "data" / "uk_it_space_year_patent_census.json"
SPACE_YEAR_CLINICAL_CENSUS_PATH = ROOT / "data" / "space_year_clinical_maturity_census.json"


def load_space_year_paper_census() -> dict[str, Any] | None:
    """OpenAlex worldwide year×space paper counts (2019+) for the Traction path chart."""
    raw = _read_json(SPACE_YEAR_PAPER_CENSUS_PATH)
    if (not raw or not isinstance(raw.get("spaces"), dict)) and SPACE_YEAR_PAPER_CENSUS_LEGACY_PATH.is_file():
        raw = _read_json(SPACE_YEAR_PAPER_CENSUS_LEGACY_PATH)
    if not raw or not isinstance(raw.get("spaces"), dict):
        return None
    return {
        "ok": bool(raw.get("ok", True)),
        "asOf": raw.get("asOf"),
        "generatedAt": raw.get("generatedAt") or raw.get("asOf"),
        "yearFrom": raw.get("yearFrom"),
        "yearTo": raw.get("yearTo"),
        "scope": raw.get("scope") or "worldwide",
        "source": raw.get("source") or "openalex",
        "instituteIds": raw.get("instituteIds"),
        "note": raw.get("note"),
        "spaces": raw.get("spaces") or {},
    }


def load_space_year_patent_census() -> dict[str, Any] | None:
    """Google Patents worldwide year×space counts (2019+) for the Traction path chart."""
    raw = _read_json(SPACE_YEAR_PATENT_CENSUS_PATH)
    if not raw or not isinstance(raw.get("spaces"), dict):
        return None
    return {
        "ok": bool(raw.get("ok", True)),
        "asOf": raw.get("asOf"),
        "generatedAt": raw.get("generatedAt"),
        "scope": raw.get("scope") or "worldwide",
        "source": raw.get("source") or "google_patents_xhr",
        "yearFrom": raw.get("yearFrom"),
        "yearTo": raw.get("yearTo"),
        "note": raw.get("note"),
        "spaces": raw.get("spaces") or {},
    }


def load_space_year_clinical_census() -> dict[str, Any] | None:
    """ClinicalTrials.gov maturity M=(n3+n4)/(n1+n2+n3+n4) by space × year."""
    raw = _read_json(SPACE_YEAR_CLINICAL_CENSUS_PATH)
    if not raw or not isinstance(raw.get("spaces"), dict):
        return None
    return {
        "ok": bool(raw.get("ok", True)),
        "asOf": raw.get("asOf"),
        "yearFrom": raw.get("yearFrom"),
        "yearTo": raw.get("yearTo"),
        "note": raw.get("note"),
        "formula": raw.get("formula") or "M = (n3 + n4) / (n1 + n2 + n3 + n4)",
        "spaces": raw.get("spaces") or {},
    }


def desk_payload_for_api(*, include: str | None = None) -> dict[str, Any]:
    """Build the Platforms desk API payload.

    ``include`` is an optional comma list (e.g. ``patents,papers,universities``).
    When set, only those collections are populated — Patents desk skips the
    multi-MB ``companies`` array so the overlay loads reliably.
    """
    desk = load_desk()
    wanted = {x.strip().lower() for x in (include or "").split(",") if x.strip()} or None

    def _want(key: str) -> bool:
        return wanted is None or key in wanted

    slim = wanted is not None  # selective Patents/Start-ups fetches get the light shape

    spinoffs: list[dict[str, Any]] = []
    if _want("spinoffs"):
        try:
            scripts = str(ROOT / "scripts")
            if scripts not in sys.path:
                sys.path.insert(0, scripts)
            from platform_spinoffs import load_spinoffs  # type: ignore

            for row in load_spinoffs():
                spinoffs.append(
                    {
                        "id": row.get("id"),
                        "name": row.get("name"),
                        "country": row.get("country"),
                        "universityId": row.get("universityId"),
                        "universityName": row.get("universityName"),
                        "href": row.get("href") or "",
                        "focus": row.get("focus") or {},
                    }
                )
        except Exception:
            spinoffs = []

    patents_raw = (desk.get("patents") or []) if _want("patents") else []
    unis_raw = (desk.get("universities") or []) if _want("universities") else []
    papers_raw = (desk.get("papers") or []) if _want("papers") else []
    # Attribute UK/IT onto every patent card (owners / uni inventors / roster).
    patent_countries = _patent_country_lookup(desk) if patents_raw else {}
    space_year = (
        load_space_year_paper_census()
        if _want("spaceyearpapercensus")
        or _want("space_year_paper_census")
        or _want("spaceyear")
        or wanted is None
        else None
    )
    space_year_patents = (
        load_space_year_patent_census()
        if _want("spaceyearpatentcensus")
        or _want("space_year_patent_census")
        or _want("spaceyear")
        or wanted is None
        else None
    )
    space_year_clinical = (
        load_space_year_clinical_census()
        if _want("spaceyearclinicalcensus")
        or _want("space_year_clinical_census")
        or _want("spaceyear")
        or wanted is None
        else None
    )

    return {
        "version": desk.get("version", 1),
        "lastScreenAt": desk.get("lastScreenAt"),
        "lastBatchId": desk.get("lastBatchId"),
        "patents": (
            [
                _slim_patent_for_desk(p, country_by_number=patent_countries)
                for p in patents_raw
            ]
            if slim
            else patents_raw
        ),
        "papers": papers_raw,
        "universities": [_slim_university_for_desk(u) for u in unis_raw] if slim else unis_raw,
        "profiles": (desk.get("profiles") or {}) if _want("profiles") else {},
        "spinoffs": spinoffs if _want("spinoffs") else [],
        "companies": (desk.get("companies") or []) if _want("companies") else [],
        "newHits": unread_new_hits(desk) if _want("newhits") or _want("new_hits") or wanted is None else [],
        "biweeklyNotice": biweekly_notice(desk)
        if _want("biweeklynotice") or _want("biweekly_notice") or wanted is None
        else {"batchId": "", "research": [], "startupCount": 0},
        "baselinePatentCount": len(load_baseline().get("patentNumbers") or []),
        "counts": {
            "patents": len(desk.get("patents") or []),
            "papers": len(desk.get("papers") or []),
            "universities": len(desk.get("universities") or []),
            "companies": len(desk.get("companies") or []),
        },
        # Always included (cheap) so Start-ups / Patents corpus bars stay filled
        # even when the client fetches only one slice of the desk.
        "ukItCorpus": _uk_it_corpus_stats(desk),
        "spaceYearPaperCensus": space_year,
        "spaceYearPatentCensus": space_year_patents,
        "spaceYearClinicalCensus": space_year_clinical,
    }


def list_desk_inventors(desk: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Flat inventor rows with university context (for profile enrichment)."""
    desk = desk or load_desk()
    out: list[dict[str, Any]] = []
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            pid = str(inv.get("id") or "").strip()
            if not pid:
                continue
            out.append(
                {
                    "id": pid,
                    "name": str(inv.get("name") or pid),
                    "universityId": str(uni.get("id") or ""),
                    "universityName": str(uni.get("name") or ""),
                    "country": str(uni.get("country") or ""),
                    "patentNumbers": list(inv.get("patentNumbers") or []),
                    "papers": list(inv.get("papers") or []),
                    "role": inv.get("role"),
                }
            )
    return out


def upsert_profile(person_id: str, profile: dict[str, Any]) -> None:
    desk = load_desk()
    profiles = dict(desk.get("profiles") or {})
    profiles[person_id] = profile
    desk["profiles"] = profiles
    save_desk(desk)


def known_company_ids(desk: dict[str, Any] | None = None) -> set[str]:
    desk = desk or load_desk()
    out: set[str] = set()
    for row in desk.get("companies") or []:
        if not isinstance(row, dict):
            continue
        cid = str(row.get("id") or "").strip()
        if cid:
            out.add(cid)
        num = re.sub(r"\s+", "", str(row.get("companyNumber") or "").upper())
        if not num:
            continue
        country = str(row.get("country") or "uk").lower()
        if country == "it":
            out.add(f"it-{num}")
        else:
            out.add(f"uk-{num}")
    return out


_COMPANY_COUNTRIES = frozenset(
    {
        "it",
        "uk",
        "fr",
        "dk",
        "nl",
        "de",
        "us",
        "se",
        "ch",
        "be",
        "ie",
        "es",
        "il",
        "ca",
        "au",
        "sg",
        "jp",
        "kr",
        "cn",
    }
)


def ingest_company_hits(hits: list[dict[str, Any]], *, batch_id: str | None = None) -> dict[str, Any]:
    """Append newly screened biotech companies (UK/IT + EU/global hub screens)."""
    desk = load_desk()
    batch = batch_id or date.today().isoformat()
    known = known_company_ids(desk)
    companies = list(desk.get("companies") or [])
    new_hits: list[dict[str, Any]] = list(desk.get("newHits") or [])
    added = 0

    scripts = str(ROOT / "scripts")
    if scripts not in sys.path:
        sys.path.insert(0, scripts)
    from platform_company_web import (  # type: ignore
        classify_sector_flag,
        status_from_legal_name,
    )

    for hit in hits:
        if not isinstance(hit, dict):
            continue
        cid = str(hit.get("id") or "").strip()
        number = re.sub(r"\s+", "", str(hit.get("companyNumber") or "").upper())
        country = str(hit.get("country") or "uk").lower()
        if country not in _COMPANY_COUNTRIES:
            country = "uk"
        if not cid and number:
            cid = f"{country}-{number}"
        if not cid or cid in known:
            continue
        legal_name = str(hit.get("name") or cid)
        # Status: never invent "active". Prefer hit status; legal-name cues → inactive.
        raw_status = str(hit.get("status") or "").strip().lower()
        status_source = str(hit.get("statusSource") or "").strip() or None
        name_status, name_src = status_from_legal_name(legal_name)
        if name_status:
            status = name_status
            status_source = name_src
        elif raw_status:
            status = raw_status
        else:
            status = "unknown"
        sic_codes = list(hit.get("sicCodes") or [])
        sector_flag = hit.get("sectorFlag")
        if not sector_flag:
            sector_flag = classify_sector_flag(
                sic_codes, name=legal_name, country=country
            )
        row = {
            "id": cid,
            "companyNumber": number or str(hit.get("companyNumber") or ""),
            "name": legal_name,
            "country": country,
            "incorporatedOn": str(hit.get("incorporatedOn") or "")[:10],
            "sicCodes": sic_codes,
            "status": status,
            "href": str(hit.get("href") or ""),
            "techHints": list(hit.get("techHints") or []),
            "families": list(hit.get("families") or []),
            "patentNumbers": list(hit.get("patentNumbers") or []),
            "universityId": hit.get("universityId"),
            "universityName": hit.get("universityName"),
            "source": str(hit.get("source") or ("startup_innovative" if country == "it" else "companies_house")),
            "batchId": batch,
            "ingestedAt": _utc_now(),
        }
        if status_source:
            row["statusSource"] = status_source
        if sector_flag:
            row["sectorFlag"] = sector_flag
        for opt in (
            "website",
            "city",
            "mapCity",
            "province",
            "sectionOn",
            "postalCode",
            "addressLine",
            "developmentStage",
            "therapeuticArea",
            "indications",
            "modalities",
            "valueProposition",
            "technology",
            "pipeline",
            "leadCandidate",
            "leadInvestors",
            "molecularTarget",
            "activityKind",
            "ipSummary",
            "founders",
            "team",
            "investments",
            "investors",
            "totalRaised",
            "profileEnrichedAt",
            "webSnippet",
            "vertical",
            "verticalSource",
            "indication",
        ):
            val = hit.get(opt)
            if val:
                row[opt] = val
        companies.append(row)
        known.add(cid)
        added += 1
        new_hits.append(
            {
                "id": f"{batch}:{cid}",
                "batchId": batch,
                "detectedAt": _utc_now(),
                "kind": "company",
                "companyId": cid,
                "companyNumber": row["companyNumber"],
                "title": row["name"],
                "universityId": row.get("universityId") or "",
                "universityName": row.get("universityName") or "",
                "personId": "",
                "personName": "",
                "country": country,
                "axis": "family",
                "sliceId": (row.get("families") or [""])[0] if row.get("families") else "",
                "incorporatedOn": row.get("incorporatedOn") or "",
                "seen": False,
            }
        )

    companies.sort(key=lambda r: str(r.get("incorporatedOn") or ""), reverse=True)
    desk["companies"] = companies
    desk["newHits"] = new_hits
    desk["lastScreenAt"] = _utc_now()
    desk["lastBatchId"] = batch
    save_desk(desk)
    return {"ok": True, "addedCompanies": added, "batchId": batch, "unread": len(unread_new_hits(desk))}

def _href_key(href: str) -> str:
    return str(href or "").strip().rstrip("/").lower()


def enrich_paper_by_href(href: str, *, persist: bool = True) -> dict[str, Any]:
    """Fetch PubMed/Crossref meta for one paper and optionally write it onto the desk."""
    scripts = str(ROOT / "scripts")
    if scripts not in sys.path:
        sys.path.insert(0, scripts)
    from platform_paper_meta import (  # type: ignore
        _is_stub_abstract,
        doi_from_href,
        fetch_paper_meta,
        merge_paper_meta,
    )

    target = str(href or "").strip()
    if not target:
        return {"ok": False, "error": "missing_href"}
    doi = doi_from_href(target)
    meta = fetch_paper_meta(target if not doi else doi)
    if not meta.get("abstract") and meta.get("citations") is None and not meta.get("authors"):
        return {"ok": False, "error": "no_meta", "href": target, "doi": doi}

    desk = load_desk()
    key = _href_key(meta.get("href") or target)
    matched = None
    for paper in desk.get("papers") or []:
        if not isinstance(paper, dict):
            continue
        if _href_key(paper.get("href") or "") == key or (
            doi and doi_from_href(str(paper.get("href") or "")) == doi
        ):
            matched = merge_paper_meta(paper, meta)
            paper.clear()
            paper.update(matched)
            break
    if matched is None:
        matched = merge_paper_meta(
            {
                "year": meta.get("year") or date.today().year,
                "title": meta.get("title") or target,
                "venue": meta.get("venue") or doi or "Screened paper",
                "href": meta.get("href") or (f"https://doi.org/{doi}" if doi else target),
                "note": {"en": "", "it": ""},
                "family": "conjugate",
                "authors": meta.get("authors") or [],
                "country": "uk",
            },
            meta,
        )
        desk.setdefault("papers", []).append(matched)

    # Keep inventor-attached copies in sync.
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            papers = list(inv.get("papers") or [])
            changed = False
            for i, paper in enumerate(papers):
                if not isinstance(paper, dict):
                    continue
                if _href_key(paper.get("href") or "") != key and not (
                    doi and doi_from_href(str(paper.get("href") or "")) == doi
                ):
                    continue
                papers[i] = merge_paper_meta(paper, meta)
                changed = True
            if changed:
                inv["papers"] = papers

    for hit in desk.get("newHits") or []:
        if not isinstance(hit, dict) or hit.get("kind") != "paper":
            continue
        if _href_key(hit.get("paperHref") or "") != key:
            continue
        hit["abstract"] = meta.get("abstract") or hit.get("abstract")
        hit["authors"] = meta.get("authors") or hit.get("authors")
        hit["firstAuthor"] = meta.get("firstAuthor") or hit.get("firstAuthor")
        hit["correspondingAuthor"] = meta.get("correspondingAuthor") or hit.get("correspondingAuthor")
        hit["venue"] = meta.get("venue") or hit.get("venue")
        hit["year"] = meta.get("year") or hit.get("year")
        hit["publishedDate"] = meta.get("publishedDate") or hit.get("publishedDate")
        hit["citations"] = meta.get("citations", hit.get("citations"))
        hit["impactFactor"] = meta.get("impactFactor", hit.get("impactFactor"))
        if meta.get("publicationTypes"):
            hit["publicationTypes"] = list(meta["publicationTypes"])
        if meta.get("isReview") is True:
            hit["isReview"] = True

    if persist:
        save_desk(desk)

    abs_text = str(matched.get("abstract") or "")
    return {
        "ok": True,
        "href": matched.get("href"),
        "doi": doi,
        "pmid": meta.get("pmid"),
        "paper": matched,
        "abstractChars": len(abs_text),
        "stubAbstract": _is_stub_abstract(abs_text),
    }


def _inventors_from_google_html(page: str) -> list[str]:
    import html as _html

    names: list[str] = []
    for chunk in re.findall(r'<dd itemprop="inventor"[^>]*>(.*?)</dd>', page, re.S):
        name = _html.unescape(re.sub(r"<[^>]+>", " ", chunk or ""))
        name = re.sub(r"\s+", " ", name).strip()
        if not name:
            continue
        if name.isupper():
            name = name.title()
        if name not in names:
            names.append(name)
    return names[:8]


def _clean_inventor_names(raw_names: list[Any]) -> list[str]:
    def key_of(name: str) -> str:
        toks = re.findall(r"[a-z0-9]+", name.lower())
        return " ".join(sorted(toks))

    best: dict[str, str] = {}
    for raw in raw_names:
        name = str(raw or "").strip()
        name = re.sub(r"\[[A-Z]{2}\]\s*$", "", name).strip()
        name = re.sub(r",\s*", " ", name)
        name = re.sub(r"\s+", " ", name).strip()
        if not name or re.match(r"^screened\s+inventor$", name, re.I):
            continue
        display = name.title() if name.isupper() and len(name) > 3 else name
        key = key_of(display)
        if not key:
            continue
        prev = best.get(key)
        # Prefer mixed-case / Given Family over ALL CAPS / Family Given dumps.
        if prev is None or (prev.isupper() and not display.isupper()):
            best[key] = display
    return list(best.values())[:8]


def _inventors_from_ops(number: str) -> list[str]:
    """EPO OPS biblio inventors when Google Patents is unreachable from the VPS."""
    scripts = str(ROOT / "scripts")
    if scripts not in sys.path:
        sys.path.insert(0, scripts)
    try:
        import enrich_patents_ops as ops  # type: ignore
    except Exception:
        return []
    try:
        ops._bootstrap_env()
        key, secret = ops.ops_credentials()
        if len(key) < 8 or len(secret) < 8:
            return []
        client = ops.OpsClient(key, secret)
        client.min_interval = 1.2
        want = normalize_patent_number(number)
        queries = [f'pn="{want}"', f"pn={want}"]
        # US applications often need country+doc form.
        m = re.match(r"^([A-Z]{2})(\d+)([A-Z]\d?)?$", want)
        if m:
            queries.append(f'pn="{m.group(1)}{m.group(2)}"')
        for cql in queries:
            rows = client.search_biblio(cql, range_end=8)
            for row in rows or []:
                names = _clean_inventor_names(list(row.get("inventors") or []))
                if names:
                    return names
        biblio = client.biblio({"number": want, "epodoc": want})
        if biblio:
            return _clean_inventor_names(list(biblio.get("inventors") or []))
    except Exception:
        return []
    return []


def enrich_patent_by_number(number: str, *, persist: bool = True) -> dict[str, Any]:
    """Fetch inventor names (Google Patents, then EPO OPS) for one desk filing."""
    import urllib.error
    import urllib.request

    want = normalize_patent_number(str(number or ""))
    if not want:
        return {"ok": False, "error": "missing_number"}

    desk = load_desk()
    patent: dict[str, Any] | None = None
    for row in desk.get("patents") or []:
        if not isinstance(row, dict):
            continue
        if normalize_patent_number(str(row.get("number") or "")) == want:
            patent = row
            break

    existing = [
        str(x).strip()
        for x in ((patent or {}).get("inventors") or [])
        if str(x).strip() and not re.match(r"^screened\s+inventor$", str(x), re.I)
    ]
    if existing:
        return {"ok": True, "number": want, "inventors": existing, "cached": True, "patent": patent}

    url = f"https://patents.google.com/patent/{want}/en"
    names: list[str] = []
    google_err = ""
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(compatible; SuperNova/1.0)"
                ),
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=40) as resp:
            page = resp.read().decode("utf-8", "replace")
        names = _inventors_from_google_html(page)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError) as exc:
        google_err = str(exc)

    if not names:
        names = _inventors_from_ops(want)
    if not names:
        return {
            "ok": False,
            "error": google_err or "no_inventors",
            "number": want,
        }

    if patent is None:
        patent = {
            "number": want,
            "title": want,
            "year": date.today().year,
            "href": url,
            "owners": [],
            "inventors": names,
            "short": {"en": want, "it": want},
            "technology": {"en": "", "it": ""},
            "indication": {"en": "", "it": ""},
            "valueProposition": {"en": "", "it": ""},
            "claims": {"en": "", "it": ""},
            "note": {"en": "", "it": ""},
            "families": [],
        }
        desk.setdefault("patents", []).append(patent)
    else:
        patent["inventors"] = names

    # Attach real inventors on the linked university; drop stub links.
    for uni in desk.get("universities") or []:
        if not isinstance(uni, dict):
            continue
        linked = False
        for inv in list(uni.get("inventors") or []):
            if not isinstance(inv, dict):
                continue
            nums = [normalize_patent_number(str(x)) for x in (inv.get("patentNumbers") or [])]
            if want in nums:
                linked = True
                break
        if not linked:
            owners_blob = " ".join(str(x) for x in (patent.get("owners") or [])).lower()
            uni_name = str(uni.get("name") or "").lower()
            if uni_name and len(uni_name) >= 6 and uni_name in owners_blob:
                linked = True
        if not linked:
            continue
        for name in names:
            _attach_inventor(uni, name=name, patent_number=want)
        kept = []
        for inv in uni.get("inventors") or []:
            if not isinstance(inv, dict):
                continue
            if re.match(r"^screened\s+inventor$", str(inv.get("name") or ""), re.I):
                nums = [
                    normalize_patent_number(str(x))
                    for x in (inv.get("patentNumbers") or [])
                    if normalize_patent_number(str(x)) != want
                ]
                inv["patentNumbers"] = [n for n in nums if n]
                if inv["patentNumbers"] or inv.get("papers"):
                    kept.append(inv)
                continue
            kept.append(inv)
        uni["inventors"] = kept

    if persist:
        save_desk(desk)

    return {"ok": True, "number": want, "inventors": names, "cached": False, "patent": patent}
