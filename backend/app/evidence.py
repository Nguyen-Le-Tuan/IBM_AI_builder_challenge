"""Evidence selection stage: returns the parts of a source document most relevant
to a claim.  Standard library and pydantic only — no network, no model, no file I/O.
"""

from __future__ import annotations

import math
import re
from typing import Optional

from pydantic import BaseModel

SHORT_DOC_CHARS = 6000
PASSAGE_CHARS = 1200
PASSAGE_OVERLAP = 200
TOP_K = 3
BM25_K1 = 1.5
BM25_B = 0.75


class Passage(BaseModel):
    model_config = {"extra": "forbid"}

    doc_id: str
    start: int
    end: int
    text: str
    score: Optional[float] = None


def tokenize(text: str) -> list[str]:
    """Return runs of word characters (letters, digits, underscores) in lower case."""
    return re.findall(r"\w+", text.casefold())


def split_passages(text: str) -> list[tuple[int, int]]:
    """Split *text* into passages and return their (start, end) positions.

    A paragraph break is ``\\n[^\\S\\n]*\\n\\s*``.  Each paragraph is trimmed;
    empty paragraphs are dropped.  Paragraphs <= PASSAGE_CHARS become one passage;
    longer paragraphs are cut into overlapping windows.
    """
    # Find paragraph break positions: \n then optional non-newline whitespace
    # then \n then optional further whitespace.
    break_pattern = re.compile(r"\n[^\S\n]*\n\s*")

    # Build list of raw (start, end) for each paragraph
    segments: list[tuple[int, int]] = []
    prev = 0
    for m in break_pattern.finditer(text):
        segments.append((prev, m.start()))
        prev = m.end()
    segments.append((prev, len(text)))

    spans: list[tuple[int, int]] = []
    for raw_s, raw_e in segments:
        # Trim whitespace (including Unicode whitespace) from both ends
        s = raw_s
        e = raw_e
        while s < e and text[s].isspace():
            s += 1
        while e > s and text[e - 1].isspace():
            e -= 1
        if s >= e:
            continue  # empty after trim

        para_len = e - s
        if para_len <= PASSAGE_CHARS:
            spans.append((s, e))
        else:
            # Sliding windows
            step = PASSAGE_CHARS - PASSAGE_OVERLAP
            win_start = s
            while True:
                win_end = win_start + PASSAGE_CHARS
                if win_end >= e:
                    spans.append((win_start, e))
                    break
                spans.append((win_start, win_end))
                win_start += step

    return spans


def bm25_scores(query: list[str], docs: list[list[str]]) -> list[float]:
    """Return one BM25 score per document for the given query terms."""
    if not docs:
        return []

    n = len(docs)
    lengths = [len(d) for d in docs]
    total = sum(lengths)
    avgdl = total / n if n > 0 else 0.0

    # Deduplicate query terms
    unique_terms = list(dict.fromkeys(query))

    # Pre-compute document frequencies
    df: dict[str, int] = {}
    for t in unique_terms:
        df[t] = sum(1 for d in docs if t in d)

    scores = [0.0] * n
    for i, d in enumerate(docs):
        dl = lengths[i]
        # Count term frequencies in this document
        tf: dict[str, int] = {}
        for token in d:
            if token in df:
                tf[token] = tf.get(token, 0) + 1

        doc_score = 0.0
        for t in unique_terms:
            dft = df.get(t, 0)
            if dft == 0:
                continue
            f = tf.get(t, 0)
            if f == 0:
                continue
            idf = math.log(1 + (n - dft + 0.5) / (dft + 0.5))
            if avgdl == 0:
                # Every document is empty; score stays 0
                continue
            numerator = f * (BM25_K1 + 1)
            denominator = f + BM25_K1 * (1 - BM25_B + BM25_B * dl / avgdl)
            doc_score += idf * numerator / denominator
        scores[i] = doc_score

    return scores


def select_evidence(
    claim_quote: str, doc_id: str, source_text: str, k: int = TOP_K
) -> list[Passage]:
    """Return the passages of *source_text* most relevant to *claim_quote*.

    *claim_quote* is used only for ranking; it is never stored or included in
    any returned passage (D-006).
    """
    if not source_text.strip() or k < 1:
        return []

    # Short document: return whole text as a single passage
    if len(source_text) <= SHORT_DOC_CHARS:
        return [
            Passage(
                doc_id=doc_id,
                start=0,
                end=len(source_text),
                text=source_text,
                score=None,
            )
        ]

    # Long document: split and rank with BM25
    spans = split_passages(source_text)
    query = tokenize(claim_quote)
    passage_tokens = [tokenize(source_text[s:e]) for (s, e) in spans]
    scores = bm25_scores(query, passage_tokens)

    # Keep passages with score > 0, sort by score desc then start asc, keep top k
    scored = [
        (scores[i], spans[i][0], spans[i][1])
        for i in range(len(spans))
        if scores[i] > 0
    ]
    scored.sort(key=lambda x: (-x[0], x[1]))
    top = scored[:k]

    # Return in document order (by start)
    top.sort(key=lambda x: x[1])

    return [
        Passage(
            doc_id=doc_id,
            start=s,
            end=e,
            text=source_text[s:e],
            score=sc,
        )
        for sc, s, e in top
    ]
