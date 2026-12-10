"""Read a study's abstract through OpenAlex DOI lookup.

Standard library, pydantic and app modules only.
No print, no logging, no file I/O, no cache.
"""

from __future__ import annotations

import re
from typing import Any, Callable, Mapping, Optional, Sequence

from pydantic import BaseModel

from app.openalex import OPENALEX_API, JsonGet, openalex_headers

STUDY_LOOKUP_TIMEOUT_SECONDS = 10.0
DOI_SHAPE = re.compile(r"10\.\d{4,9}/\S+")

_TAG_RE = re.compile(r"<[^>]*>")
_WS_RE = re.compile(r"\s+")


class StudyText(BaseModel):
    model_config = {"extra": "forbid"}

    text: str
    published_at: str


StudyReader = Callable[[str], Optional[StudyText]]  # doi -> StudyText, or None


def abstract_from_inverted_index(index: Mapping[str, Sequence[int]]) -> str:
    """Rebuild an abstract from an OpenAlex abstract_inverted_index.

    Keys are words; values are lists of integer positions.
    Returns "" for an empty index or one that collapses to empty after cleanup.
    """
    pairs: list[tuple[int, int, str]] = []  # (position, insertion_order, word)
    for order, (word, positions) in enumerate(index.items()):
        if not isinstance(word, str):
            continue
        if not isinstance(positions, list):
            continue
        for pos in positions:
            if isinstance(pos, bool) or not isinstance(pos, int):
                continue
            pairs.append((pos, order, word))

    pairs.sort(key=lambda t: (t[0], t[1]))
    raw = " ".join(w for _, _, w in pairs)
    # Remove HTML/XML tags
    raw = _TAG_RE.sub(" ", raw)
    # Collapse whitespace
    raw = _WS_RE.sub(" ", raw).strip()
    return raw


def resolve_study(
    doi: str, get_json: JsonGet, api_key: Optional[str]
) -> Optional[StudyText]:
    """Return StudyText for the DOI, or None. Never raises."""
    # Validate DOI before making any network call
    if not isinstance(doi, str):
        return None
    if DOI_SHAPE.fullmatch(doi) is None:
        return None
    if "?" in doi or "#" in doi or ".." in doi:
        return None

    url = OPENALEX_API + "/works/doi:" + doi
    status, data = get_json(url, openalex_headers(api_key), STUDY_LOOKUP_TIMEOUT_SECONDS)

    if status != 200:
        return None
    if not isinstance(data, dict):
        return None

    aii = data.get("abstract_inverted_index")
    if not isinstance(aii, dict) or not aii:
        return None

    text = abstract_from_inverted_index(aii)
    if not text:
        return None

    pub_date = data.get("publication_date")
    published_at = pub_date if isinstance(pub_date, str) else ""
    return StudyText(text=text, published_at=published_at)


def openalex_study_reader(get_json: JsonGet, api_key: Optional[str]) -> StudyReader:
    """Return a StudyReader bound to get_json and api_key. Makes no call."""
    return lambda doi: resolve_study(doi, get_json, api_key)
