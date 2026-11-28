"""Job store: persists check jobs as (check_id, post_sha256, source_url, status, created_at).

Post text is never stored — only its SHA-256 hash (team decision D-006).
"""

from __future__ import annotations

import hashlib
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel


class JobRecord(BaseModel):
    model_config = {"extra": "forbid"}

    check_id: str
    post_sha256: str
    source_url: Optional[str] = None
    status: str
    created_at: str


def hash_post_text(post_text: str) -> str:
    """Return the SHA-256 hex digest of *post_text* encoded as UTF-8.

    No trimming, no case-folding, no normalisation — the text is hashed
    exactly as supplied.
    """
    return hashlib.sha256(post_text.encode("utf-8")).hexdigest()


class JobStore:
    """Thread-safe SQLite-backed store for check jobs.

    Parameters
    ----------
    path:
        Path to the SQLite database file, or ``":memory:"`` (default) for an
        in-process, non-persistent store.
    """

    _CREATE_TABLE = (
        "CREATE TABLE IF NOT EXISTS jobs ("
        "check_id    TEXT PRIMARY KEY,"
        "post_sha256 TEXT NOT NULL,"
        "source_url  TEXT,"
        "status      TEXT NOT NULL,"
        "created_at  TEXT NOT NULL"
        ")"
    )

    def __init__(self, path: str = ":memory:") -> None:
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._lock = threading.Lock()
        with self._lock:
            self._conn.execute(self._CREATE_TABLE)
            self._conn.commit()

    def create(
        self,
        post_text: str,
        source_url: Optional[str],
        status: str,
    ) -> JobRecord:
        """Insert a new job row and return its :class:`JobRecord`.

        ``post_text`` is hashed and then dropped; it is never written to the
        database.
        """
        check_id = "chk_" + uuid.uuid4().hex
        post_sha256 = hash_post_text(post_text)
        # post_text is not referenced beyond this point.
        created_at = datetime.now(timezone.utc).isoformat()
        with self._lock:
            self._conn.execute(
                "INSERT INTO jobs (check_id, post_sha256, source_url, status, created_at)"
                " VALUES (?, ?, ?, ?, ?)",
                (check_id, post_sha256, source_url, status, created_at),
            )
            self._conn.commit()
        return JobRecord(
            check_id=check_id,
            post_sha256=post_sha256,
            source_url=source_url,
            status=status,
            created_at=created_at,
        )

    def get(self, check_id: str) -> Optional[JobRecord]:
        """Return the :class:`JobRecord` for *check_id*, or ``None``."""
        with self._lock:
            cur = self._conn.execute(
                "SELECT check_id, post_sha256, source_url, status, created_at"
                " FROM jobs WHERE check_id = ?",
                (check_id,),
            )
            row = cur.fetchone()
        if row is None:
            return None
        return JobRecord(
            check_id=row[0],
            post_sha256=row[1],
            source_url=row[2],
            status=row[3],
            created_at=row[4],
        )

    def set_status(self, check_id: str, status: str) -> bool:
        """Update the status of an existing job.

        Returns ``True`` when the row was found and updated, ``False`` when
        no row with *check_id* exists.
        """
        with self._lock:
            cur = self._conn.execute(
                "UPDATE jobs SET status = ? WHERE check_id = ?",
                (status, check_id),
            )
            self._conn.commit()
        return cur.rowcount > 0

    def close(self) -> None:
        """Close the underlying SQLite connection."""
        with self._lock:
            self._conn.close()
