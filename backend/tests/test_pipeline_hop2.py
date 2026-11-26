"""Tests for hop-2 source resolution in backend/app/pipeline.py.

MOCK: all post texts, HTML bodies, DOIs and model answers are fictional.
Hosts use the .example TLD or doi.org only with the MOCK DOI 10.5555/mock.coffee.
No network calls are made; FakeFetcher and FakeProvider are used throughout.
"""

from __future__ import annotations

import json

import pytest

from app.fetch import FakeFetcher, FetchError, FetchResponse, FetchedPage, Link
from app.pipeline import (
    HOP2_DOC_ID,
    HYPERLINK_BASIS,
    SOURCE_DOC_ID,
    hop2_source,
    run_check,
    source_doc,
)
from app.provider import FakeProvider, ProviderError
from app.schemas import Annotation, ProvenanceEdge, SourceDoc

# ---------------------------------------------------------------------------
# Shared MOCK constants (from test_pipeline.py)
# ---------------------------------------------------------------------------
POST = "Coffee prevents Alzheimer's, new study shows."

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

# ---------------------------------------------------------------------------
# MOCK hop-1 and hop-2 constants
# ---------------------------------------------------------------------------
HOP1_URL = "https://news.example/coffee-study"
DOI_URL = "https://doi.org/10.5555/mock.coffee"

HOP1_BODY = (
    b"<html><head><title>Coffee study</title></head>"
    b"<body>"
    b"<p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p>"
    b'<p>A study <a href="https://doi.org/10.5555/mock.coffee">published in Journal Example</a> reports it.</p>'
    b"</body></html>"
)

HOP2_BODY = (
    b"<html><head>"
    b'<meta property="article:published_time" content="2026-10-29">'
    b"<title>MOCK abstract</title></head>"
    b"<body><p>MOCK abstract sentence about amyloid in aged mice.</p></body></html>"
)

# FetchResponse for the hop-1 page
_HOP1_RESPONSE = FetchResponse(
    url=HOP1_URL,
    status=200,
    content_type="text/html; charset=utf-8",
    body=HOP1_BODY,
)

# FetchResponse for the hop-2 page (via DOI redirect to journal)
_HOP2_RESPONSE = FetchResponse(
    url="https://journal.example/abs/123",
    status=200,
    content_type="text/html; charset=utf-8",
    body=HOP2_BODY,
)


def _base_fetcher() -> FakeFetcher:
    """FakeFetcher with both hop-1 and hop-2 entries."""
    return FakeFetcher({HOP1_URL: _HOP1_RESPONSE, DOI_URL: _HOP2_RESPONSE})


def _base_provider() -> FakeProvider:
    """FakeProvider for the single-claim changed-finding scenario."""
    return FakeProvider({"extract_claims": CLAIMS1, "compare": _COMPARE_CHANGED})


# ---------------------------------------------------------------------------
# Criterion: d2 and the edge
# ---------------------------------------------------------------------------

def test_d2_and_edge():
    """run_check returns sources=[d1, d2] and provenance=[post→d1, d1→d2] with correct values."""
    provider = _base_provider()
    fetcher = _base_fetcher()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    assert ann.sources == [
        SourceDoc(doc_id="d1", url=HOP1_URL, kind="web_page", published_at=""),
        SourceDoc(doc_id="d2", url="https://journal.example/abs/123", kind="web_page", published_at="2026-10-29"),
    ]
    assert ann.provenance == [
        ProvenanceEdge(from_="post", to="d1", basis="post_link"),
        ProvenanceEdge(from_="d1", to="d2", basis="hyperlink", anchor_text="published in Journal Example"),
    ]


# ---------------------------------------------------------------------------
# Criterion: JSON of the edge
# ---------------------------------------------------------------------------

def test_edge_json():
    """The second provenance edge serialises correctly with the 'from' alias."""
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), _base_fetcher())
    edge_dict = ann.model_dump(by_alias=True)["provenance"][1]
    assert edge_dict == {
        "from": "d1",
        "to": "d2",
        "basis": "hyperlink",
        "anchor_text": "published in Journal Example",
    }


# ---------------------------------------------------------------------------
# Criterion: Two fetches, in order
# ---------------------------------------------------------------------------

def test_two_fetches_in_order():
    """fetcher.calls addresses are exactly [HOP1_URL, DOI_URL]."""
    fetcher = _base_fetcher()
    run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)
    addresses = [c[0] for c in fetcher.calls]
    assert addresses == [HOP1_URL, DOI_URL]


# ---------------------------------------------------------------------------
# Criterion: Compared with d1 only
# ---------------------------------------------------------------------------

def test_compared_with_d1_only_has_finding():
    """The claim's relative_to is ['d1'] and finding's source_doc is 'd1'."""
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), _base_fetcher())
    provider = _base_provider()
    fetcher = _base_fetcher()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    # exactly two provider calls
    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare"]

    assert len(ann.claims) == 1
    claim = ann.claims[0]
    assert claim.relative_to == ["d1"]
    assert len(claim.findings) == 1
    assert claim.findings[0].source_doc == "d1"


def test_no_finding_relative_to_both_sources():
    """With no finding, relative_to lists both compared sources."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": '{"findings": []}'})
    fetcher = _base_fetcher()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    assert len(ann.claims) == 1
    claim = ann.claims[0]
    assert claim.relative_to == ["d1", "d2"]


# ---------------------------------------------------------------------------
# Criterion: No text from hop 2
# ---------------------------------------------------------------------------

def test_no_hop2_text_in_annotation():
    """The hop-2 page text does not appear in the serialised annotation."""
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), _base_fetcher())
    assert "MOCK abstract sentence" not in ann.model_dump_json()


# ---------------------------------------------------------------------------
# Criterion: No DOI link, no second fetch
# ---------------------------------------------------------------------------

def test_no_doi_link_no_second_fetch():
    """Hop-1 body with no link: exactly one fetch, sources=[d1], provenance=[post→d1]."""
    body_no_link = (
        b"<html><head><title>Coffee study</title></head>"
        b"<body>"
        b"<p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p>"
        b"<p>A study published in Journal Example reports it.</p>"
        b"</body></html>"
    )
    fetcher = FakeFetcher({HOP1_URL: FetchResponse(
        url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
        body=body_no_link,
    )})
    provider = _base_provider()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    assert len(fetcher.calls) == 1
    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1
    assert ann.provenance[0].basis == "post_link"


# ---------------------------------------------------------------------------
# Criterion: Hop 2 unavailable — FetchError (no entry)
# ---------------------------------------------------------------------------

def test_hop2_unavailable_no_entry():
    """No entry for DOI_URL: two fetches total, only d1 and post edge."""
    fetcher = FakeFetcher({HOP1_URL: _HOP1_RESPONSE})  # DOI_URL missing
    provider = _base_provider()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    addresses = [c[0] for c in fetcher.calls]
    assert addresses == [HOP1_URL, DOI_URL]
    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


def test_hop2_unavailable_404():
    """DOI_URL answers 404: two fetches, only d1 and post edge."""
    fetcher = FakeFetcher({
        HOP1_URL: _HOP1_RESPONSE,
        DOI_URL: FetchResponse(
            url=DOI_URL, status=404, content_type="text/html; charset=utf-8",
            body=b"<html><body>Not Found</body></html>",
        ),
    })
    provider = _base_provider()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    assert len(fetcher.calls) == 2
    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


def test_hop2_unavailable_no_other_candidate_tried():
    """With a second DOI link on hop-1 but no entry for DOI_URL, still only [HOP1_URL, DOI_URL]."""
    second_doi_url = "https://journal.example/doi/10.5555/mock.tea"
    body_two_links = (
        b"<html><head><title>Coffee study</title></head>"
        b"<body>"
        b"<p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p>"
        b'<p>A study <a href="https://doi.org/10.5555/mock.coffee">published in Journal Example</a> reports it.</p>'
        b'<p>See also <a href="' + second_doi_url.encode() + b'">a second study</a>.</p>'
        b"</body></html>"
    )
    fetcher = FakeFetcher({
        HOP1_URL: FetchResponse(
            url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
            body=body_two_links,
        ),
        second_doi_url: FetchResponse(
            url=second_doi_url, status=200, content_type="text/html; charset=utf-8",
            body=HOP2_BODY,
        ),
        # DOI_URL intentionally absent
    })
    provider = _base_provider()
    ann = run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    addresses = [c[0] for c in fetcher.calls]
    assert addresses == [HOP1_URL, DOI_URL]
    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"


# ---------------------------------------------------------------------------
# Criterion: Empty hop-2 page
# ---------------------------------------------------------------------------

def test_hop2_empty_page_no_d2():
    """DOI_URL answers 200 with empty body: no d2, no second edge."""
    fetcher = FakeFetcher({
        HOP1_URL: _HOP1_RESPONSE,
        DOI_URL: FetchResponse(
            url="https://journal.example/abs/123", status=200,
            content_type="text/html; charset=utf-8",
            body=b"<html><body></body></html>",
        ),
    })
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


# ---------------------------------------------------------------------------
# Criterion: Back to hop 1
# ---------------------------------------------------------------------------

def test_hop2_back_to_hop1_same_url():
    """DOI_URL answers with url=HOP1_URL: no d2, no second edge."""
    fetcher = FakeFetcher({
        HOP1_URL: _HOP1_RESPONSE,
        DOI_URL: FetchResponse(
            url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
            body=HOP2_BODY,
        ),
    })
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


def test_hop2_back_to_hop1_via_final_url():
    """Hop-1 redirects; DOI_URL answers with the hop-1 final URL: no d2, no second edge."""
    hop1_final = "https://news.example/coffee-study?ref=post"
    fetcher = FakeFetcher({
        HOP1_URL: FetchResponse(
            url=hop1_final, status=200, content_type="text/html; charset=utf-8",
            body=HOP1_BODY,
        ),
        DOI_URL: FetchResponse(
            url=hop1_final, status=200, content_type="text/html; charset=utf-8",
            body=HOP2_BODY,
        ),
    })
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


# ---------------------------------------------------------------------------
# Criterion: Same bytes
# ---------------------------------------------------------------------------

def test_hop2_same_bytes_no_d2():
    """DOI_URL answers with the same body bytes as HOP1_URL: no d2, no second edge."""
    fetcher = FakeFetcher({
        HOP1_URL: _HOP1_RESPONSE,
        DOI_URL: FetchResponse(
            url="https://journal.example/mirror", status=200,
            content_type="text/html; charset=utf-8",
            body=HOP1_BODY,
        ),
    })
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)

    assert len(ann.sources) == 1
    assert ann.sources[0].doc_id == "d1"
    assert len(ann.provenance) == 1


# ---------------------------------------------------------------------------
# Criterion: Empty anchor text
# ---------------------------------------------------------------------------

def test_hop2_empty_anchor_text_gives_none():
    """Link with empty anchor text: edge.anchor_text is None."""
    body_empty_anchor = (
        b"<html><head><title>Coffee study</title></head>"
        b"<body>"
        b"<p>Daily coffee was associated with a lower incidence of dementia in aged mice.</p>"
        b'<p><a href="https://doi.org/10.5555/mock.coffee"></a></p>'
        b"</body></html>"
    )
    fetcher = FakeFetcher({
        HOP1_URL: FetchResponse(
            url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
            body=body_empty_anchor,
        ),
        DOI_URL: _HOP2_RESPONSE,
    })
    ann = run_check("chk_h2", POST, HOP1_URL, _base_provider(), fetcher)

    assert len(ann.provenance) == 2
    assert ann.provenance[1].anchor_text is None


# ---------------------------------------------------------------------------
# Criterion: Order against the provider
# ---------------------------------------------------------------------------

def test_hop2_fetch_before_extract_claims():
    """Hop-2 fetch happens before extract_claims; ProviderError still propagates."""
    fetcher = FakeFetcher({HOP1_URL: _HOP1_RESPONSE, DOI_URL: _HOP2_RESPONSE})
    provider = FakeProvider({})  # no answer → ProviderError

    with pytest.raises(ProviderError):
        run_check("chk_h2", POST, HOP1_URL, provider, fetcher)

    addresses = [c[0] for c in fetcher.calls]
    assert addresses == [HOP1_URL, DOI_URL]


# ---------------------------------------------------------------------------
# Criterion: No source, no hop 2
# ---------------------------------------------------------------------------

def test_no_source_url_no_fetch():
    """source_url=None: no fetch at all."""
    fetcher = FakeFetcher({})
    ann = run_check("chk_h2", POST, None, FakeProvider({}), fetcher)
    assert fetcher.calls == []
    assert ann.sources == []


def test_hop1_404_one_fetch_no_d2():
    """HOP1_URL answers 404: exactly one fetch, sources=[]."""
    fetcher = FakeFetcher({HOP1_URL: FetchResponse(
        url=HOP1_URL, status=404, content_type="text/html; charset=utf-8",
        body=b"<html><body>Not Found</body></html>",
    )})
    ann = run_check("chk_h2", POST, HOP1_URL, FakeProvider({}), fetcher)
    assert len(fetcher.calls) == 1
    assert ann.sources == []


def test_hop1_doi_link_but_no_text_no_d2():
    """HOP1_URL answers 200 with a DOI link but no text: one fetch, sources=[]."""
    fetcher = FakeFetcher({HOP1_URL: FetchResponse(
        url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
        body=b'<html><body><a href="https://doi.org/10.5555/mock.coffee"></a></body></html>',
    )})
    ann = run_check("chk_h2", POST, HOP1_URL, FakeProvider({}), fetcher)
    assert len(fetcher.calls) == 1
    assert ann.sources == []


# ---------------------------------------------------------------------------
# Criterion: hop2_source on its own
# ---------------------------------------------------------------------------

def test_hop2_source_unavailable_page_no_fetch():
    """hop2_source on unavailable FetchedPage returns None without calling the fetcher."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=False,
        links=[Link(url=DOI_URL, anchor_text="x")],
    )
    fetcher = FakeFetcher({})
    result = hop2_source(page, fetcher)
    assert result is None
    assert fetcher.calls == []


# ---------------------------------------------------------------------------
# Criterion: source_doc keyword
# ---------------------------------------------------------------------------

def test_source_doc_keyword_d2():
    """source_doc(page, doc_id='d2').doc_id == 'd2' and source_doc(page).doc_id == 'd1'."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=True,
        text="some content",
        published_at="",
    )
    doc_d2 = source_doc(page, doc_id="d2")
    assert doc_d2 is not None
    assert doc_d2.doc_id == "d2"

    doc_d1 = source_doc(page)
    assert doc_d1 is not None
    assert doc_d1.doc_id == "d1"
