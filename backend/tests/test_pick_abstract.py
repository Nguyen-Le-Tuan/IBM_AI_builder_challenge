"""Tests for Issue #176: picks read through the OpenAlex abstract reader, never the fetcher.

All data in this file is MOCK: a fictional OpenAlex work with the test DOI prefix 10.5555.
"""

from __future__ import annotations

import json
import socket

import pytest
from fastapi.testclient import TestClient

from app.fetch import FakeFetcher
from app.main import create_app_from_env
from app.pipeline import SEARCH_PICK, run_check
from app.provider import FakeProvider
from app.schemas import SourceDoc
from app.study_text import openalex_study_reader

# ---------------------------------------------------------------------------
# MOCK data
# ---------------------------------------------------------------------------
# All data in this file is MOCK: a fictional OpenAlex work with the test DOI prefix 10.5555.
PICK_URL = "https://doi.org/10.5555/mock.0001"
LOOKUP_URL = "https://api.openalex.org/works/doi:10.5555/mock.0001"
POST = "Coffee prevents Alzheimer's, new study shows."
ABSTRACT = "Daily coffee was associated with a lower incidence of dementia in a small group of aged mice."
MOCK_WORK = {
    "doi": "https://doi.org/10.5555/mock.0001",
    "publication_date": "2026-10-29",
    "abstract_inverted_index": {
        "mice.</jats:p>": [16], "a": [5, 11], "<jats:p>Daily": [0], "of": [8, 14],
        "coffee": [1], "was": [2], "associated": [3], "with": [4], "lower": [6],
        "incidence": [7], "dementia": [9], "in": [10], "small": [12], "group": [13], "aged": [15],
    },
}
CLAIMS1 = '{"claims": [{"quote": "Coffee prevents Alzheimer\'s"}]}'
COMPARE = json.dumps({"findings": [
    {"type": "causality_strengthened", "post_quote": "prevents", "doc_id": "d1",
     "source_quote": "was associated with a lower incidence of",
     "explanation": "MOCK: association, not causation."},
    {"type": "population_omitted", "post_quote": "Alzheimer's", "doc_id": "d1",
     "source_quote": "in a small group of aged mice",
     "explanation": "MOCK: the study was in mice.", "context_note": "Study population: mice."},
]})


def _fake_get(answer):
    """A fake JsonGet that records its calls and always returns *answer*."""
    calls = []

    def get(url, headers, timeout):
        calls.append((url, dict(headers), timeout))
        return answer

    return get, calls


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


def test_pick_quote_verifies_end_to_end():
    """run_check with a fake OpenAlex reader: abstract becomes d1, reader edge, no fetcher call."""
    fake_get, get_calls = _fake_get((200, MOCK_WORK))
    reader = openalex_study_reader(fake_get, None)
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": COMPARE})
    fetcher = FakeFetcher({})

    ann = run_check(
        "chk_s",
        POST,
        PICK_URL,
        provider,
        fetcher,
        today="2026-12-08",
        source_origin=SEARCH_PICK,
        study_reader=reader,
    )

    # sources is exactly one paper_abstract SourceDoc
    assert ann.sources == [
        SourceDoc(doc_id="d1", url=PICK_URL, kind="paper_abstract", published_at="2026-10-29")
    ]

    # provenance is exactly the reader edge
    prov = ann.model_dump(by_alias=True, exclude_none=True)["provenance"]
    assert prov == [{"from": "reader", "to": "d1", "basis": "search_pick"}]

    # provider tasks are extract_claims then compare
    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare"]

    # compare call user message passages are exactly [{"doc_id": "d1", "text": ABSTRACT}]
    compare_call = next(c for c in provider.calls if c.task == "compare")
    user_msg = json.loads(compare_call.user)
    assert user_msg["passages"] == [{"doc_id": "d1", "text": ABSTRACT}]

    # the claim has two findings with the right source quotes, both verified, no lost_at_hop
    assert len(ann.claims) == 1
    findings = ann.claims[0].findings
    assert len(findings) == 2
    quotes = [f.source_quote for f in findings]
    assert quotes == ["was associated with a lower incidence of", "in a small group of aged mice"]
    for f in findings:
        assert f.source_quote_verified is True
        assert f.lost_at_hop is None

    # fetcher saw no call
    assert fetcher.calls == []


@pytest.mark.parametrize("work_response,label", [
    ((200, {k: v for k, v in MOCK_WORK.items() if k != "abstract_inverted_index"}), "no_aii"),
    ((404, None), "not_found"),
])
def test_pick_without_abstract_gives_zero_sources(work_response, label):
    """No abstract → sources==[], provenance==[], claims==[], no provider or fetcher call."""
    fake_get, _get_calls = _fake_get(work_response)
    reader = openalex_study_reader(fake_get, None)
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": COMPARE})
    fetcher = FakeFetcher({})

    ann = run_check(
        "chk_no",
        POST,
        PICK_URL,
        provider,
        fetcher,
        today="2026-12-08",
        source_origin=SEARCH_PICK,
        study_reader=reader,
    )

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert provider.calls == []
    assert fetcher.calls == []


def test_pick_without_abstract_gives_zero_sources_no_reader():
    """A pick with no study_reader also gives sources==[], no provider or fetcher call."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": COMPARE})
    fetcher = FakeFetcher({})

    ann = run_check(
        "chk_nr",
        POST,
        PICK_URL,
        provider,
        fetcher,
        today="2026-12-08",
        source_origin=SEARCH_PICK,
        # study_reader not passed
    )

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert provider.calls == []
    assert fetcher.calls == []


def test_factory_wires_the_reader_with_the_env_key(monkeypatch):
    """create_app_from_env wires the OpenAlex reader; a pick calls the reader with the API key."""
    import app.main as main_module

    fake_get, get_calls = _fake_get((404, None))

    # Block the network
    def _raise(*args, **kwargs):
        raise OSError("MOCK: network blocked")

    monkeypatch.setattr(socket, "getaddrinfo", _raise)
    monkeypatch.setattr(socket, "create_connection", _raise)
    monkeypatch.setattr(socket.socket, "connect", _raise)

    # Replace app.main.http_json_get with our fake
    monkeypatch.setattr(main_module, "http_json_get", fake_get)

    env = {
        "LLM_PROVIDER": "groq",
        "LLM_API_KEY": "MOCK-key",
        "LLM_MODEL": "MOCK-model",
        "OPENALEX_API_KEY": "MOCK-openalex-key",
    }
    factory_app = create_app_from_env(env)
    client = TestClient(factory_app)

    r = client.post("/checks", json={
        "post_text": POST,
        "source_url": PICK_URL,
        "source_origin": "search_pick",
    })
    assert r.status_code == 202

    # Fake got exactly one call, for LOOKUP_URL
    assert len(get_calls) == 1
    called_url, called_headers, _timeout = get_calls[0]
    assert called_url == LOOKUP_URL
    assert called_headers.get("Authorization") == "Bearer MOCK-openalex-key"

    # GET /checks/{id} has sources == []  (reader returned 404)
    check_id = r.json()["check_id"]
    r2 = client.get(f"/checks/{check_id}")
    assert r2.status_code == 200
    assert r2.json()["sources"] == []
