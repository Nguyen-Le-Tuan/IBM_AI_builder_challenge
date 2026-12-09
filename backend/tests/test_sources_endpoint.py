"""Tests for Issue #171: POST /sources/search request and response models,
and the MOCK answer when no searcher is configured.

All post texts, URLs, check IDs, messages and data in this file are MOCK (fictional data).
Paths are resolved relative to this file so the tests work regardless of the
working directory.

MOCK
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import app.main as _main_module
from app.main import create_app
from app.schemas import (
    ApiStatus,
    SourceCandidate,
    SourceSearchRequest,
    SourceSearchResponse,
)

# ---------------------------------------------------------------------------
# Shared MOCK test data
# ---------------------------------------------------------------------------

_CONTRACTS_DIR = Path(__file__).resolve().parent.parent.parent / "contracts"
_REQUEST_EXAMPLE_PATH = _CONTRACTS_DIR / "source_search_request.example.json"
_RESPONSE_EXAMPLE_PATH = _CONTRACTS_DIR / "source_search_response.example.json"

# MOCK: fictional post with a marker that must never reach a log
POST = "MOCK-MARKER-SEARCH-5c2e Coffee prevents Alzheimer's, new study shows."
# MOCK: one fictional candidate; DOIs use the test prefix 10.5555
RESPONSE = SourceSearchResponse(
    query="coffee alzheimer",
    candidates=[SourceCandidate(
        title="MOCK title",
        venue=None,
        year=2026,
        type="article",
        doi="10.5555/mock.0101",
        source_url="https://doi.org/10.5555/mock.0101",
        text="abstract",
        found_by="openalex",
    )],
    apis=[ApiStatus(name="openalex", status="ok")],
)

_ERROR_BODY = {"query": "", "candidates": [], "apis": [{"name": "openalex", "status": "error"}]}


# ---------------------------------------------------------------------------
# Criterion: The contract round-trips
# ---------------------------------------------------------------------------


def test_contract_response_round_trips():
    """SourceSearchResponse.model_validate(raw).model_dump() == raw, nulls included."""
    raw = json.loads(_RESPONSE_EXAMPLE_PATH.read_text(encoding="utf-8"))
    parsed = SourceSearchResponse.model_validate(raw)
    assert parsed.model_dump() == raw


def test_contract_request_validates():
    """SourceSearchRequest.model_validate(...) accepts the parsed request example."""
    raw = json.loads(_REQUEST_EXAMPLE_PATH.read_text(encoding="utf-8"))
    req = SourceSearchRequest.model_validate(raw)
    assert req.post_text == raw["post_text"]


# ---------------------------------------------------------------------------
# Criterion: The model limits
# ---------------------------------------------------------------------------


def test_candidate_text_pdf_rejected():
    """A candidate with text='pdf' raises ValidationError."""
    with pytest.raises(ValidationError):
        SourceCandidate(
            title="MOCK title",
            type="article",
            doi="10.5555/mock.0001",
            source_url="https://doi.org/10.5555/mock.0001",
            text="pdf",  # invalid
            found_by="openalex",
        )


def test_api_status_slow_rejected():
    """An ApiStatus with status='slow' raises ValidationError."""
    with pytest.raises(ValidationError):
        ApiStatus(name="openalex", status="slow")


def test_response_six_candidates_rejected():
    """A SourceSearchResponse with six candidates raises ValidationError."""
    candidate = SourceCandidate(
        title="MOCK title",
        type="article",
        doi="10.5555/mock.0001",
        source_url="https://doi.org/10.5555/mock.0001",
        text="abstract",
        found_by="openalex",
    )
    with pytest.raises(ValidationError):
        SourceSearchResponse(
            query="mock query",
            candidates=[candidate] * 6,
            apis=[ApiStatus(name="openalex", status="ok")],
        )


def test_extra_key_in_source_search_request_rejected():
    """Extra key in SourceSearchRequest raises ValidationError."""
    with pytest.raises(ValidationError):
        SourceSearchRequest(post_text="MOCK text", extra_field="MOCK")


def test_extra_key_in_source_candidate_rejected():
    """Extra key in SourceCandidate raises ValidationError."""
    with pytest.raises(ValidationError):
        SourceCandidate(
            title="MOCK title",
            type="article",
            doi="10.5555/mock.0001",
            source_url="https://doi.org/10.5555/mock.0001",
            text="abstract",
            found_by="openalex",
            extra_field="MOCK",
        )


def test_extra_key_in_api_status_rejected():
    """Extra key in ApiStatus raises ValidationError."""
    with pytest.raises(ValidationError):
        ApiStatus(name="openalex", status="ok", extra_field="MOCK")


def test_extra_key_in_source_search_response_rejected():
    """Extra key in SourceSearchResponse raises ValidationError."""
    with pytest.raises(ValidationError):
        SourceSearchResponse(
            query="mock",
            candidates=[],
            apis=[],
            extra_field="MOCK",
        )


def test_empty_post_text_rejected():
    """SourceSearchRequest(post_text='') raises ValidationError."""
    with pytest.raises(ValidationError):
        SourceSearchRequest(post_text="")


# ---------------------------------------------------------------------------
# Criterion: The MOCK answer
# ---------------------------------------------------------------------------


def test_mock_answer_status_body_header():
    """create_app() MOCK path: 200, body == response example, x-mock-data: true."""
    raw_request = json.loads(_REQUEST_EXAMPLE_PATH.read_text(encoding="utf-8"))
    raw_response = json.loads(_RESPONSE_EXAMPLE_PATH.read_text(encoding="utf-8"))
    app = create_app()
    client = TestClient(app)
    resp = client.post("/sources/search", json=raw_request)
    assert resp.status_code == 200
    assert resp.json() == raw_response
    assert resp.headers.get("x-mock-data") == "true"


# ---------------------------------------------------------------------------
# Criterion: A searcher
# ---------------------------------------------------------------------------


def test_searcher_called_once_with_post_text():
    """create_app(source_searcher=fake): 200, body == RESPONSE.model_dump(), no mock header, one call."""
    calls: list[str] = []

    def fake(post_text: str) -> SourceSearchResponse:
        calls.append(post_text)
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.post("/sources/search", json={"post_text": POST})
    assert resp.status_code == 200
    assert resp.json() == RESPONSE.model_dump()
    assert "x-mock-data" not in resp.headers
    assert calls == [POST]


# ---------------------------------------------------------------------------
# Criterion: A failing searcher
# ---------------------------------------------------------------------------


def test_failing_searcher_raises_runtime_error(caplog):
    """Fake that raises RuntimeError → 200 error body, one WARNING on app.sources."""
    def fake_raises(post_text: str) -> SourceSearchResponse:
        raise RuntimeError(POST)  # POST in exception message — must not reach log

    app = create_app(source_searcher=fake_raises)
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG, logger="app.sources"):
        resp = client.post("/sources/search", json={"post_text": POST})

    assert resp.status_code == 200
    assert resp.json() == _ERROR_BODY
    assert len(caplog.records) == 1
    record = caplog.records[0]
    assert record.levelno == logging.WARNING
    assert record.message == "source search: openalex error"
    assert record.exc_info is None


def test_failing_searcher_returns_invalid_dict(caplog):
    """Fake that returns {'query': 'x'} (invalid) → 200 error body, one WARNING on app.sources."""
    def fake_bad(post_text: str):
        return {"query": "x"}  # missing candidates and apis

    app = create_app(source_searcher=fake_bad)
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG, logger="app.sources"):
        resp = client.post("/sources/search", json={"post_text": POST})

    assert resp.status_code == 200
    assert resp.json() == _ERROR_BODY
    assert len(caplog.records) == 1
    record = caplog.records[0]
    assert record.levelno == logging.WARNING
    assert record.message == "source search: openalex error"
    assert record.exc_info is None


# ---------------------------------------------------------------------------
# Criterion: Bad requests
# ---------------------------------------------------------------------------


def test_bad_request_empty_post_text():
    """{'post_text': ''} → 422, fake never called."""
    calls: list[str] = []

    def fake(post_text: str) -> SourceSearchResponse:
        calls.append(post_text)
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.post("/sources/search", json={"post_text": ""})
    assert resp.status_code == 422
    assert calls == []


def test_bad_request_missing_post_text():
    """{} → 422, fake never called."""
    calls: list[str] = []

    def fake(post_text: str) -> SourceSearchResponse:
        calls.append(post_text)
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.post("/sources/search", json={})
    assert resp.status_code == 422
    assert calls == []


def test_bad_request_extra_field():
    """{'post_text': 'MOCK', 'source_url': '...'} → 422, fake never called."""
    calls: list[str] = []

    def fake(post_text: str) -> SourceSearchResponse:
        calls.append(post_text)
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.post(
        "/sources/search",
        json={"post_text": "MOCK", "source_url": "https://news.example/x"},
    )
    assert resp.status_code == 422
    assert calls == []


def test_get_sources_search_method_not_allowed():
    """GET /sources/search → 405, recording fake never called."""
    calls: list[str] = []

    def fake(post_text: str) -> SourceSearchResponse:
        calls.append(post_text)
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.get("/sources/search")
    assert resp.status_code == 405
    assert calls == []


# ---------------------------------------------------------------------------
# Criterion: No post text in logs
# ---------------------------------------------------------------------------


def test_no_post_text_in_logs_mock_app(caplog):
    """MOCK app: marker not in caplog.text after request."""
    app = create_app()
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG):
        resp = client.post("/sources/search", json={"post_text": POST})
    assert resp.status_code == 200
    assert "MOCK-MARKER-SEARCH-5c2e" not in caplog.text
    assert "MOCK-MARKER-SEARCH-5c2e" not in resp.text


def test_no_post_text_in_logs_good_searcher(caplog):
    """Searcher returning RESPONSE: marker not in caplog.text."""
    def fake(post_text: str) -> SourceSearchResponse:
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG):
        resp = client.post("/sources/search", json={"post_text": POST})
    assert resp.status_code == 200
    assert "MOCK-MARKER-SEARCH-5c2e" not in caplog.text
    assert "MOCK-MARKER-SEARCH-5c2e" not in resp.text


def test_no_post_text_in_logs_raising_searcher(caplog):
    """Raising searcher: marker not in caplog.text, not in error body."""
    def fake_raises(post_text: str) -> SourceSearchResponse:
        raise RuntimeError(POST)

    app = create_app(source_searcher=fake_raises)
    client = TestClient(app)
    with caplog.at_level(logging.DEBUG):
        resp = client.post("/sources/search", json={"post_text": POST})
    assert resp.status_code == 200
    assert "MOCK-MARKER-SEARCH-5c2e" not in caplog.text
    assert "MOCK-MARKER-SEARCH-5c2e" not in resp.text


# ---------------------------------------------------------------------------
# Criterion: The file is read at request time
# ---------------------------------------------------------------------------


def test_create_app_succeeds_with_missing_contract_path(monkeypatch, tmp_path):
    """create_app() still returns an app when _SEARCH_CONTRACT_PATH points to a missing file."""
    missing = tmp_path / "does_not_exist.json"
    monkeypatch.setattr(_main_module, "_SEARCH_CONTRACT_PATH", missing)
    app = create_app()
    assert app is not None


def test_searcher_ignores_missing_contract_path(monkeypatch, tmp_path):
    """create_app(source_searcher=fake) answers 200 even when _SEARCH_CONTRACT_PATH is missing."""
    missing = tmp_path / "does_not_exist.json"
    monkeypatch.setattr(_main_module, "_SEARCH_CONTRACT_PATH", missing)

    def fake(post_text: str) -> SourceSearchResponse:
        return RESPONSE

    app = create_app(source_searcher=fake)
    client = TestClient(app)
    resp = client.post("/sources/search", json={"post_text": POST})
    assert resp.status_code == 200
    assert resp.json() == RESPONSE.model_dump()
