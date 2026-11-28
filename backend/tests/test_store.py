"""Tests for backend/app/store.py — one or more tests per acceptance criterion.

All post texts and URLs are MOCK (fictional) data. No network calls are made.
Paths are resolved relative to this file so the tests work regardless of the
working directory.
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import pytest

from app.store import JobRecord, JobStore, hash_post_text

# Paths resolved relative to this file (mirrors test_skeleton.py style)
_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_STORE_PATH = _BACKEND_DIR / "app" / "store.py"


# ---------------------------------------------------------------------------
# Criterion: hash_post_text correctness
# ---------------------------------------------------------------------------

def test_hash_known_vector():
    """hash_post_text("abc") must equal the known SHA-256 digest."""
    assert hash_post_text("abc") == (
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )


def test_hash_non_ascii():
    """Non-ASCII text: result equals hashlib.sha256(text.encode('utf-8')).hexdigest()."""
    # MOCK non-ASCII text
    text = "caf\u00e9"
    assert hash_post_text(text) == hashlib.sha256(text.encode("utf-8")).hexdigest()


def test_hash_trailing_space_differs():
    """Two texts differing by one trailing space must produce different hashes."""
    # MOCK texts
    assert hash_post_text("MOCK text") != hash_post_text("MOCK text ")


# ---------------------------------------------------------------------------
# Criterion: create returns a correct JobRecord
# ---------------------------------------------------------------------------

def test_create_returns_valid_job_record():
    """create returns a JobRecord with correct check_id, post_sha256, source_url,
    status, and a created_at that is an ISO-formatted UTC datetime."""
    store = JobStore()
    # MOCK post text and URL
    post_text = "MOCK post content"
    source_url = "https://example.invalid/MOCK"
    status = "pending"

    record = store.create(post_text, source_url, status)
    store.close()

    assert isinstance(record, JobRecord)
    # check_id starts with 'chk_' and uuid4().hex is 32 hex chars → total 36
    assert record.check_id.startswith("chk_")
    assert len(record.check_id) == 36  # len("chk_") + 32
    assert record.post_sha256 == hash_post_text(post_text)
    assert record.source_url == source_url
    assert record.status == status
    # created_at must parse and have UTC offset
    dt = datetime.fromisoformat(record.created_at)
    assert dt.utcoffset() is not None
    assert dt.utcoffset().total_seconds() == 0


def test_create_with_none_source_url():
    """create accepts None as source_url; get then returns a record with source_url None."""
    store = JobStore()
    record = store.create("MOCK post", None, "pending")
    fetched = store.get(record.check_id)
    store.close()

    assert record.source_url is None
    assert fetched is not None
    assert fetched.source_url is None


# ---------------------------------------------------------------------------
# Criterion: two creates with the same text → different check_ids, same hash
# ---------------------------------------------------------------------------

def test_two_creates_same_text():
    """Two create calls with identical text produce different check_ids but the same hash."""
    store = JobStore()
    r1 = store.create("MOCK duplicate text", None, "pending")
    r2 = store.create("MOCK duplicate text", None, "pending")
    store.close()

    assert r1.check_id != r2.check_id
    assert r1.post_sha256 == r2.post_sha256


# ---------------------------------------------------------------------------
# Criterion: get returns the same record create returned; None for unknown
# ---------------------------------------------------------------------------

def test_get_returns_created_record():
    """get returns a record equal to the one create returned."""
    store = JobStore()
    record = store.create("MOCK get text", "https://example.invalid/MOCK-get", "complete")
    fetched = store.get(record.check_id)
    store.close()

    assert fetched is not None
    assert fetched == record


def test_get_unknown_id_returns_none():
    """get returns None for an unknown check_id."""
    store = JobStore()
    result = store.get("chk_does_not_exist_00000000000000000000000000000")
    store.close()
    assert result is None


# ---------------------------------------------------------------------------
# Criterion: set_status behaviour
# ---------------------------------------------------------------------------

def test_set_status_known_id():
    """set_status returns True for a known id and get then shows the new status."""
    store = JobStore()
    record = store.create("MOCK status text", None, "pending")
    result = store.set_status(record.check_id, "complete")
    fetched = store.get(record.check_id)
    store.close()

    assert result is True
    assert fetched is not None
    assert fetched.status == "complete"
    # Other four fields unchanged
    assert fetched.check_id == record.check_id
    assert fetched.post_sha256 == record.post_sha256
    assert fetched.source_url == record.source_url
    assert fetched.created_at == record.created_at


def test_set_status_unknown_id():
    """set_status returns False for an unknown id."""
    store = JobStore()
    result = store.set_status("chk_nonexistent_000000000000000000000000000", "complete")
    store.close()
    assert result is False


# ---------------------------------------------------------------------------
# Criterion: no post_text column in the table
# ---------------------------------------------------------------------------

def test_table_columns(tmp_path):
    """PRAGMA table_info(jobs) lists exactly the five expected columns."""
    db_path = str(tmp_path / "test.db")
    store = JobStore(db_path)
    store.create("MOCK column check", None, "pending")
    store.close()

    conn = sqlite3.connect(db_path)
    rows = conn.execute("PRAGMA table_info(jobs)").fetchall()
    conn.close()

    column_names = [row[1] for row in rows]
    assert column_names == ["check_id", "post_sha256", "source_url", "status", "created_at"]


# ---------------------------------------------------------------------------
# Criterion: no post text on disk
# ---------------------------------------------------------------------------

def test_no_post_text_on_disk(tmp_path):
    """After create and close, no file in tmp_path contains the marker bytes."""
    # MOCK marker text — fictional
    marker = "MOCK-MARKER-7f3a9c"
    db_path = str(tmp_path / "marker_test.db")
    store = JobStore(db_path)
    store.create(marker + " some extra content", None, "pending")
    store.close()

    marker_bytes = marker.encode("utf-8")
    for file in tmp_path.iterdir():
        assert marker_bytes not in file.read_bytes(), (
            f"Marker found in {file}"
        )


# ---------------------------------------------------------------------------
# Criterion: no post_text field on the record
# ---------------------------------------------------------------------------

def test_job_record_has_no_post_text_field():
    """JobRecord has no field named post_text."""
    assert "post_text" not in JobRecord.model_fields


def test_record_json_does_not_contain_marker():
    """The JSON of the record returned by create does not contain the marker text."""
    # MOCK marker
    marker = "MOCK-MARKER-7f3a9c"
    store = JobStore()
    record = store.create(marker, None, "pending")
    store.close()
    record_json = record.model_dump_json()
    assert marker not in record_json


# ---------------------------------------------------------------------------
# Criterion: persistence across close/reopen
# ---------------------------------------------------------------------------

def test_persistence(tmp_path):
    """A record created in one store is returned by get on a second store opened on the same path."""
    db_path = str(tmp_path / "persist.db")
    store1 = JobStore(db_path)
    record = store1.create("MOCK persist text", "https://example.invalid/MOCK-persist", "pending")
    store1.close()

    store2 = JobStore(db_path)
    fetched = store2.get(record.check_id)
    store2.close()

    assert fetched is not None
    assert fetched == record


# ---------------------------------------------------------------------------
# Criterion: untrusted / SQL-injection value stored safely
# ---------------------------------------------------------------------------

def test_sql_injection_source_url():
    """A source_url containing SQL injection syntax is stored and returned unchanged."""
    # MOCK injection attempt
    injection = "x'); DROP TABLE jobs;--"
    store = JobStore()
    record = store.create("MOCK injection text", injection, "pending")
    fetched = store.get(record.check_id)
    # Store still works: create another record
    record2 = store.create("MOCK second record", None, "pending")
    store.close()

    assert fetched is not None
    assert fetched.source_url == injection
    assert record2 is not None


# ---------------------------------------------------------------------------
# Criterion: thread safety — 8 × 25 creates = 200 unique check_ids
# ---------------------------------------------------------------------------

def test_thread_safety():
    """Eight threads each call create 25 times; all 200 check_ids are unique,
    and get returns a record for each of them (acceptance criterion 12)."""
    store = JobStore()
    results: list[JobRecord] = []
    lock = __import__("threading").Lock()

    def worker():
        for _ in range(25):
            # MOCK post text
            rec = store.create("MOCK thread text", None, "pending")
            with lock:
                results.append(rec)

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        futures = [executor.submit(worker) for _ in range(8)]
        for f in futures:
            f.result()  # re-raises any exception

    assert len(results) == 200
    check_ids = {r.check_id for r in results}
    assert len(check_ids) == 200

    # Verify get returns a record for every created id (before closing the store)
    for check_id in check_ids:
        fetched = store.get(check_id)
        assert fetched is not None, f"get returned None for {check_id}"

    store.close()


# ---------------------------------------------------------------------------
# Criterion: store.py contains no print( or logging
# ---------------------------------------------------------------------------

def test_store_has_no_print_or_logging():
    """store.py must not contain the strings 'print(' or 'logging'."""
    source = _STORE_PATH.read_text(encoding="utf-8")
    assert "print(" not in source, "store.py contains 'print('"
    assert "logging" not in source, "store.py imports or uses 'logging'"
