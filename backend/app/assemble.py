"""Assembly stage: assemble puts claims, findings, sources and provenance
together into one Annotation.

Standard library, pydantic, and app modules only. No new dependency.
No print calls, no logging, no I/O.

Data-handling note (D-006): post quotes are present in the returned Annotation
only. This module returns the Annotation and does nothing else with it.
"""

from __future__ import annotations

from typing import Mapping

from app.claims import ExtractedClaim
from app.compare import COMPARE_PROMPT_VERSION
from app.schemas import Annotation, Claim, Finding, PostRef, ProvenanceEdge, SourceDoc, Trace

STATUS_COMPLETE = "complete"
VERDICT_CONTRADICTED = "contradicted"
VERDICT_NOT_ESTABLISHED = "not_established"
VERDICT_SUPPORTED = "supported"


def claim_verdict(findings: list[Finding]) -> str:
    """Return the verdict for a claim given its findings.

    Returns VERDICT_CONTRADICTED when at least one finding has the colour
    'contradicts'; VERDICT_SUPPORTED when every finding is a verified
    'matches' finding (and there is at least one); and
    VERDICT_NOT_ESTABLISHED in every other case, including an empty list.
    """
    for f in findings:
        if f.color == "contradicts":
            return VERDICT_CONTRADICTED
    if findings and all(f.color == "matches" and f.source_quote_verified for f in findings):
        return VERDICT_SUPPORTED
    return VERDICT_NOT_ESTABLISHED


def assemble(
    check_id: str,
    post: PostRef,
    claims: list[ExtractedClaim],
    findings_by_claim: Mapping[str, list[Finding]],
    sources: list[SourceDoc],
    provenance: list[ProvenanceEdge],
    prompt_version: str = COMPARE_PROMPT_VERSION,
) -> Annotation:
    """Assemble claims, findings, sources and provenance into one Annotation."""
    doc_ids: list[str] = [s.doc_id for s in sources]
    doc_id_set: set[str] = set(doc_ids)

    built_claims: list[Claim] = []
    for claim in claims:
        raw_findings = findings_by_claim.get(claim.claim_id, [])
        kept = [f for f in raw_findings if f.source_doc in doc_id_set]

        seen_docs: list[str] = []
        seen_docs_set: set[str] = set()
        for f in kept:
            if f.source_doc not in seen_docs_set:
                seen_docs.append(f.source_doc)
                seen_docs_set.add(f.source_doc)
        relative_to = seen_docs if seen_docs else list(doc_ids)

        built_claims.append(
            Claim(
                claim_id=claim.claim_id,
                post_quote=claim.post_quote,
                span=claim.span,
                verdict=claim_verdict(kept),
                relative_to=relative_to,
                findings=kept,
            )
        )

    return Annotation(
        check_id=check_id,
        status=STATUS_COMPLETE,
        post=post,
        sources=sources,
        provenance=provenance,
        claims=built_claims,
        trace=Trace(prompt_version=prompt_version),
    )
