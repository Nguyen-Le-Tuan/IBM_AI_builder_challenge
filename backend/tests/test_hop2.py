"""Tests for hop2.py — one or more plain pytest functions per acceptance criterion.

All URLs, DOIs and page content are MOCK (fictional).
Hosts use .example TLD or the real resolver names doi.org / dx.doi.org / www.doi.org.
Paths are resolved relative to this test file.
"""

from pathlib import Path

import pytest
import pydantic

from app.fetch import FetchedPage, Link
from app.hop2 import (
    DOI_HOSTS,
    MAX_HOP2_CANDIDATES,
    Hop2Candidate,
    find_doi,
    hop2_candidates,
    primary_source,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _page(links: list[Link], available: bool = True,
          requested_url: str = "https://news.example/story",
          final_url: str | None = None) -> FetchedPage:
    return FetchedPage(
        requested_url=requested_url,
        final_url=final_url,
        available=available,
        links=links,
    )


def _link(url: str, anchor_text: str = "") -> Link:
    return Link(url=url, anchor_text=anchor_text)


# ---------------------------------------------------------------------------
# Criterion: find_doi returns expected values
# ---------------------------------------------------------------------------

def test_find_doi_doi_host_basic():
    assert find_doi("https://doi.org/10.5555/mock.42") == "10.5555/mock.42"


def test_find_doi_dx_doi_org_uppercase_doi():
    # dx.doi.org with uppercase DOI suffix → lowercased
    assert find_doi("https://dx.doi.org/10.5555/MOCK.42") == "10.5555/mock.42"


def test_find_doi_www_doi_org():
    assert find_doi("https://www.doi.org/10.5555/mock.42") == "10.5555/mock.42"


def test_find_doi_percent_encoded_slash():
    # 10.5555%2Fmock.7 → after unquote → 10.5555/mock.7
    assert find_doi("http://doi.org/10.5555%2Fmock.7") == "10.5555/mock.7"


def test_find_doi_journal_path():
    assert find_doi("https://journal.example/doi/full/10.1002/mock.99") == "10.1002/mock.99"


def test_find_doi_trailing_slash_stripped():
    assert find_doi("https://journal.example/doi/10.5555/mock.9/") == "10.5555/mock.9"


def test_find_doi_query_param():
    assert find_doi("https://journal.example/article?id=10.1371/journal.mock.001&lang=en") == "10.1371/journal.mock.001"


def test_find_doi_trailing_dot_stripped():
    assert find_doi("https://journal.example/paper/10.5555/mock.3.") == "10.5555/mock.3"


def test_find_doi_doi_with_parentheses():
    # Parentheses should NOT be stripped
    assert find_doi("https://doi.org/10.5555/mock(1)") == "10.5555/mock(1)"


def test_find_doi_path_before_query():
    # Path carries 10.5555/mock.p; query carries 10.5555/mock.q — path wins
    assert find_doi("https://journal.example/doi/10.5555/mock.p?ref=10.5555/mock.q") == "10.5555/mock.p"


def test_find_doi_query_percent_encoded():
    # ?id=10.1371%2Fjournal.mock.002 → unquoted → 10.1371/journal.mock.002
    assert find_doi("https://journal.example/article?id=10.1371%2Fjournal.mock.002") == "10.1371/journal.mock.002"


# ---------------------------------------------------------------------------
# Criterion: find_doi returns None for specific inputs
# ---------------------------------------------------------------------------

def test_find_doi_none_no_doi_in_path():
    assert find_doi("https://journal.example/abs/123") is None


def test_find_doi_none_bare_doi_host():
    # doi.org with empty path → None
    assert find_doi("https://doi.org/") is None


def test_find_doi_none_about_path_on_doi_host():
    # DOI does not start right after the first '/'
    assert find_doi("https://doi.org/about/10.5555/mock.1") is None


def test_find_doi_none_doi_host_capitals_port():
    # DX.DOI.ORG with port 443 and /about/... path → None (must start after first '/')
    assert find_doi("https://DX.DOI.ORG:443/about/10.5555/mock.1") is None


def test_find_doi_none_short_registrant():
    # registrant code of 2 digits (must be 4–9 digits)
    assert find_doi("https://doi.org/10.12/mock") is None


def test_find_doi_none_empty_suffix():
    # 10.5555/ → after strip → 10.5555/ → suffix is empty → None
    assert find_doi("https://doi.org/10.5555/") is None


def test_find_doi_none_dot_slash_stripped():
    # 10.5555/./ → after strip of '.' → 10.5555 (slash stripped) → None
    assert find_doi("https://doi.org/10.5555/./") is None


def test_find_doi_none_fragment_only():
    # DOI is only in the fragment, which is never read
    assert find_doi("https://journal.example/page#10.5555/mock.1") is None


def test_find_doi_none_none_input():
    assert find_doi(None) is None


def test_find_doi_none_int_input():
    assert find_doi(42) is None


def test_find_doi_none_empty_string():
    assert find_doi("") is None


def test_find_doi_none_malformed_ipv6():
    # Malformed URL that may raise ValueError inside urlsplit
    assert find_doi("http://[::1") is None


def test_find_doi_never_raises():
    """find_doi must not raise for any argument."""
    for bad in [None, 42, "", [], {}, object(), b"bytes", 3.14]:
        try:
            find_doi(bad)
        except Exception as exc:  # noqa: BLE001
            pytest.fail(f"find_doi raised {type(exc).__name__} for input {bad!r}")


# ---------------------------------------------------------------------------
# Criterion: unavailable page gives [] / None
# ---------------------------------------------------------------------------

def test_hop2_candidates_unavailable():
    page = _page(
        links=[_link("https://doi.org/10.5555/mock.1")],
        available=False,
    )
    assert hop2_candidates(page) == []
    assert primary_source(page) is None


# ---------------------------------------------------------------------------
# Criterion: deduplication, ordering, and case-folding
# ---------------------------------------------------------------------------

def test_hop2_candidates_dedup_and_order():
    page = _page(links=[
        _link("https://news.example/other"),                             # no DOI
        _link("https://journal.example/doi/10.5555/MOCK.1", "the study"),
        _link("https://doi.org/10.5555/mock.1", "same doi other case"),  # duplicate
        _link("https://doi.org/10.5555/mock.2", "a second paper"),
    ])
    candidates = hop2_candidates(page)
    assert len(candidates) == 2
    assert candidates[0] == Hop2Candidate(
        url="https://journal.example/doi/10.5555/MOCK.1",
        doi="10.5555/mock.1",
        anchor_text="the study",
    )
    assert candidates[1] == Hop2Candidate(
        url="https://doi.org/10.5555/mock.2",
        doi="10.5555/mock.2",
        anchor_text="a second paper",
    )
    assert primary_source(page) == candidates[0]


# ---------------------------------------------------------------------------
# Criterion: own DOI exclusion
# ---------------------------------------------------------------------------

def test_hop2_candidates_own_doi_in_final_url():
    page = FetchedPage(
        requested_url="https://news.example/story",
        final_url="https://journal.example/doi/10.5555/mock.5",
        available=True,
        links=[
            _link("https://doi.org/10.5555/mock.5"),   # own DOI → skip
            _link("https://doi.org/10.5555/mock.6"),   # other → keep
        ],
    )
    candidates = hop2_candidates(page)
    assert len(candidates) == 1
    assert candidates[0].doi == "10.5555/mock.6"


def test_hop2_candidates_own_doi_in_requested_url_only():
    page = FetchedPage(
        requested_url="https://journal.example/doi/10.5555/mock.5",
        final_url=None,
        available=True,
        links=[
            _link("https://doi.org/10.5555/mock.5"),   # own DOI → skip
            _link("https://doi.org/10.5555/mock.6"),   # other → keep
        ],
    )
    candidates = hop2_candidates(page)
    assert len(candidates) == 1
    assert candidates[0].doi == "10.5555/mock.6"


# ---------------------------------------------------------------------------
# Criterion: MAX_HOP2_CANDIDATES cap
# ---------------------------------------------------------------------------

def test_hop2_candidates_max_cap():
    assert MAX_HOP2_CANDIDATES == 3
    links = [
        _link(f"https://doi.org/10.5555/mock.{i}", f"paper {i}")
        for i in range(5)
    ]
    page = _page(links=links)
    candidates = hop2_candidates(page)
    assert len(candidates) == 3
    assert [c.doi for c in candidates] == [
        "10.5555/mock.0",
        "10.5555/mock.1",
        "10.5555/mock.2",
    ]


# ---------------------------------------------------------------------------
# Criterion: empty / no-DOI links
# ---------------------------------------------------------------------------

def test_hop2_candidates_no_links():
    assert hop2_candidates(_page(links=[])) == []
    assert primary_source(_page(links=[])) is None


def test_hop2_candidates_no_doi_links():
    page = _page(links=[
        _link("https://news.example/other"),
        _link("https://journal.example/abs/123"),
    ])
    assert hop2_candidates(page) == []
    assert primary_source(page) is None


# ---------------------------------------------------------------------------
# Criterion: hop2_candidates does not mutate the page
# ---------------------------------------------------------------------------

def test_hop2_candidates_does_not_mutate_page():
    page = _page(links=[
        _link("https://doi.org/10.5555/mock.1", "paper one"),
        _link("https://news.example/other"),
    ])
    before = page.model_dump()
    hop2_candidates(page)
    assert page.model_dump() == before


# ---------------------------------------------------------------------------
# Criterion: Hop2Candidate rejects extra fields
# ---------------------------------------------------------------------------

def test_hop2_candidate_extra_field_raises():
    with pytest.raises(pydantic.ValidationError):
        Hop2Candidate(
            url="https://doi.org/10.5555/mock.1",
            doi="10.5555/mock.1",
            anchor_text="",
            extra="x",
        )


# ---------------------------------------------------------------------------
# Criterion: hop2.py source contains no forbidden strings
# ---------------------------------------------------------------------------

def test_hop2_py_no_forbidden_strings():
    hop2_py = Path(__file__).resolve().parent.parent / "app" / "hop2.py"
    source = hop2_py.read_text(encoding="utf-8")
    forbidden = [
        "httpx",
        "socket",
        "urllib.request",
        "http.client",
        "print(",
        "logging",
    ]
    for token in forbidden:
        assert token not in source, f"hop2.py must not contain: {token!r}"
