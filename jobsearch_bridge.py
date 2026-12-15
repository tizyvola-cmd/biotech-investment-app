"""
Bridge SuperNova API ↔ local jobsearch project (CV → match → rank → docs).

Project root resolution (first hit wins):
1. SUPERNOVA_JOBSEARCH_ROOT
2. sibling ``../jobsearch/jobsearch``
3. ``c:\\coding\\jobsearch\\jobsearch``

Heavy ops (profile / run / generate) prefer the jobsearch ``.venv`` via subprocess
so SuperNova does not need sqlmodel/google-genai installed.
Match listing uses stdlib ``sqlite3`` against ``outputs/jobsearch.sqlite``.
"""

from __future__ import annotations

import base64
import json
import os
import sqlite3
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

_SUPERNOVA_ROOT = Path(__file__).resolve().parent


def resolve_jobsearch_root() -> Path | None:
    env = (os.environ.get("SUPERNOVA_JOBSEARCH_ROOT") or "").strip()
    if env:
        p = Path(env).expanduser().resolve()
        if _looks_like_root(p):
            return p
    candidates = [
        _SUPERNOVA_ROOT.parent / "jobsearch" / "jobsearch",
        _SUPERNOVA_ROOT.parent / "jobsearch",
        Path(r"c:\coding\jobsearch\jobsearch"),
    ]
    for c in candidates:
        try:
            if _looks_like_root(c.resolve()):
                return c.resolve()
        except OSError:
            continue
    return None


def _looks_like_root(p: Path) -> bool:
    return p.is_dir() and (p / "pyproject.toml").is_file() and (p / "config").is_dir()


def _jobsearch_python(root: Path) -> Path:
    win = root / ".venv" / "Scripts" / "python.exe"
    unix = root / ".venv" / "bin" / "python"
    if win.is_file():
        return win
    if unix.is_file():
        return unix
    return Path(sys.executable)


def _run_cli(root: Path, args: list[str], *, timeout: int = 900) -> dict[str, Any]:
    py = _jobsearch_python(root)
    cmd = [str(py), "-m", "jobsearch", *args, "--root", str(root)]
    env = os.environ.copy()
    # Ensure jobsearch .env is visible when subprocess starts from SuperNova cwd.
    env.setdefault("PYTHONPATH", str(root / "src"))
    proc = subprocess.run(
        cmd,
        cwd=str(root),
        capture_output=True,
        text=True,
        timeout=timeout,
        env=env,
        check=False,
    )
    return {
        "ok": proc.returncode == 0,
        "returncode": proc.returncode,
        "stdout": (proc.stdout or "")[-8000:],
        "stderr": (proc.stderr or "")[-4000:],
        "cmd": cmd,
    }


def status() -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        return {
            "ok": False,
            "error": (
                "jobsearch project not found. Set SUPERNOVA_JOBSEARCH_ROOT "
                "or place it at ../jobsearch/jobsearch next to SuperNova."
            ),
            "root": None,
        }
    inputs = root / "inputs"
    outputs = root / "outputs"
    cv_pdf = inputs / "cv.pdf"
    cv_docx = inputs / "cv.docx"
    cv_path = cv_pdf if cv_pdf.is_file() else (cv_docx if cv_docx.is_file() else None)
    profile = outputs / "profile.json"
    profile_meta: dict[str, Any] | None = None
    if profile.is_file():
        try:
            doc = json.loads(profile.read_text(encoding="utf-8"))
            facts = doc.get("facts") or []
            facts_n = len(facts) if isinstance(facts, list) else 0
            profile_meta = {
                "built_at": doc.get("built_at") or doc.get("generated_at"),
                "facts_count": facts_n,
            }
        except (OSError, json.JSONDecodeError):
            profile_meta = {"error": "unreadable profile.json"}
    matches_n = 0
    try:
        matches_n = int(list_matches(limit=500).get("count") or 0)
    except Exception:
        matches_n = 0
    brief_meta: dict[str, Any] | None = None
    brief_path = outputs / "recruiter_brief.json"
    if brief_path.is_file():
        try:
            bdoc = json.loads(brief_path.read_text(encoding="utf-8"))
            roles = bdoc.get("roles") or []
            brief_meta = {
                "built_at": bdoc.get("built_at"),
                "source": bdoc.get("source"),
                "roles_count": len(roles) if isinstance(roles, list) else 0,
                "summary": bdoc.get("summary") or "",
            }
        except (OSError, json.JSONDecodeError):
            brief_meta = {"error": "unreadable recruiter_brief.json"}
    last_refresh: dict[str, Any] | None = None
    stamp = outputs / "last_morning_refresh.json"
    if stamp.is_file():
        try:
            last_refresh = json.loads(stamp.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            last_refresh = {"error": "unreadable last_morning_refresh.json"}
    return {
        "ok": True,
        "root": str(root),
        "cv": {
            "present": cv_path is not None,
            "name": cv_path.name if cv_path else None,
            "path": str(cv_path) if cv_path else None,
            "mtime": (
                datetime.fromtimestamp(cv_path.stat().st_mtime).isoformat(timespec="seconds")
                if cv_path
                else None
            ),
        },
        "profile": profile_meta,
        "brief": brief_meta,
        "last_morning_refresh": last_refresh,
        "matches_count": matches_n,
        "tracker_xlsx": (outputs / "tracker.xlsx").is_file(),
        "report_html": (outputs / "report.html").is_file(),
        "linkedin_default_off": False,
        "indeed_default_on": True,
        "gemini_web_default_on": True,
        "web_discovery_default_on": True,
        "sources_note": (
            "ATS + LinkedIn guest API + web discovery + Indeed + Gemini web on by default. "
            "Recruiter brief drives LinkedIn/Indeed queries."
        ),
        "python": str(_jobsearch_python(root)),
    }


def save_cv(*, filename: str, data: bytes) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    inputs = root / "inputs"
    inputs.mkdir(parents=True, exist_ok=True)
    name = Path(filename or "cv.pdf").name
    lower = name.lower()
    if lower.endswith(".pdf"):
        dest = inputs / "cv.pdf"
    elif lower.endswith(".docx"):
        dest = inputs / "cv.docx"
    else:
        raise ValueError("CV must be PDF or DOCX")
    for other in (inputs / "cv.pdf", inputs / "cv.docx"):
        if other != dest and other.is_file():
            try:
                other.unlink()
            except OSError:
                pass
    dest.write_bytes(data)
    return {
        "ok": True,
        "saved_as": dest.name,
        "bytes": len(data),
        "path": str(dest),
    }


def save_cv_base64(*, filename: str, b64: str) -> dict[str, Any]:
    raw = base64.b64decode(b64, validate=False)
    return save_cv(filename=filename, data=raw)


def build_profile(*, use_cache: bool = True) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    args = ["profile", "build"]
    if not use_cache:
        args.append("--no-cache")
    out = _run_cli(root, args, timeout=300)
    if not out["ok"]:
        raise RuntimeError(
            (out.get("stderr") or out.get("stdout") or "profile build failed").strip()
        )
    profile_path = root / "outputs" / "profile.json"
    facts_preview: list[dict[str, Any]] = []
    facts_count = 0
    if profile_path.is_file():
        doc = json.loads(profile_path.read_text(encoding="utf-8"))
        facts = doc.get("facts") or []
        if isinstance(facts, list):
            facts_count = len(facts)
            facts_preview = [f for f in facts[:40] if isinstance(f, dict)]
    return {
        "ok": True,
        "path": str(profile_path),
        "facts_count": facts_count,
        "facts_preview": facts_preview,
        "cli": {"stdout": out.get("stdout"), "stderr": out.get("stderr")},
    }


def get_brief() -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    path = root / "outputs" / "recruiter_brief.json"
    if not path.is_file():
        return {"ok": True, "brief": None, "path": str(path)}
    try:
        brief = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"unreadable recruiter_brief.json: {exc}") from exc
    return {"ok": True, "brief": brief, "path": str(path)}


def build_brief(*, use_cache: bool = True) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    args = ["profile", "brief"]
    if not use_cache:
        args.append("--no-cache")
    out = _run_cli(root, args, timeout=300)
    if not out["ok"]:
        raise RuntimeError(
            (out.get("stderr") or out.get("stdout") or "recruiter brief failed").strip()
        )
    loaded = get_brief()
    return {
        "ok": True,
        "brief": loaded.get("brief"),
        "path": loaded.get("path"),
        "cli": {"stdout": out.get("stdout"), "stderr": out.get("stderr")},
    }


def run_search(
    *,
    days: int = 21,
    include_indeed: bool = True,
    include_linkedin: bool = True,
    include_linkedin_posts: bool = False,
    include_gemini_web: bool = True,
    include_web_discovery: bool = True,
    linkedin_deep: bool = False,
) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    if days < 1:
        raise ValueError("days must be >= 1")
    # Ensure recruiter brief exists so Indeed/LinkedIn use CV-driven queries.
    brief_path = root / "outputs" / "recruiter_brief.json"
    if not brief_path.is_file() and (root / "outputs" / "profile.json").is_file():
        try:
            build_brief(use_cache=True)
        except Exception:
            pass
    args = ["run", f"--days={days}"]
    if include_indeed:
        args.append("--indeed")
    else:
        args.append("--no-indeed")
    if include_linkedin:
        args.append("--linkedin")
    if include_linkedin_posts:
        args.append("--linkedin-posts")
    if include_gemini_web:
        args.append("--gemini-web")
    else:
        args.append("--no-gemini-web")
    if include_web_discovery:
        args.append("--web-discovery")
    else:
        args.append("--no-web-discovery")
    if linkedin_deep:
        args.append("--linkedin-deep")
    # Deep morning crawl can take several minutes (many guest pages + delay).
    out = _run_cli(root, args, timeout=1500 if linkedin_deep else 900)
    if not out["ok"]:
        raise RuntimeError(
            (out.get("stderr") or out.get("stdout") or "jobsearch run failed").strip()
        )
    listed = list_matches(limit=15)
    brief = get_brief().get("brief")
    return {
        "ok": True,
        "jobs_scored": listed.get("count", 0),
        "top": (listed.get("matches") or [])[:15],
        "brief": brief,
        "tracker": str(root / "outputs" / "tracker.xlsx"),
        "cli": {"stdout": out.get("stdout"), "stderr": out.get("stderr")},
    }


def list_matches(*, limit: int = 200, min_score: float | None = None) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        return {"ok": False, "error": "jobsearch root not found", "matches": [], "count": 0}
    db = root / "outputs" / "jobsearch.sqlite"
    if not db.is_file():
        return {"ok": True, "matches": [], "count": 0}
    out: list[dict[str, Any]] = []
    con = sqlite3.connect(str(db))
    con.row_factory = sqlite3.Row
    try:
        cols = {row[1] for row in con.execute("PRAGMA table_info(jobs)").fetchall()}
        extra = ""
        if "matched_role" in cols:
            extra += ", matched_role"
        if "cover_keywords" in cols:
            extra += ", cover_keywords"
        if "cv_keywords" in cols:
            extra += ", cv_keywords"
        if "role_summary" in cols:
            extra += ", role_summary"
        if "candidate_profile_summary" in cols:
            extra += ", candidate_profile_summary"
        if "profile_fit_summary" in cols:
            extra += ", profile_fit_summary"
        if "life_sciences" in cols:
            extra += ", life_sciences"
        if "office_days" in cols:
            extra += ", office_days"
        rows = con.execute(
            f"""
            SELECT id, score, title, company, location, posted_at, workplace,
                   milan_compat, salary, source, url, why_strong, main_gap,
                   missing_must_haves, status, notes, role_family, excluded
                   {extra}
            FROM jobs
            ORDER BY score DESC
            """
        ).fetchall()
        for r in rows:
            # Default list = active vacancies only (hide user-eliminated).
            status_l = str(r["status"] or "").lower()
            if bool(r["excluded"]) or status_l in {"dismissed", "delisted"}:
                continue
            sc = float(r["score"] or 0)
            if min_score is not None and sc < min_score:
                continue
            keys = r.keys()
            cover = r["cover_keywords"] if "cover_keywords" in keys else ""
            cvk = r["cv_keywords"] if "cv_keywords" in keys else ""
            matched = r["matched_role"] if "matched_role" in keys else None
            role_sum = r["role_summary"] if "role_summary" in keys else ""
            cand = (
                r["candidate_profile_summary"]
                if "candidate_profile_summary" in keys
                else ""
            )
            fit_sum = r["profile_fit_summary"] if "profile_fit_summary" in keys else ""
            # Trust DB flag only — never infer from profile_fit (injects CV brief LS wording).
            ls_flag = bool(r["life_sciences"]) if "life_sciences" in keys else False
            office = r["office_days"] if "office_days" in keys else None
            out.append(
                {
                    "id": r["id"],
                    "score": sc,
                    "title": r["title"] or "",
                    "company": r["company"] or "",
                    "location": r["location"] or "",
                    "posted_at": r["posted_at"],
                    "workplace": r["workplace"],
                    "office_days": office or "",
                    "milan_compat": r["milan_compat"] or "unclear",
                    "salary": r["salary"] or "not stated",
                    "source": r["source"] or "",
                    "url": r["url"] or "",
                    "why_strong": r["why_strong"] or "",
                    "main_gap": r["main_gap"] or "",
                    "missing_must_haves": r["missing_must_haves"] or "",
                    "status": r["status"] or "new",
                    "notes": r["notes"] or "",
                    "role_family": r["role_family"],
                    "matched_role": matched or "",
                    "cover_keywords": [
                        x.strip() for x in str(cover or "").split(",") if x.strip()
                    ],
                    "cv_keywords": [
                        x.strip() for x in str(cvk or "").split(",") if x.strip()
                    ],
                    "role_summary": role_sum or "",
                    "candidate_profile_summary": cand or "",
                    "profile_fit_summary": fit_sum or "",
                    "life_sciences": ls_flag,
                }
            )
            if len(out) >= limit:
                break
    finally:
        con.close()
    return {"ok": True, "matches": out, "count": len(out)}


def patch_match(
    job_id: int,
    *,
    status: str | None = None,
    notes: str | None = None,
    excluded: bool | None = None,
) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    db = root / "outputs" / "jobsearch.sqlite"
    if not db.is_file():
        raise KeyError(f"job id {job_id} not found")
    con = sqlite3.connect(str(db))
    try:
        cur = con.execute(
            "SELECT id, status, notes, excluded, exclude_reason FROM jobs WHERE id = ?",
            (job_id,),
        )
        row = cur.fetchone()
        if not row:
            raise KeyError(f"job id {job_id} not found")
        new_status = status if status is not None else row[1]
        new_notes = notes if notes is not None else row[2]
        new_excluded = bool(row[3]) if excluded is None else bool(excluded)
        new_reason = row[4]
        if excluded is True or (isinstance(new_status, str) and new_status.lower() in {"dismissed", "delisted"}):
            new_excluded = True
            new_status = "dismissed"
            new_reason = "user_dismissed"
        elif excluded is False and (row[1] or "").lower() in {"dismissed", "delisted"}:
            new_status = "new" if status is None else new_status
            new_reason = None
        con.execute(
            """
            UPDATE jobs
            SET status = ?, notes = ?, excluded = ?, exclude_reason = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                new_status,
                new_notes,
                1 if new_excluded else 0,
                new_reason,
                datetime.utcnow().isoformat(),
                job_id,
            ),
        )
        con.commit()
        return {
            "ok": True,
            "id": job_id,
            "status": new_status,
            "notes": new_notes,
            "excluded": new_excluded,
        }
    finally:
        con.close()


def generate(*, top: int | None = None, job_id: int | None = None, skip_pagecheck: bool = True) -> dict[str, Any]:
    root = resolve_jobsearch_root()
    if root is None:
        raise FileNotFoundError("jobsearch root not found")
    args = ["generate"]
    if job_id is not None:
        args.append(f"--job={int(job_id)}")
    else:
        args.append(f"--top={int(top if top is not None else 10)}")
    if skip_pagecheck:
        args.append("--skip-pagecheck")
    out = _run_cli(root, args, timeout=900)
    if not out["ok"]:
        raise RuntimeError(
            (out.get("stderr") or out.get("stdout") or "generate failed").strip()
        )
    return {
        "ok": True,
        "cli": {"stdout": out.get("stdout"), "stderr": out.get("stderr")},
    }
