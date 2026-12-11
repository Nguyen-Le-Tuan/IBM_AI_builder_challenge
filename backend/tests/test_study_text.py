"""Tests for backend/app/study_text.py.

All data in this file is MOCK: a fictional OpenAlex work with the test DOI prefix 10.5555.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.study_text import (
    DOI_SHAPE,
    STUDY_LOOKUP_TIMEOUT_SECONDS,
    StudyText,
    abstract_from_inverted_index,
    openalex_study_reader,
    resolve_study,
)
from app.openalex import openalex_headers

# ---------------------------------------------------------------------------
# MOCK data (copied verbatim from the issue brief)
# ---------------------------------------------------------------------------

DOI = "10.5555/mock.0001"
LOOKUP_URL = "https://api.openalex.org/works/doi:10.5555/mock.0001"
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


def _fake_get(answer):
    """A fake JsonGet that records its calls and always returns *answer*."""
    calls = []

    def get(url, headers, timeout):
        calls.append((url, dict(headers), timeout))
        return answer

    return get, calls


# ---------------------------------------------------------------------------
# test_abstract_rebuilds_exact_sentence
# ---------------------------------------------------------------------------


def test_abstract_rebuilds_exact_sentence():
    result = abstract_from_inverted_index(MOCK_WORK["abstract_inverted_index"])
    assert result == ABSTRACT


def test_abstract_empty_index():
    assert abstract_from_inverted_index({}) == ""


# ---------------------------------------------------------------------------
# test_resolve_study_returns_the_study
# ---------------------------------------------------------------------------


def test_resolve_study_returns_the_study():
    fake, _ = _fake_get((200, MOCK_WORK))
    study = resolve_study(DOI, fake, None)
    assert study == StudyText(text=ABSTRACT, published_at="2026-10-29")


def test_resolve_study_missing_publication_date():
    work_no_date = {k: v for k, v in MOCK_WORK.items() if k != "publication_date"}
    fake, _ = _fake_get((200, work_no_date))
    study = resolve_study(DOI, fake, None)
    assert study is not None
    assert study.published_at == ""


# ---------------------------------------------------------------------------
# test_resolve_study_exact_lookup
# ---------------------------------------------------------------------------


def test_resolve_study_exact_lookup():
    fake, calls = _fake_get((200, MOCK_WORK))
    resolve_study(DOI, fake, None)
    assert len(calls) == 1
    url, headers, timeout = calls[0]
    assert url == LOOKUP_URL
    assert STUDY_LOOKUP_TIMEOUT_SECONDS == 10.0
    assert timeout == 10.0


# ---------------------------------------------------------------------------
# test_doi_that_is_not_a_doi_makes_no_call
# ---------------------------------------------------------------------------


BAD_DOIS = [
    "",
    "MOCK",
    "11.5555/mock.0001",
    "10.5555/mock 0001",
    "10.5555/mock.0001?x=1",
    "10.5555/mock.0001#x",
    "10.5555/../works",
    "10.5555/mock.0001\n",
]


@pytest.mark.parametrize("bad_doi", BAD_DOIS)
def test_doi_that_is_not_a_doi_makes_no_call(bad_doi):
    fake, calls = _fake_get((200, MOCK_WORK))
    result = resolve_study(bad_doi, fake, None)
    assert result is None
    assert calls == []


# ---------------------------------------------------------------------------
# test_key_only_in_the_header
# ---------------------------------------------------------------------------


def test_key_only_in_the_header():
    api_key = "MOCK-openalex-key"
    fake, calls = _fake_get((200, MOCK_WORK))
    study = resolve_study(DOI, fake, api_key)
    assert len(calls) == 1
    url, headers, _ = calls[0]
    # Headers must equal openalex_headers(api_key)
    assert headers == openalex_headers(api_key)
    # Authorization header must carry the key
    assert headers.get("Authorization") == "Bearer MOCK-openalex-key"
    # Key must not appear in the URL
    assert api_key not in url
    # Key must not appear in the serialised study
    assert study is not None
    assert api_key not in study.model_dump_json()


def test_key_only_in_the_header_without_key():
    fake, calls = _fake_get((200, MOCK_WORK))
    resolve_study(DOI, fake, None)
    assert len(calls) == 1
    _, headers, _ = calls[0]
    assert "Authorization" not in headers


# ---------------------------------------------------------------------------
# test_resolve_study_gives_none
# ---------------------------------------------------------------------------


BAD_ANSWERS = [
    # bad status codes
    (404, None),
    (429, None),
    (0, None),
    (-1, None),
    # bad data types
    (200, []),
    (200, "MOCK"),
    # missing abstract_inverted_index
    (200, {"doi": "https://doi.org/10.5555/mock.0001", "publication_date": "2026-10-29"}),
    # None for abstract_inverted_index
    (200, {**MOCK_WORK, "abstract_inverted_index": None}),
    # empty dict for abstract_inverted_index
    (200, {**MOCK_WORK, "abstract_inverted_index": {}}),
    # index rebuilds to ""
    (200, {**MOCK_WORK, "abstract_inverted_index": {"<jats:p></jats:p>": [0]}}),
    # positions are not integers (strings)
    (200, {**MOCK_WORK, "abstract_inverted_index": {"MOCK": ["0"]}}),
    # positions are not a list (int)
    (200, {**MOCK_WORK, "abstract_inverted_index": {"MOCK": 5}}),
    # positions are not a list (None)
    (200, {**MOCK_WORK, "abstract_inverted_index": {"MOCK": None}}),
]


@pytest.mark.parametrize("answer", BAD_ANSWERS)
def test_resolve_study_gives_none(answer):
    fake, _ = _fake_get(answer)
    result = resolve_study(DOI, fake, None)
    assert result is None


# ---------------------------------------------------------------------------
# test_reader_wraps_resolve_study
# ---------------------------------------------------------------------------


def test_reader_wraps_resolve_study():
    fake1, _ = _fake_get((200, MOCK_WORK))
    fake2, calls = _fake_get((200, MOCK_WORK))
    # Building the reader makes no call
    reader = openalex_study_reader(fake2, None)
    assert calls == []
    # Reader produces same result as direct call
    expected = resolve_study(DOI, fake1, None)
    result = reader(DOI)
    assert result == expected


# ---------------------------------------------------------------------------
# test_study_text_has_no_print_or_logger
# ---------------------------------------------------------------------------


def test_study_text_has_no_print_or_logger():
    source_path = Path(__file__).resolve().parent.parent / "app" / "study_text.py"
    text = source_path.read_text(encoding="utf-8")
    assert "print(" not in text
    assert "import logging" not in text
    assert "getLogger(" not in text
    assert "open(" not in text
