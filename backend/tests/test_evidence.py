"""Tests for backend/app/evidence.py — one test per acceptance criterion.

All text content in this file is MOCK (fictional) data.
Paths are resolved relative to this file so the tests work regardless of
the working directory.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.evidence import (
    SHORT_DOC_CHARS,
    TOP_K,
    Passage,
    bm25_scores,
    select_evidence,
    split_passages,
    tokenize,
)

_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_EVIDENCE_PATH = _BACKEND_DIR / "app" / "evidence.py"


# ---------------------------------------------------------------------------
# Criterion: Tokens
# ---------------------------------------------------------------------------


def test_tokenize_basic():
    # MOCK input
    assert tokenize("Coffee prevents Alzheimer's, 2024!") == [
        "coffee",
        "prevents",
        "alzheimer",
        "s",
        "2024",
    ]


def test_tokenize_unicode_études():
    # MOCK input — unicode casefold
    assert tokenize("Études ÉTUDES") == ["études", "études"]


def test_tokenize_unicode_strasse():
    # MOCK input — German sharp-s casefolds to "ss" giving "strasse"
    assert tokenize("Straße STRASSE") == ["strasse", "strasse"]


def test_tokenize_empty():
    assert tokenize("") == []


# ---------------------------------------------------------------------------
# Criterion: BM25 value
# ---------------------------------------------------------------------------


def test_bm25_known_values():
    # MOCK documents
    docs = [
        ["coffee", "in", "mice"],
        ["coffee", "and", "tea", "daily"],
        ["sleep", "report"],
    ]
    result = bm25_scores(["coffee", "mice"], docs)
    assert result == pytest.approx([1.4508328822574619, 0.4086988080397701, 0.0], abs=1e-9)


# ---------------------------------------------------------------------------
# Criterion: BM25 edge cases
# ---------------------------------------------------------------------------


def test_bm25_empty_docs():
    assert bm25_scores(["x"], []) == []


def test_bm25_all_empty_docs():
    # avgdl == 0 → all scores 0.0
    assert bm25_scores(["x"], [[], []]) == [0.0, 0.0]


def test_bm25_duplicate_query_term():
    # MOCK documents — same as criterion above
    docs = [
        ["coffee", "in", "mice"],
        ["coffee", "and", "tea", "daily"],
        ["sleep", "report"],
    ]
    result_single = bm25_scores(["coffee"], docs)
    result_double = bm25_scores(["coffee", "coffee"], docs)
    assert result_single == pytest.approx(result_double, abs=1e-9)


# ---------------------------------------------------------------------------
# Criterion: Paragraphs
# ---------------------------------------------------------------------------


def test_split_passages_paragraphs():
    # MOCK text — two blank-line separated paragraphs
    text = "  First para.\n\nSecond\npara.\n \n\n Third.  "
    spans = split_passages(text)
    assert spans == [(2, 13), (15, 27), (32, 38)]


def test_split_passages_single_newline_no_break():
    # A single newline does not end a paragraph
    text = "MOCK line one\nMOCK line two"
    spans = split_passages(text)
    assert len(spans) == 1
    assert spans[0] == (0, len(text))


def test_split_passages_unicode_whitespace_trim():
    # MOCK text — paragraphs surrounded by Unicode non-breaking space (U+00A0)
    # and ideographic space (U+3000); trim must use isspace(), not an ASCII set.
    nbsp = "\u00a0"
    idsp = "\u3000"
    # paragraph 1: surrounded by Unicode spaces, should trim to "Hello"
    # paragraph 2: surrounded by ideographic space, should trim to "World"
    text = nbsp + "Hello" + nbsp + "\n\n" + idsp + "World" + idsp
    spans = split_passages(text)
    assert len(spans) == 2
    assert text[spans[0][0]:spans[0][1]] == "Hello"
    assert text[spans[1][0]:spans[1][1]] == "World"


# ---------------------------------------------------------------------------
# Criterion: Windows
# ---------------------------------------------------------------------------


def test_split_passages_windows_2500():
    # MOCK long text — 2500 'a' characters, no whitespace
    text = "a" * 2500
    spans = split_passages(text)
    assert spans == [(0, 1200), (1000, 2200), (2000, 2500)]


def test_split_passages_windows_2200():
    # MOCK — 2200 'a' characters: last window ends exactly at 2200
    text = "a" * 2200
    spans = split_passages(text)
    assert spans == [(0, 1200), (1000, 2200)]


def test_split_passages_windows_exactly_1200():
    # MOCK — exactly PASSAGE_CHARS: single passage
    text = "a" * 1200
    spans = split_passages(text)
    assert spans == [(0, 1200)]


def test_split_passages_windows_mixed():
    # MOCK — "ab\n\n" prefix then 2500 'a' characters
    text = "ab\n\n" + "a" * 2500
    spans = split_passages(text)
    assert spans == [(0, 2), (4, 1204), (1004, 2204), (2004, 2504)]


# ---------------------------------------------------------------------------
# Criterion: Short document
# ---------------------------------------------------------------------------


def test_select_evidence_short_100_chars():
    # MOCK short text — exactly 100 characters
    text = "M" * 100
    result = select_evidence("anything", "d1", text)
    assert len(result) == 1
    p = result[0]
    assert p.doc_id == "d1"
    assert p.start == 0
    assert p.end == 100
    assert p.text == text
    assert p.score is None


def test_select_evidence_short_no_matching_claim():
    # MOCK — claim shares no word with text; short doc still returns whole text
    text = "z" * 100
    result = select_evidence("MOCK unrelated claim xyz", "d1", text)
    assert len(result) == 1
    assert result[0].score is None


def test_select_evidence_short_exact_limit():
    # MOCK — text of exactly SHORT_DOC_CHARS characters
    text = "M" * SHORT_DOC_CHARS
    result = select_evidence("anything", "d1", text)
    assert len(result) == 1
    p = result[0]
    assert p.start == 0
    assert p.end == SHORT_DOC_CHARS
    assert p.text == text
    assert p.score is None


# ---------------------------------------------------------------------------
# Criterion: Blank input
# ---------------------------------------------------------------------------


def test_select_evidence_empty_string():
    assert select_evidence("coffee", "d1", "") == []


def test_select_evidence_blank_whitespace():
    assert select_evidence("coffee", "d1", "   \n ") == []


def test_select_evidence_k_zero_short():
    text = "MOCK " * 10
    assert select_evidence("coffee", "d1", text, k=0) == []


def test_select_evidence_k_zero_long():
    # MOCK long text — use a text where the claim matches so k=0 is the only
    # reason for returning [].  First confirm the default k gives a result.
    source_text, _ = _make_long_ranked_text()
    assert len(source_text) > SHORT_DOC_CHARS
    # Sanity: default k returns a non-empty result (the claim does match)
    assert select_evidence("Coffee prevents memory loss", "d2", source_text) != []
    # k=0 must return [] regardless of matches
    assert select_evidence("Coffee prevents memory loss", "d2", source_text, k=0) == []


# ---------------------------------------------------------------------------
# Criterion: A long document is ranked
# ---------------------------------------------------------------------------


def _make_long_ranked_text() -> tuple[str, str]:
    """Return (source_text, target_paragraph) for the ranked long-doc criterion."""
    # MOCK paragraphs
    filler = ("Sleep research report. " * 60).rstrip()
    target = "In mice, daily coffee was linked to a lower risk of memory loss."
    paragraphs = [filler, filler, filler, target, filler, filler]
    source_text = "\n\n".join(paragraphs)
    return source_text, target


def test_select_evidence_long_ranked():
    source_text, target = _make_long_ranked_text()
    assert len(source_text) > SHORT_DOC_CHARS

    result = select_evidence("Coffee prevents memory loss", "d2", source_text)
    assert len(result) == 1
    p = result[0]
    assert p.text == target
    assert p.text == source_text[p.start:p.end]
    assert p.score is not None and p.score > 0


# ---------------------------------------------------------------------------
# Criterion: Top k, then document order
# ---------------------------------------------------------------------------


def _para(n: int) -> str:
    """MOCK paragraph: n 'coffee' words then (150-n) 'filler' words, 150 total."""
    return ("coffee " * n + "filler " * (150 - n)).strip()


def _make_topk_text() -> str:
    """MOCK — 8 paragraphs, each 150 words / 1049 chars; total 8406 chars."""
    paras = [_para(0)] * 8
    # Paragraphs 1, 3, 5, 7 (0-based) have different coffee counts
    paras[1] = _para(1)
    paras[3] = _para(4)
    paras[5] = _para(2)
    paras[7] = _para(3)
    return "\n\n".join(paras)


def test_topk_text_dimensions():
    # Verify the structure assumptions from the criterion
    text = _make_topk_text()
    assert len(text) == 8406
    assert len(text) > SHORT_DOC_CHARS


def test_select_evidence_topk_default():
    text = _make_topk_text()
    result = select_evidence("coffee", "d2", text)
    assert len(result) == TOP_K  # 3
    starts = [p.start for p in result]
    assert starts == [3153, 5255, 7357]


def test_select_evidence_topk_k1():
    text = _make_topk_text()
    result = select_evidence("coffee", "d2", text, k=1)
    assert len(result) == 1
    assert result[0].start == 3153


def test_select_evidence_topk_k10():
    text = _make_topk_text()
    result = select_evidence("coffee", "d2", text, k=10)
    assert len(result) == 4
    starts = [p.start for p in result]
    assert starts == [1051, 3153, 5255, 7357]


# ---------------------------------------------------------------------------
# Criterion: Equal scores
# ---------------------------------------------------------------------------


def test_select_evidence_equal_scores_tiebreak():
    # MOCK — 8 paragraphs; paragraphs 2 and 4 are para(1), rest para(0)
    paras = [_para(0)] * 8
    paras[2] = _para(1)
    paras[4] = _para(1)
    text = "\n\n".join(paras)
    assert len(text) > SHORT_DOC_CHARS

    result = select_evidence("coffee", "d2", text, k=1)
    assert len(result) == 1
    assert result[0].start == 2102


# ---------------------------------------------------------------------------
# Criterion: No match
# ---------------------------------------------------------------------------


def test_select_evidence_no_match_long():
    # MOCK — long text with no word matching the claim
    text = ("zzz yyy www vvv uuu ttt. " * 300)
    assert len(text) > SHORT_DOC_CHARS
    result = select_evidence("MOCK-coffee-claim", "d1", text)
    assert result == []


def test_select_evidence_claim_no_words():
    text = ("zzz yyy www. " * 500)
    assert len(text) > SHORT_DOC_CHARS
    result = select_evidence("!!!", "d1", text)
    assert result == []


# ---------------------------------------------------------------------------
# Criterion: Passages hold the source text unchanged
# ---------------------------------------------------------------------------


def test_passages_text_matches_slice_long():
    source_text, _ = _make_long_ranked_text()
    result = select_evidence("Coffee prevents memory loss", "d2", source_text)
    for p in result:
        assert p.text == source_text[p.start:p.end]


def test_passages_text_matches_slice_topk():
    text = _make_topk_text()
    for k in [1, TOP_K, 10]:
        result = select_evidence("coffee", "d2", text, k=k)
        for p in result:
            assert p.text == text[p.start:p.end]


def test_passages_text_matches_slice_equal_scores():
    paras = [_para(0)] * 8
    paras[2] = _para(1)
    paras[4] = _para(1)
    text = "\n\n".join(paras)
    result = select_evidence("coffee", "d2", text, k=1)
    for p in result:
        assert p.text == text[p.start:p.end]


# ---------------------------------------------------------------------------
# Criterion: No claim text in a passage
# ---------------------------------------------------------------------------


def test_no_claim_text_in_passage():
    # MOCK — long text with one paragraph containing "coffee"
    filler = ("sleep report filler text. " * 60).rstrip()
    coffee_para = ("coffee " * 60).rstrip()
    paragraphs = [filler, filler, coffee_para, filler, filler, filler]
    source_text = "\n\n".join(paragraphs)
    assert len(source_text) > SHORT_DOC_CHARS

    claim = "coffee MOCK-MARKER-CLAIM-6e1f"
    result = select_evidence(claim, "d1", source_text)
    # Must return at least one passage (the coffee paragraph matches the claim)
    assert len(result) >= 1, "Expected at least one passage for the coffee paragraph"
    for p in result:
        assert "MOCK-MARKER-CLAIM-6e1f" not in p.model_dump_json()


# ---------------------------------------------------------------------------
# Criterion: Deterministic
# ---------------------------------------------------------------------------


def test_deterministic_long():
    source_text, _ = _make_long_ranked_text()
    r1 = select_evidence("Coffee prevents memory loss", "d2", source_text)
    r2 = select_evidence("Coffee prevents memory loss", "d2", source_text)
    assert r1 == r2


def test_deterministic_topk():
    text = _make_topk_text()
    r1 = select_evidence("coffee", "d2", text)
    r2 = select_evidence("coffee", "d2", text)
    assert r1 == r2


# ---------------------------------------------------------------------------
# Criterion: evidence.py does not contain forbidden strings
# ---------------------------------------------------------------------------


def test_evidence_py_no_forbidden_strings():
    source = _EVIDENCE_PATH.read_text(encoding="utf-8")
    forbidden = [
        "print(",
        "import logging",
        "import random",
        "import httpx",
        "import socket",
        "rank_bm25",
    ]
    for token in forbidden:
        assert token not in source, f"Forbidden string found in evidence.py: {token!r}"
