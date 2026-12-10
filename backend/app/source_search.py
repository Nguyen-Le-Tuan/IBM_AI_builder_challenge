"""OpenAlex searcher: build the URL, map one work, and run the search.

Standard library, pydantic and app modules only. No new dependency.
No print calls, no I/O of any kind here.

Data-handling note (D-006): query text, titles, venues and the candidate list
are never logged, printed or stored. The one log line is `source search: openalex <status>`.
"""

from __future__ import annotations

import logging
import re
import urllib.parse
from typing import Any, Optional

from app.openalex import OPENALEX_API, JsonGet, http_json_get, openalex_headers
from app.provider import Provider
from app.schemas import ApiStatus, SourceCandidate, SourceSearchResponse
from app.search_query import SearchQuery, build_search_query

logger = logging.getLogger("app.sources")

API_NAME = "openalex"
TYPE_FILTER = "type:article|review|preprint|letter|editorial|conference-abstract"
SELECT_FIELDS = "id,doi,display_name,publication_year,type,primary_location,abstract_inverted_index"
PER_PAGE = 10
MAX_CANDIDATES = 5
DOI_URL_PREFIX = "https://doi.org/"


def search_url(query: SearchQuery) -> str:
    """Build the OpenAlex works-search URL for *query*.

    The filter and select values are written as-is (not percent-encoded).
    Only the query string is percent-encoded.
    """
    url = OPENALEX_API + "/works?search=" + urllib.parse.quote(query.query, safe="")

    filter_str = TYPE_FILTER
    if query.year_from is not None:
        filter_str += f",from_publication_date:{query.year_from}-01-01"
    if query.year_to is not None:
        filter_str += f",to_publication_date:{query.year_to}-12-31"

    url += "&filter=" + filter_str
    url += f"&per_page={PER_PAGE}"
    url += "&select=" + SELECT_FIELDS

    return url


def candidate_from_work(work: Any) -> Optional[SourceCandidate]:
    """Map one OpenAlex work dict to a SourceCandidate, or return None to drop it.

    Never raises. A work that is not a dict, or one that fails any field check,
    is dropped by returning None.
    """
    if not isinstance(work, dict):
        return None

    # 1. DOI
    raw_doi = work.get("doi")
    if not isinstance(raw_doi, str):
        return None
    doi = raw_doi.strip().lower()
    if doi.startswith("https://doi.org/"):
        doi = doi[len("https://doi.org/"):]
    if not doi.startswith("10."):
        return None

    # 2. Title
    raw_name = work.get("display_name")
    if not isinstance(raw_name, str):
        return None
    title = re.sub(r"<[^>]*>", "", raw_name).strip()
    if not title:
        return None

    # 3. Type
    raw_type = work.get("type")
    if not isinstance(raw_type, str) or not raw_type:
        return None

    # 4. Venue
    venue: Optional[str] = None
    primary = work.get("primary_location")
    if isinstance(primary, dict):
        source = primary.get("source")
        if isinstance(source, dict):
            vname = source.get("display_name")
            if isinstance(vname, str) and vname:
                venue = vname

    # 5. Year
    raw_year = work.get("publication_year")
    year: Optional[int] = None
    if isinstance(raw_year, int) and not isinstance(raw_year, bool):
        year = raw_year

    # 6. Text availability
    aii = work.get("abstract_inverted_index")
    text_val: str = "abstract" if isinstance(aii, dict) and len(aii) > 0 else "none"

    # 7. source_url and found_by
    source_url = DOI_URL_PREFIX + doi

    return SourceCandidate(
        title=title,
        venue=venue,
        year=year,
        type=raw_type,
        doi=doi,
        source_url=source_url,
        text=text_val,
        found_by=API_NAME,
    )


class OpenAlexSearcher:
    """Searcher that calls the OpenAlex works endpoint once and returns candidates."""

    def __init__(
        self,
        get_json: JsonGet = http_json_get,
        api_key: Optional[str] = None,
        timeout: float = 5.0,
    ) -> None:
        self._get_json = get_json
        self._api_key = api_key
        self._timeout = timeout

    def search(self, query: SearchQuery) -> tuple[list[SourceCandidate], ApiStatus]:
        """Call OpenAlex once and return (candidates, ApiStatus).

        Never raises, never retries.
        """
        try:
            status_code, data = self._get_json(
                search_url(query),
                openalex_headers(self._api_key),
                self._timeout,
            )
        except Exception:
            return ([], ApiStatus(name=API_NAME, status="error"))

        # Determine API status
        if status_code == 429:
            api_status = "rate_limited"
        elif status_code == 0:
            api_status = "timeout"
        elif status_code == 200 and isinstance(data, dict) and isinstance(data.get("results"), list):
            api_status = "ok"
        else:
            api_status = "error"

        if api_status != "ok":
            return ([], ApiStatus(name=API_NAME, status=api_status))

        # Map results, skipping None, up to MAX_CANDIDATES
        candidates: list[SourceCandidate] = []
        for work in data["results"]:
            if len(candidates) >= MAX_CANDIDATES:
                break
            candidate = candidate_from_work(work)
            if candidate is not None:
                candidates.append(candidate)

        return (candidates, ApiStatus(name=API_NAME, status="ok"))


def search_sources(
    post_text: str,
    provider: Provider,
    searcher: "OpenAlexSearcher",
) -> SourceSearchResponse:
    """Turn post_text into a query, search OpenAlex, log one line, return candidates.

    Returns immediately with no API call and no log record when the query is blank.
    Never retries. Never logs the query, URL, titles, venues or candidates (D-006).
    """
    query = build_search_query(post_text, provider)
    if query.query == "":
        return SourceSearchResponse(query="", candidates=[], apis=[])

    candidates, status = searcher.search(query)

    if status.status == "ok":
        logger.info("source search: %s %s", status.name, status.status)
    else:
        logger.warning("source search: %s %s", status.name, status.status)

    return SourceSearchResponse(query=query.query, candidates=candidates, apis=[status])
