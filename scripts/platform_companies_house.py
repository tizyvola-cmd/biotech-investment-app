"""UK Companies House helpers for the Platforms incorporation watcher.

Free API key: https://developer.company-information.service.gov.uk/
Env: COMPANIES_HOUSE_API_KEY (or CH_API_KEY / COMPANIES_HOUSE_KEY).
"""
from __future__ import annotations

import base64
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]

# Life-science / biotech SIC codes (UK).
SIC_BIOTECH_CORE = {"72110"}  # R&D on biotechnology — always keep
SIC_BIOTECH_RELATED = {
    "72190",  # other natural sciences R&D (noisy — name gate)
    "21200",  # manufacture of pharmaceutical preparations
    "21100",  # manufacture of basic pharmaceutical products
    "26600",  # electromedical / irradiation equipment
}

# Name must hint at therapeutic / delivery tech when SIC is broad.
PLATFORM_NAME_RE = re.compile(
    r"therapeut|biotech|pharma|bio(?:logics?)?\b|nano|lipid|liposom|conjugat|\badc\b|"
    r"antibody|peptide|oligonucleotide|\bmrna\b|\brna\b|sirna|as[o0]\b|delivery|"
    r"vaccine|vaccin|cell[\s-]?therap|gene[\s-]?therap|exosome|polymer|formulation|"
    r"oncolog|immuno|nucleic|precision\s+medicine|life\s+sciences?",
    re.I,
)

ADV_SEARCH_LIVE = "https://api.company-information.service.gov.uk/advanced-search/companies"
ADV_SEARCH_SANDBOX = (
    "https://api-sandbox.company-information.service.gov.uk/advanced-search/companies"
)
COMPANY_PROBE_LIVE = "https://api.company-information.service.gov.uk/company/00000006"
COMPANY_PROBE_SANDBOX = (
    "https://api-sandbox.company-information.service.gov.uk/company/00000006"
)
UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"


def ch_env() -> str:
    """live (default) or sandbox — match the app type in the Developer Hub."""
    for key in ("COMPANIES_HOUSE_ENV", "CH_ENV"):
        val = (os.environ.get(key) or "").strip().casefold()
        if val in ("sandbox", "test", "live", "production", "prod"):
            if val in ("test", "sandbox"):
                return "sandbox"
            return "live"
    env_path = ROOT / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            if k.strip() in ("COMPANIES_HOUSE_ENV", "CH_ENV"):
                val = v.strip().strip('"').strip("'").casefold()
                if val in ("test", "sandbox"):
                    return "sandbox"
                if val in ("live", "production", "prod"):
                    return "live"
    return "live"


def ch_api_base_urls() -> tuple[str, str]:
    if ch_env() == "sandbox":
        return ADV_SEARCH_SANDBOX, COMPANY_PROBE_SANDBOX
    return ADV_SEARCH_LIVE, COMPANY_PROBE_LIVE


def ch_api_key() -> str:
    for key in (
        "COMPANIES_HOUSE_API_KEY",
        "CH_API_KEY",
        "COMPANIES_HOUSE_KEY",
        "COMPANIES_HOUSE_API_KEY_LIVE",
    ):
        val = (os.environ.get(key) or "").strip().strip('"').strip("'")
        if val:
            return val
    # Soft-load .env without requiring python-dotenv
    env_path = ROOT / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k in {
                "COMPANIES_HOUSE_API_KEY",
                "CH_API_KEY",
                "COMPANIES_HOUSE_KEY",
                "COMPANIES_HOUSE_API_KEY_LIVE",
            } and v:
                os.environ[k] = v
                return v
    return ""


def company_href(number: str) -> str:
    n = re.sub(r"\s+", "", (number or "").upper())
    return f"https://find-and-update.company-information.service.gov.uk/company/{n}"


def normalize_company_id(number: str) -> str:
    n = re.sub(r"\s+", "", (number or "").upper())
    return f"uk-{n}" if n else ""


def sic_list(row: dict[str, Any]) -> list[str]:
    raw = row.get("sic_codes") or row.get("sicCodes") or []
    out: list[str] = []
    for item in raw:
        code = re.sub(r"\D", "", str(item))[:5]
        if code:
            out.append(code.zfill(5) if len(code) <= 5 else code)
    return out


def name_is_platformish(name: str) -> bool:
    return bool(PLATFORM_NAME_RE.search(name or ""))


def keep_company(row: dict[str, Any]) -> bool:
    """Core biotech SIC always; related SIC only with platform-ish name."""
    name = str(row.get("company_name") or row.get("name") or "")
    codes = set(sic_list(row))
    if codes & SIC_BIOTECH_CORE:
        return True
    if codes & SIC_BIOTECH_RELATED and name_is_platformish(name):
        return True
    # No SIC / odd filings: still keep strong therapeutic names
    if not codes and name_is_platformish(name):
        return True
    return False


def tech_hints_from_name(name: str) -> list[str]:
    hints: list[str] = []
    blob = name or ""
    checks = [
        (r"conjugat|\badc\b|antibody.?drug", "conjugate"),
        (r"lipid|liposom|\blnp\b|nano", "carrier"),
        (r"linker|cleavab", "linker"),
        (r"sirna|mrna|oligonucleotide|antisense|rna\b", "payload"),
        (r"exosome|delivery|formulation|polymer", "carrier"),
        (r"therapeut|biotech|pharma|vaccine|cell therap|gene therap", "platform"),
    ]
    for pat, label in checks:
        if re.search(pat, blob, re.I) and label not in hints:
            hints.append(label)
    return hints[:4]


def _auth_header(key: str) -> str:
    token = base64.b64encode(f"{key}:".encode("ascii")).decode("ascii")
    return f"Basic {token}"


def http_get_json(url: str, *, key: str, retries: int = 4) -> dict[str, Any] | None:
    delay = 1.5
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "Authorization": _auth_header(key),
                    "Accept": "application/json",
                    "User-Agent": UA,
                },
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 502, 503, 504):
                wait = 20.0 + attempt * 15.0
                print(f"  CH HTTP {exc.code} — wait {wait:.0f}s", flush=True)
                time.sleep(wait)
                continue
            body = ""
            try:
                body = exc.read().decode("utf-8", "replace")[:200]
            except Exception:
                pass
            print(f"  CH HTTP {exc.code}: {body}", flush=True)
            return None
        except Exception as exc:
            print(f"  CH err {exc}", flush=True)
            time.sleep(delay)
            delay = min(delay * 1.8, 20)
    return None


def advanced_search(
    *,
    key: str,
    incorporated_from: str,
    incorporated_to: str | None = None,
    sic_codes: list[str] | None = None,
    size: int = 100,
    start_index: int = 0,
) -> tuple[int, list[dict[str, Any]]]:
    params: list[tuple[str, str]] = [
        ("company_status", "active"),
        ("incorporated_from", incorporated_from),
        ("size", str(min(max(size, 1), 5000))),
        ("start_index", str(max(start_index, 0))),
    ]
    if incorporated_to:
        params.append(("incorporated_to", incorporated_to))
    for code in sic_codes or []:
        params.append(("sic_codes", str(code)))
    search_url, _probe = ch_api_base_urls()
    url = search_url + "?" + urllib.parse.urlencode(params)
    data = http_get_json(url, key=key)
    if not isinstance(data, dict):
        return 0, []
    items = [x for x in (data.get("items") or []) if isinstance(x, dict)]
    hits = int(data.get("hits") or data.get("total_results") or len(items) or 0)
    return hits, items


def search_biotech_incorporations(
    *,
    key: str,
    incorporated_from: str,
    incorporated_to: str | None = None,
    page_size: int = 100,
    max_pages: int = 20,
) -> list[dict[str, Any]]:
    """Page advanced search for core + related SIC codes, de-dupe by company number."""
    codes_batches = [
        sorted(SIC_BIOTECH_CORE),
        sorted(SIC_BIOTECH_RELATED),
    ]
    by_num: dict[str, dict[str, Any]] = {}
    for batch in codes_batches:
        start = 0
        for _page in range(max_pages):
            total, items = advanced_search(
                key=key,
                incorporated_from=incorporated_from,
                incorporated_to=incorporated_to,
                sic_codes=batch,
                size=page_size,
                start_index=start,
            )
            print(
                f"  SIC {','.join(batch)} start={start} got={len(items)} total≈{total}",
                flush=True,
            )
            if not items:
                break
            for row in items:
                num = re.sub(r"\s+", "", str(row.get("company_number") or "").upper())
                if not num:
                    continue
                if num not in by_num:
                    by_num[num] = row
            start += len(items)
            if start >= total or len(items) < page_size:
                break
            time.sleep(0.35)
    return list(by_num.values())


def row_to_hit(row: dict[str, Any], *, batch_id: str) -> dict[str, Any] | None:
    if not keep_company(row):
        return None
    number = re.sub(r"\s+", "", str(row.get("company_number") or "").upper())
    if not number:
        return None
    name = str(row.get("company_name") or "").strip()
    codes = sic_list(row)
    hints = tech_hints_from_name(name)
    return {
        "id": normalize_company_id(number),
        "companyNumber": number,
        "name": name,
        "country": "uk",
        "incorporatedOn": str(row.get("date_of_creation") or "")[:10],
        "sicCodes": codes,
        "status": str(row.get("company_status") or "active"),
        "href": company_href(number),
        "techHints": hints,
        "families": [h for h in hints if h in {"conjugate", "linker", "payload", "carrier", "barrier", "half_life"}],
        "patentNumbers": [],
        "universityId": None,
        "universityName": None,
        "source": "companies_house",
        "batchId": batch_id,
        "rawName": name,
    }
