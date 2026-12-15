"""
VC Dealflow tracker — SQLite persistence for SuperNova Opportunity scouting.

DB: ``data/vc_dealflow.sqlite`` (under gitignored ``data/``).
"""

from __future__ import annotations

import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parent
_DB_PATH = _ROOT / "data" / "vc_dealflow.sqlite"

DEALFLOW_STATUSES = ("portfolio", "closed", "open", "in dd")


def _now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _connect() -> sqlite3.Connection:
    _DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(_DB_PATH))
    con.row_factory = sqlite3.Row
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS dealflow (
            id TEXT PRIMARY KEY,
            df_name TEXT NOT NULL DEFAULT '',
            founder TEXT NOT NULL DEFAULT '',
            technology TEXT NOT NULL DEFAULT '',
            modality TEXT NOT NULL DEFAULT '',
            stage_of_dev TEXT NOT NULL DEFAULT '',
            area TEXT NOT NULL DEFAULT '',
            indication TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            contacted INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'open',
            university TEXT NOT NULL DEFAULT '',
            source_kind TEXT NOT NULL DEFAULT '',
            source_id TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    con.execute(
        "CREATE INDEX IF NOT EXISTS idx_dealflow_updated ON dealflow(updated_at DESC)"
    )
    con.commit()
    return con


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    status = str(row["status"] or "open").strip().lower()
    if status not in DEALFLOW_STATUSES:
        status = "open"
    return {
        "id": row["id"],
        "df_name": row["df_name"] or "",
        "founder": row["founder"] or "",
        "technology": row["technology"] or "",
        "modality": row["modality"] or "",
        "stage_of_dev": row["stage_of_dev"] or "",
        "area": row["area"] or "",
        "indication": row["indication"] or "",
        "email": row["email"] or "",
        "contacted": bool(row["contacted"]),
        "status": status,
        "university": row["university"] or "",
        "source_kind": row["source_kind"] or "",
        "source_id": row["source_id"] or "",
        "created_at": row["created_at"] or "",
        "updated_at": row["updated_at"] or "",
    }


def _clean_str(value: Any, *, max_len: int = 2000) -> str:
    text = str(value or "").strip()
    if len(text) > max_len:
        return text[:max_len]
    return text


def _normalize_status(value: Any) -> str:
    status = str(value or "open").strip().lower()
    if status == "in_dd":
        status = "in dd"
    if status not in DEALFLOW_STATUSES:
        return "open"
    return status


def list_rows() -> dict[str, Any]:
    con = _connect()
    try:
        cur = con.execute(
            "SELECT * FROM dealflow ORDER BY updated_at DESC, created_at DESC"
        )
        rows = [_row_to_dict(r) for r in cur.fetchall()]
        return {"ok": True, "rows": rows, "count": len(rows)}
    finally:
        con.close()


def get_row(row_id: str) -> dict[str, Any] | None:
    con = _connect()
    try:
        cur = con.execute("SELECT * FROM dealflow WHERE id = ?", (row_id,))
        row = cur.fetchone()
        return _row_to_dict(row) if row else None
    finally:
        con.close()


def create_row(payload: dict[str, Any] | None = None) -> dict[str, Any]:
    body = payload or {}
    now = _now_iso()
    row_id = _clean_str(body.get("id"), max_len=64) or str(uuid.uuid4())
    contacted_raw = body.get("contacted")
    if contacted_raw is None or contacted_raw == "":
        contacted = 0
    else:
        contacted = 1 if bool(contacted_raw) else 0
    status = _normalize_status(body.get("status") or "open")
    fields = {
        "id": row_id,
        "df_name": _clean_str(body.get("df_name")),
        "founder": _clean_str(body.get("founder")),
        "technology": _clean_str(body.get("technology")),
        "modality": _clean_str(body.get("modality")),
        "stage_of_dev": _clean_str(body.get("stage_of_dev")),
        "area": _clean_str(body.get("area")),
        "indication": _clean_str(body.get("indication")),
        "email": _clean_str(body.get("email"), max_len=320),
        "contacted": contacted,
        "status": status,
        "university": _clean_str(body.get("university")),
        "source_kind": _clean_str(body.get("source_kind"), max_len=64),
        "source_id": _clean_str(body.get("source_id"), max_len=256),
        "created_at": now,
        "updated_at": now,
    }
    con = _connect()
    try:
        con.execute(
            """
            INSERT INTO dealflow (
                id, df_name, founder, technology, modality, stage_of_dev, area,
                indication, email, contacted, status, university, source_kind,
                source_id, created_at, updated_at
            ) VALUES (
                :id, :df_name, :founder, :technology, :modality, :stage_of_dev, :area,
                :indication, :email, :contacted, :status, :university, :source_kind,
                :source_id, :created_at, :updated_at
            )
            """,
            fields,
        )
        con.commit()
        return {"ok": True, "row": get_row(row_id)}
    finally:
        con.close()


_PATCHABLE = {
    "df_name",
    "founder",
    "technology",
    "modality",
    "stage_of_dev",
    "area",
    "indication",
    "email",
    "contacted",
    "status",
    "university",
    "source_kind",
    "source_id",
}


def patch_row(row_id: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    body = payload or {}
    existing = get_row(row_id)
    if not existing:
        raise KeyError(f"dealflow id {row_id} not found")
    updates: dict[str, Any] = {}
    for key in _PATCHABLE:
        if key not in body:
            continue
        if key == "contacted":
            updates[key] = 1 if bool(body.get(key)) else 0
        elif key == "status":
            updates[key] = _normalize_status(body.get(key))
        elif key == "email":
            updates[key] = _clean_str(body.get(key), max_len=320)
        elif key in {"source_kind"}:
            updates[key] = _clean_str(body.get(key), max_len=64)
        elif key == "source_id":
            updates[key] = _clean_str(body.get(key), max_len=256)
        else:
            updates[key] = _clean_str(body.get(key))
    if not updates:
        return {"ok": True, "row": existing}
    updates["updated_at"] = _now_iso()
    sets = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [row_id]
    con = _connect()
    try:
        con.execute(f"UPDATE dealflow SET {sets} WHERE id = ?", values)
        con.commit()
    finally:
        con.close()
    row = get_row(row_id)
    if not row:
        raise KeyError(f"dealflow id {row_id} not found after patch")
    return {"ok": True, "row": row}


def delete_row(row_id: str) -> dict[str, Any]:
    con = _connect()
    try:
        cur = con.execute("DELETE FROM dealflow WHERE id = ?", (row_id,))
        con.commit()
        if cur.rowcount < 1:
            raise KeyError(f"dealflow id {row_id} not found")
        return {"ok": True, "id": row_id}
    finally:
        con.close()
