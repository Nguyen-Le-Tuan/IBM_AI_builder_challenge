"""Tests for Issue #35: check endpoints use the job store.

All post texts, URLs and quotes in this file are MOCK (fictional data).
Paths are resolved relative to this file so the tests work regardless of
the working directory.
"""

import json
import re
import urllib.parse
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.store import JobStore, hash_post_text

# Resolve the frozen MOCK contract example relative to this test file
_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"

# ---------------------------------------------------------------------------
# Helper: CountingStore — tracks how many times create() is called
# ---------------------------------------------------------------------------


class CountingStore(JobStore):
    def __init__(self) -> None:
        super().__init__()
        self.create_calls = 0

    def create(self, post_text, source_url, status):
        self.create_calls += 1
        return super().create(post_text, source_url, status)


# ---------------------------------------------------------------------------
# is_http_url acceptance tests
# ---------------------------------------------------------------------------

from app.source_url import is_http_url, MAX_SOURCE_URL_LENGTH


def test_is_http_url_accepts_https_basic():
    # MOCK URL
    assert is_http_url("https://news.example/coffee-study") is True


def test_is_http_url_accepts_http_ip_port():
    # MOCK URL
    assert is_http_url("http://127.0.0.1:8200/coffee-news.html") is True


def test_is_http_url_accepts_https_mixed_case():
    # MOCK URL — scheme comparison is case-insensitive per RFC 3986
    assert is_http_url("HTTPS://News.Example/Coffee?x=1#part") is True


def test_is_http_url_accepts_https_no_path():
    # MOCK URL
    assert is_http_url("https://news.example") is True


def test_is_http_url_accepts_max_length():
    # MOCK URL — exactly 2048 characters
    url = "https://news.example/" + "a" * (MAX_SOURCE_URL_LENGTH - len("https://news.example/"))
    assert len(url) == MAX_SOURCE_URL_LENGTH
    assert is_http_url(url) is True


# ---------------------------------------------------------------------------
# is_http_url refusal tests
# ---------------------------------------------------------------------------


def test_is_http_url_refuses_empty():
    assert is_http_url("") is False


def test_is_http_url_refuses_plain_text():
    # MOCK plain text — not a URL
    assert is_http_url("Coffee prevents Alzheimer's, new study shows.") is False


def test_is_http_url_refuses_no_scheme():
    assert is_http_url("news.example/coffee-study") is False


def test_is_http_url_refuses_protocol_relative():
    assert is_http_url("//news.example/a") is False


def test_is_http_url_refuses_ftp():
    assert is_http_url("ftp://files.example/x") is False


def test_is_http_url_refuses_javascript():
    assert is_http_url("javascript:alert(1)") is False


def test_is_http_url_refuses_mailto():
    assert is_http_url("mailto:a@b.example") is False


def test_is_http_url_refuses_https_no_host():
    assert is_http_url("https://") is False


def test_is_http_url_refuses_https_empty_host_with_path():
    assert is_http_url("https:///path") is False


def test_is_http_url_refuses_space_in_url():
    assert is_http_url("https://news.example/a b") is False


def test_is_http_url_refuses_newline_in_url():
    assert is_http_url("https://news.example/a\nb") is False


def test_is_http_url_refuses_leading_space():
    assert is_http_url(" https://news.example/a") is False


def test_is_http_url_refuses_credentials():
    assert is_http_url("https://user:secret@news.example/a") is False


def test_is_http_url_refuses_invalid_ipv6():
    # Malformed IPv6 bracket — urlsplit may raise or return an empty hostname
    assert is_http_url("https://[::1") is False


def test_is_http_url_refuses_lone_surrogate():
    # A lone surrogate cannot be encoded as UTF-8
    assert is_http_url("https://news.example/\ud800") is False


def test_is_http_url_refuses_too_long():
    # MOCK URL — 2049 characters
    url = "https://news.example/" + "a" * (MAX_SOURCE_URL_LENGTH - len("https://news.example/") + 1)
    assert len(url) == MAX_SOURCE_URL_LENGTH + 1
    assert is_http_url(url) is False


def test_is_http_url_refuses_none():
    assert is_http_url(None) is False


def test_is_http_url_refuses_integer():
    assert is_http_url(123) is False


# ---------------------------------------------------------------------------
# POST creates a job
# ---------------------------------------------------------------------------


def test_post_creates_job():
    # MOCK post text and URL
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.post(
        "/checks",
        json={"post_text": "MOCK post text", "source_url": "https://news.example/coffee-study"},
    )
    assert resp.status_code == 202
    body = resp.json()
    assert set(body) == {"check_id", "status"}
    assert body["status"] == "complete"
    assert re.fullmatch(r"chk_[0-9a-f]{32}", body["check_id"]) is not None
    assert resp.headers.get("x-mock-data") == "true"
    # Verify the record in the store
    record = store.get(body["check_id"])
    assert record is not None
    assert record.post_sha256 == hash_post_text("MOCK post text")
    assert record.source_url == "https://news.example/coffee-study"
    assert record.status == "complete"


# ---------------------------------------------------------------------------
# No source link
# ---------------------------------------------------------------------------


def test_post_null_source_url_gives_202():
    # MOCK post text
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.post("/checks", json={"post_text": "MOCK post text", "source_url": None})
    assert resp.status_code == 202
    body = resp.json()
    record = store.get(body["check_id"])
    assert record is not None
    assert record.source_url is None


def test_post_missing_source_url_gives_202():
    # MOCK post text — source_url key absent
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert resp.status_code == 202
    body = resp.json()
    record = store.get(body["check_id"])
    assert record is not None
    assert record.source_url is None


# ---------------------------------------------------------------------------
# Each POST is its own job
# ---------------------------------------------------------------------------


def test_two_posts_give_different_check_ids():
    # MOCK post text
    store = JobStore()
    client = TestClient(create_app(store))
    resp1 = client.post("/checks", json={"post_text": "MOCK post text"})
    resp2 = client.post("/checks", json={"post_text": "MOCK post text"})
    assert resp1.status_code == 202
    assert resp2.status_code == 202
    id1 = resp1.json()["check_id"]
    id2 = resp2.json()["check_id"]
    assert id1 != id2
    # Both records have the same hash
    record1 = store.get(id1)
    record2 = store.get(id2)
    assert record1.post_sha256 == record2.post_sha256


# ---------------------------------------------------------------------------
# A source_url that is not an http(s) URL is refused
# ---------------------------------------------------------------------------


BAD_SOURCE_URLS = [
    "Coffee prevents Alzheimer's, new study shows.",
    "ftp://files.example/x",
    "javascript:alert(1)",
    "",
    "https://user:secret@news.example/a",
]


@pytest.mark.parametrize("bad_url", BAD_SOURCE_URLS)
def test_bad_source_url_gives_422(bad_url):
    store = CountingStore()
    client = TestClient(create_app(store))
    resp = client.post("/checks", json={"post_text": "MOCK post text", "source_url": bad_url})
    assert resp.status_code == 422
    assert resp.json() == {"detail": "source_url must be an http(s) URL"}
    assert "x-mock-data" not in resp.headers
    assert store.create_calls == 0


# ---------------------------------------------------------------------------
# The refused value is not repeated in the response
# ---------------------------------------------------------------------------


def test_bad_source_url_not_echoed():
    store = JobStore()
    client = TestClient(create_app(store))
    marker = "MOCK-MARKER-51c2d8 is not a link"
    resp = client.post("/checks", json={"post_text": "MOCK post text", "source_url": marker})
    assert resp.status_code == 422
    assert marker not in resp.text


# ---------------------------------------------------------------------------
# The status never comes from the request
# ---------------------------------------------------------------------------


def test_status_field_in_body_gives_422():
    store = CountingStore()
    client = TestClient(create_app(store))
    resp = client.post(
        "/checks",
        json={"post_text": "MOCK post text", "status": "x"},
    )
    assert resp.status_code == 422
    assert store.create_calls == 0


# ---------------------------------------------------------------------------
# GET returns the MOCK annotation under the job's id
# ---------------------------------------------------------------------------


def test_get_returns_mock_annotation_with_job_id():
    # MOCK post text
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    store = JobStore()
    client = TestClient(create_app(store))
    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    assert get_resp.headers.get("x-mock-data") == "true"
    expected = dict(raw)
    expected["check_id"] = check_id
    assert get_resp.json() == expected


# ---------------------------------------------------------------------------
# Unknown ids
# ---------------------------------------------------------------------------


def test_get_unknown_id_chk_01():
    # chk_01 is the old fixed id — no longer valid
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.get("/checks/chk_01")
    assert resp.status_code == 404
    assert resp.json() == {"detail": "check not found"}


def test_get_unknown_id_unknown():
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.get("/checks/unknown")
    assert resp.status_code == 404
    assert resp.json() == {"detail": "check not found"}


def test_get_sql_injection_id():
    # Percent-encode the special-character id into the path
    value = "x'); DROP TABLE jobs;--"
    path = "/checks/" + urllib.parse.quote(value, safe="")
    store = JobStore()
    client = TestClient(create_app(store))
    resp = client.get(path)
    assert resp.status_code == 404
    assert resp.json() == {"detail": "check not found"}
    # App still works after the bad request
    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200


# ---------------------------------------------------------------------------
# Apps do not share jobs
# ---------------------------------------------------------------------------


def test_apps_do_not_share_jobs():
    # MOCK post text
    store1 = JobStore()
    client1 = TestClient(create_app(store1))
    store2 = JobStore()
    client2 = TestClient(create_app(store2))

    post_resp = client1.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    # Second app does not know about the first app's job
    get_resp = client2.get(f"/checks/{check_id}")
    assert get_resp.status_code == 404


def test_app_no_argument_works():
    # create_app() with no argument should use its own in-memory store
    from app.main import create_app as _create_app
    client = TestClient(_create_app())
    post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200


# ---------------------------------------------------------------------------
# No post text anywhere
# ---------------------------------------------------------------------------


def test_no_post_text_in_responses(tmp_path):
    # MOCK post text with unique marker
    marker = "MOCK-MARKER-7d1e4b"
    post_text = f"This is {marker} mock post text."
    db_path = str(tmp_path / "jobs.db")
    store = JobStore(db_path)
    client = TestClient(create_app(store))

    post_resp = client.post("/checks", json={"post_text": post_text})
    assert post_resp.status_code == 202
    # Marker must not appear in POST response
    assert marker not in post_resp.text

    check_id = post_resp.json()["check_id"]
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    # Marker must not appear in GET response
    assert marker not in get_resp.text

    store.close()
    # Marker must not appear in any file under tmp_path
    marker_bytes = marker.encode("utf-8")
    for f in tmp_path.iterdir():
        if f.is_file():
            assert marker_bytes not in f.read_bytes(), f"Marker found in {f}"


# ---------------------------------------------------------------------------
# No print() or logging in main.py and source_url.py
# ---------------------------------------------------------------------------


def test_no_print_or_logging_in_source_files():
    _backend_dir = Path(__file__).resolve().parent.parent
    main_text = (_backend_dir / "app" / "main.py").read_text(encoding="utf-8")
    source_url_text = (_backend_dir / "app" / "source_url.py").read_text(encoding="utf-8")
    for text in (main_text, source_url_text):
        assert "print(" not in text
    assert "logging" not in source_url_text
