"""Tests for backend/app/source_search.py.

No test reaches the network. All use a fake get_json that records its call
and returns a fixed (status, data) pair.

MOCK works use the fictional DOI prefix 10.5555.
"""

from __future__ import annotations

import copy
from typing import Any

import pytest

from app.fetch import USER_AGENT
from app.openalex import OPENALEX_API
from app.schemas import ApiStatus, SourceCandidate
from app.search_query import SearchQuery
from app.source_search import (
    MAX_CANDIDATES,
    OpenAlexSearcher,
    candidate_from_work,
    search_url,
)

# ---------------------------------------------------------------------------
# MOCK works (fictional DOIs with 10.5555 prefix)
# ---------------------------------------------------------------------------

WORK_A = {
    "id": "https://openalex.org/W0000000001",
    "doi": "https://doi.org/10.5555/MOCK.0001",
    "display_name": "Coffee intake and <i>Alzheimer</i>-like pathology in aged mice",
    "publication_year": 2026,
    "type": "article",
    "primary_location": {"source": {"display_name": "Journal Example"}},
    "abstract_inverted_index": {"Coffee": [0], "intake": [1]},
}
WORK_B = {
    "id": "https://openalex.org/W0000000002",
    "doi": "https://doi.org/10.5555/mock.0002",
    "display_name": "Coffee drinking and dementia risk in older adults",
    "publication_year": None,
    "type": "preprint",
    "primary_location": None,
    "abstract_inverted_index": {},
}
WORK_NO_DOI = {
    "id": "https://openalex.org/W0000000003",
    "doi": None,
    "display_name": "A MOCK work without a DOI",
    "publication_year": 2025,
    "type": "article",
    "primary_location": {"source": None},
    "abstract_inverted_index": None,
}


# ---------------------------------------------------------------------------
# Fake get_json helper
# ---------------------------------------------------------------------------

class FakeGetJson:
    """Records the single call and returns a fixed (status, data)."""

    def __init__(self, status: int, data: Any) -> None:
        self._status = status
        self._data = data
        self.calls: list[tuple[str, dict, float]] = []

    def __call__(self, url: str, headers: Any, timeout: float) -> tuple[int, Any]:
        self.calls.append((url, dict(headers), timeout))
        return (self._status, self._data)


class RaisingGetJson:
    """Always raises RuntimeError."""

    def __init__(self) -> None:
        self.calls: list = []

    def __call__(self, url: str, headers: Any, timeout: float) -> tuple[int, Any]:
        self.calls.append((url, dict(headers), timeout))
        raise RuntimeError("MOCK")


# ---------------------------------------------------------------------------
# AC1: search_url correctness
# ---------------------------------------------------------------------------

def test_search_url_full_example() -> None:
    """The example URL from the brief must match exactly."""
    q = SearchQuery(query="coffee consumption Alzheimer disease", year_from=2024, year_to=2026)
    expected = (
        "https://api.openalex.org/works?search=coffee%20consumption%20Alzheimer%20disease"
        "&filter=type:article|review|preprint|letter|editorial|conference-abstract"
        ",from_publication_date:2024-01-01"
        ",to_publication_date:2026-12-31"
        "&per_page=10"
        "&select=id,doi,display_name,publication_year,type,primary_location,abstract_inverted_index"
    )
    assert search_url(q) == expected


def test_search_url_no_years() -> None:
    """With no years, filter is TYPE_FILTER only."""
    q = SearchQuery(query="coffee")
    url = search_url(q)
    assert "&filter=type:article|review|preprint|letter|editorial|conference-abstract&per_page=10" in url
    # neither date filter present
    assert "from_publication_date" not in url
    assert "to_publication_date" not in url


def test_search_url_year_from_only() -> None:
    """With only year_from, filter ends with the from date."""
    q = SearchQuery(query="coffee", year_from=2024)
    url = search_url(q)
    assert ",from_publication_date:2024-01-01&per_page=10" in url
    assert "to_publication_date" not in url


def test_search_url_year_to_only() -> None:
    """With only year_to, filter ends with the to date."""
    q = SearchQuery(query="coffee", year_to=2026)
    url = search_url(q)
    assert ",to_publication_date:2026-12-31&per_page=10" in url
    assert "from_publication_date" not in url


# ---------------------------------------------------------------------------
# AC2: one call, key in header only, no key in URL, init makes no call
# ---------------------------------------------------------------------------

def test_one_call_with_key() -> None:
    """search() calls fake exactly once with correct URL, headers and timeout."""
    q = SearchQuery(query="coffee")
    fake = FakeGetJson(200, {"results": []})
    searcher = OpenAlexSearcher(get_json=fake, api_key="MOCK-openalex-key")

    # Building the searcher must not call fake
    assert len(fake.calls) == 0

    searcher.search(q)

    assert len(fake.calls) == 1
    called_url, called_headers, called_timeout = fake.calls[0]
    assert called_url == search_url(q)
    assert called_headers == {"User-Agent": USER_AGENT, "Authorization": "Bearer MOCK-openalex-key"}
    assert called_timeout == 5.0
    # Key must not appear in the URL
    assert "MOCK-openalex-key" not in called_url


def test_one_call_no_key() -> None:
    """With no api_key, headers contain only User-Agent."""
    q = SearchQuery(query="coffee")
    fake = FakeGetJson(200, {"results": []})
    searcher = OpenAlexSearcher(get_json=fake)
    searcher.search(q)

    assert len(fake.calls) == 1
    _, called_headers, _ = fake.calls[0]
    assert called_headers == {"User-Agent": USER_AGENT}
    assert "Authorization" not in called_headers


def test_init_makes_no_call() -> None:
    """Constructing OpenAlexSearcher must not call get_json."""
    fake = FakeGetJson(200, {"results": []})
    OpenAlexSearcher(get_json=fake, api_key="MOCK-openalex-key")
    assert len(fake.calls) == 0


# ---------------------------------------------------------------------------
# AC3: the mapping (WORK_NO_DOI, WORK_A, WORK_B)
# ---------------------------------------------------------------------------

def test_mapping_candidates() -> None:
    """With WORK_NO_DOI + WORK_A + WORK_B, only WORK_A and WORK_B survive."""
    fake = FakeGetJson(200, {"results": [WORK_NO_DOI, WORK_A, WORK_B]})
    searcher = OpenAlexSearcher(get_json=fake)
    q = SearchQuery(query="coffee")
    candidates, status = searcher.search(q)

    assert status == ApiStatus(name="openalex", status="ok")
    assert len(candidates) == 2

    cA = candidates[0]
    assert cA == SourceCandidate(
        title="Coffee intake and Alzheimer-like pathology in aged mice",
        venue="Journal Example",
        year=2026,
        type="article",
        doi="10.5555/mock.0001",
        source_url="https://doi.org/10.5555/mock.0001",
        text="abstract",
        found_by="openalex",
    )

    cB = candidates[1]
    assert cB == SourceCandidate(
        title="Coffee drinking and dementia risk in older adults",
        venue=None,
        year=None,
        type="preprint",
        doi="10.5555/mock.0002",
        source_url="https://doi.org/10.5555/mock.0002",
        text="none",
        found_by="openalex",
    )


# ---------------------------------------------------------------------------
# AC4: dropped works
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "work",
    [
        # DOI set to None
        {**WORK_A, "doi": None},
        # DOI key missing entirely
        {k: v for k, v in WORK_A.items() if k != "doi"},
        # DOI not starting with 10.
        {**WORK_A, "doi": "not-a-doi"},
        # display_name is a tag that strips to empty
        {**WORK_A, "display_name": "<b></b>"},
        # type is None
        {**WORK_A, "type": None},
        # not a dict at all
        "MOCK",
    ],
    ids=[
        "doi_none",
        "doi_missing",
        "doi_not_a_doi",
        "display_name_empty_after_strip",
        "type_none",
        "not_a_dict",
    ],
)
def test_candidate_from_work_drops(work: Any) -> None:
    """candidate_from_work returns None for invalid/incomplete works."""
    assert candidate_from_work(work) is None


# ---------------------------------------------------------------------------
# AC5: at most five candidates
# ---------------------------------------------------------------------------

def _work_with_doi(n: int) -> dict:
    """Return a copy of WORK_A with a unique DOI ending in mock.000{n}."""
    w = copy.deepcopy(WORK_A)
    w["doi"] = f"https://doi.org/10.5555/mock.{n:04d}"
    return w


def test_at_most_five_candidates() -> None:
    """Seven valid works give exactly five candidates in original order."""
    works = [_work_with_doi(i) for i in range(1, 8)]  # mock.0001 … mock.0007
    fake = FakeGetJson(200, {"results": works})
    searcher = OpenAlexSearcher(get_json=fake)
    candidates, status = searcher.search(SearchQuery(query="coffee"))

    assert status == ApiStatus(name="openalex", status="ok")
    assert len(candidates) == MAX_CANDIDATES  # 5
    assert [c.doi for c in candidates] == [
        "10.5555/mock.0001",
        "10.5555/mock.0002",
        "10.5555/mock.0003",
        "10.5555/mock.0004",
        "10.5555/mock.0005",
    ]


# ---------------------------------------------------------------------------
# AC6: status codes and shapes
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "status_code,data,expected_status",
    [
        (429, None, "rate_limited"),
        (0, None, "timeout"),
        (-1, None, "error"),
        (500, None, "error"),
        (200, ["MOCK"], "error"),
        (200, {"results": None}, "error"),
    ],
    ids=["429", "0_timeout", "-1_failure", "500", "200_list_body", "200_results_not_list"],
)
def test_statuses(status_code: int, data: Any, expected_status: str) -> None:
    """Each non-ok response gives empty candidates and correct ApiStatus; called once."""
    fake = FakeGetJson(status_code, data)
    searcher = OpenAlexSearcher(get_json=fake)
    candidates, api_status = searcher.search(SearchQuery(query="coffee"))

    assert candidates == []
    assert api_status == ApiStatus(name="openalex", status=expected_status)
    # exactly one call, no retry
    assert len(fake.calls) == 1


def test_status_raising_get_json() -> None:
    """A get_json that raises RuntimeError gives error status and no candidates."""
    raiser = RaisingGetJson()
    searcher = OpenAlexSearcher(get_json=raiser)
    candidates, api_status = searcher.search(SearchQuery(query="coffee"))

    assert candidates == []
    assert api_status == ApiStatus(name="openalex", status="error")
    assert len(raiser.calls) == 1


# ---------------------------------------------------------------------------
# AC7: no new dependency, no print in source_search.py
# ---------------------------------------------------------------------------

def test_no_print_in_source_search() -> None:
    """source_search.py must not contain any print( call."""
    import pathlib

    src = pathlib.Path(__file__).parent.parent / "app" / "source_search.py"
    assert src.exists(), "source_search.py not found"
    assert "print(" not in src.read_text(), "source_search.py contains print("
