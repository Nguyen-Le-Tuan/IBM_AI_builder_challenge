"""Tests for the case-insensitive behaviour of lost_at_hop and quote_in_source_any_case.

All test data is MOCK: quotes and article texts are fictional fixture text.
No network calls are made.
"""

from __future__ import annotations

import pytest

from app.pipeline import (
    LOST_AT_ARTICLE,
    LOST_AT_POST,
    lost_at_hop,
)
from app.quotes import quote_in_source, quote_in_source_any_case, verify_finding
from app.schemas import Finding, Span

# ---------------------------------------------------------------------------
# MOCK constants (B-03 scenario)
# ---------------------------------------------------------------------------

ARTICLE = (
    "A study published in Journal Example reports that daily coffee intake was associated "
    "with a lower incidence of Alzheimer's-like pathology in aged mice."
)
QUOTE = (
    "Daily coffee intake was associated with a lower incidence of Alzheimer's-like "
    "pathology in aged mice."
)


# ---------------------------------------------------------------------------
# Helper (same style as _make_finding in test_pipeline_compare_hop2.py)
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


# ---------------------------------------------------------------------------
# Criterion: The case that was seen (B-03)
# ---------------------------------------------------------------------------

def test_bug_b03_capital_d_in_quote():
    """lost_at_hop with capital-D quote against lower-case article → LOST_AT_POST."""
    f = _make_finding("d2", QUOTE, "omission")
    assert lost_at_hop(f, ARTICLE) == LOST_AT_POST


# ---------------------------------------------------------------------------
# Criterion: Upper case in the article
# ---------------------------------------------------------------------------

def test_upper_case_in_article():
    """Quote in lower case; article has upper-case match → LOST_AT_POST."""
    f = _make_finding("d2", "in aged mice", "omission")
    assert lost_at_hop(f, "The effect was seen IN AGED MICE only.") == LOST_AT_POST


# ---------------------------------------------------------------------------
# Criterion: Not in the article in any case
# ---------------------------------------------------------------------------

def test_quote_not_in_article_at_all():
    """Quote not in article even case-insensitively → LOST_AT_ARTICLE."""
    f = _make_finding("d2", "amyloid in aged mice", "omission")
    assert lost_at_hop(f, ARTICLE) == LOST_AT_ARTICLE


def test_empty_hop1_text():
    """Empty hop-1 text → LOST_AT_ARTICLE."""
    f = _make_finding("d2", QUOTE, "omission")
    assert lost_at_hop(f, "") == LOST_AT_ARTICLE


# ---------------------------------------------------------------------------
# Criterion: The other rules of lost_at_hop hold
# ---------------------------------------------------------------------------

def test_d1_omission_is_lost_at_post():
    """d1 omission → LOST_AT_POST regardless of hop-1 text."""
    f = _make_finding("d1", QUOTE, "omission")
    assert lost_at_hop(f, "") == LOST_AT_POST


def test_non_omission_returns_none():
    """anchor_reason None → None."""
    f = _make_finding("d2", QUOTE, None)
    assert lost_at_hop(f, ARTICLE) is None


def test_unknown_source_doc_returns_none():
    """d3 omission (unknown source_doc) → None."""
    f = _make_finding("d3", QUOTE, "omission")
    assert lost_at_hop(f, ARTICLE) is None


# ---------------------------------------------------------------------------
# Criterion: The new function quote_in_source_any_case
# ---------------------------------------------------------------------------

def test_any_case_true_cases():
    """quote_in_source_any_case returns True for mixed-case matches."""
    assert quote_in_source_any_case("Daily coffee", "daily coffee") is True
    assert quote_in_source_any_case("daily  COFFEE", "Daily coffee intake") is True
    assert quote_in_source_any_case("in aged mice", "in aged mice") is True


def test_any_case_false_cases():
    """quote_in_source_any_case returns False for empty/whitespace quote or absent text."""
    assert quote_in_source_any_case("", "any text") is False
    assert quote_in_source_any_case("   ", "any text") is False
    assert quote_in_source_any_case("tea", "daily coffee") is False


# ---------------------------------------------------------------------------
# Criterion: The verbatim check keeps letter case
# ---------------------------------------------------------------------------

def test_quote_in_source_still_case_sensitive():
    """quote_in_source is still case-sensitive."""
    assert quote_in_source("Daily coffee", "daily coffee") is False


def test_verify_finding_still_case_sensitive():
    """verify_finding uses case-sensitive comparison; capital-D quote is unverified against lower-case article."""
    f = _make_finding("d2", QUOTE, "omission")
    result = verify_finding(f, ARTICLE)
    assert result.source_quote_verified is False
