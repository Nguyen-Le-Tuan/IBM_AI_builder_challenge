"""Validate findings against their source documents.

Pure function: no model, no network, no file I/O.
Standard library + pydantic + app.quotes + app.schemas only.
"""

from __future__ import annotations

import re
from typing import Mapping

from app.quotes import quote_in_source, source_wording
from app.schemas import Finding

NUMBER_PATTERN = r"\d+(?:[.,]\d+)*"


def numbers_in(text: str) -> set[str]:
    """Return every number token in *text* as written (digits with separators)."""
    return set(re.findall(NUMBER_PATTERN, text))


def validate(findings: list[Finding], source_texts: Mapping[str, str]) -> list[Finding]:
    """Return the validated subset of *findings*, each cross-checked against its source.

    *source_texts* maps doc_id → full source text.
    The input list and its Finding objects are never mutated.
    """
    result: list[Finding] = []

    for f in findings:
        # 1. Unknown source — drop.
        if f.source_doc not in source_texts:
            continue

        # 2. Time mismatch — drop (no dates available to verify).
        if f.color == "time_mismatch":
            continue

        # 3. Verbatim check.
        found = quote_in_source(f.source_quote, source_texts[f.source_doc])

        # 3b. Repair, never invent. A quote that differs from the source only in letter case, or that
        #     the model cut short with an ellipsis, is replaced by the source's own wording. A quote
        #     that is in another document of the chain is attributed to that document.
        if not found:
            order = [f.source_doc] + [d for d in source_texts if d != f.source_doc]
            for doc_id in order:
                wording = source_wording(f.source_quote, source_texts[doc_id])
                if wording is not None:
                    f = f.model_copy(update={"source_quote": wording, "source_doc": doc_id})
                    found = True
                    break

        # 4. Not found + omission — drop.
        if not found and f.anchor_reason == "omission":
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

        # 6. Contradicted quantity: check that distinct numbers exist on both sides.
        if f.type == "quantity_contradicted":
            post_numbers = numbers_in(f.post_quote or "")
            source_numbers = numbers_in(f.source_quote)
            if not post_numbers or not source_numbers or post_numbers == source_numbers:
                continue

        # 6b. "Contradicts source" is the costliest label to get wrong (Journal section 5, rule 1), and only
        #     a contradicted quantity can be confirmed here, by its numbers. Any other contradiction the
        #     model reports is shown as "changed": the reader still sees both wordings side by side.
        elif f.color == "contradicts":
            f = f.model_copy(update={"color": "changed"})

        # 7. Verified.
        result.append(f.model_copy(update={"source_quote_verified": True}))

    return result
