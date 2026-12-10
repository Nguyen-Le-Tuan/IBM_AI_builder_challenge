"""Tests for T90: search_sources, its log line, and the wiring in create_app_from_env.

All text, keys, model names and answers are MOCK (fictional). No network calls.
"""

from __future__ import annotations

import json
import logging
import socket

import pytest
from fastapi.testclient import TestClient

import app.main
from app.main import create_app_from_env
from app.fetch import USER_AGENT
from app.provider import FakeProvider, ProviderError
from app.schemas import ApiStatus, SourceSearchResponse
from app.search_query import SearchQuery
from app.source_search import (
    OpenAlexSearcher,
    candidate_from_work,
    search_sources,
    search_url,
)

# ---------------------------------------------------------------------------
# MOCK data (fictional OpenAlex work, test DOI prefix 10.5555)
# ---------------------------------------------------------------------------

# MOCK: a fictional OpenAlex work, as in tests/test_openalex_search.py. DOIs use the test prefix 10.5555.
WORK_A = {
    "id": "https://openalex.org/W0000000001",
    "doi": "https://doi.org/10.5555/MOCK.0001",
    "display_name": "Coffee intake and <i>Alzheimer</i>-like pathology in aged mice",
    "publication_year": 2026,
    "type": "article",
    "primary_location": {"source": {"display_name": "Journal Example"}},
    "abstract_inverted_index": {"Coffee": [0], "intake": [1]},
}
SEARCH_ANSWER = json.dumps({"query": "coffee dementia", "year_from": None, "year_to": None})
_ENV = {"LLM_PROVIDER": "groq", "LLM_API_KEY": "MOCK-key", "LLM_MODEL": "MOCK-model"}


def _fake_get(answer):
    """A fake JsonGet that records (url, dict(headers), timeout) and always returns *answer*."""
    calls = []

    def get(url, headers, timeout):
        calls.append((url, dict(headers), timeout))
        return answer

    return get, calls


def _block_network(monkeypatch):
    """Make every socket call fail, as the factory tests in test_pipeline_endpoints.py do."""

    def _raise(*args, **kwargs):
        raise OSError("MOCK: network blocked")

    monkeypatch.setattr(socket, "getaddrinfo", _raise)
    monkeypatch.setattr(socket, "create_connection", _raise)
    monkeypatch.setattr(socket.socket, "connect", _raise)


# ---------------------------------------------------------------------------
# Criterion: search_sources returns query, candidates and status
# ---------------------------------------------------------------------------


def test_search_sources_returns_query_candidates_and_status():
    fake, calls = _fake_get((200, {"results": [WORK_A]}))
    provider = FakeProvider({"search_query": SEARCH_ANSWER})
    searcher = OpenAlexSearcher(get_json=fake)

    result = search_sources("MOCK post", provider, searcher)

    expected_candidate = candidate_from_work(WORK_A)
    assert result == SourceSearchResponse(
        query="coffee dementia",
        candidates=[expected_candidate],
        apis=[ApiStatus(name="openalex", status="ok")],
    )
    assert len(calls) == 1
    expected_url = search_url(SearchQuery(query="coffee dementia"))
    assert calls[0][0] == expected_url


# ---------------------------------------------------------------------------
# Criterion: nothing to search — no call, no log
# ---------------------------------------------------------------------------


def test_search_sources_with_nothing_to_search(caplog):
    fake, calls = _fake_get((200, {"results": [WORK_A]}))
    provider = FakeProvider({"search_query": SEARCH_ANSWER})
    searcher = OpenAlexSearcher(get_json=fake)

    with caplog.at_level(logging.DEBUG):
        result = search_sources("   ", provider, searcher)

    assert result == SourceSearchResponse(query="", candidates=[], apis=[])
    assert provider.calls == []
    assert len(calls) == 0
    assert caplog.records == []


# ---------------------------------------------------------------------------
# Criterion: exactly one log line, correct level and message
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer, expected_level, expected_msg",
    [
        ((200, {"results": [WORK_A]}), logging.INFO, "source search: openalex ok"),
        ((429, None), logging.WARNING, "source search: openalex rate_limited"),
    ],
)
def test_search_sources_logs_one_line(caplog, answer, expected_level, expected_msg):
    fake, calls = _fake_get(answer)
    provider = FakeProvider({"search_query": SEARCH_ANSWER})
    searcher = OpenAlexSearcher(get_json=fake)

    with caplog.at_level(logging.DEBUG):
        search_sources("MOCK post", provider, searcher)

    # Exactly one record from app.sources
    sources_records = [r for r in caplog.records if r.name == "app.sources"]
    assert len(sources_records) == 1
    assert sources_records[0].levelno == expected_level
    assert sources_records[0].getMessage() == expected_msg

    # No sensitive text in the full log output
    for forbidden in ["coffee dementia", "coffee%20dementia", "api.openalex.org",
                      "Coffee intake", "MOCK post"]:
        assert forbidden not in caplog.text


# ---------------------------------------------------------------------------
# Criterion: wiring — the real search
# ---------------------------------------------------------------------------


def test_factory_wires_the_search(monkeypatch):
    _block_network(monkeypatch)
    fake, calls = _fake_get((200, {"results": [WORK_A]}))
    monkeypatch.setattr(app.main, "provider_from_env",
                        lambda env: FakeProvider({"search_query": SEARCH_ANSWER}))
    monkeypatch.setattr(app.main, "http_json_get", fake)

    application = create_app_from_env({**_ENV, "OPENALEX_API_KEY": "MOCK-openalex-key"})
    assert calls == []  # building calls nothing

    client = TestClient(application, raise_server_exceptions=True)
    response = client.post("/sources/search", json={"post_text": "MOCK post"})

    assert response.status_code == 200
    assert "x-mock-data" not in response.headers

    expected_candidate = candidate_from_work(WORK_A)
    assert response.json() == {
        "query": "coffee dementia",
        "candidates": [expected_candidate.model_dump()],
        "apis": [{"name": "openalex", "status": "ok"}],
    }

    assert len(calls) == 1
    expected_url = search_url(SearchQuery(query="coffee dementia"))
    assert calls[0] == (
        expected_url,
        {"User-Agent": USER_AGENT, "Authorization": "Bearer MOCK-openalex-key"},
        5.0,
    )


# ---------------------------------------------------------------------------
# Criterion: the key is T84b's openalex_key (stripped, blank → no auth header)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "env_value, expected_headers",
    [
        # missing key
        ({}, {"User-Agent": USER_AGENT}),
        # empty string
        ({"OPENALEX_API_KEY": ""}, {"User-Agent": USER_AGENT}),
        # whitespace only
        ({"OPENALEX_API_KEY": "   "}, {"User-Agent": USER_AGENT}),
        # padded key — stripped
        ({"OPENALEX_API_KEY": "  MOCK-openalex-key  "},
         {"User-Agent": USER_AGENT, "Authorization": "Bearer MOCK-openalex-key"}),
    ],
)
def test_factory_search_uses_the_t84_key(monkeypatch, env_value, expected_headers):
    _block_network(monkeypatch)
    fake, calls = _fake_get((200, {"results": [WORK_A]}))
    monkeypatch.setattr(app.main, "provider_from_env",
                        lambda env: FakeProvider({"search_query": SEARCH_ANSWER}))
    monkeypatch.setattr(app.main, "http_json_get", fake)

    application = create_app_from_env({**_ENV, **env_value})
    client = TestClient(application, raise_server_exceptions=True)
    response = client.post("/sources/search", json={"post_text": "MOCK post"})

    assert response.status_code == 200
    assert len(calls) == 1
    assert calls[0][1] == expected_headers  # headers dict


# ---------------------------------------------------------------------------
# Criterion: missing provider raises before the searcher is built
# ---------------------------------------------------------------------------


def test_factory_missing_provider_raises_before_the_searcher(monkeypatch):
    built_count = []

    class RecordingSearcher:
        def __init__(self, **kwargs):
            built_count.append(1)

    monkeypatch.setattr(app.main, "OpenAlexSearcher", RecordingSearcher)

    with pytest.raises(ProviderError):
        create_app_from_env({"OPENALEX_API_KEY": "MOCK-openalex-key"})

    assert built_count == []
