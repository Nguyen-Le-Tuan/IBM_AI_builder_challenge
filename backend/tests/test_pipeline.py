"""Tests for the pipeline stage (backend/app/pipeline.py).

All post texts, HTML bodies, and model answers used here are MOCK (fictional)
unless otherwise noted.  Hosts use the .example TLD.  No network calls are
made; FakeProvider and FakeFetcher are used throughout.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------
_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_PIPELINE_PATH = _BACKEND_DIR / "app" / "pipeline.py"

from app.fetch import FakeFetcher, FetchError, FetchResponse, FetchedPage  # noqa: E402
from app.pipeline import SOURCE_DOC_ID, SOURCE_KIND, source_doc, run_check  # noqa: E402
from app.provider import FakeProvider, ProviderError  # noqa: E402
from app.schemas import Annotation, PostRef, ProvenanceEdge, SourceDoc, Span  # noqa: E402

# ---------------------------------------------------------------------------
# Shared MOCK constants
# ---------------------------------------------------------------------------
POST = "Coffee prevents Alzheimer's, new study shows."
URL = "https://news.example/coffee-study"

# The page body for the happy-path cases
_PAGE_BODY = (
    b"<html><head>"
    b'<meta property="article:published_time" content="2026-11-08">'
    b"<title>Coffee study</title></head>"
    b"<body><p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p></body></html>"
)

# FetchResponse that returns the happy-path page
_GOOD_RESPONSE = FetchResponse(
    url=URL,
    status=200,
    content_type="text/html; charset=utf-8",
    body=_PAGE_BODY,
)

# The extracted text from _PAGE_BODY (the HTML parser strips the title element text
# from body paragraphs, so only the <p> body text appears)
_PAGE_TEXT = "Daily coffee was associated with a lower incidence of dementia in aged mice."

# FakeFetcher that serves the happy-path page
def _good_fetcher() -> FakeFetcher:
    return FakeFetcher({URL: _GOOD_RESPONSE})

# MOCK provider answer for extract_claims (single claim)
CLAIMS1 = '{"claims": [{"quote": "Coffee prevents Alzheimer\'s"}]}'

# MOCK provider answer for compare (causality_strengthened)
_COMPARE_CHANGED = json.dumps({
    "findings": [{
        "type": "causality_strengthened",
        "post_quote": "prevents",
        "doc_id": "d1",
        "source_quote": "was associated with a lower incidence of",
        "explanation": "MOCK: association, not causation.",
    }]
})

# MOCK provider answer for compare (direction_contradicted)
_COMPARE_CONTRADICTS = json.dumps({
    "findings": [{
        "type": "direction_contradicted",
        "post_quote": "prevents",
        "doc_id": "d1",
        "source_quote": "was associated with a lower incidence of",
        "explanation": "MOCK: association, not causation.",
    }]
})

# MOCK compare answer whose source_quote is not in the page text
_COMPARE_BAD_QUOTE = json.dumps({
    "findings": [{
        "type": "causality_strengthened",
        "post_quote": "prevents",
        "doc_id": "d1",
        "source_quote": "prevents dementia in people",
        "explanation": "MOCK explanation.",
    }]
})


def _provider_changed() -> FakeProvider:
    """FakeProvider for the single-claim changed-finding scenario."""
    return FakeProvider({
        "extract_claims": CLAIMS1,
        "compare": _COMPARE_CHANGED,
    })


def _provider_contradicts() -> FakeProvider:
    return FakeProvider({
        "extract_claims": CLAIMS1,
        "compare": _COMPARE_CONTRADICTS,
    })


# ---------------------------------------------------------------------------
# Criterion: One changed finding — full annotation shape
# ---------------------------------------------------------------------------

def test_one_changed_finding_annotation():
    """run_check returns a fully shaped Annotation for the happy-path case."""
    provider = _provider_changed()
    fetcher = _good_fetcher()
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    # Top-level fields
    assert ann.check_id == "chk_t"
    assert ann.status == "complete"
    assert ann.post == PostRef(platform="web")

    # Sources
    assert len(ann.sources) == 1
    src = ann.sources[0]
    assert src == SourceDoc(doc_id="d1", url=URL, kind="web_page", published_at="2026-11-08")

    # One claim
    assert len(ann.claims) == 1
    claim = ann.claims[0]
    assert claim.claim_id == "c1"
    assert claim.post_quote == "Coffee prevents Alzheimer's"
    assert claim.span == Span(start=0, end=27)
    assert claim.verdict == "not_established"
    assert claim.relative_to == ["d1"]

    # One finding
    assert len(claim.findings) == 1
    f = claim.findings[0]
    assert f.color == "changed"
    assert f.post_span == Span(start=7, end=15)
    assert f.source_doc == "d1"
    assert f.source_quote_verified is True
    assert f.explanation == "MOCK: association, not causation."

    # Trace
    assert ann.trace.prompt_version == "compare-v3"


# ---------------------------------------------------------------------------
# Criterion: Provenance round-trip and Annotation.model_validate
# ---------------------------------------------------------------------------

def test_provenance_round_trip():
    """provenance serialises to [{"from":"post","to":"d1","basis":"post_link"}]
    and Annotation.model_validate(annotation.model_dump(by_alias=True)) succeeds."""
    ann = run_check("chk_t", POST, URL, _provider_changed(), _good_fetcher())

    dumped = ann.model_dump(by_alias=True, exclude_none=True)
    assert dumped["provenance"] == [{"from": "post", "to": "d1", "basis": "post_link"}]

    # Round-trip validation must not raise
    Annotation.model_validate(ann.model_dump(by_alias=True))


# ---------------------------------------------------------------------------
# Criterion: Provider and fetcher call counts
# ---------------------------------------------------------------------------

def test_provider_fetcher_call_counts():
    """Provider tasks are ['extract_claims', 'compare'] in order; fetcher called once with URL."""
    provider = _provider_changed()
    fetcher = _good_fetcher()
    run_check("chk_t", POST, URL, provider, fetcher)

    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare"]

    assert len(fetcher.calls) == 1
    assert fetcher.calls[0][0] == URL


# ---------------------------------------------------------------------------
# Criterion: Contradiction → color=contradicts, verdict=contradicted
# ---------------------------------------------------------------------------

def test_contradiction_color_and_verdict():
    """Night branch 2026-12-01: a direction_contradicted finding cannot be confirmed mechanically, so it is
    shown as 'changed' and the verdict is 'not_established'. Before, it gave 'contradicts' / 'contradicted'.
    A contradicted quantity, confirmed by its numbers, still does (see tests/test_validate.py)."""
    ann = run_check("chk_t", POST, URL, _provider_contradicts(), _good_fetcher())

    claim = ann.claims[0]
    assert claim.verdict == "not_established"
    assert len(claim.findings) == 1
    assert claim.findings[0].color == "changed"
    assert claim.findings[0].type == "direction_contradicted"


# ---------------------------------------------------------------------------
# Criterion: Source quote not in source → color=not_found, source_quote_verified=False, explanation=None
# ---------------------------------------------------------------------------

def test_bad_source_quote_not_found():
    """A source_quote not in the page text is downgraded to not_found by validate."""
    provider = FakeProvider({
        "extract_claims": CLAIMS1,
        "compare": _COMPARE_BAD_QUOTE,
    })
    ann = run_check("chk_t", POST, URL, provider, _good_fetcher())

    assert len(ann.claims) == 1
    assert len(ann.claims[0].findings) == 1
    f = ann.claims[0].findings[0]
    assert f.color == "not_found"
    assert f.source_quote_verified is False
    assert f.explanation is None


# ---------------------------------------------------------------------------
# Criterion: Two claims in post order
# ---------------------------------------------------------------------------

_CLAIMS2 = json.dumps({
    "claims": [
        {"quote": "new study shows"},
        {"quote": "Coffee prevents Alzheimer's"},
    ]
})

def test_two_claims_in_post_order():
    """Two claims are sorted by span; c1='Coffee prevents Alzheimer's'(0-27), c2='new study shows'(29-44)."""
    provider = FakeProvider({
        "extract_claims": _CLAIMS2,
        "compare": [_COMPARE_CHANGED, '{"findings": []}'],
    })
    fetcher = _good_fetcher()
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert len(ann.claims) == 2
    c1 = ann.claims[0]
    c2 = ann.claims[1]

    assert c1.claim_id == "c1"
    assert c1.post_quote == "Coffee prevents Alzheimer's"
    assert c1.span == Span(start=0, end=27)
    assert len(c1.findings) == 1
    assert c1.findings[0].color == "changed"

    assert c2.claim_id == "c2"
    assert c2.post_quote == "new study shows"
    assert c2.span == Span(start=29, end=44)
    assert len(c2.findings) == 0
    assert c2.verdict == "not_established"
    assert c2.relative_to == ["d1"]


def test_two_claims_provider_calls():
    """Provider tasks are ['extract_claims', 'compare', 'compare']; compare user messages correct."""
    provider = FakeProvider({
        "extract_claims": _CLAIMS2,
        "compare": [_COMPARE_CHANGED, '{"findings": []}'],
    })
    fetcher = _good_fetcher()
    run_check("chk_t", POST, URL, provider, fetcher)

    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare", "compare"]

    # calls[1] is the first compare call
    user1 = json.loads(provider.calls[1].user)
    assert user1["claim"] == "Coffee prevents Alzheimer's"

    # calls[2] is the second compare call
    user2 = json.loads(provider.calls[2].user)
    assert user2["claim"] == "new study shows"


# ---------------------------------------------------------------------------
# Criterion: No source link
# ---------------------------------------------------------------------------

def test_no_source_link():
    """source_url=None returns empty annotation with no provider or fetcher calls."""
    provider = FakeProvider({})
    fetcher = FakeFetcher({})
    ann = run_check("chk_n", POST, None, provider, fetcher)

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert ann.status == "complete"
    assert provider.calls == []
    assert fetcher.calls == []


# ---------------------------------------------------------------------------
# Criterion: Unavailable source
# ---------------------------------------------------------------------------

def test_unavailable_source_no_page():
    """FakeFetcher with no entry for URL: sources=[], provenance=[], claims=[], no provider call."""
    provider = FakeProvider({})
    fetcher = FakeFetcher({})  # no entry for URL
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert provider.calls == []
    assert len(fetcher.calls) == 1


def test_unavailable_source_404():
    """Status 404 response: sources=[], provenance=[], claims=[], fetcher called once."""
    provider = FakeProvider({})
    fetcher = FakeFetcher({URL: FetchResponse(
        url=URL, status=404, content_type="text/html; charset=utf-8",
        body=b"<html><body>Not Found</body></html>",
    )})
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert provider.calls == []
    assert len(fetcher.calls) == 1


def test_unavailable_source_no_text():
    """Page with only script content (no visible text): sources=[], provenance=[], claims=[]."""
    provider = FakeProvider({})
    fetcher = FakeFetcher({URL: FetchResponse(
        url=URL, status=200, content_type="text/html; charset=utf-8",
        body=b"<html><body><script>var x = 1;</script></body></html>",
    )})
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert ann.sources == []
    assert ann.provenance == []
    assert ann.claims == []
    assert provider.calls == []
    assert len(fetcher.calls) == 1


# ---------------------------------------------------------------------------
# Criterion: No date on the page
# ---------------------------------------------------------------------------

def test_no_date_on_page():
    """Page without meta or time element: sources[0].published_at == ''."""
    provider = _provider_changed()
    body = b"<html><body><p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p></body></html>"
    fetcher = FakeFetcher({URL: FetchResponse(
        url=URL, status=200, content_type="text/html; charset=utf-8",
        body=body,
    )})
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].published_at == ""


# ---------------------------------------------------------------------------
# Criterion: Redirect — sources[0].url is the final address
# ---------------------------------------------------------------------------

def test_redirect_url():
    """When FetchResponse.url is a redirect address, sources[0].url is that final address."""
    redirected_url = "https://news.example/coffee-study?from=redirect"
    provider = _provider_changed()
    fetcher = FakeFetcher({URL: FetchResponse(
        url=redirected_url,
        status=200,
        content_type="text/html; charset=utf-8",
        body=_PAGE_BODY,
    )})
    ann = run_check("chk_t", POST, URL, provider, fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].url == redirected_url


# ---------------------------------------------------------------------------
# Criterion: Provider errors pass through
# ---------------------------------------------------------------------------

def test_provider_error_extract_claims():
    """FakeProvider({}) raises ProviderError from extract_claims; run_check propagates it."""
    provider = FakeProvider({})  # no answer for 'extract_claims'
    fetcher = _good_fetcher()

    with pytest.raises(ProviderError):
        run_check("chk_t", POST, URL, provider, fetcher)


def test_provider_error_compare():
    """ProviderError from compare passes through unchanged (same object)."""
    err = ProviderError("MOCK compare failure")
    provider = FakeProvider({
        "extract_claims": CLAIMS1,
        "compare": err,
    })
    fetcher = _good_fetcher()

    raised = None
    try:
        run_check("chk_t", POST, URL, provider, fetcher)
    except ProviderError as e:
        raised = e

    assert raised is err


# ---------------------------------------------------------------------------
# Criterion: source_doc helper
# ---------------------------------------------------------------------------

def test_source_doc_unavailable_page():
    """source_doc returns None for an unavailable FetchedPage."""
    page = FetchedPage(requested_url=URL, available=False, text="MOCK text")
    assert source_doc(page) is None


def test_source_doc_whitespace_text():
    """source_doc returns None when page.text is only whitespace."""
    page = FetchedPage(requested_url=URL, available=True, text="   ")
    assert source_doc(page) is None


def test_source_doc_no_final_url_uses_requested_url():
    """When final_url is None, source_doc uses requested_url."""
    page = FetchedPage(requested_url=URL, available=True, final_url=None, text="x", published_at="")
    doc = source_doc(page)
    assert doc is not None
    assert doc.url == URL


# ---------------------------------------------------------------------------
# Criterion: pipeline.py does not contain forbidden strings
# ---------------------------------------------------------------------------

def test_pipeline_forbidden_strings():
    """pipeline.py must not contain print(, logging, open(, sqlite3, os.environ, httpx, socket."""
    text = _PIPELINE_PATH.read_text(encoding="utf-8")
    assert "print(" not in text
    assert "logging" not in text
    assert "open(" not in text
    assert "sqlite3" not in text
    assert "os.environ" not in text
    assert "httpx" not in text
    assert "socket" not in text
