"""Tests for backend/app/quotes.py — one test per acceptance criterion.

Paths are resolved relative to this file so the tests work regardless of
the working directory.  Source texts used directly in tests are MOCK data.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.quotes import find_span, normalize_text, quote_in_source, utf16_span, verify_finding
from app.schemas import Finding, Span

# ---------------------------------------------------------------------------
# Path helpers
# ---------------------------------------------------------------------------
_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_CONTRACTS_DIR = _BACKEND_DIR.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"


def _load_mock_finding(index: int = 0) -> Finding:
    """Load a Finding from the MOCK contract (fictional data)."""
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    return Finding.model_validate(raw["claims"][0]["findings"][index])


# ---------------------------------------------------------------------------
# Criterion 1 — find_span returns MOCK contract offsets for "prevents" and "Alzheimer's"
# ---------------------------------------------------------------------------

def test_find_span_mock_prevents():
    # MOCK: "Coffee prevents Alzheimer's" — post_quote in the MOCK contract
    text = "Coffee prevents Alzheimer's"
    result = find_span(text, "prevents")
    assert result == Span(start=7, end=15)


def test_find_span_mock_alzheimers():
    # MOCK: same text, second word
    text = "Coffee prevents Alzheimer's"
    result = find_span(text, "Alzheimer's")
    assert result == Span(start=16, end=27)


# ---------------------------------------------------------------------------
# Criterion 2 — repeated occurrence index
# ---------------------------------------------------------------------------

def test_find_span_occurrence_0():
    # MOCK text
    text = "very very good"
    assert find_span(text, "very", 0) == Span(start=0, end=4)


def test_find_span_occurrence_1():
    # MOCK text
    text = "very very good"
    assert find_span(text, "very", 1) == Span(start=5, end=9)


def test_find_span_occurrence_2_none():
    # MOCK text — only two occurrences exist
    text = "very very good"
    assert find_span(text, "very", 2) is None


# ---------------------------------------------------------------------------
# Criterion 3 — non-overlapping matches
# ---------------------------------------------------------------------------

def test_find_span_non_overlapping_0():
    # MOCK text
    text = "aaaa"
    assert find_span(text, "aa", 0) == Span(start=0, end=2)


def test_find_span_non_overlapping_1():
    # MOCK text
    text = "aaaa"
    assert find_span(text, "aa", 1) == Span(start=2, end=4)


def test_find_span_non_overlapping_2_none():
    # MOCK text
    text = "aaaa"
    assert find_span(text, "aa", 2) is None


# ---------------------------------------------------------------------------
# Criterion 4 — find_span edge cases return None
# ---------------------------------------------------------------------------

def test_find_span_empty_quote_returns_none():
    assert find_span("some text", "") is None


def test_find_span_negative_occurrence_returns_none():
    assert find_span("some text", "text", -1) is None


def test_find_span_absent_quote_returns_none():
    assert find_span("some text", "missing") is None


def test_find_span_case_sensitive_returns_none():
    # MOCK text — "Text" vs "text" differ only in case; must return None
    assert find_span("some text", "Text") is None


# ---------------------------------------------------------------------------
# Criterion 5 — quote_in_source: MOCK source quote is in MOCK source text
# ---------------------------------------------------------------------------

def test_quote_in_source_mock_verbatim():
    # MOCK source sentence containing the first finding's source_quote
    source = (
        "Coffee consumption was associated with a lower incidence of "
        "Alzheimer's disease in aged mice."
    )  # MOCK
    assert quote_in_source("was associated with a lower incidence of", source) is True


# ---------------------------------------------------------------------------
# Criterion 6 — quote_in_source: normalisation (curly quotes, dashes, whitespace)
# ---------------------------------------------------------------------------

def test_quote_in_source_curly_single_quotes():
    # MOCK: curly vs straight quotes
    quote = "it\u2019s a match"
    source = "it's a match indeed"  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_curly_double_quotes():
    # MOCK
    quote = "\u201Chello world\u201D"
    source = '"hello world" he said'  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_em_dash():
    # MOCK: em dash in quote, hyphen in source
    quote = "state\u2014of\u2014the\u2014art"
    source = "state-of-the-art method"  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_en_dash():
    # MOCK: en dash in quote, hyphen in source
    quote = "2019\u20132021"
    source = "from 2019-2021 period"  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_line_break_whitespace():
    # MOCK: line break in source normalised to single space
    quote = "lower incidence of"
    source = "lower\nincidence\tof Alzheimer's"  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_double_space():
    # MOCK
    quote = "lower incidence"
    source = "lower  incidence"  # MOCK double space
    assert quote_in_source(quote, source) is True


def test_quote_in_source_nbsp():
    # MOCK: U+00A0 non-breaking space in source
    quote = "lower incidence"
    source = "lower\u00A0incidence"  # MOCK
    assert quote_in_source(quote, source) is True


def test_quote_in_source_em_space_unicode():
    # MOCK: U+2003 EM SPACE in source — must be normalised to a plain space
    quote = "lower incidence"
    source = "lower\u2003incidence"  # MOCK — U+2003 EM SPACE
    assert quote_in_source(quote, source) is True


# ---------------------------------------------------------------------------
# Criterion 7 — quote_in_source: False cases
# ---------------------------------------------------------------------------

def test_quote_in_source_empty_quote_false():
    assert quote_in_source("", "some source text") is False  # MOCK


def test_quote_in_source_whitespace_only_false():
    assert quote_in_source("   ", "some source text") is False  # MOCK


def test_quote_in_source_word_changed_false():
    # MOCK: one word different
    quote = "was correlated with a lower incidence of"
    source = "was associated with a lower incidence of Alzheimer's"  # MOCK
    assert quote_in_source(quote, source) is False


def test_quote_in_source_case_different_false():
    # MOCK: differs only in case — no case folding applied
    quote = "Was Associated With A Lower Incidence Of"
    source = "was associated with a lower incidence of Alzheimer's"  # MOCK
    assert quote_in_source(quote, source) is False


# ---------------------------------------------------------------------------
# Criterion 8 — utf16_span: emoji (above U+FFFF) shifts offset; ASCII unchanged
# ---------------------------------------------------------------------------

def test_utf16_span_emoji():
    # MOCK: 😀 is U+1F600, encodes as two UTF-16 code units
    text = "😀 prevents"
    span_cp = find_span(text, "prevents")
    # find_span works in code points: 😀 = 1 code point, " " = 1 → "prevents" starts at 2
    assert span_cp == Span(start=2, end=10)
    result = utf16_span(text, span_cp)
    # In UTF-16: 😀 = 2 units, " " = 1 → "prevents" starts at 3, ends at 11
    assert result == Span(start=3, end=11)


def test_utf16_span_ascii_unchanged():
    # MOCK: pure ASCII — UTF-16 code units == code points
    text = "Coffee prevents Alzheimer's"
    span = find_span(text, "prevents")
    assert utf16_span(text, span) == span


# ---------------------------------------------------------------------------
# Criterion 9 — NFKC is NOT used: superscript digit preserved
# ---------------------------------------------------------------------------

def test_quote_in_source_superscript_not_folded():
    # MOCK: 10⁵ must NOT match "105"
    assert quote_in_source("105 cells", "about 10\u2075 cells per ml") is False  # MOCK


# ---------------------------------------------------------------------------
# Criterion 10 — utf16_span raises ValueError for out-of-range spans
# ---------------------------------------------------------------------------

def test_utf16_span_end_beyond_text_raises():
    with pytest.raises(ValueError):
        utf16_span("abc", Span(start=2, end=5))


def test_utf16_span_end_before_start_raises():
    with pytest.raises(ValueError):
        utf16_span("abc", Span(start=2, end=1))


# ---------------------------------------------------------------------------
# Criterion 11 — verify_finding: source lacks quote → verified=False, fields preserved
# ---------------------------------------------------------------------------

def test_verify_finding_not_verified():
    finding = _load_mock_finding(0)
    # Confirm original is verified=True (from MOCK contract)
    assert finding.source_quote_verified is True

    source_without_quote = "Coffee consumption in mice."  # MOCK — does not contain the quote
    result = verify_finding(finding, source_without_quote)

    assert result.source_quote_verified is False

    # Every field other than source_quote_verified must be identical — compare via model dumps
    original_dump = finding.model_dump()
    result_dump = result.model_dump()
    for key, original_value in original_dump.items():
        if key == "source_quote_verified":
            continue
        assert result_dump[key] == original_value, (
            f"Field {key!r} changed: expected {original_value!r}, got {result_dump[key]!r}"
        )

    # Input object must be unchanged
    assert finding.source_quote_verified is True


# ---------------------------------------------------------------------------
# Criterion 12 — verify_finding: source contains quote → verified=True
# ---------------------------------------------------------------------------

def test_verify_finding_verified():
    # Start with source_quote_verified=False so the test proves verify_finding
    # computes the result rather than merely returning an unchanged input.
    finding = _load_mock_finding(0)
    # finding.source_quote_verified is True from the MOCK contract; create a
    # copy that has it set to False so the assertion is not trivially satisfied.
    finding_unverified = finding.model_copy(update={"source_quote_verified": False})
    assert finding_unverified.source_quote_verified is False  # sanity-check the fixture

    # Build a source text that genuinely contains the source_quote
    source_with_quote = (
        "Coffee consumption was associated with a lower incidence of "
        "Alzheimer's disease in aged mice."
    )  # MOCK
    result = verify_finding(finding_unverified, source_with_quote)
    assert result.source_quote_verified is True

    # Input object must remain False (verify_finding must not mutate its argument)
    assert finding_unverified.source_quote_verified is False
