"""
VAYU Warning Ledger: a tamper-evident, hash-chained record of every official
bulletin, alert and AI analysis VAYU ingests or issues.

Each block stores the SHA-256 of its payload and of the previous block, so
changing or deleting any past record breaks every hash after it. `verify()`
recomputes the whole chain. The head hash can be published or anchored to a
public blockchain to make the record independently checkable.
"""
import hashlib
import json
import logging
import threading
from typing import Any, Dict, List, Optional

from .common import iso, utc_now

logger = logging.getLogger(__name__)

GENESIS_HASH = "0" * 64
_lock = threading.Lock()
_table_ready = False


def _db():
    from ...database.db_manager import db
    return db


def _canonical(payload: Dict[str, Any]) -> str:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def _block_hash(height: int, created_at: str, kind: str, ref: str, payload_hash: str, prev_hash: str) -> str:
    material = "|".join([str(height), created_at, kind, ref, payload_hash, prev_hash])
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def _row(r: Any) -> Dict[str, Any]:
    return dict(r) if not isinstance(r, dict) else r


def _ensure_table() -> None:
    global _table_ready
    if _table_ready:
        return
    db = _db()
    with db._cursor() as cur:
        cur.execute("""
            CREATE TABLE IF NOT EXISTS ledger_blocks (
                height INTEGER PRIMARY KEY,
                created_at TEXT NOT NULL,
                kind TEXT NOT NULL,
                source TEXT NOT NULL,
                ref TEXT NOT NULL UNIQUE,
                title TEXT,
                payload_json TEXT NOT NULL,
                payload_hash TEXT NOT NULL,
                prev_hash TEXT NOT NULL,
                hash TEXT NOT NULL UNIQUE
            )
        """)
    _table_ready = True


def record(kind: str, source: str, ref: str, title: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Append a block unless `ref` is already recorded. Returns the block, or None if it existed."""
    db = _db()
    with _lock:
        _ensure_table()
        with db._cursor() as cur:
            cur.execute(db._format_sql("SELECT height FROM ledger_blocks WHERE ref = %s"), (ref,))
            if cur.fetchone():
                return None
            cur.execute("SELECT height, hash FROM ledger_blocks ORDER BY height DESC LIMIT 1")
            last = cur.fetchone()
            last = _row(last) if last else None
            height = (last["height"] + 1) if last else 0
            prev_hash = last["hash"] if last else GENESIS_HASH
            created_at = iso(utc_now())
            payload_json = _canonical(payload)
            payload_hash = hashlib.sha256(payload_json.encode("utf-8")).hexdigest()
            block_hash = _block_hash(height, created_at, kind, ref, payload_hash, prev_hash)
            cur.execute(db._format_sql("""
                INSERT INTO ledger_blocks (height, created_at, kind, source, ref, title, payload_json, payload_hash, prev_hash, hash)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """), (height, created_at, kind, source, ref, title, payload_json, payload_hash, prev_hash, block_hash))
    logger.info(f"Ledger block #{height} {kind} {ref}")
    return {"height": height, "created_at": created_at, "kind": kind, "source": source, "ref": ref,
            "title": title, "payload_hash": payload_hash, "prev_hash": prev_hash, "hash": block_hash}


def safe_record(*args: Any, **kwargs: Any) -> Optional[Dict[str, Any]]:
    try:
        return record(*args, **kwargs)
    except Exception as e:
        logger.warning(f"Ledger write failed: {e}")
        return None


def blocks(limit: int = 50, before: Optional[int] = None) -> List[Dict[str, Any]]:
    db = _db()
    _ensure_table()
    with db._cursor() as cur:
        if before is None:
            cur.execute(db._format_sql("SELECT * FROM ledger_blocks ORDER BY height DESC LIMIT %s"), (limit,))
        else:
            cur.execute(db._format_sql("SELECT * FROM ledger_blocks WHERE height < %s ORDER BY height DESC LIMIT %s"), (before, limit))
        rows = [_row(r) for r in cur.fetchall()]
    for r in rows:
        r["payload"] = json.loads(r.pop("payload_json"))
    return rows


def get(height: int) -> Optional[Dict[str, Any]]:
    db = _db()
    _ensure_table()
    with db._cursor() as cur:
        cur.execute(db._format_sql("SELECT * FROM ledger_blocks WHERE height = %s"), (height,))
        r = cur.fetchone()
    if not r:
        return None
    r = _row(r)
    r["payload"] = json.loads(r.pop("payload_json"))
    return r


def verify() -> Dict[str, Any]:
    """Recompute every payload hash and link. Reports the first broken block, if any."""
    db = _db()
    _ensure_table()
    with db._cursor() as cur:
        cur.execute("SELECT * FROM ledger_blocks ORDER BY height ASC")
        rows = [_row(r) for r in cur.fetchall()]
    prev = GENESIS_HASH
    for i, r in enumerate(rows):
        payload_hash = hashlib.sha256(r["payload_json"].encode("utf-8")).hexdigest()
        problems = []
        if r["height"] != i:
            problems.append("missing block before this height")
        if payload_hash != r["payload_hash"]:
            problems.append("payload was modified")
        if r["prev_hash"] != prev:
            problems.append("link to previous block is broken")
        if _block_hash(r["height"], r["created_at"], r["kind"], r["ref"], r["payload_hash"], r["prev_hash"]) != r["hash"]:
            problems.append("block hash does not match its contents")
        if problems:
            return {"valid": False, "blocks": len(rows), "broken_at": r["height"], "problems": problems, "checked_at": iso(utc_now())}
        prev = r["hash"]
    return {"valid": True, "blocks": len(rows), "head_hash": prev, "checked_at": iso(utc_now())}
