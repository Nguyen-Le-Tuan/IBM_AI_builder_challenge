"""Tests for Issue #65: in-memory ResultStore and endpoint integration.

All post texts, URLs, quotes and check IDs in this file are MOCK (fictional data).
Paths are resolved relative to this test file so the tests work regardless of
the working directory.
"""

import json
from pathlib import Path
from typing import Optional

import pytest
from fastapi.testclient import TestClient

from app.main import RESULT_EXPIRED_ERROR, create_app
from app.results import RESULT_TTL_SECONDS, ResultStore
from app.schemas import Annotation
from app.store import JobStore

# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

# Resolve the frozen MOCK contract example relative to this test file
_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"


def _load_example() -> Annotation:
    """Return the MOCK Annotation from the frozen contract file."""
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


class FakeClock:
    """Minimal injectable clock for tests. All times are MOCK."""

    def __init__(self, now: float = 0.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------


def test_result_ttl_seconds_is_900():
    # MOCK — constant value check
    assert RESULT_TTL_SECONDS == 900


def test_result_expired_error_string():
    # MOCK — constant string check
    assert RESULT_EXPIRED_ERROR == "check result expired"


# ---------------------------------------------------------------------------
# Put and get
# ---------------------------------------------------------------------------


def test_put_and_get_returns_equal_annotation():
    # MOCK check id
    store = ResultStore()
    example = _load_example()
    store.put("chk_a", example)
    result = store.get("chk_a")
    assert result is not None
    assert result == example


def test_get_on_empty_store_returns_none():
    store = ResultStore()
    assert store.get("chk_none") is None


# ---------------------------------------------------------------------------
# Expiry — default TTL (900 s)
# ---------------------------------------------------------------------------


def test_expiry_before_boundary_returns_annotation():
    # MOCK — time values are fictional
    clock = FakeClock(now=1000.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 1899.9
    assert store.get("chk_a") is not None


def test_expiry_at_boundary_returns_none():
    # MOCK — time values are fictional
    clock = FakeClock(now=1000.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 1900.0
    assert store.get("chk_a") is None


def test_expiry_entry_removed_after_expiry():
    # After expiry, turning clock back does not revive the entry.
    # MOCK — time values are fictional
    clock = FakeClock(now=1000.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 1900.0
    store.get("chk_a")  # triggers removal
    clock.now = 1000.0
    assert store.get("chk_a") is None


# ---------------------------------------------------------------------------
# Expiry — custom TTL
# ---------------------------------------------------------------------------


def test_custom_ttl_before_boundary():
    # MOCK — time values are fictional
    clock = FakeClock(now=0.0)
    store = ResultStore(ttl_seconds=5, clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 4.9
    assert store.get("chk_a") is not None


def test_custom_ttl_at_boundary_returns_none():
    # MOCK — time values are fictional
    clock = FakeClock(now=0.0)
    store = ResultStore(ttl_seconds=5, clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 5.0
    assert store.get("chk_a") is None


# ---------------------------------------------------------------------------
# Expired entries leave memory
# ---------------------------------------------------------------------------


def test_expired_entries_removed_on_put():
    # MOCK — time values and check IDs are fictional
    clock = FakeClock(now=0.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 901.0
    store.put("chk_b", example)
    # chk_a expired at 900.0; the second put must have already removed it —
    # check _entries directly (before __len__ can trigger another removal)
    assert "chk_a" not in store._entries
    assert len(store) == 1
    # At now=2000.0, chk_b (expires at 901+900=1801) is also gone
    clock.now = 2000.0
    assert len(store) == 0


def test_expired_entries_removed_on_len():
    # MOCK — time values and check IDs are fictional
    clock = FakeClock(now=0.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 2000.0
    assert len(store) == 0


# ---------------------------------------------------------------------------
# A second put resets the time
# ---------------------------------------------------------------------------


def test_second_put_resets_expiry():
    # MOCK — time values are fictional
    clock = FakeClock(now=0.0)
    store = ResultStore(clock=clock)
    example = _load_example()
    store.put("chk_a", example)
    clock.now = 600.0
    store.put("chk_a", example)  # reset expiry to 600 + 900 = 1500
    clock.now = 1000.0
    assert store.get("chk_a") is not None
    clock.now = 1500.0
    assert store.get("chk_a") is None


# ---------------------------------------------------------------------------
# Copies
# ---------------------------------------------------------------------------


def test_put_copies_annotation_mutating_input_does_not_affect_store():
    # MOCK — check ID is fictional
    store = ResultStore()
    a = _load_example().model_copy(deep=True)
    store.put("chk_a", a)
    a.claims.clear()
    result = store.get("chk_a")
    assert result is not None
    assert len(result.claims) == 1


def test_get_copies_annotation_mutating_result_does_not_affect_store():
    # MOCK — check ID is fictional
    store = ResultStore()
    example = _load_example()
    store.put("chk_a", example)
    got = store.get("chk_a")
    assert got is not None
    got.claims.clear()
    result2 = store.get("chk_a")
    assert result2 is not None
    assert len(result2.claims) == 1


# ---------------------------------------------------------------------------
# Endpoints: result available before expiry
# ---------------------------------------------------------------------------


def test_endpoints_keep_result_within_ttl():
    # MOCK post text; time values are fictional
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    clock = FakeClock(now=0.0)
    store = JobStore()
    results = ResultStore(clock=clock)
    client = TestClient(create_app(store, results))

    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    clock.now = 899.0
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    assert get_resp.headers.get("x-mock-data") == "true"
    expected = dict(raw)
    expected["check_id"] = check_id
    assert get_resp.json() == expected


# ---------------------------------------------------------------------------
# Endpoints: result expired gives 410
# ---------------------------------------------------------------------------


def test_result_expired_gives_410():
    # MOCK post text; time values are fictional
    clock = FakeClock(now=0.0)
    store = JobStore()
    results = ResultStore(clock=clock)
    client = TestClient(create_app(store, results))

    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    clock.now = 900.0
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 410
    assert get_resp.json() == {"detail": "check result expired"}
    assert "x-mock-data" not in get_resp.headers


def test_unknown_id_still_gives_404():
    # MOCK — check ID is fictional and unknown
    clock = FakeClock(now=0.0)
    store = JobStore()
    results = ResultStore(clock=clock)
    client = TestClient(create_app(store, results))
    clock.now = 900.0
    resp = client.get("/checks/chk_unknown")
    assert resp.status_code == 404
    assert resp.json() == {"detail": "check not found"}


# ---------------------------------------------------------------------------
# One put per accepted check
# ---------------------------------------------------------------------------


class RecordingResultStore(ResultStore):
    """ResultStore subclass that records every put() call. MOCK data."""

    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self.put_calls: list[tuple[str, Annotation]] = []

    def put(self, check_id: str, annotation: Annotation) -> None:
        self.put_calls.append((check_id, annotation.model_copy(deep=True)))
        super().put(check_id, annotation)


def test_one_put_per_accepted_check():
    # MOCK post text
    store = JobStore()
    results = RecordingResultStore()
    client = TestClient(create_app(store, results))

    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    assert len(results.put_calls) == 1
    put_id, put_annotation = results.put_calls[0]
    assert put_id == check_id
    assert put_annotation.check_id == check_id


def test_refused_post_records_no_put():
    # MOCK — ftp URL is refused with 422
    store = JobStore()
    results = RecordingResultStore()
    client = TestClient(create_app(store, results))

    resp = client.post(
        "/checks",
        json={"post_text": "MOCK post text", "source_url": "ftp://files.example/x"},
    )
    assert resp.status_code == 422
    assert len(results.put_calls) == 0


# ---------------------------------------------------------------------------
# The result is in no file
# ---------------------------------------------------------------------------


def test_result_not_in_any_file(tmp_path):
    # MOCK post text with unique marker
    post_text = "MOCK post text MOCK-MARKER-41c7"
    db_path = str(tmp_path / "jobs.db")
    store = JobStore(db_path)
    results = ResultStore()
    client = TestClient(create_app(store, results))

    post_resp = client.post("/checks", json={"post_text": post_text})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200

    store.close()

    quote_bytes = "Coffee prevents Alzheimer".encode("utf-8")
    marker_bytes = post_text.encode("utf-8")
    for f in tmp_path.rglob("*"):
        if f.is_file():
            data = f.read_bytes()
            assert quote_bytes not in data, f"Quote found in {f}"
            assert marker_bytes not in data, f"Post text found in {f}"


# ---------------------------------------------------------------------------
# Apps do not share results
# ---------------------------------------------------------------------------


def test_apps_do_not_share_results():
    # MOCK post text
    store = JobStore()
    results1 = ResultStore()
    results2 = ResultStore()
    client1 = TestClient(create_app(store, results1))
    client2 = TestClient(create_app(store, results2))

    post_resp = client1.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    assert client1.get(f"/checks/{check_id}").status_code == 200
    assert client2.get(f"/checks/{check_id}").status_code == 410


# ---------------------------------------------------------------------------
# Default stores are separate
# ---------------------------------------------------------------------------


def test_default_stores_are_separate():
    # MOCK post text
    store = JobStore()
    client1 = TestClient(create_app(store))
    client2 = TestClient(create_app(store))

    post_resp = client1.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    assert client1.get(f"/checks/{check_id}").status_code == 200
    assert client2.get(f"/checks/{check_id}").status_code == 410


# ---------------------------------------------------------------------------
# The default app
# ---------------------------------------------------------------------------


def test_default_app_post_and_get():
    # MOCK post text
    client = TestClient(create_app())
    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200


# ---------------------------------------------------------------------------
# Source text: banned strings absent from results.py and main.py
# ---------------------------------------------------------------------------


def test_banned_strings_not_in_results_py():
    _backend_dir = Path(__file__).resolve().parent.parent
    text = (_backend_dir / "app" / "results.py").read_text(encoding="utf-8")
    banned = [
        "print(",
        "logging",
        "sqlite3",
        "open(",
        "pickle",
        "shelve",
        "json.dump",
        "write_text",
        "write_bytes",
        "tempfile",
        "os.",
    ]
    for b in banned:
        assert b not in text, f"Banned string {b!r} found in results.py"


def test_banned_strings_not_in_main_py():
    _backend_dir = Path(__file__).resolve().parent.parent
    text = (_backend_dir / "app" / "main.py").read_text(encoding="utf-8")
    banned = ["sqlite3", "pickle", "write_text", "write_bytes"]
    for b in banned:
        assert b not in text, f"Banned string {b!r} found in main.py"
