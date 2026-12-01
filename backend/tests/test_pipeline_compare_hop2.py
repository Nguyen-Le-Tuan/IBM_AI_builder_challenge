"""Tests for hop-2 comparison and lost_at_hop in backend/app/pipeline.py.

MOCK: all post texts, HTML bodies, DOIs and model answers are fictional.
Hosts use the .example TLD or doi.org only with the MOCK DOI 10.5555/mock.coffee.
No network calls are made; FakeFetcher and FakeProvider are used throughout.
"""

from __future__ import annotations

import json

import pytest

from app.fetch import FakeFetcher, FetchResponse, FetchedPage, Link
from app.pipeline import (
    matches_covering_the_claim,
    HOP2_DOC_ID,
    HYPERLINK_BASIS,
    LOST_AT_ARTICLE,
    LOST_AT_POST,
    SOURCE_DOC_ID,
    hop2_source,
    lost_at_hop,
    run_check,
)
from app.provider import FakeProvider
from app.schemas import Finding, ProvenanceEdge, SourceDoc, Span

# ---------------------------------------------------------------------------
# Shared MOCK constants (copied from test_pipeline_hop2.py — not imported)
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
# MOCK hop-1 and hop-2 constants (copied from test_pipeline_hop2.py)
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


# ---------------------------------------------------------------------------
# MOCK compare answers used in this file
# ---------------------------------------------------------------------------

# OMIT_D2: population_omitted finding citing d2 with quote present in d2 text
OMIT_D2 = json.dumps({
    "findings": [{
        "type": "population_omitted",
        "post_quote": "prevents",
        "doc_id": "d2",
        "source_quote": "in aged mice",
        "explanation": "MOCK: the study was in mice.",
        "context_note": "Study population: mice.",
    }]
})

# OMIT_D1: same as OMIT_D2 but citing d1
OMIT_D1 = json.dumps({
    "findings": [{
        "type": "population_omitted",
        "post_quote": "prevents",
        "doc_id": "d1",
        "source_quote": "in aged mice",
        "explanation": "MOCK: the study was in mice.",
        "context_note": "Study population: mice.",
    }]
})


# ---------------------------------------------------------------------------
# Criterion: Both sources in one call
# ---------------------------------------------------------------------------

def test_both_sources_in_one_call_provider_calls():
    """With base fetcher and OMIT_D2, provider calls are extract_claims then compare."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    fetcher = _base_fetcher()
    run_check("chk_c2", POST, HOP1_URL, provider, fetcher)

    tasks = [c.task for c in provider.calls]
    assert tasks == ["extract_claims", "compare"]


def test_both_sources_in_one_call_passage_doc_ids():
    """In the compare call's user message, passage doc_ids in order are ['d1', 'd2']."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    fetcher = _base_fetcher()
    run_check("chk_c2", POST, HOP1_URL, provider, fetcher)

    compare_call = next(c for c in provider.calls if c.task == "compare")
    user_msg = json.loads(compare_call.user)
    doc_ids = [p["doc_id"] for p in user_msg["passages"]]
    assert doc_ids == ["d1", "d2"]


def test_both_sources_in_one_call_d2_passage_text():
    """The d2 passage text in the compare call is 'MOCK abstract sentence about amyloid in aged mice.'"""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    fetcher = _base_fetcher()
    run_check("chk_c2", POST, HOP1_URL, provider, fetcher)

    compare_call = next(c for c in provider.calls if c.task == "compare")
    user_msg = json.loads(compare_call.user)
    d2_passages = [p for p in user_msg["passages"] if p["doc_id"] == "d2"]
    assert len(d2_passages) == 1
    assert d2_passages[0]["text"] == "MOCK abstract sentence about amyloid in aged mice."


# ---------------------------------------------------------------------------
# Criterion: Lost at the post
# ---------------------------------------------------------------------------

def test_lost_at_post_finding():
    """OMIT_D2: finding has source_doc 'd2', source_quote 'in aged mice', verified, lost_at_hop 'd1→post'."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    assert len(ann.claims) == 1
    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.source_doc == "d2"
    assert finding.source_quote == "in aged mice"
    assert finding.source_quote_verified is True
    assert finding.lost_at_hop == LOST_AT_POST  # "d1→post"


def test_lost_at_post_relative_to():
    """OMIT_D2: claim's relative_to is ['d2']."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    claim = ann.claims[0]
    assert claim.relative_to == ["d2"]


# ---------------------------------------------------------------------------
# Criterion: Lost at the article
# ---------------------------------------------------------------------------

def test_lost_at_article():
    """Hop-1 body without 'in aged mice' + OMIT_D2: lost_at_hop is 'd2→d1'."""
    hop1_body_no_mice = (
        b"<html><head><title>Coffee study</title></head>"
        b"<body>"
        b"<p>Daily coffee was associated with a lower incidence of dementia.</p>"
        b'<p>A study <a href="https://doi.org/10.5555/mock.coffee">published in Journal Example</a> reports it.</p>'
        b"</body></html>"
    )
    fetcher = FakeFetcher({
        HOP1_URL: FetchResponse(
            url=HOP1_URL, status=200, content_type="text/html; charset=utf-8",
            body=hop1_body_no_mice,
        ),
        DOI_URL: _HOP2_RESPONSE,
    })
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, fetcher)

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.lost_at_hop == LOST_AT_ARTICLE  # "d2→d1"


# ---------------------------------------------------------------------------
# Criterion: An omission that cites d1
# ---------------------------------------------------------------------------

def test_omit_d1_lost_at_post():
    """OMIT_D1 with base fetcher: d1 omission has lost_at_hop 'd1→post'."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D1})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.source_doc == "d1"
    assert finding.lost_at_hop == LOST_AT_POST  # "d1→post"


def test_omit_d1_no_hop2_lost_at_post():
    """OMIT_D1 with hop-1 body having no DOI link: passages are d1 only, lost_at_hop 'd1→post'."""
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
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D1})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, fetcher)

    # Only one fetch (no DOI link)
    assert len(fetcher.calls) == 1

    # Passages in compare call: d1 only
    compare_call = next(c for c in provider.calls if c.task == "compare")
    user_msg = json.loads(compare_call.user)
    doc_ids = [p["doc_id"] for p in user_msg["passages"]]
    assert doc_ids == ["d1"]

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.source_doc == "d1"
    assert finding.lost_at_hop == LOST_AT_POST  # "d1→post"


# ---------------------------------------------------------------------------
# Criterion: Other findings get no hop
# ---------------------------------------------------------------------------

def test_non_omission_finding_no_lost_at_hop():
    """causality_strengthened finding has lost_at_hop None."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": _COMPARE_CHANGED})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.lost_at_hop is None


# ---------------------------------------------------------------------------
# Criterion: Each quote is checked against its own source
# ---------------------------------------------------------------------------

def test_d2_finding_with_d1_quote_not_found():
    """Night branch 2026-12-01: a d2 finding whose quote is only in d1 is attributed to d1 and verified.

    Before, it was downgraded to not_found. The words are verbatim in d1, so the card can show them."""
    compare_answer = json.dumps({
        "findings": [{
            "type": "causality_strengthened",
            "post_quote": "prevents",
            "doc_id": "d2",
            "source_quote": "was associated with a lower incidence of",
            "explanation": "MOCK explanation.",
        }]
    })
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": compare_answer})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.source_doc == "d1"
    assert finding.color == "changed"
    assert finding.source_quote_verified is True
    assert finding.lost_at_hop is None


def test_omit_d2_quote_only_in_d1_dropped():
    """Night branch 2026-12-01: an omission finding whose quote is only in d1 is attributed to d1 and kept.

    Before, it was dropped as unverified. A d1 omission is lost at the post step."""
    compare_answer = json.dumps({
        "findings": [{
            "type": "population_omitted",
            "post_quote": "prevents",
            "doc_id": "d2",
            "source_quote": "lower incidence of dementia",
            "explanation": "MOCK: the study was in mice.",
            "context_note": "Study population: mice.",
        }]
    })
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": compare_answer})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    claim = ann.claims[0]
    assert len(claim.findings) == 1
    finding = claim.findings[0]
    assert finding.source_doc == "d1"
    assert finding.source_quote_verified is True
    assert finding.lost_at_hop == "d1\u2192post"


# ---------------------------------------------------------------------------
# Criterion: Sources and edges
# ---------------------------------------------------------------------------

def test_sources_and_edges():
    """OMIT_D2: sources are d1 then d2; provenance is post edge then d1→d2 edge."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    assert ann.sources == [
        SourceDoc(doc_id="d1", url=HOP1_URL, kind="web_page", published_at=""),
        SourceDoc(doc_id="d2", url="https://journal.example/abs/123", kind="web_page", published_at="2026-10-29"),
    ]
    assert ann.provenance == [
        ProvenanceEdge(from_="post", to="d1", basis="post_link"),
        ProvenanceEdge(from_="d1", to="d2", basis="hyperlink", anchor_text="published in Journal Example"),
    ]


def test_sources_and_edges_prompt_version():
    """OMIT_D2: trace.prompt_version is 'compare-v4'."""
    provider = FakeProvider({"extract_claims": CLAIMS1, "compare": OMIT_D2})
    ann = run_check("chk_c2", POST, HOP1_URL, provider, _base_fetcher())

    assert ann.trace.prompt_version == "compare-v4"


# ---------------------------------------------------------------------------
# Criterion: hop2_source gives the hop-2 text
# ---------------------------------------------------------------------------

def test_hop2_source_returns_text():
    """hop2_source returns a 3-tuple whose third item is the hop-2 page text."""
    fetcher = _base_fetcher()
    page = fetcher.calls  # calls not made yet — fetch the page first

    # Build a FetchedPage from the hop-1 response using the pipeline's fetch_page
    from app.fetch import fetch_page
    page = fetch_page(HOP1_URL, fetcher)

    result = hop2_source(page, fetcher)
    assert result is not None
    assert len(result) == 3
    assert result[2] == "MOCK abstract sentence about amyloid in aged mice."


# ---------------------------------------------------------------------------
# Criterion: lost_at_hop on its own
# ---------------------------------------------------------------------------

def _make_finding(source_doc: str, source_quote: str, anchor_reason: str | None) -> Finding:
    """Helper: build a minimal Finding for unit-testing lost_at_hop."""
    return Finding(
        type="population_omitted" if anchor_reason == "omission" else "causality_strengthened",
        color="changed",
        post_span=Span(start=0, end=1),
        source_doc=source_doc,
        source_quote=source_quote,
        source_quote_verified=True,
        anchor_reason=anchor_reason,
    )


HOP1_TEXT = (
    "Daily coffee was associated with a lower incidence of dementia in aged mice.\n\n"
    "A study published in Journal Example reports it."
)


def test_lost_at_hop_d1_omission():
    """d1 omission → 'd1→post'."""
    f = _make_finding("d1", "in aged mice", "omission")
    assert lost_at_hop(f, HOP1_TEXT) == LOST_AT_POST


def test_lost_at_hop_d2_omission_quote_in_hop1():
    """d2 omission whose quote is in hop-1 text → 'd1→post'."""
    f = _make_finding("d2", "in aged mice", "omission")
    assert lost_at_hop(f, HOP1_TEXT) == LOST_AT_POST


def test_lost_at_hop_d2_omission_quote_in_hop1_double_space():
    """d2 omission with 'in  aged mice' (two spaces) → still 'd1→post' (normalize_text collapses whitespace)."""
    f = _make_finding("d2", "in  aged mice", "omission")
    assert lost_at_hop(f, HOP1_TEXT) == LOST_AT_POST


def test_lost_at_hop_d2_omission_quote_not_in_hop1():
    """d2 omission whose quote is NOT in hop-1 text → 'd2→d1'."""
    f = _make_finding("d2", "amyloid in aged mice", "omission")
    assert lost_at_hop(f, HOP1_TEXT) == LOST_AT_ARTICLE


def test_lost_at_hop_non_omission():
    """Finding with anchor_reason None → None."""
    f = _make_finding("d1", "was associated with", None)
    assert lost_at_hop(f, HOP1_TEXT) is None


def test_lost_at_hop_unknown_source_doc():
    """d3 omission (unknown source_doc) → None."""
    f = _make_finding("d3", "in aged mice", "omission")
    assert lost_at_hop(f, HOP1_TEXT) is None


# ---------------------------------------------------------------------------
# Criterion: The edited test passes (covered by running test_pipeline_hop2.py)
# ---------------------------------------------------------------------------
# test_no_finding_relative_to_both_sources is in test_pipeline_hop2.py and runs
# with the full test suite; nothing else in that file was changed.


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): a quote that is only partly in the article
# ---------------------------------------------------------------------------


def _omission(quote: str) -> Finding:
    return Finding(type="population_omitted", color="changed", post_span=Span(start=0, end=4), source_doc="d2",
                   source_quote=quote, source_quote_verified=True, post_quote="MOCK", anchor_reason="omission")


def test_lost_at_hop_is_not_given_when_only_one_sentence_of_the_quote_is_in_the_article():
    """MOCK: the quote has two sentences of the study; the article has the first only."""
    article = "MOCK article. A study reports that daily coffee was associated with a lower incidence in aged mice."
    quote = "Daily coffee was associated with a lower incidence in aged mice. This was an observational study."
    assert lost_at_hop(_omission(quote), article) is None


def test_lost_at_hop_is_the_article_step_when_no_sentence_of_the_quote_is_in_the_article():
    article = "MOCK article about something else entirely."
    quote = "Daily coffee was associated with a lower incidence in aged mice. This was an observational study."
    assert lost_at_hop(_omission(quote), article) == "d2\u2192d1"
    assert lost_at_hop(_omission("This was an observational study."), article) == "d2\u2192d1"


def test_lost_at_hop_is_the_post_step_when_the_whole_quote_is_in_the_article():
    article = "MOCK. Daily coffee was associated with a lower incidence in aged mice. This was an observational study."
    quote = "daily coffee was associated with a lower incidence in aged mice. This was an observational study."
    assert lost_at_hop(_omission(quote), article) == "d1\u2192post"


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): fixes after an independent review of the branch
# ---------------------------------------------------------------------------


def test_lost_at_hop_is_not_given_when_the_article_has_part_of_a_sentence():
    """MOCK: the article carries nine words of the first sentence, without its full stop."""
    article = "MOCK article. The effect was observed in 24 adult male mice, the authors say."
    quote = "The effect was observed in 24 adult male mice. It lasted 12 weeks."
    assert lost_at_hop(_omission(quote), article) is None
    assert lost_at_hop(_omission("The effect was observed in 24 adult male mice during the trial."), article) is None


def test_lost_at_hop_short_quote_is_still_all_or_nothing():
    """MOCK: a quote of fewer than five words is either in the article or not."""
    assert lost_at_hop(_omission("in aged mice"), "MOCK article about mice of any age.") == "d2\u2192d1"
    assert lost_at_hop(_omission("in aged mice"), "MOCK article: seen in aged mice only.") == "d1\u2192post"


def _match(source_quote: str) -> Finding:
    return Finding(type="matches_source", color="matches", post_span=Span(start=0, end=4), source_doc="d1",
                   source_quote=source_quote, source_quote_verified=True, post_quote="MOCK")


def test_a_match_must_cover_every_number_of_the_claim():
    """MOCK: the claim says 70 percent; the matched words and the source quote leave the number out."""
    claim = "Napping cuts heart risk by 70 percent"
    assert matches_covering_the_claim([_match("Napping was associated with a lower heart risk.")], claim) == []
    kept = matches_covering_the_claim([_match("Napping cut heart risk by 70 percent in the trial.")], claim)
    assert len(kept) == 1
    other = _omission("in aged mice")
    assert matches_covering_the_claim([other], claim) == [other]
