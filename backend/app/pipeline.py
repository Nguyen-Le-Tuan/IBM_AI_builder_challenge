"""Run the check stages on one post and one source link; keeps nothing."""

from __future__ import annotations

from typing import Mapping, Optional

from app.assemble import assemble
from app.claims import extract_claims
from app.compare import compare
from app.evidence import select_evidence
from app.fetch import FetchedPage, Fetcher, fetch_page
from app.provider import Provider
from app.schemas import Annotation, PostRef, ProvenanceEdge, SourceDoc
from app.validate import validate

SOURCE_DOC_ID = "d1"
SOURCE_KIND = "web_page"      # D-027 (b): every fetched page, until hop 2 classifies sources
POST_PLATFORM = "web"         # D-018 (c); the request carries no platform
POST_NODE = "post"
POST_LINK_BASIS = "post_link"


def source_doc(page: FetchedPage) -> Optional[SourceDoc]:
    """Return a SourceDoc for the page, or None if the page is unavailable or empty."""
    if page.available is not True:
        return None
    if not page.text.strip():
        return None
    url = page.final_url if isinstance(page.final_url, str) and page.final_url else page.requested_url
    return SourceDoc(
        doc_id=SOURCE_DOC_ID,
        url=url,
        kind=SOURCE_KIND,
        published_at=page.published_at,
    )


def run_check(
    check_id: str,
    post_text: str,
    source_url: Optional[str],
    provider: Provider,
    fetcher: Fetcher,
) -> Annotation:
    """Run every pipeline stage and return one Annotation.

    A ProviderError from extract_claims or compare passes through unchanged.
    """
    # Step 1: build PostRef (no post_id, no created_at, no platform in the request)
    post = PostRef(platform=POST_PLATFORM)

    # Step 2: no source URL — return empty annotation without any fetch or provider call
    if source_url is None:
        return assemble(check_id, post, [], {}, [], [])

    # Step 3: fetch the page exactly once
    page = fetch_page(source_url, fetcher)

    # Step 4: build the source doc; if unavailable or empty, return empty annotation
    doc = source_doc(page)
    if doc is None:
        return assemble(check_id, post, [], {}, [], [])

    # Step 5: extract claims
    claims = extract_claims(post_text, provider)

    # Step 6: for each claim, select evidence, compare, validate
    texts: Mapping[str, str] = {SOURCE_DOC_ID: page.text}
    findings_by_claim: dict[str, list] = {}
    for claim in claims:
        passages = select_evidence(claim.post_quote, SOURCE_DOC_ID, page.text)
        found = compare(claim, passages, provider)
        findings_by_claim[claim.claim_id] = validate(found, texts)

    # Step 7: assemble and return
    return assemble(
        check_id,
        post,
        claims,
        findings_by_claim,
        [doc],
        [ProvenanceEdge(from_=POST_NODE, to=SOURCE_DOC_ID, basis=POST_LINK_BASIS)],
    )
