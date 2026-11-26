"""Tests for Issue #80: check endpoints run the pipeline with an injectable checker.

All post texts, URLs, quotes, keys and check IDs in this file are MOCK (fictional data).
Paths are resolved relative to this file so the tests work regardless of the working directory.

MOCK
"""

from __future__ import annotations

import json
import socket
from pathlib import Path
from typing import Optional

import pytest
from fastapi.testclient import TestClient

from app.fetch import FakeFetcher, FetchResponse
from app.main import (
    CHECK_FAILED_ERROR,
    LOOPBACK_SETTING,
    STATUS_COMPLETE,
    STATUS_FAILED,
    STATUS_RUNNING,
    create_app,
    create_app_from_env,
    loopback_allowed,
    pipeline_checker,
)
from app.provider import FakeProvider, ProviderError
from app.results import ResultStore
from app.schemas import Annotation
from app.store import JobStore

# ---------------------------------------------------------------------------
# Shared MOCK test data
# ---------------------------------------------------------------------------

POST = "Coffee prevents Alzheimer's, new study shows."
URL = "https://news.example/coffee-study"

_PAGE_BODY = (
    b"<html><head>"
    b'<meta property="article:published_time" content="2026-11-08">'
    b"<title>Coffee study</title></head>"
    b"<body><p>Daily coffee was associated with a lower incidence of dementia"
    b" in aged mice.</p></body></html>"
)
PAGE = FetchResponse(
    url=URL,
    status=200,
    content_type="text/html; charset=utf-8",
    body=_PAGE_BODY,
)

# FakeProvider answers — MOCK strings
_EXTRACT_CLAIMS_ANSWER = json.dumps(
    {"claims": [{"quote": "Coffee prevents Alzheimer's"}]}
)
_COMPARE_ANSWER = json.dumps(
    {
        "findings": [
            {
                "type": "causality_strengthened",
                "post_quote": "prevents",
                "doc_id": "d1",
                "source_quote": "was associated with a lower incidence of",
                "explanation": "MOCK: association, not causation.",
            }
        ]
    }
)

# MOCK annotation from the frozen contract (used in some tests)
_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"


def _load_example() -> Annotation:
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    return Annotation.model_validate(raw)


def _make_app(provider=None, fetcher=None, store=None, results=None):
    """Build a TestClient-ready app with a pipeline checker."""
    if store is None:
        store = JobStore()
    if results is None:
        results = ResultStore()
    if provider is None:
        provider = FakeProvider(
            {
                "extract_claims": _EXTRACT_CLAIMS_ANSWER,
                "compare": _COMPARE_ANSWER,
            }
        )
    if fetcher is None:
        fetcher = FakeFetcher({URL: PAGE})
    checker = pipeline_checker(provider, fetcher)
    return create_app(store, results, checker=checker), store, results, provider, fetcher


# ---------------------------------------------------------------------------
# Helper: a JobStore subclass that records create() calls
# ---------------------------------------------------------------------------


class RecordingStore(JobStore):
    """MOCK JobStore that records every create() call."""

    def __init__(self) -> None:
        super().__init__()
        self.created_ids: list[str] = []

    def create(self, post_text, source_url, status):
        record = super().create(post_text, source_url, status)
        self.created_ids.append(record.check_id)
        return record


# ---------------------------------------------------------------------------
# AC: A real check
# ---------------------------------------------------------------------------


def test_real_check_post_returns_202_with_check_id_and_status():
    """POST answers 202 with exactly check_id and status=complete, no X-Mock-Data header."""
    app, store, results, _, _ = _make_app()
    client = TestClient(app)
    resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert resp.status_code == 202
    body = resp.json()
    assert set(body.keys()) == {"check_id", "status"}
    assert body["status"] == STATUS_COMPLETE
    assert "x-mock-data" not in resp.headers
    check_id = body["check_id"]
    assert store.get(check_id).status == STATUS_COMPLETE
    assert len(results) == 1


# ---------------------------------------------------------------------------
# AC: Its result
# ---------------------------------------------------------------------------


def test_real_check_get_returns_correct_annotation():
    """GET answers 200 with the annotation; no X-Mock-Data header."""
    app, store, results, _, _ = _make_app()
    client = TestClient(app)
    post_resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    assert "x-mock-data" not in get_resp.headers

    body = get_resp.json()
    assert body["check_id"] == check_id
    assert body["status"] == STATUS_COMPLETE
    # post platform
    assert body["post"] == {"platform": "web"}
    # sources
    assert len(body["sources"]) == 1
    src = body["sources"][0]
    assert src["doc_id"] == "d1"
    assert src["url"] == URL
    assert src["kind"] == "web_page"
    assert src["published_at"] == "2026-11-08"
    # provenance
    assert len(body["provenance"]) == 1
    prov = body["provenance"][0]
    assert prov["from"] == "post"
    assert prov["to"] == "d1"
    assert prov["basis"] == "post_link"
    # claims
    assert len(body["claims"]) == 1
    claim = body["claims"][0]
    assert claim["span"] == {"start": 0, "end": 27}
    assert len(claim["findings"]) == 1
    finding = claim["findings"][0]
    assert finding["color"] == "changed"
    assert finding["post_span"] == {"start": 7, "end": 15}
    assert finding["source_quote_verified"] is True


# ---------------------------------------------------------------------------
# AC: Order of calls
# ---------------------------------------------------------------------------


def test_order_of_calls():
    """FakeProvider tasks are extract_claims then compare; FakeFetcher called once with URL."""
    provider = FakeProvider(
        {
            "extract_claims": _EXTRACT_CLAIMS_ANSWER,
            "compare": _COMPARE_ANSWER,
        }
    )
    fetcher = FakeFetcher({URL: PAGE})
    checker = pipeline_checker(provider, fetcher)
    app = create_app(JobStore(), ResultStore(), checker=checker)
    client = TestClient(app)
    resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert resp.status_code == 202
    # Provider call tasks
    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare"]
    # Fetcher called once with URL
    assert len(fetcher.calls) == 1
    assert fetcher.calls[0][0] == URL


# ---------------------------------------------------------------------------
# AC: No source link
# ---------------------------------------------------------------------------


def test_no_source_link_post_answers_202_get_has_empty_lists():
    """POST with no source_url answers 202; GET has sources==[], provenance==[], claims==[]."""
    provider = FakeProvider(
        {
            "extract_claims": _EXTRACT_CLAIMS_ANSWER,
            "compare": _COMPARE_ANSWER,
        }
    )
    fetcher = FakeFetcher({URL: PAGE})
    checker = pipeline_checker(provider, fetcher)
    store = JobStore()
    results = ResultStore()
    app = create_app(store, results, checker=checker)
    client = TestClient(app)
    post_resp = client.post("/checks", json={"post_text": POST})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    body = get_resp.json()
    assert body["sources"] == []
    assert body["provenance"] == []
    assert body["claims"] == []
    # Provider was not called
    assert provider.calls == []


# ---------------------------------------------------------------------------
# AC: Unavailable source
# ---------------------------------------------------------------------------


def test_unavailable_source_post_answers_202_get_has_empty_sources_and_claims():
    """FakeFetcher with no page for URL: POST answers 202, GET has sources==[] and claims==[]."""
    provider = FakeProvider(
        {
            "extract_claims": _EXTRACT_CLAIMS_ANSWER,
            "compare": _COMPARE_ANSWER,
        }
    )
    fetcher = FakeFetcher({})  # no pages
    checker = pipeline_checker(provider, fetcher)
    store = JobStore()
    results = ResultStore()
    app = create_app(store, results, checker=checker)
    client = TestClient(app)
    post_resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    body = get_resp.json()
    assert body["sources"] == []
    assert body["claims"] == []


# ---------------------------------------------------------------------------
# AC: Provider failure
# ---------------------------------------------------------------------------


def test_provider_failure_post_returns_502():
    """FakeProvider({}) causes ProviderError: POST answers 502 with check_failed body."""
    provider = FakeProvider({})  # no answers → ProviderError for any task
    fetcher = FakeFetcher({URL: PAGE})
    checker = pipeline_checker(provider, fetcher)
    recording_store = RecordingStore()
    results = ResultStore()
    app = create_app(recording_store, results, checker=checker)
    client = TestClient(app)

    post_resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp.status_code == 502
    assert post_resp.json() == {"detail": CHECK_FAILED_ERROR}
    assert "x-mock-data" not in post_resp.headers
    # Exactly one job was created
    assert len(recording_store.created_ids) == 1
    check_id = recording_store.created_ids[0]
    assert recording_store.get(check_id).status == STATUS_FAILED
    assert len(results) == 0

    # GET also returns 502
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 502
    assert get_resp.json() == {"detail": CHECK_FAILED_ERROR}


# ---------------------------------------------------------------------------
# AC: Any other error
# ---------------------------------------------------------------------------


def test_any_other_error_returns_500_without_leaking_message():
    """A checker raising RuntimeError returns 500 with check_failed; no secret in body."""

    def bad_checker(check_id, post_text, source_url):
        raise RuntimeError("MOCK secret text")

    store = JobStore()
    results = ResultStore()
    app = create_app(store, results, checker=bad_checker)
    client = TestClient(app)

    post_resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp.status_code == 500
    assert post_resp.json() == {"detail": CHECK_FAILED_ERROR}
    assert "MOCK secret text" not in post_resp.text
    # Find the job id via the store: use a recording subclass
    # Redo with RecordingStore
    recording_store = RecordingStore()
    app2 = create_app(recording_store, ResultStore(), checker=bad_checker)
    client2 = TestClient(app2)
    post_resp2 = client2.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp2.status_code == 500
    check_id = recording_store.created_ids[0]
    assert recording_store.get(check_id).status == STATUS_FAILED


# ---------------------------------------------------------------------------
# AC: What the checker receives
# ---------------------------------------------------------------------------


def test_checker_receives_correct_arguments():
    """Checker is called once with (check_id, POST, URL); store status was running while checker ran."""
    example = _load_example()
    received: list = []
    running_status_while_running: list = []
    store = JobStore()
    results = ResultStore()

    def recording_checker(check_id, post_text, source_url):
        received.append((check_id, post_text, source_url))
        # Read status from store while checker is still running
        running_status_while_running.append(store.get(check_id).status)
        return example.model_copy(update={"check_id": check_id})

    app = create_app(store, results, checker=recording_checker)
    client = TestClient(app)

    post_resp = client.post("/checks", json={"post_text": POST, "source_url": URL})
    assert post_resp.status_code == 202
    assert "x-mock-data" not in post_resp.headers
    check_id = post_resp.json()["check_id"]

    assert len(received) == 1
    assert received[0] == (check_id, POST, URL)
    assert running_status_while_running == [STATUS_RUNNING]

    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    assert "x-mock-data" not in get_resp.headers
    # Compare the full GET body with the annotation the checker returned,
    # dumped the same way the endpoint does (by_alias=True, exclude_none=True).
    expected_annotation = example.model_copy(update={"check_id": check_id})
    expected_body = expected_annotation.model_dump(by_alias=True, exclude_none=True)
    assert get_resp.json() == expected_body


# ---------------------------------------------------------------------------
# AC: A bad link is refused before the checker
# ---------------------------------------------------------------------------


def test_bad_link_refused_before_checker():
    """POST with ftp:// source_url answers 422; checker and store.create not called."""
    recording_store = RecordingStore()
    results = ResultStore()
    checker_calls: list = []

    def recording_checker(check_id, post_text, source_url):
        checker_calls.append((check_id, post_text, source_url))
        return _load_example().model_copy(update={"check_id": check_id})

    app = create_app(recording_store, results, checker=recording_checker)
    client = TestClient(app)

    resp = client.post(
        "/checks",
        json={"post_text": POST, "source_url": "ftp://news.example/x"},
    )
    assert resp.status_code == 422
    assert resp.json() == {"detail": "source_url must be an http(s) URL"}
    assert checker_calls == []
    assert recording_store.created_ids == []
    assert len(results) == 0


# ---------------------------------------------------------------------------
# AC: The default app is unchanged
# ---------------------------------------------------------------------------


def test_default_app_unchanged_no_checker():
    """create_app() and create_app(store, results) still return MOCK with X-Mock-Data."""
    for app in [create_app(), create_app(JobStore(), ResultStore())]:
        client = TestClient(app)
        post_resp = client.post("/checks", json={"post_text": "MOCK post text"})
        assert post_resp.status_code == 202
        assert post_resp.headers.get("x-mock-data") == "true"
        check_id = post_resp.json()["check_id"]
        get_resp = client.get(f"/checks/{check_id}")
        assert get_resp.status_code == 200
        assert get_resp.headers.get("x-mock-data") == "true"


# ---------------------------------------------------------------------------
# AC: loopback_allowed
# ---------------------------------------------------------------------------


def test_loopback_allowed_true_for_1():
    assert loopback_allowed({LOOPBACK_SETTING: "1"}) is True


def test_loopback_allowed_false_for_empty_dict():
    assert loopback_allowed({}) is False


def test_loopback_allowed_false_for_empty_string():
    assert loopback_allowed({LOOPBACK_SETTING: ""}) is False


def test_loopback_allowed_false_for_zero():
    assert loopback_allowed({LOOPBACK_SETTING: "0"}) is False


def test_loopback_allowed_false_for_true_string():
    assert loopback_allowed({LOOPBACK_SETTING: "true"}) is False


def test_loopback_allowed_false_for_space_before():
    assert loopback_allowed({LOOPBACK_SETTING: " 1"}) is False


def test_loopback_allowed_false_for_space_after():
    assert loopback_allowed({LOOPBACK_SETTING: "1 "}) is False


# ---------------------------------------------------------------------------
# AC: The factory
# ---------------------------------------------------------------------------

_ENV = {"LLM_PROVIDER": "groq", "LLM_API_KEY": "MOCK-key", "LLM_MODEL": "MOCK-model"}


def test_factory_returns_fastapi_instance_no_network(monkeypatch):
    """create_app_from_env(ENV) returns FastAPI even when network is blocked."""

    def _raise(*args, **kwargs):
        raise OSError("MOCK: network blocked")

    monkeypatch.setattr(socket, "getaddrinfo", _raise)
    monkeypatch.setattr(socket, "create_connection", _raise)
    monkeypatch.setattr(socket.socket, "connect", _raise)

    from fastapi import FastAPI

    result = create_app_from_env(_ENV)
    assert isinstance(result, FastAPI)


def test_factory_post_no_source_answers_202_no_mock_header(monkeypatch):
    """POST with no source_url on factory app: 202 without X-Mock-Data."""

    def _raise(*args, **kwargs):
        raise OSError("MOCK: network blocked")

    monkeypatch.setattr(socket, "getaddrinfo", _raise)
    monkeypatch.setattr(socket, "create_connection", _raise)
    monkeypatch.setattr(socket.socket, "connect", _raise)

    factory_app = create_app_from_env(_ENV)
    client = TestClient(factory_app)
    resp = client.post("/checks", json={"post_text": POST})
    assert resp.status_code == 202
    assert "x-mock-data" not in resp.headers


def test_factory_get_no_source_has_empty_claims(monkeypatch):
    """GET after POST with no source: claims==[] (no fetch or model call)."""

    def _raise(*args, **kwargs):
        raise OSError("MOCK: network blocked")

    monkeypatch.setattr(socket, "getaddrinfo", _raise)
    monkeypatch.setattr(socket, "create_connection", _raise)
    monkeypatch.setattr(socket.socket, "connect", _raise)

    factory_app = create_app_from_env(_ENV)
    client = TestClient(factory_app)
    post_resp = client.post("/checks", json={"post_text": POST})
    assert post_resp.status_code == 202
    check_id = post_resp.json()["check_id"]
    get_resp = client.get(f"/checks/{check_id}")
    assert get_resp.status_code == 200
    assert "x-mock-data" not in get_resp.headers
    assert get_resp.json()["claims"] == []


def test_factory_records_allow_loopback_true(monkeypatch):
    """When FETCH_ALLOW_LOOPBACK=1, the HttpFetcher is built with allow_loopback=True."""
    import app.main as main_module

    recorded: list[bool] = []

    class CapturingFetcher:
        def __init__(self, **kwargs):
            recorded.append(kwargs.get("allow_loopback", False))

        def get(self, url, headers, timeout, max_bytes):  # pragma: no cover
            raise Exception("MOCK: not expected to be called")

    monkeypatch.setattr(main_module, "HttpFetcher", CapturingFetcher)
    create_app_from_env({**_ENV, "FETCH_ALLOW_LOOPBACK": "1"})
    assert recorded == [True]


def test_factory_records_allow_loopback_false(monkeypatch):
    """Without FETCH_ALLOW_LOOPBACK=1, the HttpFetcher is built with allow_loopback=False."""
    import app.main as main_module

    recorded: list[bool] = []

    class CapturingFetcher:
        def __init__(self, **kwargs):
            recorded.append(kwargs.get("allow_loopback", False))

        def get(self, url, headers, timeout, max_bytes):  # pragma: no cover
            raise Exception("MOCK: not expected to be called")

    monkeypatch.setattr(main_module, "HttpFetcher", CapturingFetcher)
    create_app_from_env(_ENV)
    assert recorded == [False]


def test_factory_raises_on_missing_provider():
    """create_app_from_env({}) raises ProviderError."""
    with pytest.raises(ProviderError):
        create_app_from_env({})


def test_factory_raises_on_unknown_provider():
    """create_app_from_env with unknown LLM_PROVIDER raises ProviderError."""
    with pytest.raises(ProviderError):
        create_app_from_env({**_ENV, "LLM_PROVIDER": "other"})


def test_factory_uses_os_environ(monkeypatch):
    """With the three keys set via monkeypatch.setenv, create_app_from_env() gives an app."""
    for key, val in _ENV.items():
        monkeypatch.setenv(key, val)
    factory_app = create_app_from_env()
    client = TestClient(factory_app)
    resp = client.post("/checks", json={"post_text": POST})
    assert resp.status_code == 202
    assert "x-mock-data" not in resp.headers


def test_factory_raises_after_delenv(monkeypatch):
    """After deleting LLM_PROVIDER, create_app_from_env() raises ProviderError."""
    for key, val in _ENV.items():
        monkeypatch.setenv(key, val)
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    with pytest.raises(ProviderError):
        create_app_from_env()


# ---------------------------------------------------------------------------
# AC: STATUS_RUNNING and STATUS_FAILED constants exist
# ---------------------------------------------------------------------------


def test_status_running_constant():
    assert STATUS_RUNNING == "running"


def test_status_failed_constant():
    assert STATUS_FAILED == "failed"


def test_check_failed_error_constant():
    assert CHECK_FAILED_ERROR == "check failed"
