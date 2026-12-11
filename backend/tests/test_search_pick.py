"""Tests for Issue #174: source_origin search_pick support.

All data in this file is MOCK.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.fetch import FakeFetcher, FetchResponse
from app.main import SEARCH_PICK_URL_ERROR, create_app, pipeline_checker
from app.pipeline import LOST_AT_POST, READER_NODE, SEARCH_PICK, STAGE_FOLLOWING, run_check
from app.provider import FakeProvider
from app.study_text import StudyText
from app.results import ResultStore
from app.schemas import Annotation, CheckRequest, DOI_LINK_PREFIX
from app.store import JobStore

# ---------------------------------------------------------------------------
# MOCK data
# ---------------------------------------------------------------------------
# All data in this file is MOCK.
POST = "Coffee prevents Alzheimer's, new study shows."
PICK_URL = "https://doi.org/10.5555/mock.0001"
NEWS_URL = "https://news.example/coffee-study"
REF_URL = "https://doi.org/10.5555/mock.0002"
PICK_TEXT = "Daily coffee was associated with a lower incidence of dementia in a small group of aged mice."
PAGE_BODY = (
    b"<html><head><title>MOCK study page</title></head><body>"
    b"<p>Daily coffee was associated with a lower incidence of dementia in a small group of aged mice.</p>"
    b'<p>It builds on <a href="https://doi.org/10.5555/mock.0002">an earlier MOCK study</a>.</p>'
    b"</body></html>"
)
REF_BODY = b"<html><body><p>MOCK earlier study about amyloid in aged mice.</p></body></html>"
CLAIMS1 = '{"claims": [{"quote": "Coffee prevents Alzheimer\'s"}]}'
COMPARE = json.dumps({"findings": [
    {"type": "causality_strengthened", "post_quote": "prevents", "doc_id": "d1",
     "source_quote": "was associated with a lower incidence of",
     "explanation": "MOCK: association, not causation."},
    {"type": "population_omitted", "post_quote": "Alzheimer's", "doc_id": "d1",
     "source_quote": "in a small group of aged mice",
     "explanation": "MOCK: the study was in mice.", "context_note": "Study population: mice."},
]})
PICK_BODY = {"post_text": POST, "source_url": PICK_URL, "source_origin": "search_pick"}
_CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
EXAMPLE = Annotation.model_validate(
    json.loads((_CONTRACTS / "annotation_search_pick.example.json").read_text(encoding="utf-8"))
)


def _page(url: str, body: bytes) -> FetchResponse:
    return FetchResponse(url=url, status=200, content_type="text/html; charset=utf-8", body=body)


def _fetcher() -> FakeFetcher:
    return FakeFetcher({
        PICK_URL: _page(PICK_URL, PAGE_BODY),
        NEWS_URL: _page(NEWS_URL, PAGE_BODY),
        REF_URL: _page(REF_URL, REF_BODY),
    })


def _provider() -> FakeProvider:
    return FakeProvider({"extract_claims": CLAIMS1, "compare": COMPARE})


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

def test_check_request_accepts_search_pick():
    """CheckRequest accepts source_origin='search_pick' and defaults to None."""
    req = CheckRequest(post_text="MOCK", source_url=PICK_URL, source_origin="search_pick")
    assert req.source_origin == "search_pick"

    req_none = CheckRequest(post_text="MOCK")
    assert req_none.source_origin is None

    # Contract body validates
    contract = json.loads((_CONTRACTS / "check_request_search_pick.example.json").read_text(encoding="utf-8"))
    parsed = CheckRequest.model_validate(contract)
    assert parsed.source_origin == "search_pick"

    # Default app accepts the contract body
    client = TestClient(create_app())
    r = client.post("/checks", json=contract)
    assert r.status_code == 202
    assert r.headers.get("x-mock-data") == "true"


def test_search_pick_constants():
    """READER_NODE and SEARCH_PICK are the expected strings."""
    assert READER_NODE == "reader"
    assert SEARCH_PICK == "search_pick"
    assert DOI_LINK_PREFIX == "https://doi.org/"


def test_search_pick_example_annotation_validates():
    """contracts/annotation_search_pick.example.json validates as an Annotation."""
    raw = json.loads((_CONTRACTS / "annotation_search_pick.example.json").read_text(encoding="utf-8"))
    ann = Annotation.model_validate(raw)
    assert ann.check_id == "chk_02"
    assert ann.provenance[0].from_ == "reader"
    assert ann.provenance[0].basis == "search_pick"


def test_unknown_source_origin_gives_422():
    """source_origin with an unknown value gives 422 and does not call the checker."""
    calls: list = []

    def checker(check_id, post_text, source_url):
        calls.append((check_id, post_text, source_url))
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker))
    r = client.post("/checks", json={"post_text": POST, "source_url": PICK_URL, "source_origin": "MOCK-other"})
    assert r.status_code == 422
    assert calls == []


_MISSING = object()  # sentinel: do not include source_url key in the body


@pytest.mark.parametrize("source_url", [
    "https://news.example/coffee-study",
    "http://doi.org/10.5555/mock.0001",
    None,
    _MISSING,
])
def test_pick_needs_a_doi_link(source_url):
    """search_pick with a non-doi.org source_url answers 422 with the fixed message."""
    calls: list = []

    def checker(check_id, post_text, source_url, source_origin=None):
        calls.append(source_origin)
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker))

    body: dict = {"post_text": POST, "source_origin": "search_pick"}
    if source_url is _MISSING:
        pass  # leave source_url key out entirely
    else:
        body["source_url"] = source_url  # sends null when source_url is None

    r = client.post("/checks", json=body)
    assert r.status_code == 422
    assert r.json() == {"detail": SEARCH_PICK_URL_ERROR}
    assert POST not in r.text
    assert calls == []

    # Default app gives the same 422
    default_client = TestClient(create_app())
    r2 = default_client.post("/checks", json=body)
    assert r2.status_code == 422
    assert r2.json() == {"detail": SEARCH_PICK_URL_ERROR}



@pytest.mark.parametrize("body", [
    {"post_text": POST, "source_url": NEWS_URL},
    {"post_text": POST, "source_url": NEWS_URL, "source_origin": None},
])
def test_without_source_origin_checker_gets_three_arguments(body):
    """Without source_origin (or with null), a three-argument checker is called once."""
    received: list = []

    def checker(check_id, post_text, source_url):
        received.append((check_id, post_text, source_url))
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker))
    r = client.post("/checks", json=body)
    assert r.status_code == 202
    assert len(received) == 1
    _check_id, got_post, got_url = received[0]
    assert got_post == POST
    assert got_url == NEWS_URL


def test_checker_gets_source_origin_as_keyword():
    """With source_origin=search_pick the checker receives source_origin='search_pick'."""
    received: list = []

    def checker(check_id, post_text, source_url, source_origin=None):
        received.append(source_origin)
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker))
    r = client.post("/checks", json=PICK_BODY)
    assert r.status_code == 202
    assert received == ["search_pick"]


def test_background_checker_gets_source_origin():
    """In background mode, the checker receives source_origin='search_pick'."""
    received: list = []
    done = threading.Event()

    def checker(check_id, post_text, source_url, on_stage=None, source_origin=None):
        received.append(source_origin)
        done.set()
        return EXAMPLE.model_copy(update={"check_id": check_id})

    client = TestClient(create_app(checker=checker, background=True))
    r = client.post("/checks", json=PICK_BODY)
    assert r.status_code == 202
    assert done.wait(5)
    assert received == ["search_pick"]


def test_pick_reader_edge_no_fetch_no_lost_at_hop():
    """run_check with source_origin=SEARCH_PICK: no fetch, no STAGE_FOLLOWING, reader edge, no lost_at_hop."""
    fetcher = _fetcher()
    stages: list[str] = []

    ann = run_check(
        "chk_p",
        POST,
        PICK_URL,
        _provider(),
        fetcher,
        on_stage=stages.append,
        today="2026-12-08",
        source_origin=SEARCH_PICK,
        study_reader=lambda doi: StudyText(text=PICK_TEXT, published_at=""),
    )

    # Fetcher saw no call
    assert fetcher.calls == []

    # STAGE_FOLLOWING not in stages
    assert STAGE_FOLLOWING not in stages

    # sources holds only d1
    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"

    # provenance is exactly one reader edge
    prov = ann.model_dump(by_alias=True, exclude_none=True)["provenance"]
    assert prov == [{"from": "reader", "to": "d1", "basis": "search_pick"}]

    # omission finding is there, no finding has lost_at_hop
    all_findings = [f for claim in ann.claims for f in claim.findings]
    omissions = [f for f in all_findings if f.anchor_reason == "omission"]
    assert len(omissions) >= 1
    for f in all_findings:
        assert f.lost_at_hop is None


def test_pick_through_the_endpoint():
    """The pick body through the real pipeline endpoint gives 202 complete with one source and no lost_at_hop."""
    fetcher = _fetcher()
    app = create_app(JobStore(), ResultStore(), checker=pipeline_checker(_provider(), fetcher, study_reader=lambda doi: StudyText(text=PICK_TEXT, published_at="")))
    client = TestClient(app)

    r = client.post("/checks", json=PICK_BODY)
    assert r.status_code == 202
    check_id = r.json()["check_id"]
    assert r.json()["status"] == "complete"

    r2 = client.get(f"/checks/{check_id}")
    assert r2.status_code == 200
    body = r2.json()

    # Provenance is the reader edge only
    assert body["provenance"] == [{"from": "reader", "to": "d1", "basis": "search_pick"}]

    # One source
    assert len(body["sources"]) == 1

    # No lost_at_hop key in any finding
    for claim in body["claims"]:
        for finding in claim["findings"]:
            assert "lost_at_hop" not in finding

    # Fetcher saw no call
    assert fetcher.calls == []


def test_without_source_origin_annotation_unchanged():
    """run_check without source_origin gives the same result as with source_origin=None."""
    fetcher_a = _fetcher()
    fetcher_b = _fetcher()

    ann_no_arg = run_check(
        "chk_a", POST, NEWS_URL, _provider(), fetcher_a, today="2026-12-08"
    )
    ann_none = run_check(
        "chk_b", POST, NEWS_URL, _provider(), fetcher_b, today="2026-12-08", source_origin=None
    )

    dump_a = ann_no_arg.model_dump(by_alias=True, exclude_none=True)
    dump_b = ann_none.model_dump(by_alias=True, exclude_none=True)
    # Remove check_id from comparison (different IDs)
    dump_a.pop("check_id")
    dump_b.pop("check_id")
    assert dump_a == dump_b

    # First edge is post → d1 with post_link
    prov = ann_no_arg.model_dump(by_alias=True, exclude_none=True)["provenance"]
    assert prov[0] == {"from": "post", "to": "d1", "basis": "post_link"}

    # Omission finding has lost_at_hop == LOST_AT_POST
    all_findings = [f for claim in ann_no_arg.claims for f in claim.findings]
    omissions = [f for f in all_findings if f.anchor_reason == "omission"]
    assert len(omissions) >= 1
    for f in omissions:
        assert f.lost_at_hop == LOST_AT_POST
