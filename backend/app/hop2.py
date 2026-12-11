"""Lists hop-2 candidates from a hop-1 page and fetches nothing."""

from __future__ import annotations

import re
import urllib.parse
from typing import Optional

from pydantic import BaseModel

from app.fetch import FetchedPage

DOI_HOSTS = frozenset({"doi.org", "dx.doi.org", "www.doi.org"})
MAX_HOP2_CANDIDATES = 3
_DOI_RE = re.compile(r"10\.[0-9]{4,9}/[^\s?#&]+")

STUDY_CUES = ("published in", "research article", "the study", "journal", "paper")
BACKGROUND_CUES = ("previous", "earlier", "prior", "past", "related", "background", "see also")


class Hop2Candidate(BaseModel):
    model_config = {"extra": "forbid"}

    url: str          # the link's address exactly as in FetchedPage.links
    doi: str          # the DOI in lower case, e.g. "10.5555/mock.42"
    anchor_text: str  # the link's anchor_text, unchanged


def find_doi(url: object) -> Optional[str]:
    """Return the DOI found in url, or None."""
    if not isinstance(url, str):
        return None
    try:
        parts = urllib.parse.urlsplit(url)
        hostname = parts.hostname  # may raise for malformed URLs
    except ValueError:
        return None

    path = urllib.parse.unquote(parts.path)

    if hostname is not None and hostname.lower() in DOI_HOSTS:
        # DOI must start right after the first '/'
        m = _DOI_RE.match(path[1:])
    else:
        m = _DOI_RE.search(path)
        if m is None:
            m = _DOI_RE.search(urllib.parse.unquote(parts.query))

    if m is None:
        return None

    doi = m.group(0).rstrip("./,;:")

    # After stripping, the DOI must still contain '/' with a non-empty suffix
    slash_pos = doi.find("/")
    if slash_pos == -1 or slash_pos == len(doi) - 1:
        return None

    return doi.lower()


def anchor_rank(anchor_text: str) -> int:
    """Return a rank for a DOI link's anchor text: 0=background, 1=neutral, 2=study."""
    for cue in BACKGROUND_CUES:
        if re.search(r"\b" + re.escape(cue) + r"\b", anchor_text, re.IGNORECASE):
            return 0
    for cue in STUDY_CUES:
        if re.search(r"\b" + re.escape(cue) + r"\b", anchor_text, re.IGNORECASE):
            return 2
    return 1


def is_paper_page(page: FetchedPage) -> bool:
    """True when the page's own address carries a DOI."""
    return (
        find_doi(page.requested_url) is not None
        or find_doi(page.final_url) is not None
    )


def hop2_candidates(page: FetchedPage) -> list[Hop2Candidate]:
    """Return up to MAX_HOP2_CANDIDATES DOI-carrying links from the page, best first."""
    if page.available is not True:
        return []

    own: set[str] = set()
    for u in (page.requested_url, page.final_url):
        if u is not None:
            d = find_doi(u)
            if d is not None:
                own.add(d)

    seen: set[str] = set()
    candidates: list[Hop2Candidate] = []

    for link in page.links:
        doi = find_doi(link.url)
        if doi is None or doi in own or doi in seen:
            continue
        seen.add(doi)
        candidates.append(Hop2Candidate(url=link.url, doi=doi, anchor_text=link.anchor_text))

    candidates = sorted(candidates, key=lambda c: -anchor_rank(c.anchor_text))
    return candidates[:MAX_HOP2_CANDIDATES]


def primary_source(page: FetchedPage) -> Optional[Hop2Candidate]:
    """Return the best hop-2 candidate, or None when there is none or the page is itself a paper."""
    if is_paper_page(page):
        return None
    candidates = hop2_candidates(page)
    return candidates[0] if candidates else None
