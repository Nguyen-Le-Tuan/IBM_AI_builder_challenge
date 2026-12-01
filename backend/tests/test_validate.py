"""Tests for backend/app/validate.py — one test per acceptance criterion.

All findings and source texts used here are MOCK (fictional) data.
Paths are resolved relative to this file so the tests work regardless of
the working directory.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.schemas import Finding, Span
from app.validate import numbers_in, validate

# ---------------------------------------------------------------------------
# MOCK data shared across tests
# ---------------------------------------------------------------------------

# MOCK source text
SOURCE = (
    "In aged mice, daily coffee was associated with a lower incidence of dementia. "
    "The effect was 15% in the treated group."
)
SOURCES: dict[str, str] = {"d2": SOURCE}

# Base values for a default Finding — all MOCK
BASE: dict = {
    "type": "causality_strengthened",
    "color": "changed",
    "post_span": Span(start=7, end=15),
    "source_doc": "d2",
    "source_quote": "was associated with a lower incidence of",
    "source_quote_verified": False,
    "post_quote": "prevents",
    "explanation": "Observational association reported; the post states causation.",
    "context_note": None,
    "anchor_reason": None,
}


def make(**changes) -> Finding:
    """Build a Finding from BASE, overriding with *changes*."""
    return Finding(**{**BASE, **changes})


# ---------------------------------------------------------------------------
# Criterion: numbers_in
# ---------------------------------------------------------------------------

def test_numbers_in_mixed():
    # MOCK text
    result = numbers_in("up to 30% of 1,200 adults, 2.5 times")
    assert result == {"30", "1,200", "2.5"}


def test_numbers_in_no_numbers():
    assert numbers_in("no numbers") == set()


# ---------------------------------------------------------------------------
# Criterion: a quote in the source is verified
# ---------------------------------------------------------------------------

def test_verified_quote_in_source():
    result = validate([make()], SOURCES)
    assert len(result) == 1
    assert result[0] == make(source_quote_verified=True)


# ---------------------------------------------------------------------------
# Criterion: normalization
# ---------------------------------------------------------------------------

def test_normalization_double_space_and_newline():
    # MOCK: two spaces and a real newline in the source quote
    result = validate(
        [make(source_quote="was  associated with a lower\nincidence of")],
        SOURCES,
    )
    assert len(result) == 1
    assert result[0].source_quote_verified is True


def test_normalization_beginning_of_source():
    result = validate([make(source_quote="In aged mice, daily coffee")], SOURCES)
    assert len(result) == 1
    assert result[0].source_quote_verified is True


def test_normalization_curly_apostrophe():
    # MOCK source text with curly apostrophe; quote uses straight apostrophe
    curly_source = "In aged mice, don\u2019t ignore the effect."  # MOCK
    result = validate(
        [make(source_doc="d3", source_quote="don't")],
        {"d3": curly_source},
    )
    assert len(result) == 1
    assert result[0].source_quote_verified is True


# ---------------------------------------------------------------------------
# Criterion: a quote not in the source is downgraded
# ---------------------------------------------------------------------------

def test_not_found_downgraded():
    result = validate([make(source_quote="was proven to prevent")], SOURCES)
    assert len(result) == 1
    f = result[0]
    assert f.color == "not_found"
    assert f.source_quote_verified is False
    assert f.explanation is None
    assert f.context_note is None
    assert f.anchor_reason is None
    # Unchanged fields
    assert f.type == BASE["type"]
    assert f.post_span == BASE["post_span"]
    assert f.post_quote == BASE["post_quote"]
    assert f.source_doc == BASE["source_doc"]
    assert f.source_quote == "was proven to prevent"


def test_not_found_case_sensitive():
    # MOCK: capital W. Until 2026-12-01 this was downgraded to not_found. The night branch gives the
    # finding the source's own wording instead, because the words are in the source.
    result = validate([make(source_quote="Was associated with")], SOURCES)
    assert len(result) == 1
    assert result[0].color == "changed"
    assert result[0].source_quote == "was associated with"
    assert result[0].source_quote_verified is True


# ---------------------------------------------------------------------------
# Criterion: omission not found is dropped; omission found is kept
# ---------------------------------------------------------------------------

def test_omission_not_found_dropped():
    f = make(
        type="population_omitted",
        source_quote="in elderly mice",
        anchor_reason="omission",
        context_note="Study population: mice.",
        explanation=None,
    )
    assert validate([f], SOURCES) == []


def test_omission_found_kept_with_anchor_reason():
    f = make(
        type="population_omitted",
        source_quote="In aged mice",
        anchor_reason="omission",
        context_note="Study population: mice.",
        explanation=None,
    )
    result = validate([f], SOURCES)
    assert len(result) == 1
    out = result[0]
    assert out.source_quote_verified is True
    assert out.anchor_reason == "omission"
    assert out.context_note == "Study population: mice."


# ---------------------------------------------------------------------------
# Criterion: contradiction not found → not_found, not contradicts
# ---------------------------------------------------------------------------

def test_contradiction_not_found_becomes_not_found():
    result = validate(
        [make(type="direction_contradicted", color="contradicts", source_quote="had no effect on")],
        SOURCES,
    )
    assert len(result) == 1
    assert result[0].color == "not_found"


# ---------------------------------------------------------------------------
# Criterion: unknown source → dropped
# ---------------------------------------------------------------------------

def test_unknown_source_dropped():
    assert validate([make(source_doc="d9")], SOURCES) == []


# ---------------------------------------------------------------------------
# Criterion: time_mismatch → dropped regardless of quote presence
# ---------------------------------------------------------------------------

def test_time_mismatch_quote_in_source_dropped():
    # Quote IS in the source; still dropped
    result = validate(
        [make(type="stale_presented_as_new", color="time_mismatch", source_quote="In aged mice")],
        SOURCES,
    )
    assert result == []


def test_time_mismatch_quote_not_in_source_dropped():
    # Quote is NOT in the source; also dropped (not downgraded)
    result = validate(
        [make(type="stale_presented_as_new", color="time_mismatch", source_quote="not in it")],
        SOURCES,
    )
    assert result == []


# ---------------------------------------------------------------------------
# Criterion: contradicted quantities
# ---------------------------------------------------------------------------

def test_quantity_contradicted_different_numbers_kept():
    # post_quote "50%" vs source "15%" — different → kept, verified
    result = validate(
        [make(type="quantity_contradicted", color="contradicts",
              source_quote="The effect was 15%", post_quote="50%")],
        SOURCES,
    )
    assert len(result) == 1
    assert result[0].source_quote_verified is True
    assert result[0].color == "contradicts"


def test_quantity_contradicted_equal_numbers_dropped():
    # post_quote "15%" vs source "15%" — equal → dropped
    assert validate(
        [make(type="quantity_contradicted", color="contradicts",
              source_quote="The effect was 15%", post_quote="15%")],
        SOURCES,
    ) == []


def test_quantity_contradicted_no_number_in_post_dropped():
    # post_quote has no number → dropped
    assert validate(
        [make(type="quantity_contradicted", color="contradicts",
              source_quote="The effect was 15%", post_quote="a large effect")],
        SOURCES,
    ) == []


def test_quantity_contradicted_post_quote_none_dropped():
    # post_quote=None → dropped
    assert validate(
        [make(type="quantity_contradicted", color="contradicts",
              source_quote="The effect was 15%", post_quote=None)],
        SOURCES,
    ) == []


def test_quantity_contradicted_no_number_in_source_dropped():
    # Source quote in source but has no number → dropped
    assert validate(
        [make(type="quantity_contradicted", color="contradicts",
              source_quote="The effect was", post_quote="50%")],
        SOURCES,
    ) == []


def test_quantity_contradicted_sets_differ_subset_kept():
    # MOCK source: "The effect was 15% in women and 40% in men."
    # source_quote has both "15%" and "40%"; post_quote "15%" is in source set
    # but sets differ → kept. Night branch 2026-12-01 (Claude): kept, but shown as "changed": the post's
    # number is in the source quote, so no contradiction is confirmed by the numbers.
    mock_source2 = "MOCK: The effect was 15% in women and 40% in men."  # MOCK
    result = validate(
        [make(
            type="quantity_contradicted",
            color="contradicts",
            source_doc="d2",
            source_quote="The effect was 15% in women and 40% in men",
            post_quote="15%",
        )],
        {"d2": mock_source2},
    )
    assert len(result) == 1
    assert result[0].source_quote_verified is True
    assert result[0].color == "changed"


# ---------------------------------------------------------------------------
# Criterion: other types are not checked for numbers
# ---------------------------------------------------------------------------

def test_other_type_not_checked_for_numbers():
    # quantity_altered with equal numbers in both sides → kept (not dropped)
    result = validate(
        [make(type="quantity_altered",
              source_quote="The effect was 15%", post_quote="15%")],
        SOURCES,
    )
    assert len(result) == 1
    assert result[0].source_quote_verified is True


# ---------------------------------------------------------------------------
# Criterion: order and several findings
# ---------------------------------------------------------------------------

def test_order_and_several_findings():
    findings = [
        make(),                                                           # verified
        make(source_doc="d9"),                                            # unknown → dropped
        make(source_quote="not in it"),                                   # not found → downgraded
        make(type="stale_presented_as_new", color="time_mismatch"),       # time mismatch → dropped
        make(source_quote="In aged mice"),                                # verified
    ]
    result = validate(findings, SOURCES)
    assert len(result) == 3
    # First: verified
    assert result[0].source_quote_verified is True
    assert result[0].source_quote == BASE["source_quote"]
    # Second: downgraded
    assert result[1].color == "not_found"
    assert result[1].source_quote_verified is False
    # Third: verified
    assert result[2].source_quote_verified is True
    assert result[2].source_quote == "In aged mice"


# ---------------------------------------------------------------------------
# Criterion: input is not changed
# ---------------------------------------------------------------------------

def test_input_not_mutated():
    findings = [
        make(),
        make(source_doc="d9"),
        make(source_quote="not in it"),
        make(type="stale_presented_as_new", color="time_mismatch"),
        make(source_quote="In aged mice"),
    ]
    # Capture snapshots before
    before = [f.model_dump() for f in findings]

    validate(findings, SOURCES)

    assert len(findings) == 5
    for orig, after_dump in zip(before, [f.model_dump() for f in findings]):
        assert orig == after_dump


# ---------------------------------------------------------------------------
# Criterion: empty input
# ---------------------------------------------------------------------------

def test_empty_input_empty_sources():
    assert validate([], SOURCES) == []
    assert validate([], {}) == []


# ---------------------------------------------------------------------------
# Criterion: deterministic
# ---------------------------------------------------------------------------

def test_deterministic():
    findings = [
        make(),
        make(source_quote="not in it"),
        make(source_quote="In aged mice"),
    ]
    r1 = validate(findings, SOURCES)
    r2 = validate(findings, SOURCES)
    assert r1 == r2


# ---------------------------------------------------------------------------
# Criterion: no forbidden strings in validate.py
# ---------------------------------------------------------------------------

def test_no_forbidden_strings_in_validate():
    validate_path = Path(__file__).resolve().parent.parent / "app" / "validate.py"
    source = validate_path.read_text(encoding="utf-8")
    assert "print(" not in source
    assert "import logging" not in source
    assert "import httpx" not in source
    assert "import socket" not in source


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): "matches source" findings
# ---------------------------------------------------------------------------


def test_match_with_verbatim_quote_is_verified():
    """MOCK: a 'matches' finding whose quote is in the source is kept and verified."""
    f = make(type="matches_source", color="matches", post_quote="coffee and dementia",
             source_quote="daily coffee was associated with a lower incidence of dementia")
    out = validate([f], SOURCES)
    assert len(out) == 1 and out[0].source_quote_verified is True and out[0].color == "matches"


def test_match_without_verbatim_quote_is_dropped():
    """MOCK: an unproven match is never shown, not even as 'not found'."""
    f = make(type="matches_source", color="matches", source_quote="MOCK words that are not in the source")
    assert validate([f], SOURCES) == []


def test_match_with_a_number_missing_from_the_quote_is_dropped():
    """MOCK: the post says 50%, the quoted source sentence says 15%: no match."""
    f = make(type="matches_source", color="matches", post_quote="a 50% effect",
             source_quote="The effect was 15% in the treated group.")
    assert validate([f], SOURCES) == []
    ok = make(type="matches_source", color="matches", post_quote="a 15% effect",
              source_quote="The effect was 15% in the treated group.")
    assert len(validate([ok], SOURCES)) == 1


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): repairing a quote, never inventing one
# ---------------------------------------------------------------------------


def test_quote_with_other_letter_case_gets_the_source_wording():
    """MOCK: 'in aged mice, daily coffee' is in the source as 'In aged mice, daily coffee'."""
    f = make(source_quote="in aged mice, daily coffee was associated")
    out = validate([f], SOURCES)
    assert len(out) == 1 and out[0].source_quote_verified is True and out[0].color == "changed"
    assert out[0].source_quote == "In aged mice, daily coffee was associated"


def test_quote_cut_short_with_an_ellipsis_is_trimmed():
    """MOCK: the model ended the quote with '...'; the part before it is in the source."""
    f = make(source_quote="daily coffee was associated with a lower ...")
    out = validate([f], SOURCES)
    assert out[0].source_quote == "daily coffee was associated with a lower" and out[0].source_quote_verified is True
    short = make(source_quote="daily coffee...")
    assert validate([short], SOURCES)[0].color == "not_found"


def test_quote_from_another_document_is_attributed_to_it():
    """MOCK: the finding names d2, but only d1 has the words."""
    texts = {"d2": SOURCE, "d1": "MOCK article. Coffee drinkers were followed for ten years in this cohort."}
    f = make(source_quote="Coffee drinkers were followed for ten years")
    out = validate([f], texts)
    assert out[0].source_doc == "d1" and out[0].source_quote_verified is True


def test_quote_that_is_nowhere_is_still_downgraded():
    """MOCK: nothing is repaired when no document has the words."""
    f = make(source_quote="MOCK words that no document has at all")
    out = validate([f], SOURCES)
    assert out[0].color == "not_found" and out[0].source_quote_verified is False


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): only a contradicted quantity may be Coral
# ---------------------------------------------------------------------------


def test_unconfirmable_contradiction_is_shown_as_changed():
    """MOCK: a 'fact_contradicted' finding cannot be confirmed by numbers, so it is not shown as Coral."""
    f = make(type="fact_contradicted", color="contradicts")
    out = validate([f], SOURCES)
    assert len(out) == 1 and out[0].color == "changed" and out[0].type == "fact_contradicted"
    assert out[0].source_quote_verified is True


def test_contradicted_quantity_with_distinct_numbers_stays_coral():
    """MOCK: the post says 50%, the source 15%: the contradiction is confirmed and stays Coral."""
    f = make(type="quantity_contradicted", color="contradicts", post_quote="a 50% effect",
             source_quote="The effect was 15% in the treated group.")
    out = validate([f], SOURCES)
    assert len(out) == 1 and out[0].color == "contradicts"


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): "presented as new" is kept only when the dates confirm it
# ---------------------------------------------------------------------------

STALE = dict(type="stale_presented_as_new", color="time_mismatch", post_quote="A brand-new study",
             source_quote="daily coffee was associated with a lower incidence of dementia")


def test_stale_finding_confirmed_by_dates_is_kept_with_a_dated_note():
    """MOCK: the source is dated 2023-03-14 and the check is on 2026-12-01."""
    out = validate([make(**STALE)], SOURCES, {"d2": "2023-03-14"}, "2026-12-01")
    assert len(out) == 1
    f = out[0]
    assert f.color == "time_mismatch" and f.source_quote_verified is True
    assert f.explanation == ("The source is dated 2023-03-14, more than a year before this check (2026-12-01). "
                             "The post's wording presents it as new; the date of the post itself is not known "
                             "to this check.")


def test_stale_finding_without_dates_is_dropped():
    """MOCK: no dates, as before the night branch."""
    assert validate([make(**STALE)], SOURCES) == []
    assert validate([make(**STALE)], SOURCES, {}, "2026-12-01") == []
    assert validate([make(**STALE)], SOURCES, {"d2": "not a date"}, "2026-12-01") == []


def test_stale_finding_with_a_recent_source_is_dropped():
    """MOCK: the source is eleven months old."""
    assert validate([make(**STALE)], SOURCES, {"d2": "2026-01-10"}, "2026-12-01") == []


def test_stale_finding_needs_a_word_that_presents_it_as_new():
    """MOCK: the quoted words of the post do not say 'new'."""
    f = make(**{**STALE, "post_quote": "A study shows"})
    assert validate([f], SOURCES, {"d2": "2023-03-14"}, "2026-12-01") == []


def test_stale_finding_needs_a_verbatim_quote():
    """MOCK: a time-mismatch finding whose quote is not in the source is dropped, not downgraded."""
    f = make(**{**STALE, "source_quote": "MOCK words that are not in the source at all"})
    assert validate([f], SOURCES, {"d2": "2023-03-14"}, "2026-12-01") == []


def test_superseded_type_is_still_dropped():
    """MOCK: only 'stale_presented_as_new' can be confirmed by dates."""
    f = make(**{**STALE, "type": "superseded_presented_as_current"})
    assert validate([f], SOURCES, {"d2": "2023-03-14"}, "2026-12-01") == []


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): fixes after an independent review of the branch
# ---------------------------------------------------------------------------


def test_stale_finding_is_not_moved_to_another_document():
    """MOCK: the date of d2 confirms the finding, but its quote is only in d1: dropped, not re-attributed."""
    texts = {"d1": "MOCK article. A fresh look at naps and memory in adults.", "d2": SOURCE}
    f = make(**{**STALE, "source_quote": "A fresh look at naps and memory in adults"})
    assert validate([f], texts, {"d2": "2023-03-14", "d1": "2026-11-20"}, "2026-12-01") == []


@pytest.mark.parametrize("post_quote", ["A New Zealand study", "just 20 minutes a day", "the New England Journal",
                                        "a study out today"])
def test_stale_finding_needs_a_word_that_presents_the_finding_as_new(post_quote):
    """MOCK: a name with 'New', 'just' and 'today' do not present a finding as new."""
    f = make(**{**STALE, "post_quote": post_quote})
    assert validate([f], SOURCES, {"d2": "2023-03-14"}, "2026-12-01") == []


@pytest.mark.parametrize("post_quote", ["A new study", "New research shows", "the latest trial", "a recent paper"])
def test_stale_finding_is_kept_for_words_that_present_it_as_new(post_quote):
    f = make(**{**STALE, "post_quote": post_quote})
    assert len(validate([f], SOURCES, {"d2": "2023-03-14"}, "2026-12-01")) == 1


def test_contradicted_quantity_whose_number_is_in_the_source_quote_is_not_coral():
    """MOCK: the post says 70 percent, and the source quote has 70 too (70 percent of 120 participants):
    the numbers confirm no contradiction, so the finding is shown as changed, never as contradicted."""
    source = "MOCK: The effect was seen in 70 percent of the 120 participants."
    f = make(type="quantity_contradicted", color="contradicts", post_quote="by 70 percent",
             source_quote="seen in 70 percent of the 120 participants")
    out = validate([f], {"d2": source})
    assert [x.color for x in out] == ["changed"]
