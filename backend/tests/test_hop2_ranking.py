"""Tests for hop-2 anchor ranking and paper-page exclusion.

MOCK: all post texts, HTML bodies, DOIs and model answers are fictional.
Hosts use the .example TLD or doi.org only with the MOCK DOI prefix 10.5555.
No network calls are made; FakeFetcher and FakeProvider are used throughout.
"""

from __future__ import annotations

from app.fetch import FakeFetcher, FetchResponse, FetchedPage, Link, fetch_page
from app.hop2 import (
    Hop2Candidate,
    anchor_rank,
    hop2_candidates,
    is_paper_page,
    primary_source,
)
from app.pipeline import run_check
from app.provider import FakeProvider

# ---------------------------------------------------------------------------
# MOCK constants
# ---------------------------------------------------------------------------

HOP1_URL = "https://university.example/news/brain-cleaning"
MICE_DOI_URL = "https://doi.org/10.5555/mock.mice"
TRIAL_DOI_URL = "https://doi.org/10.5555/mock.trial"
HOP1_BODY = (
    b"<html><head><title>MOCK news release</title></head><body>"
    b'<p><a href="https://doi.org/10.5555/mock.mice">Previous studies in mice</a> showed that the treatment sped up the cleaning system of the brain.</p>'
    b"<p>The new trial tested the treatment in 29 healthy adult volunteers.</p>"
    b'<p><a href="https://doi.org/10.5555/mock.trial">Research article in Journal Example</a></p>'
    b"</body></html>"
)
HOP1_RESPONSE = FetchResponse(
    url=HOP1_URL, status=200, content_type="text/html; charset=utf-8", body=HOP1_BODY
)
TRIAL_RESPONSE = FetchResponse(
    url="https://journal.example/abs/mock-trial",
    status=200,
    content_type="text/html; charset=utf-8",
    body=b"<html><body><p>MOCK trial in 29 healthy adult volunteers.</p></body></html>",
)
MICE_RESPONSE = FetchResponse(
    url="https://journal.example/abs/mock-mice",
    status=200,
    content_type="text/html; charset=utf-8",
    body=b"<html><body><p>MOCK study in 40 mice.</p></body></html>",
)
PAPER_URL = "https://doi.org/10.5555/mock.paper"
PAPER_BODY = (
    b"<html><body><p>MOCK paper about the cleaning system of the brain in adults.</p>"
    b'<p><a href="https://doi.org/10.5555/mock.ref">Reference 1</a></p></body></html>'
)
PAPER_RESPONSE = FetchResponse(
    url="https://journal.example/abs/mock-paper",
    status=200,
    content_type="text/html; charset=utf-8",
    body=PAPER_BODY,
)
POST = "A nightly treatment boosts brain cleaning in people."
CLAIMS = '{"claims": [{"quote": "boosts brain cleaning in people"}]}'
NO_FINDINGS = '{"findings": []}'


# ---------------------------------------------------------------------------
# Criterion: The real case — ranking picks the trial link over the mice link
# ---------------------------------------------------------------------------

def test_real_case_primary_source():
    """primary_source returns the trial DOI link (rank 2) even though mice DOI comes first."""
    fetcher = FakeFetcher({HOP1_URL: HOP1_RESPONSE})
    page = fetch_page(HOP1_URL, fetcher)
    result = primary_source(page)
    assert result == Hop2Candidate(
        url=TRIAL_DOI_URL,
        doi="10.5555/mock.trial",
        anchor_text="Research article in Journal Example",
    )


def test_real_case_hop2_candidates_order():
    """hop2_candidates returns trial first (rank 2), mice second (rank 0)."""
    fetcher = FakeFetcher({HOP1_URL: HOP1_RESPONSE})
    page = fetch_page(HOP1_URL, fetcher)
    candidates = hop2_candidates(page)
    assert [c.doi for c in candidates] == ["10.5555/mock.trial", "10.5555/mock.mice"]


# ---------------------------------------------------------------------------
# Criterion: Through the pipeline — fetcher calls and annotation
# ---------------------------------------------------------------------------

def test_through_pipeline_fetcher_calls():
    """run_check fetches HOP1_URL then TRIAL_DOI_URL (the best-ranked DOI link)."""
    fetcher = FakeFetcher({
        HOP1_URL: HOP1_RESPONSE,
        TRIAL_DOI_URL: TRIAL_RESPONSE,
        MICE_DOI_URL: MICE_RESPONSE,
    })
    provider = FakeProvider({"extract_claims": CLAIMS, "compare": NO_FINDINGS})
    run_check("chk_t76", POST, HOP1_URL, provider, fetcher)
    assert [c[0] for c in fetcher.calls] == [HOP1_URL, TRIAL_DOI_URL]


def test_through_pipeline_sources():
    """ann.sources has HOP1_URL and the trial's final URL."""
    fetcher = FakeFetcher({
        HOP1_URL: HOP1_RESPONSE,
        TRIAL_DOI_URL: TRIAL_RESPONSE,
        MICE_DOI_URL: MICE_RESPONSE,
    })
    provider = FakeProvider({"extract_claims": CLAIMS, "compare": NO_FINDINGS})
    ann = run_check("chk_t76", POST, HOP1_URL, provider, fetcher)
    assert [s.url for s in ann.sources] == [HOP1_URL, "https://journal.example/abs/mock-trial"]


def test_through_pipeline_provenance_anchor():
    """ann.provenance[1].anchor_text is the trial link anchor."""
    fetcher = FakeFetcher({
        HOP1_URL: HOP1_RESPONSE,
        TRIAL_DOI_URL: TRIAL_RESPONSE,
        MICE_DOI_URL: MICE_RESPONSE,
    })
    provider = FakeProvider({"extract_claims": CLAIMS, "compare": NO_FINDINGS})
    ann = run_check("chk_t76", POST, HOP1_URL, provider, fetcher)
    assert ann.provenance[1].anchor_text == "Research article in Journal Example"


# ---------------------------------------------------------------------------
# Criterion: One DOI, as today — a background-cue-only page still gets that link
# ---------------------------------------------------------------------------

def test_one_doi_background_cue_still_returned():
    """A page with only a 'Previous studies in mice' link still gets that link from primary_source."""
    body = (
        b"<html><body>"
        b'<p><a href="https://doi.org/10.5555/mock.mice">Previous studies in mice</a></p>'
        b"</body></html>"
    )
    fetcher = FakeFetcher({HOP1_URL: FetchResponse(
        url=HOP1_URL, status=200, content_type="text/html; charset=utf-8", body=body,
    )})
    page = fetch_page(HOP1_URL, fetcher)
    result = primary_source(page)
    assert result is not None
    assert result.doi == "10.5555/mock.mice"


# ---------------------------------------------------------------------------
# Criterion: Ties keep page order
# ---------------------------------------------------------------------------

def test_ties_keep_page_order_no_cue():
    """Two neutral anchors — first in page order wins."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=True,
        links=[
            Link(url="https://doi.org/10.5555/mock.one", anchor_text="Source one"),
            Link(url="https://doi.org/10.5555/mock.two", anchor_text="Source two"),
        ],
    )
    assert primary_source(page).doi == "10.5555/mock.one"


def test_ties_keep_page_order_both_study_cues():
    """Two study-cue anchors — first in page order wins."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=True,
        links=[
            Link(url="https://doi.org/10.5555/mock.a", anchor_text="paper A"),
            Link(url="https://doi.org/10.5555/mock.b", anchor_text="the study"),
        ],
    )
    assert primary_source(page).doi == "10.5555/mock.a"


# ---------------------------------------------------------------------------
# Criterion: Case and whole words
# ---------------------------------------------------------------------------

def test_case_insensitive_ranking():
    """'PREVIOUS STUDIES IN MICE' (rank 0) loses to 'RESEARCH ARTICLE IN JOURNAL EXAMPLE' (rank 2)."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=True,
        links=[
            Link(url="https://doi.org/10.5555/mock.mice", anchor_text="PREVIOUS STUDIES IN MICE"),
            Link(url="https://doi.org/10.5555/mock.trial", anchor_text="RESEARCH ARTICLE IN JOURNAL EXAMPLE"),
        ],
    )
    assert primary_source(page).doi == "10.5555/mock.trial"


def test_whole_word_newspaper_does_not_match_paper():
    """'Newspaper coverage' — 'paper' in 'Newspaper' is not a whole-word match."""
    page = FetchedPage(
        requested_url=HOP1_URL,
        available=True,
        links=[
            Link(url="https://doi.org/10.5555/mock.one", anchor_text="Source one"),
            Link(url="https://doi.org/10.5555/mock.two", anchor_text="Newspaper coverage"),
        ],
    )
    # Both are rank 1 (neutral), so page order wins and "Source one" comes first
    assert primary_source(page).doi == "10.5555/mock.one"


# ---------------------------------------------------------------------------
# Criterion: anchor_rank values
# ---------------------------------------------------------------------------

def test_anchor_rank_background():
    assert anchor_rank("Previous studies in mice") == 0
    assert anchor_rank("See also") == 0
    assert anchor_rank("Earlier paper") == 0  # earlier (background) wins over paper (study)


def test_anchor_rank_study():
    assert anchor_rank("Research article in Journal Example") == 2
    assert anchor_rank("published in Journal Example") == 2
    assert anchor_rank("the study") == 2


def test_anchor_rank_neutral():
    assert anchor_rank("") == 1
    assert anchor_rank("Source one") == 1
    assert anchor_rank("Newspaper coverage") == 1
    assert anchor_rank("Unrelated link") == 1


# ---------------------------------------------------------------------------
# Criterion: Ranking happens before the cap
# ---------------------------------------------------------------------------

def test_ranking_before_cap():
    """Four background-cue links then one study-cue link: study link is first after ranking."""
    links = [
        Link(url=f"https://doi.org/10.5555/mock.prev{i}", anchor_text=f"Previous study {i}")
        for i in range(1, 5)
    ]
    links.append(Link(url=TRIAL_DOI_URL, anchor_text="Research article in Journal Example"))
    page = FetchedPage(requested_url=HOP1_URL, available=True, links=links)

    assert primary_source(page).doi == "10.5555/mock.trial"
    assert [c.doi for c in hop2_candidates(page)] == [
        "10.5555/mock.trial",
        "10.5555/mock.prev1",
        "10.5555/mock.prev2",
    ]


# ---------------------------------------------------------------------------
# Criterion: A paper page gets no hop 2
# ---------------------------------------------------------------------------

def test_paper_page_doi_in_requested_url():
    """is_paper_page is True and primary_source is None when requested_url is a DOI address."""
    page = FetchedPage(
        requested_url="https://doi.org/10.5555/mock.paper",
        available=True,
        links=[Link(url="https://doi.org/10.5555/mock.ref", anchor_text="Reference 1")],
    )
    assert is_paper_page(page) is True
    assert primary_source(page) is None
    # hop2_candidates still lists the references
    assert [c.doi for c in hop2_candidates(page)] == ["10.5555/mock.ref"]


def test_paper_page_doi_in_final_url():
    """is_paper_page is True when final_url carries a DOI in its path."""
    page = FetchedPage(
        requested_url="https://journal.example/abs/mock-paper",
        final_url="https://journal.example/doi/10.5555/mock.paper",
        available=True,
        links=[Link(url="https://doi.org/10.5555/mock.ref", anchor_text="Reference 1")],
    )
    assert is_paper_page(page) is True
    assert primary_source(page) is None


def test_is_paper_page_false_for_news():
    """is_paper_page is False for a plain news-release URL."""
    page = FetchedPage(requested_url=HOP1_URL, available=True, links=[])
    assert is_paper_page(page) is False


# ---------------------------------------------------------------------------
# Criterion: A paper page through the pipeline
# ---------------------------------------------------------------------------

def test_paper_page_through_pipeline():
    """run_check with source_url=PAPER_URL fetches only PAPER_URL; one source, one provenance edge."""
    ref_url = "https://doi.org/10.5555/mock.ref"
    fetcher = FakeFetcher({PAPER_URL: PAPER_RESPONSE, ref_url: TRIAL_RESPONSE})
    provider = FakeProvider({"extract_claims": CLAIMS, "compare": NO_FINDINGS})
    ann = run_check("chk_t76_paper", POST, PAPER_URL, provider, fetcher)

    assert [c[0] for c in fetcher.calls] == [PAPER_URL]
    assert [s.doc_id for s in ann.sources] == ["d1"]
    assert len(ann.provenance) == 1
