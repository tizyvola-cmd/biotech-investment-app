#!/usr/bin/env python3
"""
Enrich Next Gen Scout deep-dives with inventor patents via EPO Open Patent Services (OPS).

Free tier: register at https://developers.epo.org/ → create an app → copy
Consumer Key / Consumer Secret into .env:

  EPO_OPS_KEY=...
  EPO_OPS_SECRET=...

Usage:
  py -u scripts/enrich_patents_ops.py --dry-run --limit 5
  py -u scripts/enrich_patents_ops.py --names "Iain B. McInnes" "Antonio Vita"
  py -u scripts/enrich_patents_ops.py --problems-only --has-openalex --limit 80
  py -u scripts/enrich_patents_ops.py --problems-only --has-openalex --limit 200 --sleep 1.0

Writes person.inventorPatents[] + person.patents (count) into nextGenScoutDataset.json.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCOUT = ROOT / "desktop-ui" / "src" / "sheet" / "nextGenScoutDataset.json"
CACHE = ROOT / "data" / "ops_patent_cache.json"
PROBLEMS = ROOT / "data" / "deepdive_problems.csv"

sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

# EPO namespaces commonly seen in OPS XML
NS = {
    "ops": "http://ops.epo.org",
    "ex": "http://www.epo.org/exchange",
}

# Applicant hints that keep academic / public-research filings (UK + IT focus)
ACADEMIC_APPLICANT_RE = re.compile(
    r"\b(university|universit|politecnico|college|nhs|foundation.?trust|"
    r"istituto|consiglio nazionale|cnr\b|irccs|humanitas|san.?raffaele|"
    r"imperial|oxford|cambridge|ucl\b|king.?s|edinburgh|glasgow|leeds|"
    r"manchester|birmingham|cardiff|nottingham|southampton|newcastle|"
    r"torino|milan|milano|bologna|padova|padua|roma|rome|napoli|naples|"
    r"brescia|genova|genoa|pisa|firenze|florence|pavia|verona|catania|"
    r"netval|infn|enea\b|iss\b|cambridge.?entpr|cambridge.?enterprise|"
    r"cancer.?research.?tech|cruk\b|cancer.?research.?uk|"
    r"medical.?research.?council|\bmrc\b|wellcome|sanger|babraham|"
    r"francis.?crick|max.?planck|cnrs\b|inserm)\b",
    re.I,
)

# Desk often uses nicknames; EPO inventor fields use legal given names.
_GIVEN_NAME_EXPAND: dict[str, list[str]] = {
    "greg": ["gregory"],
    "alex": ["alexander", "alexandra"],
    "chris": ["christopher", "christine"],
    "dan": ["daniel"],
    "dave": ["david"],
    "ed": ["edward", "edmund"],
    "jim": ["james"],
    "joe": ["joseph"],
    "matt": ["matthew"],
    "mike": ["michael"],
    "nick": ["nicholas"],
    "phil": ["philip", "phillip"],
    "rick": ["richard"],
    "rob": ["robert"],
    "sam": ["samuel", "samantha"],
    "steve": ["stephen", "steven"],
    "tom": ["thomas"],
    "tony": ["anthony"],
    "will": ["william"],
    "bill": ["william"],
}


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def _load_env_file(path: Path, *, overwrite: bool = False) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if not line.strip() or line.strip().startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if not k or not v or v.startswith("your_"):
            continue
        if overwrite or k not in os.environ:
            os.environ[k] = v


def _bootstrap_env() -> None:
    # Prefer dedicated OPS file, then root .env
    _load_env_file(ROOT / "config" / "epo_ops.env", overwrite=True)
    _load_env_file(ROOT / ".env", overwrite=False)
    try:
        import ai_secrets_store as sec

        sec.load_and_apply()
    except Exception:
        pass


def ops_credentials() -> tuple[str, str]:
    key = (
        os.environ.get("EPO_OPS_KEY")
        or os.environ.get("EPO_OPS_CONSUMER_KEY")
        or os.environ.get("OPS_KEY")
        or ""
    ).strip()
    secret = (
        os.environ.get("EPO_OPS_SECRET")
        or os.environ.get("EPO_OPS_CONSUMER_SECRET")
        or os.environ.get("OPS_SECRET")
        or ""
    ).strip()
    return key, secret


def norm_name(s: str) -> str:
    s = (s or "").lower()
    s = s.replace("\u2010", "-").replace("\u2011", "-").replace("\u2013", "-")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


_NAME_PARTICLES = {
    "de",
    "di",
    "da",
    "del",
    "della",
    "delle",
    "dei",
    "van",
    "von",
    "la",
    "le",
    "du",
    "st",
    "ste",
}


def inventor_cql_variants(full_name: str) -> list[str]:
    """Build a few CQL inventor queries (Last First / Last Initial / nickname expand)."""
    parts = [p for p in re.split(r"\s+", (full_name or "").strip()) if p.lower() not in {"sir", "dr", "prof"}]
    if not parts:
        return []
    first = parts[0]
    # "Rita De Sanctis" → last = "De Sanctis"
    if len(parts) >= 3 and parts[-2].lower().rstrip(".") in _NAME_PARTICLES:
        last = f"{parts[-2]} {parts[-1]}"
    else:
        last = parts[-1]
    last_a = last.encode("ascii", "ignore").decode("ascii") or last
    first_a = first.encode("ascii", "ignore").decode("ascii") or first
    last_compact = parts[-1].encode("ascii", "ignore").decode("ascii") or parts[-1]
    first_forms = [first_a]
    for alt in _GIVEN_NAME_EXPAND.get(first_a.lower(), []):
        if alt not in {f.lower() for f in first_forms}:
            first_forms.append(alt)
    variants: list[str] = []
    # Prefer expanded legal given name first (Greg → Gregory) to avoid homonyms
    for fa in reversed(first_forms) if len(first_forms) > 1 else first_forms:
        # reversed so Gregory is tried before Greg when both exist
        pass
    ordered_first = []
    for fa in first_forms:
        if fa.lower() != first_a.lower():
            ordered_first.append(fa)
    ordered_first.append(first_a)
    for fa in ordered_first:
        variants.append(f'inventor="{last_a} {fa}"')
        variants.append(f'inventor="{last_compact} {fa}"')
    variants.append(f'inventor="{last_a} {first_a[0]}"')
    variants.append(f"inventor={last_compact}")
    out: list[str] = []
    for v in variants:
        if v not in out:
            out.append(v)
    return out


class OpsClient:
    AUTH_URL = "https://ops.epo.org/3.2/auth/accesstoken"
    SEARCH_URL = "https://ops.epo.org/3.2/rest-services/published-data/search"
    SEARCH_BIBLIO_URL = "https://ops.epo.org/3.2/rest-services/published-data/search/biblio"
    BIBLIO_EPODOC = (
        "https://ops.epo.org/3.2/rest-services/published-data/publication/epodoc/{num}/biblio"
    )
    BIBLIO_DOCDB = (
        "https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/{num}/biblio"
    )

    def __init__(self, key: str, secret: str):
        self.key = key
        self.secret = secret
        self.token: str | None = None
        self.token_ts = 0.0
        self.min_interval = 5.0  # seconds between OPS calls (free-tier robot guard)
        self._last_call = 0.0
        self._robot_hits = 0

    def _ensure_token(self) -> str:
        if self.token and (time.time() - self.token_ts) < 1000:
            return self.token
        basic = base64.b64encode(f"{self.key}:{self.secret}".encode()).decode()
        req = urllib.request.Request(
            self.AUTH_URL,
            data=b"grant_type=client_credentials",
            headers={
                "Authorization": f"Basic {basic}",
                "Content-Type": "application/x-www-form-urlencoded",
                "User-Agent": "SuperNovaDesk/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        self.token = data["access_token"]
        self.token_ts = time.time()
        return self.token

    def _pace(self) -> None:
        gap = time.time() - self._last_call
        if gap < self.min_interval:
            time.sleep(self.min_interval - gap)

    def _get(self, url: str, extra_headers: dict | None = None, retries: int = 4) -> bytes | None:
        delay = 2.0
        for attempt in range(retries):
            try:
                self._pace()
                token = self._ensure_token()
                headers = {
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/exchange+xml",
                    "User-Agent": "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)",
                }
                if extra_headers:
                    headers.update(extra_headers)
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=60) as resp:
                    self._last_call = time.time()
                    return resp.read()
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", "replace")[:400]
                self._last_call = time.time()
                if e.code == 401:
                    self.token = None
                if e.code == 403 and "RobotDetected" in body:
                    self._robot_hits += 1
                    wait = 180.0 + attempt * 60.0 + self._robot_hits * 30.0
                    log(f"  OPS robot throttle — wait {wait:.0f}s (hit#{self._robot_hits})")
                    time.sleep(wait)
                    self.min_interval = min(self.min_interval + 1.5, 12.0)
                    continue
                if e.code == 429 or e.code >= 500:
                    log(f"  OPS HTTP {e.code} backoff {delay:.1f}s")
                    time.sleep(delay)
                    delay = min(delay * 1.8, 60)
                    continue
                if e.code == 404:
                    return None
                log(f"  OPS HTTP {e.code}: {body[:200]}")
                return None
            except Exception as e:
                log(f"  OPS err {e}")
                time.sleep(delay)
                delay = min(delay * 1.8, 40)
        return None

    def search(self, cql: str, range_end: int = 25) -> list[dict]:
        q = urllib.parse.urlencode({"q": cql})
        url = f"{self.SEARCH_URL}?{q}"
        raw = self._get(url, extra_headers={"X-OPS-Range": f"1-{range_end}"})
        if not raw:
            return []
        return parse_search_results(raw)

    def search_total(self, cql: str) -> int | None:
        """Return OPS ``total-result-count`` without fetching the hit list."""
        q = urllib.parse.urlencode({"q": cql})
        url = f"{self.SEARCH_URL}?{q}"
        raw = self._get(url, extra_headers={"X-OPS-Range": "1-1"})
        if not raw:
            return None
        return parse_total_result_count(raw)

    def search_biblio(self, cql: str, range_end: int = 12) -> list[dict]:
        """One-shot search that returns bibliographic data (title/applicants/inventors)."""
        q = urllib.parse.urlencode({"q": cql})
        url = f"{self.SEARCH_BIBLIO_URL}?{q}"
        raw = self._get(url, extra_headers={"X-OPS-Range": f"1-{range_end}"})
        if not raw:
            return []
        return parse_search_biblio_results(raw)

    def biblio(self, hit: dict) -> dict | None:
        """Fetch biblio using epodoc first, then docdb (country.doc.kind)."""
        candidates: list[tuple[str, str]] = []
        epodoc = (hit.get("epodoc") or "").strip()
        docdb = (hit.get("docdb") or "").strip()
        number = (hit.get("number") or "").strip()
        if epodoc:
            candidates.append(("epodoc", epodoc))
        if docdb:
            candidates.append(("docdb", docdb))
        if number and number not in {epodoc, docdb}:
            candidates.append(("epodoc", number))
        for kind, num in candidates:
            if kind == "epodoc":
                url = self.BIBLIO_EPODOC.format(num=urllib.parse.quote(num, safe=""))
            else:
                url = self.BIBLIO_DOCDB.format(num=urllib.parse.quote(num, safe="."))
            raw = self._get(url)
            if raw:
                return parse_biblio(raw, number or num)
        return None


def _local(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[-1]
    return tag


def parse_search_biblio_results(xml_bytes: bytes) -> list[dict]:
    """Parse OPS search/biblio exchange documents into desk biblio dicts."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return []
    out: list[dict] = []
    for el in root.iter():
        if _local(el.tag) != "exchange-document":
            continue
        # Each exchange-document is a full biblio payload
        raw = ET.tostring(el, encoding="utf-8")
        country = el.attrib.get("country") or ""
        doc = el.attrib.get("doc-number") or ""
        kind = el.attrib.get("kind") or ""
        fallback = f"{country}{doc}{kind}".strip() or "unknown"
        biblio = parse_biblio(raw, fallback)
        if biblio.get("title") or biblio.get("number"):
            out.append(biblio)
    # de-dupe by number
    seen: set[str] = set()
    uniq: list[dict] = []
    for b in out:
        key = b.get("number") or b.get("title") or ""
        if not key or key in seen:
            continue
        seen.add(key)
        uniq.append(b)
    return uniq


def parse_total_result_count(xml_bytes: bytes) -> int | None:
    """Read ``ops:biblio-search/@total-result-count`` (or exchange equivalent)."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return None
    for el in root.iter():
        if _local(el.tag) != "biblio-search":
            continue
        raw = el.attrib.get("total-result-count") or el.attrib.get(
            "{http://ops.epo.org}total-result-count"
        )
        if raw is None:
            continue
        try:
            return int(str(raw).replace(",", "").strip())
        except ValueError:
            continue
    # Some payloads put the count only in a header-like attribute on the root child.
    for el in list(root):
        raw = el.attrib.get("total-result-count")
        if raw is None:
            continue
        try:
            return int(str(raw).replace(",", "").strip())
        except ValueError:
            continue
    return None


def parse_search_results(xml_bytes: bytes) -> list[dict]:
    """Parse OPS search XML into hits with both epodoc and docdb identifiers."""
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return []

    out: list[dict] = []
    # Each publication-reference may contain docdb + epodoc document-id children
    for pref in root.iter():
        if _local(pref.tag) != "publication-reference":
            continue
        epodoc = ""
        docdb = ""
        country = kind = doc_num = date = ""
        for did in pref.iter():
            if _local(did.tag) != "document-id":
                continue
            id_type = (did.attrib.get("document-id-type") or "").lower()
            c = d = k = dt = ""
            for child in list(did):
                ln = _local(child.tag)
                if ln == "country":
                    c = (child.text or "").strip()
                elif ln == "doc-number":
                    d = (child.text or "").strip()
                elif ln == "kind":
                    k = (child.text or "").strip()
                elif ln == "date":
                    dt = (child.text or "").strip()
            if not d:
                continue
            if id_type == "epodoc":
                # epodoc doc-number is usually already "EP1234567A1" or "EP1234567"
                epodoc = d
                if c and not d.upper().startswith(c.upper()):
                    epodoc = f"{c}{d}{k}"
            elif id_type == "docdb" or (c and d):
                country, doc_num, kind = c or country, d or doc_num, k or kind
                if c and d:
                    docdb = f"{c}.{d}.{k}" if k else f"{c}.{d}"
                if dt:
                    date = dt
        if not epodoc and not docdb:
            continue
        number = epodoc or (f"{country}{doc_num}{kind}" if country and doc_num else docdb)
        out.append(
            {
                "epodoc": epodoc,
                "docdb": docdb,
                "number": number,
                "country": country,
                "kind": kind,
                "date": date,
            }
        )

    seen: set[str] = set()
    uniq: list[dict] = []
    for r in out:
        key = r.get("docdb") or r.get("epodoc") or r.get("number") or ""
        if not key or key in seen:
            continue
        seen.add(key)
        uniq.append(r)
    return uniq


def parse_biblio(xml_bytes: bytes, fallback_num: str) -> dict:
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        return {"number": fallback_num, "title": "", "applicants": [], "inventors": []}

    title = ""
    abstract = ""
    applicants: list[str] = []
    inventors: list[str] = []
    number = fallback_num
    year = None
    date = ""

    for el in root.iter():
        ln = _local(el.tag)
        if ln == "invention-title" and (el.text or "").strip():
            lang = (el.attrib.get("lang") or "").lower()
            if not title or lang == "en":
                title = (el.text or "").strip()
        elif ln == "abstract" or ln == "p":
            # abstract paragraphs
            txt = "".join(el.itertext()).strip()
            if txt and len(txt) > len(abstract):
                # only keep if parent looks like abstract
                parent = ""
                # ElementTree has no getparent in stdlib — use heuristic
                if ln == "p" and len(txt) > 40:
                    abstract = txt[:1200]
                elif ln == "abstract":
                    abstract = txt[:1200]
        elif ln == "applicant-name" or ln == "inventor-name":
            name_el = None
            for c in el.iter():
                if _local(c.tag) == "name" and (c.text or "").strip():
                    name_el = c
                    break
            nm = (name_el.text if name_el is not None else "").strip()
            if not nm:
                continue
            if ln == "applicant-name" and nm not in applicants:
                applicants.append(nm)
            if ln == "inventor-name" and nm not in inventors:
                inventors.append(nm)
        elif ln == "doc-number" and el.text:
            # keep first substantial
            if len((el.text or "")) > 4 and number == fallback_num:
                # look at siblings for country
                pass
        elif ln == "date" and (el.text or "").strip():
            d = (el.text or "").strip()
            if len(d) >= 4 and not date:
                date = d
                try:
                    year = int(d[:4])
                except ValueError:
                    year = None

    # Better publication number from publication-reference (prefer epodoc)
    epodoc_num = ""
    docdb_num = ""
    for el in root.iter():
        if _local(el.tag) != "document-id":
            continue
        id_type = (el.attrib.get("document-id-type") or "").lower()
        country = doc = kind = ""
        for child in list(el):
            cl = _local(child.tag)
            if cl == "country":
                country = (child.text or "").strip()
            elif cl == "doc-number":
                doc = (child.text or "").strip()
            elif cl == "kind":
                kind = (child.text or "").strip()
        if not doc:
            continue
        if id_type == "epodoc":
            # epodoc doc-number already includes country, e.g. WO2021078799
            epodoc_num = doc if not kind or doc.upper().endswith(kind.upper()) else f"{doc}{kind}"
        elif id_type == "docdb" and country and doc:
            docdb_num = f"{country}{doc}{kind}"
    number = epodoc_num or docdb_num or number
    # Guard against accidental country duplication (WOWO… / EPEP…)
    if re.match(r"^([A-Z]{2})\1", number or "", re.I):
        number = number[2:]

    # IPC / CPC classifications (Gate 2 — persist onto company.families).
    classifications: list[str] = []
    for el in root.iter():
        ln = _local(el.tag)
        if ln not in {
            "classification-ipcr",
            "classification-cpc",
            "classification-ecla",
            "ipc",
            "cpc",
        }:
            # Also catch <text> under classification nodes via parent walk below
            pass
        if ln in {"classification-ipcr", "classification-cpc", "classification-ecla"}:
            text_bits: list[str] = []
            for child in el.iter():
                cl = _local(child.tag)
                if cl in {"text", "symbol"} and (child.text or "").strip():
                    text_bits.append((child.text or "").strip())
                elif cl in {"section", "class", "subclass", "main-group", "subgroup"} and (
                    child.text or ""
                ).strip():
                    text_bits.append((child.text or "").strip())
            joined = "".join(text_bits) if text_bits and all(len(t) <= 4 for t in text_bits) else " ".join(text_bits)
            if not joined and (el.text or "").strip():
                joined = (el.text or "").strip()
            code = re.sub(r"\s+", "", joined.upper())
            # Keep stem like A61P35 or A61P35/00
            m = re.match(r"^([A-Z]\d{2}[A-Z]?\d{0,4})", code.replace("/", ""))
            if m:
                stem = m.group(1)
                # Prefer readable A61P35 form
                pretty = re.sub(r"^([A-Z]\d{2}[A-Z])(\d+)", r"\1\2", stem)
                if pretty and pretty not in classifications:
                    classifications.append(pretty[:12])
            elif code and code not in classifications and len(code) >= 4:
                classifications.append(code[:16])
        if ln in {"ipc", "cpc"} and (el.text or "").strip():
            raw = re.sub(r"\s+", "", (el.text or "").strip().upper())
            if raw and raw not in classifications:
                classifications.append(raw[:16])

    return {
        "number": number,
        "title": title,
        "abstract": abstract,
        "applicants": applicants,
        "inventors": inventors,
        "year": year,
        "date": date,
        "classifications": classifications[:24],
    }


def applicant_is_academic(applicants: list[str]) -> bool:
    blob = " | ".join(applicants)
    return bool(ACADEMIC_APPLICANT_RE.search(blob))


_INST_STOP = {
    "university",
    "universita",
    "università",
    "college",
    "institute",
    "istituto",
    "hospital",
    "ospedale",
    "school",
    "faculty",
    "centre",
    "center",
    "research",
    "ricerca",
    "national",
    "nazionale",
    "foundation",
    "trust",
    "dept",
    "department",
    "of",
    "the",
    "and",
    "di",
    "del",
    "della",
    "degli",
    "delle",
}


def institute_tokens(institute: str) -> list[str]:
    """Distinctive tokens from the desk institute for assignee cross-check."""
    parts = re.split(r"[^a-zA-Z0-9]+", institute or "")
    out: list[str] = []
    for tok in parts:
        t = tok.lower().strip()
        if len(t) < 4 or t in _INST_STOP:
            continue
        if t not in out:
            out.append(t)
    return out


def applicant_matches_institute(applicants: list[str], institute: str) -> bool:
    """True when Current Assignee / applicants overlap the researcher's university."""
    if not applicants or not institute:
        return False
    blob = " ".join(applicants).lower()
    toks = institute_tokens(institute)
    if not toks:
        return False
    # Require at least one distinctive institute token in assignee text
    return any(tok in blob for tok in toks)


def inventor_name_matches(inventors: list[str], full_name: str) -> bool:
    parts = norm_name(full_name).split()
    if not parts:
        return False
    last = parts[-1]
    first = parts[0] if parts else ""
    if not last or len(last) < 3:
        return False
    first_forms = {first}
    for alt in _GIVEN_NAME_EXPAND.get(first, []):
        first_forms.add(alt)
    # Also accept nickname if desk used full form
    for nick, alts in _GIVEN_NAME_EXPAND.items():
        if first in alts:
            first_forms.add(nick)
    for inv in inventors:
        ni = norm_name(inv)
        toks = set(ni.split())
        if last not in toks and last not in ni:
            continue
        if not first or len(first) < 2:
            return True
        if any(f in toks or f in ni for f in first_forms if len(f) >= 2):
            return True
        # Initial only (Hannon G)
        if first[0] in toks or any(t == first[0] for t in toks):
            return True
    return False


def to_desk_patent(biblio: dict, full_name: str) -> dict:
    number = biblio.get("number") or ""
    href = f"https://worldwide.espacenet.com/patent/search?q=pn%3D{urllib.parse.quote(number)}" if number else None
    abs_txt = (biblio.get("abstract") or "")[:900]
    apps = biblio.get("applicants") or []
    note = ""
    if apps:
        note = f"Assignee: {apps[0][:140]}"
        if len(apps) > 1:
            note += f" (+{len(apps) - 1})"
    row: dict = {
        "title": (biblio.get("title") or number or "Patent")[:240],
        "year": biblio.get("year"),
        "number": number,
        "href": href,
        "by": full_name,
        "note": note,
        "applicants": apps[:6],
        "source": "epo_ops",
    }
    if abs_txt:
        row["abstract"] = {"en": abs_txt, "it": abs_txt}
    return row


def load_cache() -> dict:
    if CACHE.is_file():
        try:
            return json.loads(CACHE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(c: dict) -> None:
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding="utf-8")


def load_problem_names() -> set[str]:
    if not PROBLEMS.is_file():
        return set()
    import csv

    out: set[str] = set()
    with PROBLEMS.open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("severity") in ("empty", "clone", "thin", "partial"):
                out.add(norm_name(row.get("name") or ""))
    return out


def enrich_person_patents(
    client: OpsClient | None,
    person: dict,
    institute: str,
    cache: dict,
    force: bool,
    max_patents: int,
    prefer_academic: bool,
    dry_run: bool,
) -> bool:
    name = (person.get("name") or "").strip()
    if not name:
        return False
    cache_key = norm_name(name)
    if not force and cache_key in cache and cache[cache_key].get("inventorPatents") is not None:
        cached = cache[cache_key]
        person["inventorPatents"] = cached.get("inventorPatents") or []
        if cached.get("patents") is not None:
            person["patents"] = cached["patents"]
        return True

    if dry_run or client is None:
        log(f"    DRY queries: {inventor_cql_variants(name)[:2]}")
        return False

    hits: list[dict] = []
    seen_num: set[str] = set()
    # Try legal given-name first (Greg→Gregory), then nickname; stop early if
    # we already have institute/academic hits (free-tier robot budget).
    variants = inventor_cql_variants(name)[:3]
    biblios: list[dict] = []
    for cql in variants:
        batch = client.search_biblio(cql, range_end=max(8, min(max_patents, 25)))
        log(f"    OPS biblio '{cql}' → {len(batch)} hits")
        if not batch:
            continue
        biblios.extend(batch)
        # Peek: any academic/institute hit with this query?
        peek_ok = False
        for b in batch:
            apps = b.get("applicants") or []
            if applicant_matches_institute(apps, institute) or applicant_is_academic(apps):
                peek_ok = True
                break
        if peek_ok:
            break

    for biblio in biblios:
        num = biblio.get("number") or biblio.get("title") or ""
        if not num or num in seen_num:
            continue
        seen_num.add(num)
        inventors = biblio.get("inventors") or []
        # Cross-check: inventor must match desk researcher when inventors are listed
        if inventors and not inventor_name_matches(inventors, name):
            continue
        apps = biblio.get("applicants") or []
        academic = applicant_is_academic(apps)
        # Cross-check: Current Assignee ↔ researcher's university / institute
        inst_hit = applicant_matches_institute(apps, institute)
        score = 0
        if inst_hit:
            score += 5  # strongest signal
        if academic:
            score += 3
        if prefer_academic and not academic and not inst_hit:
            score -= 3
        hits.append((score, biblio))

    hits.sort(key=lambda x: (-x[0], -(x[1].get("year") or 0)))
    # Prefer assignee=institute or academic. Hits are already inventor-name matched.
    # When academic/institute filter keeps nothing but OPS returned inventor hits
    # (spinouts / pharma co-filings — Comoglio/Metis class), fall back to those
    # filings so desk "~N patents" can become N product cards.
    if prefer_academic:
        kept = [b for s, b in hits if s >= 3][:max_patents]
        inst_kept = [
            b
            for s, b in hits
            if s >= 5 and applicant_matches_institute(b.get("applicants") or [], institute)
        ][:max_patents]
        if inst_kept:
            kept = inst_kept
        if not kept and hits:
            kept = [b for _, b in hits[:max_patents]]
            log(
                f"    academic/institute filter empty — "
                f"industry/spinout fallback {len(kept)} inventor-matched"
            )
    else:
        kept = [b for _, b in hits[:max_patents]]

    patents = [to_desk_patent(b, name) for b in kept if b.get("title") or b.get("number")]
    person["inventorPatents"] = patents
    person["patents"] = len(patents) if patents else person.get("patents")
    if patents and person.get("patents") is None:
        person["patents"] = len(patents)
    # If we found filings, set count explicitly
    if patents:
        person["patents"] = len(patents)

    cache[cache_key] = {
        "inventorPatents": patents,
        "patents": person.get("patents"),
        "ts": int(time.time()),
    }
    log(f"    → {len(patents)} patents kept")
    return True


def main() -> None:
    _bootstrap_env()
    ap = argparse.ArgumentParser()
    ap.add_argument("--names", nargs="*")
    ap.add_argument(
        "--names-file",
        default="",
        help="Text file with one researcher name per line (comments with #)",
    )
    ap.add_argument("--lane", default="")
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--max-patents", type=int, default=8)
    ap.add_argument("--problems-only", action="store_true")
    ap.add_argument("--has-openalex", action="store_true")
    ap.add_argument(
        "--prefer-academic",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Keep academic/institute assignees (default). Use --no-prefer-academic for industry spinouts.",
    )
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--sleep", type=float, default=6.0)
    args = ap.parse_args()

    key, secret = ops_credentials()
    if not args.dry_run and (not key or not secret):
        log("ERROR: missing EPO OPS credentials.")
        log("1) Register free: https://developers.epo.org/")
        log("2) Create an application → Consumer Key + Secret")
        log("3) Add to .env:")
        log("     EPO_OPS_KEY=...")
        log("     EPO_OPS_SECRET=...")
        log("Then re-run. Use --dry-run to list candidates without calling OPS.")
        sys.exit(2)

    client = None if args.dry_run else OpsClient(key, secret)
    if client:
        try:
            client._ensure_token()
            log("OPS auth OK")
        except Exception as e:
            log(f"ERROR: OPS auth failed: {e}")
            sys.exit(3)

    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    cache = load_cache()
    problem_names = load_problem_names() if args.problems_only else set()
    names_from_args = [n for n in (args.names or []) if n]
    if args.names_file:
        nf = Path(args.names_file)
        if nf.is_file():
            for line in nf.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                names_from_args.append(line)
    name_filter = {norm_name(n) for n in names_from_args if n}

    seen: set[str] = set()
    targets: list[tuple[str, str, dict]] = []
    for lane in scout.get("lanes") or []:
        lid = lane.get("id") or ""
        if args.lane and lid != args.lane:
            continue
        for node in lane.get("supply") or []:
            inst = node.get("institute") or ""
            for _plat, ev in (node.get("evidence") or {}).items():
                if not isinstance(ev, dict):
                    continue
                for person in ev.get("people") or []:
                    nm = person.get("name") or ""
                    keyn = norm_name(nm)
                    if name_filter and keyn not in name_filter:
                        continue
                    if problem_names and keyn not in problem_names:
                        continue
                    if args.has_openalex:
                        oid = person.get("openalexId") or ""
                        if not re.search(r"A\d+", oid):
                            continue
                    if keyn in seen:
                        continue
                    # skip already processed (incl. empty inventorPatents) unless force/names
                    if not args.force and not name_filter:
                        ips = person.get("inventorPatents")
                        # Treat Google Patents stubs as unprocessed — re-queue for OPS
                        only_stub = (
                            isinstance(ips, list)
                            and len(ips) > 0
                            and all(
                                re.search(
                                    r"google patents|inventor portfolio",
                                    (x.get("title") or ""),
                                    re.I,
                                )
                                for x in ips
                                if isinstance(x, dict)
                            )
                        )
                        if "inventorPatents" in person and not only_stub:
                            continue
                        cached = cache.get(keyn) or {}
                        if cached.get("inventorPatents") is not None and not only_stub:
                            person["inventorPatents"] = cached.get("inventorPatents") or []
                            if cached.get("patents") is not None:
                                person["patents"] = cached["patents"]
                            continue
                    seen.add(keyn)
                    targets.append((lid, inst, person))

    log(f"candidates={len(targets)} limit={args.limit} dry_run={args.dry_run}")
    enriched: dict[str, dict] = {}
    ok = 0
    for i, (lid, inst, person) in enumerate(targets, 1):
        if args.limit and i > args.limit:
            break
        name = person.get("name") or ""
        log(f"[{i}] {lid} · {inst[:40]} · {name}")
        blob = json.loads(json.dumps(person))
        if enrich_person_patents(
            client,
            blob,
            inst,
            cache,
            args.force,
            args.max_patents,
            args.prefer_academic,
            args.dry_run,
        ):
            enriched[norm_name(name)] = blob
            ok += 1
            # Checkpoint after each person (survive kills / robot storms)
            if not args.dry_run:
                save_cache(cache)
                # apply this person into scout + flush
                for lane in scout.get("lanes") or []:
                    for node in lane.get("supply") or []:
                        for _plat, ev in (node.get("evidence") or {}).items():
                            if not isinstance(ev, dict):
                                continue
                            for person in ev.get("people") or []:
                                if norm_name(person.get("name") or "") != norm_name(name):
                                    continue
                                if "inventorPatents" in blob:
                                    person["inventorPatents"] = blob["inventorPatents"]
                                if "patents" in blob:
                                    person["patents"] = blob["patents"]
                SCOUT.write_text(
                    json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
                )
        time.sleep(args.sleep)

    if args.dry_run:
        log(f"dry-run done candidates_listed={min(len(targets), args.limit or len(targets))}")
        return

    log(f"done enriched={ok} instances={ok} cache={CACHE}")


if __name__ == "__main__":
    main()
