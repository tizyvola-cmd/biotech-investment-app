"""Probe Google Patents HTML for inventor names on one desk patent."""
from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def clean(value: str, limit: int = 120) -> str:
    text = re.sub(r"<[^>]+>", " ", value or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def inventors(page: str) -> list[str]:
    return [
        clean(chunk)
        for chunk in re.findall(r'<dd itemprop="inventor"[^>]*>(.*?)</dd>', page, re.S)
    ][:8]


def main() -> None:
    num = sys.argv[1] if len(sys.argv) > 1 else "CA3261444"
    url = f"https://patents.google.com/patent/{num}/en"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        raw = resp.read().decode("utf-8", "replace")
    names = inventors(raw)
    print(json.dumps({"number": num, "bytes": len(raw), "inventors": names}, ensure_ascii=False))


if __name__ == "__main__":
    main()
