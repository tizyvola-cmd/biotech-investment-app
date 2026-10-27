"""Platforms desk runtime overlay — biweekly screen inserts + new-hit inbox.

Baseline curated patents/papers live in desktop-ui TypeScript.
This module persists *new* hits under ``data/platforms_desk.json`` (not git)
so the biweekly job can insert without rewriting the UI bundle.
"""
from __future__ import annotations

import json
import re
import threading
from datetime import date, datetime, timezone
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


def patent_from_ops_hit(hit: dict[str, Any], *, batch_id: str) -> dict[str, Any]:
    number = normalize_patent_number(str(hit.get("number") or ""))
    title = str(hit.get("title") or number).strip()
    abstract = str(hit.get("abstract") or "").strip()
    family = str(hit.get("family") or "conjugate").strip() or "conjugate"
    year = int(hit.get("year") or hit.get("priority_year") or date.today().year)
    tech = abstract[:280] if abstract else title
    return {
        "number": number,
        "year": year,
        "title": title,
        "short": {"en": _short_en(title), "it": _short_en(title)},
        "href": f"https://patents.google.com/patent/{number}",
        "families": [family],
        "technology": {"en": tech, "it": tech},
        "indication": {
            "en": "Auto-screened filing — review the abstract on the product card.",
            "it": "Filing dallo screening automatico — rivedi l’abstract sulla scheda prodotto.",
        },
        "valueProposition": {
            "en": abstract[:500] if abstract else title,
            "it": abstract[:500] if abstract else title,
        },
        "note": {
            "en": f"Auto-ingested {batch_id} from Platforms biweekly screen.",
            "it": f"Inserito automaticamente {batch_id} dallo screening biweekly Platforms.",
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
    """Keep delivery-axis papers; conjugate only with clear chemistry/platform terms."""
    family = str(hit.get("family") or "")
    title = str(hit.get("title") or "")
    # All families still need a delivery / CoM tech cue in the title.
    if family == "conjugate":
        return bool(_CONJUGATE_TECH_RE.search(title))
    if family in {"carrier", "linker", "barrier", "half_life", "payload"}:
        return bool(_PAPER_TECH_RE.search(title))
    return bool(_PAPER_TECH_RE.search(title))


def paper_from_hit(hit: dict[str, Any], *, batch_id: str) -> dict[str, Any]:
    href = str(hit.get("href") or "").strip()
    title = str(hit.get("title") or href).strip()
    year = int(hit.get("year") or date.today().year)
    venue = str(hit.get("venue") or hit.get("doi") or "Screened paper").strip()
    note = {
        "en": f"Auto-ingested {batch_id} from Platforms biweekly paper screen.",
        "it": f"Inserito automaticamente {batch_id} dallo screening paper biweekly.",
    }
    return {
        "year": year,
        "title": title,
        "venue": venue,
        "href": href,
        "note": note,
        "family": str(hit.get("family") or "conjugate"),
        "authors": hit.get("authors") or [],
        "university": hit.get("university") or hit.get("institution"),
        "place": hit.get("place") or hit.get("city"),
        "country": hit.get("country"),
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
    return names[:4] or ["Screened inventor"]


def ingest_patent_hits(hits: list[dict[str, Any]], *, batch_id: str | None = None) -> dict[str, Any]:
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

        family = str((patent.get("families") or ["conjugate"])[0])
        primary = person_ids[0] if person_ids else f"{uni_id}-screened"
        new_hits.append(
            {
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
                "axis": "family",
                "sliceId": family,
                "seen": False,
            }
        )
        added += 1

    desk["newHits"] = new_hits
    desk["lastScreenAt"] = _utc_now()
    desk["lastBatchId"] = batch
    save_desk(desk)
    return {"ok": True, "addedPatents": added, "batchId": batch, "unread": len(unread_new_hits(desk))}


def ingest_paper_hits(hits: list[dict[str, Any]], *, batch_id: str | None = None) -> dict[str, Any]:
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
                "axis": "family",
                "sliceId": family,
                "seen": False,
            }
        )
        added += 1

    desk["newHits"] = new_hits
    desk["lastScreenAt"] = _utc_now()
    desk["lastBatchId"] = batch
    save_desk(desk)
    return {"ok": True, "addedPapers": added, "batchId": batch, "unread": len(unread_new_hits(desk))}


def desk_payload_for_api() -> dict[str, Any]:
    desk = load_desk()
    return {
        "version": desk.get("version", 1),
        "lastScreenAt": desk.get("lastScreenAt"),
        "lastBatchId": desk.get("lastBatchId"),
        "patents": desk.get("patents") or [],
        "papers": desk.get("papers") or [],
        "universities": desk.get("universities") or [],
        "newHits": unread_new_hits(desk),
        "baselinePatentCount": len(load_baseline().get("patentNumbers") or []),
    }
