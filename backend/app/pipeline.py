"""Run the check stages on one post and one source link; keeps nothing."""

from __future__ import annotations

from typing import Mapping, Optional

from app.assemble import assemble
from app.claims import extract_claims
from app.compare import compare
from app.evidence import select_evidence
from app.fetch import FetchedPage, Fetcher, fetch_page
from app.hop2 import primary_source
from app.provider import Provider
from app.schemas import Annotation, PostRef, ProvenanceEdge, SourceDoc
from app.validate import validate

SOURCE_DOC_ID = "d1"
HOP2_DOC_ID = "d2"
HYPERLINK_BASIS = "hyperlink"
SOURCE_KIND = "web_page"      # D-027 (b): every fetched page, until hop 2 classifies sources
POST_PLATFORM = "web"         # D-018 (c); the request carries no platform
POST_NODE = "post"
POST_LINK_BASIS = "post_link"


def source_doc(page: FetchedPage, doc_id: str = SOURCE_DOC_ID) -> Optional[SourceDoc]:
    """Return a SourceDoc for the page, or None if the page is unavailable or empty."""
    if page.available is not True:
        return None
    if not page.text.strip():
        return None
    url = page.final_url if isinstance(page.final_url, str) and page.final_url else page.requested_url
    return SourceDoc(
        doc_id=doc_id,
        url=url,
        kind=SOURCE_KIND,
        published_at=page.published_at,
    )


def hop2_source(
    page: FetchedPage, fetcher: Fetcher
) -> Optional[tuple[SourceDoc, ProvenanceEdge]]:
    """Fetch the primary source of the hop-1 page and return (SourceDoc, ProvenanceEdge) or None.

    Returns None when: the hop-1 page has no DOI candidate, the hop-2 page is
    unavailable or empty, the hop-2 URL resolves back to the hop-1 address, or
    the hop-2 body is identical bytes to hop 1.
    """
    candidate = primary_source(page)
    if candidate is None:
        return None

    page2 = fetch_page(candidate.url, fetcher)

    doc2 = source_doc(page2, doc_id=HOP2_DOC_ID)
    if doc2 is None:
        return None

    # Compute the hop-1 address exactly as source_doc does
    hop1_address = (
        page.final_url
        if isinstance(page.final_url, str) and page.final_url
        else page.requested_url
    )
    if doc2.url == hop1_address:
        return None

    if page.sha256 is not None and page2.sha256 is not None and page.sha256 == page2.sha256:
        return None

    edge = ProvenanceEdge(
        from_=SOURCE_DOC_ID,
        to=HOP2_DOC_ID,
        basis=HYPERLINK_BASIS,
        anchor_text=candidate.anchor_text or None,
    )
    return (doc2, edge)


def run_check(
    check_id: str,
    post_text: str,
    source_url: Optional[str],
    provider: Provider,
    fetcher: Fetcher,
) -> Annotation:
    """Run every pipeline stage and return one Annotation.

    A ProviderError from extract_claims or compare passes through unchanged.
    The primary source of the hop-1 page is fetched once and shown as d2;
    claims are compared with d1 only.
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

    # Step 4b: fetch the hop-2 primary source (before extract_claims)
    hop2 = hop2_source(page, fetcher)

    # Step 5: extract claims
    claims = extract_claims(post_text, provider)

    # Step 6: for each claim, select evidence, compare, validate (d1 only)
    texts: Mapping[str, str] = {SOURCE_DOC_ID: page.text}
    findings_by_claim: dict[str, list] = {}
    for claim in claims:
        passages = select_evidence(claim.post_quote, SOURCE_DOC_ID, page.text)
        found = compare(claim, passages, provider)
        findings_by_claim[claim.claim_id] = validate(found, texts)

    # Step 7: assemble with d1 only, then patch in d2 if present
    post_edge = ProvenanceEdge(from_=POST_NODE, to=SOURCE_DOC_ID, basis=POST_LINK_BASIS)
    annotation = assemble(
        check_id,
        post,
        claims,
        findings_by_claim,
        [doc],
        [post_edge],
    )
    if hop2 is not None:
        return annotation.model_copy(update={
            "sources": [doc, hop2[0]],
            "provenance": [post_edge, hop2[1]],
        })
    return annotation
