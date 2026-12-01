"""Pure, deterministic functions for verbatim-quote checking and span offsets.

No I/O, no logging, no global state.  Standard library + app.schemas only.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Optional

from app.schemas import Finding, Span


def normalize_text(text: str) -> str:
    """Return a normalised copy of *text* for substring comparison only.

    Steps (applied in order):
    1. Unicode NFC (not NFKC — superscripts/subscripts are preserved).
    2. Curly quotes → straight quotes; en/em dashes → hyphen-minus.
    3. Every run of whitespace (including U+00A0) → single space; strip ends.
    Case and punctuation are kept.
    """
    # 1. NFC
    result = unicodedata.normalize("NFC", text)
    # 2a. Curly single quotes → apostrophe/straight quote
    result = result.replace("\u2018", "'").replace("\u2019", "'")
    # 2b. Curly double quotes → straight double quote
    result = result.replace("\u201C", '"').replace("\u201D", '"')
    # 2c. En dash / Em dash → hyphen-minus
    result = result.replace("\u2013", "-").replace("\u2014", "-")
    # 3. Runs of whitespace (all Unicode whitespace, including U+00A0, U+2003, etc.) → single space; strip
    result = re.sub(r"\s+", " ", result).strip()
    return result


def quote_in_source(quote: str, source_text: str) -> bool:
    """Return True iff the normalised quote is a non-empty substring of the normalised source."""
    norm_quote = normalize_text(quote)
    if not norm_quote:
        return False
    return norm_quote in normalize_text(source_text)


def quote_in_source_any_case(quote: str, source_text: str) -> bool:
    """Return True iff the normalised quote, compared without regard to letter case,
    is a non-empty substring of the normalised source."""
    norm_quote = normalize_text(quote)
    if not norm_quote:
        return False
    return norm_quote.casefold() in normalize_text(source_text).casefold()



ELLIPSES = ("...", "\u2026")
MIN_REPAIRED_QUOTE = 20   # characters: a shorter repaired quote proves too little


def source_wording(quote: str, source_text: str) -> Optional[str]:
    """Return the source's own wording of *quote*, or None when the source does not have it.

    The quote is accepted when, after normalisation, it is in the source as written or with other
    letter case. A model often ends a long quote with an ellipsis: then the part before it is used,
    if it is long enough. The returned text is cut from the normalised source, so it is verbatim.
    """
    norm_source = normalize_text(source_text)
    wanted = normalize_text(quote)
    trimmed = False
    for mark in ELLIPSES:
        if wanted.endswith(mark):
            wanted = wanted[: -len(mark)].rstrip()
            trimmed = True
    if not wanted or (trimmed and len(wanted) < MIN_REPAIRED_QUOTE):
        return None
    at = norm_source.find(wanted)
    if at == -1:
        low_source, low_wanted = norm_source.lower(), wanted.lower()
        if len(low_source) != len(norm_source) or len(low_wanted) != len(wanted):
            return None
        at = low_source.find(low_wanted)
    if at == -1:
        return None
    return norm_source[at : at + len(wanted)]


def find_span(text: str, quote: str, occurrence: int = 0) -> Optional[Span]:
    """Find *quote* in *text* exactly and return a code-point Span.

    Matches are found left-to-right without overlap.  *occurrence* is the
    zero-based index of the desired match.
    Returns None for an empty quote, a negative occurrence, or no such match.
    """
    if not quote or occurrence < 0:
        return None
    start = 0
    for _ in range(occurrence + 1):
        idx = text.find(quote, start)
        if idx == -1:
            return None
        found_start = idx
        start = idx + len(quote)  # next search starts after this match
    return Span(start=found_start, end=found_start + len(quote))


def utf16_span(text: str, span: Span) -> Span:
    """Convert a code-point Span on *text* to UTF-16 code-unit offsets.

    Characters above U+FFFF (supplementary planes) each occupy two UTF-16
    code units.  Raises ValueError when the span is out of range for *text*.
    """
    if not (0 <= span.start <= span.end <= len(text)):
        raise ValueError(
            f"Span({span.start}, {span.end}) is not valid for text of length {len(text)}"
        )

    def _utf16_len(s: str) -> int:
        return sum(2 if ord(ch) > 0xFFFF else 1 for ch in s)

    prefix_start = _utf16_len(text[: span.start])
    prefix_end = prefix_start + _utf16_len(text[span.start : span.end])
    return Span(start=prefix_start, end=prefix_end)


def verify_finding(finding: Finding, source_text: str) -> Finding:
    """Return a copy of *finding* with source_quote_verified set appropriately.

    The input *finding* is never mutated.
    """
    return finding.model_copy(
        update={"source_quote_verified": quote_in_source(finding.source_quote, source_text)}
    )
