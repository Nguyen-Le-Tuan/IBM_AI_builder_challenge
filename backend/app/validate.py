"""Validate findings against their source documents.

Pure function: no model, no network, no file I/O.
Standard library + pydantic + app.quotes + app.schemas only.
"""

from __future__ import annotations

import datetime
import re
from typing import Mapping, Optional

from app.quotes import quote_in_source, source_wording
from app.schemas import Finding

NUMBER_PATTERN = r"\d+(?:[.,]\d+)*"
STALE_TYPE = "stale_presented_as_new"
STALE_DAYS = 365
# Words that present a finding as new. "new" before a capitalised word is a name ("New Zealand",
# "New England Journal"), and "just" or "today" say nothing about the finding's age.
NEW_WORDS = re.compile(
    r"(?i:\b(?:newly|brand-new|latest|recent|recently|breaking|this week|this month)\b)"
    r"|\b[Nn]ew\b(?!\s+[A-Z])"
)


def parse_date(text: str) -> Optional[datetime.date]:
    """Return the date at the start of *text* (YYYY-MM-DD), or None."""
    try:
        return datetime.date.fromisoformat(text.strip()[:10])
    except (ValueError, AttributeError):
        return None


def stale_source_date(
    finding: Finding,
    source_dates: Optional[Mapping[str, str]],
    today: Optional[str],
) -> Optional[datetime.date]:
    """Return the source's date when a 'presented as new' finding is confirmed by the dates, else None.

    Confirmed means: the finding's source has a known date, that date is more than a year before
    *today*, and the quoted words of the post contain a word that presents the finding as new.
    """
    if finding.type != STALE_TYPE or not source_dates or not today:
        return None
    source_date = parse_date(source_dates.get(finding.source_doc, ""))
    now = parse_date(today)
    if source_date is None or now is None:
        return None
    if (now - source_date).days <= STALE_DAYS:
        return None
    if not NEW_WORDS.search(finding.post_quote or ""):
        return None
    return source_date


def numbers_in(text: str) -> set[str]:
    """Return every number token in *text* as written (digits with separators)."""
    return set(re.findall(NUMBER_PATTERN, text))


def validate(
    findings: list[Finding],
    source_texts: Mapping[str, str],
    source_dates: Optional[Mapping[str, str]] = None,
    today: Optional[str] = None,
) -> list[Finding]:
    """Return the validated subset of *findings*, each cross-checked against its source.

    *source_texts* maps doc_id → full source text. *source_dates* maps doc_id → the source's date
    (YYYY-MM-DD) and *today* is the date of the check; a time-mismatch finding is kept only when
    both are given and confirm it.
    The input list and its Finding objects are never mutated.
    """
    result: list[Finding] = []

    for f in findings:
        # 1. Unknown source — drop.
        if f.source_doc not in source_texts:
            continue

        # 2. Time mismatch — kept only when the dates confirm it; then the note states the dates.
        stale_date = None
        if f.color == "time_mismatch":
            stale_date = stale_source_date(f, source_dates, today)
            if stale_date is None:
                continue
            f = f.model_copy(update={
                "explanation": f"The source is dated {stale_date.isoformat()}, more than a year before this check "
                               f"({today[:10]}). The post's wording presents it as new; the date of the post "
                               f"itself is not known to this check.",
            })

        # 3. Verbatim check.
        found = quote_in_source(f.source_quote, source_texts[f.source_doc])

        # 3b. Repair, never invent. A quote that differs from the source only in letter case, or that
        #     the model cut short with an ellipsis, is replaced by the source's own wording. A quote
        #     that is in another document of the chain is attributed to that document.
        if not found:
            # A time-mismatch finding stays with the document whose date confirmed it.
            others = [] if stale_date is not None else [d for d in source_texts if d != f.source_doc]
            order = [f.source_doc] + others
            for doc_id in order:
                wording = source_wording(f.source_quote, source_texts[doc_id])
                if wording is not None:
                    f = f.model_copy(update={"source_quote": wording, "source_doc": doc_id})
                    found = True
                    break

        # 4. Not found + omission — drop. A time-mismatch finding without a verbatim quote too.
        if not found and (f.anchor_reason == "omission" or stale_date is not None):
            continue

        # 4b. "Matches source" needs a verbatim source quote, and no number of the post may be
        #     missing from that quote. Otherwise drop it: an unproven match is never shown.
        if f.color == "matches":
            if not found:
                continue
            if not numbers_in(f.post_quote or "") <= numbers_in(f.source_quote):
                continue

        # 5. Not found: downgrade.
        if not found:
            result.append(
                f.model_copy(
                    update={
                        "color": "not_found",
                        "source_quote_verified": False,
                        "explanation": None,
                        "context_note": None,
                        "anchor_reason": None,
                    }
                )
            )
            continue

        # 6. Contradicted quantity: both sides must have numbers, and not the same ones. It stays
        #    "Contradicts source" only when the post has a number that the source quote does not. When
        #    every number of the post is also in the quote (which has more), no contradiction is
        #    confirmed by the numbers, and the finding is shown as "changed".
        if f.type == "quantity_contradicted":
            post_numbers = numbers_in(f.post_quote or "")
            source_numbers = numbers_in(f.source_quote)
            if not post_numbers or not source_numbers or post_numbers == source_numbers:
                continue
            if post_numbers < source_numbers:
                f = f.model_copy(update={"color": "changed"})

        # 6b. "Contradicts source" is the costliest label to get wrong (Journal section 5, rule 1), and only
        #     a contradicted quantity can be confirmed here, by its numbers. Any other contradiction the
        #     model reports is shown as "changed": the reader still sees both wordings side by side.
        elif f.color == "contradicts":
            f = f.model_copy(update={"color": "changed"})

        # 7. Verified.
        result.append(f.model_copy(update={"source_quote_verified": True}))

    return result
