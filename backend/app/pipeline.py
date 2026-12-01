"""Run the check stages on one post and one source link; keeps nothing."""

from __future__ import annotations

import datetime
import re
from typing import Callable, Mapping, Optional

from app.assemble import assemble
from app.claims import extract_claims
from app.compare import compare
from app.evidence import select_evidence
from app.fetch import FetchedPage, Fetcher, fetch_page
from app.hop2 import primary_source
from app.provider import Provider
from app.quotes import quote_in_source_any_case
from app.schemas import Annotation, Finding, PostRef, ProvenanceEdge, SourceDoc
from app.validate import validate

SOURCE_DOC_ID = "d1"
HOP2_DOC_ID = "d2"
LOST_AT_POST = "d1→post"
LOST_AT_ARTICLE = "d2→d1"
HYPERLINK_BASIS = "hyperlink"
SOURCE_KIND = "web_page"      # D-027 (b): every fetched page, until hop 2 classifies sources
POST_PLATFORM = "web"         # D-018 (c); the request carries no platform
POST_NODE = "post"
POST_LINK_BASIS = "post_link"
# The stages of one check, in order. A caller may be told when each starts (no text is passed along).
STAGE_FETCHING = "fetching_source"
STAGE_FOLLOWING = "following_source"
STAGE_CLAIMS = "finding_claims"
STAGE_COMPARING = "comparing"
SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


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
) -> Optional[tuple[SourceDoc, ProvenanceEdge, str]]:
    """Fetch the primary source of the hop-1 page and return (SourceDoc, ProvenanceEdge, text) or None.

    The third element is the hop-2 page's extracted text.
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
    return (doc2, edge, page2.text)


def lost_at_hop(finding: Finding, hop1_text: str) -> Optional[str]:
    """Return the hop at which a condition was lost, or None.

    Only omission findings (anchor_reason == "omission") get a value.
    A d1 omission is always lost at the post step (d1→post).
    A d2 omission is lost at d1→post when the quote is still in the hop-1 text
    (letter case is ignored for this check), and at d2→d1 when none of the quote's
    sentences is in it. When only part of the quote is in the hop-1 text, the hop
    cannot be told from the words, and no value is given: saying nothing is better
    than naming the wrong step.
    """
    if finding.anchor_reason != "omission":
        return None
    if finding.source_doc == SOURCE_DOC_ID:
        return LOST_AT_POST
    if finding.source_doc == HOP2_DOC_ID:
        if quote_in_source_any_case(finding.source_quote, hop1_text):
            return LOST_AT_POST
        sentences = [part for part in SENTENCE_END.split(finding.source_quote) if part.strip()]
        if len(sentences) > 1 and any(quote_in_source_any_case(part, hop1_text) for part in sentences):
            return None
        return LOST_AT_ARTICLE
    return None


def run_check(
    check_id: str,
    post_text: str,
    source_url: Optional[str],
    provider: Provider,
    fetcher: Fetcher,
    on_stage: Optional[Callable[[str], None]] = None,
    today: Optional[str] = None,
) -> Annotation:
    """Run every pipeline stage and return one Annotation.

    *on_stage*, when given, is called with a stage name as each stage starts.
    A failure of that call is ignored.
    *today* (YYYY-MM-DD) is the date of the check; the default is the current date. With the
    sources' own dates it lets a finding "presented as new" be confirmed.

    A ProviderError from extract_claims or compare passes through unchanged.
    The primary source of the hop-1 page is fetched once and shown as d2;
    each claim is compared with d1 and, when present, d2 in one call, and
    omission findings get lost_at_hop.
    """
    def _stage(name: str) -> None:
        if on_stage is not None:
            try:
                on_stage(name)
            except Exception:
                pass

    # Step 1: build PostRef (no post_id, no created_at, no platform in the request)
    post = PostRef(platform=POST_PLATFORM)

    # Step 2: no source URL — return empty annotation without any fetch or provider call
    if source_url is None:
        return assemble(check_id, post, [], {}, [], [])

    # Step 3: fetch the page exactly once
    _stage(STAGE_FETCHING)
    page = fetch_page(source_url, fetcher)

    # Step 4: build the source doc; if unavailable or empty, return empty annotation
    doc = source_doc(page)
    if doc is None:
        return assemble(check_id, post, [], {}, [], [])

    # Step 4b: fetch the hop-2 primary source (before extract_claims)
    _stage(STAGE_FOLLOWING)
    hop2 = hop2_source(page, fetcher)

    # Step 5: extract claims
    _stage(STAGE_CLAIMS)
    claims = extract_claims(post_text, provider)
    _stage(STAGE_COMPARING)

    # Step 6: for each claim, select evidence from d1 and d2, compare once, validate
    hop2_text = hop2[2] if hop2 is not None else None
    texts: dict[str, str] = {SOURCE_DOC_ID: page.text}
    if hop2_text is not None:
        texts[HOP2_DOC_ID] = hop2_text
    dates: dict[str, str] = {}
    for dated in [doc] + ([hop2[0]] if hop2 is not None else []):
        if dated.published_at:
            dates[dated.doc_id] = dated.published_at
    check_date = today if today else datetime.date.today().isoformat()
    findings_by_claim: dict[str, list] = {}
    for claim in claims:
        passages = select_evidence(claim.post_quote, SOURCE_DOC_ID, page.text)
        if hop2_text is not None:
            passages = passages + select_evidence(claim.post_quote, HOP2_DOC_ID, hop2_text)
        found = compare(claim, passages, provider, dates, check_date)
        validated = validate(found, texts, dates, check_date)
        findings_by_claim[claim.claim_id] = [
            f.model_copy(update={"lost_at_hop": lost_at_hop(f, page.text)})
            for f in validated
        ]

    # Step 7: assemble with d1 and d2 when present
    post_edge = ProvenanceEdge(from_=POST_NODE, to=SOURCE_DOC_ID, basis=POST_LINK_BASIS)
    sources = [doc] + ([hop2[0]] if hop2 is not None else [])
    edges = [post_edge] + ([hop2[1]] if hop2 is not None else [])
    return assemble(
        check_id,
        post,
        claims,
        findings_by_claim,
        sources,
        edges,
    )
