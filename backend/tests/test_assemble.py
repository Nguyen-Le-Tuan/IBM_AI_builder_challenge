"""Tests for the assembly stage (backend/app/assemble.py).

All values used here are MOCK (fictional) unless drawn from the frozen contract
example in contracts/annotation.example.json.

Paths are resolved relative to this file so the tests work regardless of the
working directory.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

# ---------------------------------------------------------------------------
# Path setup — mirrors test_skeleton.py
# ---------------------------------------------------------------------------
_TESTS_DIR = Path(__file__).resolve().parent
_BACKEND_DIR = _TESTS_DIR.parent
_CONTRACTS_DIR = _BACKEND_DIR.parent / "contracts"
_EXAMPLE_PATH = _CONTRACTS_DIR / "annotation.example.json"
_ASSEMBLE_PATH = _BACKEND_DIR / "app" / "assemble.py"

from app.assemble import (  # noqa: E402
    STATUS_COMPLETE,
    VERDICT_CONTRADICTED,
    VERDICT_NOT_ESTABLISHED,
    assemble,
    claim_verdict,
)
from app.claims import ExtractedClaim  # noqa: E402
from app.schemas import (  # noqa: E402
    Annotation,
    Finding,
    PostRef,
    ProvenanceEdge,
    SourceDoc,
    Span,
)

# ---------------------------------------------------------------------------
# MOCK helpers
# ---------------------------------------------------------------------------

def finding(color: str, doc: str = "d2", type_: str = "causality_strengthened") -> Finding:
    """MOCK Finding factory."""
    return Finding(
        type=type_,
        color=color,
        post_span=Span(start=7, end=15),
        source_doc=doc,
        source_quote="MOCK quote",
        source_quote_verified=True,
    )


def source(doc_id: str) -> SourceDoc:
    """MOCK SourceDoc factory."""
    return SourceDoc(
        doc_id=doc_id,
        url=f"https://news.example/{doc_id}",
        kind="news_article",
        published_at="2026-11-08",
    )


def claim(claim_id: str, quote: str = "MOCK claim", start: int = 0, end: int = 10) -> ExtractedClaim:
    """MOCK ExtractedClaim factory."""
    return ExtractedClaim(claim_id=claim_id, post_quote=quote, span=Span(start=start, end=end))


# ---------------------------------------------------------------------------
# Criterion: Constants
# ---------------------------------------------------------------------------

def test_constants():
    assert STATUS_COMPLETE == "complete"
    assert VERDICT_CONTRADICTED == "contradicted"
    assert VERDICT_NOT_ESTABLISHED == "not_established"


# ---------------------------------------------------------------------------
# Criterion: Verdicts
# ---------------------------------------------------------------------------

def test_verdict_empty_findings():
    assert claim_verdict([]) == "not_established"


def test_verdict_changed_color():
    assert claim_verdict([finding("changed")]) == "not_established"


def test_verdict_not_found_color():
    assert claim_verdict([finding("not_found")]) == "not_established"


def test_verdict_time_mismatch_color():
    assert claim_verdict([finding("time_mismatch")]) == "not_established"


def test_verdict_changed_and_contradicts():
    assert claim_verdict([finding("changed"), finding("contradicts")]) == "contradicted"


# ---------------------------------------------------------------------------
# Criterion: The colour decides, not the type
# ---------------------------------------------------------------------------

def test_verdict_direction_contradicted_type_not_found_color():
    """type=direction_contradicted but color=not_found → not_established."""
    f = finding("not_found", type_="direction_contradicted")
    assert claim_verdict([f]) == "not_established"


def test_verdict_causality_strengthened_type_contradicts_color():
    """type=causality_strengthened but color=contradicts → contradicted."""
    f = finding("contradicts", type_="causality_strengthened")
    assert claim_verdict([f]) == "contradicted"


# ---------------------------------------------------------------------------
# Criterion: The contract example is rebuilt
# ---------------------------------------------------------------------------

def test_contract_example_rebuilt():
    raw = json.loads(_EXAMPLE_PATH.read_text(encoding="utf-8"))
    EXAMPLE = Annotation.model_validate(raw)

    result = assemble(
        check_id=EXAMPLE.check_id,
        post=EXAMPLE.post,
        claims=[
            ExtractedClaim(
                claim_id=c.claim_id,
                post_quote=c.post_quote,
                span=c.span,
            )
            for c in EXAMPLE.claims
        ],
        findings_by_claim={c.claim_id: c.findings for c in EXAMPLE.claims},
        sources=EXAMPLE.sources,
        provenance=EXAMPLE.provenance,
        prompt_version=EXAMPLE.trace.prompt_version,  # the frozen contract example names compare-v1
    )

    assert result == EXAMPLE
    assert result.model_dump(by_alias=True, exclude_none=True) == raw


# ---------------------------------------------------------------------------
# Criterion: relative_to
# ---------------------------------------------------------------------------

def test_relative_to_order():
    """With d1 and d2, findings pointing d2→d1→d2: relative_to is [d2, d1]."""
    c = claim("c1")
    fs = [finding("changed", doc="d2"), finding("changed", doc="d1"), finding("changed", doc="d2")]
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[c],
        findings_by_claim={"c1": fs},
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    assert ann.claims[0].relative_to == ["d2", "d1"]


def test_relative_to_no_findings_uses_all_docs():
    """A claim with no findings gets relative_to == doc_ids."""
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[claim("c1")],
        findings_by_claim={},
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    assert ann.claims[0].relative_to == ["d1", "d2"]


# ---------------------------------------------------------------------------
# Criterion: Unknown sources are dropped
# ---------------------------------------------------------------------------

def test_unknown_source_dropped():
    """Finding with source_doc=d9 is dropped when sources are only d1, d2."""
    c = claim("c1")
    fs = [finding("contradicts", doc="d9")]
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[c],
        findings_by_claim={"c1": fs},
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    built = ann.claims[0]
    assert built.findings == []
    assert built.relative_to == ["d1", "d2"]
    assert built.verdict == "not_established"


def test_unknown_source_not_in_relative_to():
    """d9 never appears in relative_to even when it was the only finding."""
    c = claim("c1")
    fs = [finding("contradicts", doc="d9")]
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[c],
        findings_by_claim={"c1": fs},
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    for doc_id in ann.claims[0].relative_to:
        assert doc_id != "d9"


# ---------------------------------------------------------------------------
# Criterion: Claims keep their order and their spans
# ---------------------------------------------------------------------------

def test_claims_keep_order_and_spans():
    """c2 (span 29-44) before c1 (span 0-27): output is c2 then c1, with their quotes."""
    c2 = claim("c2", quote="MOCK second claim", start=29, end=44)
    c1 = claim("c1", quote="MOCK first claim", start=0, end=27)
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[c2, c1],
        findings_by_claim={},
        sources=[source("d1")],
        provenance=[],
    )
    assert ann.claims[0].claim_id == "c2"
    assert ann.claims[0].span == Span(start=29, end=44)
    assert ann.claims[0].post_quote == "MOCK second claim"
    assert ann.claims[1].claim_id == "c1"
    assert ann.claims[1].span == Span(start=0, end=27)
    assert ann.claims[1].post_quote == "MOCK first claim"


def test_claim_no_entry_in_findings_by_claim():
    """A claim not in findings_by_claim gets findings == []."""
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[claim("c1")],
        findings_by_claim={},
        sources=[source("d1")],
        provenance=[],
    )
    assert ann.claims[0].findings == []


def test_findings_keep_order():
    """Findings A (post_span 16-27, d2), B (post_span 7-15, d1), A again: kept in that order."""
    # A: post_span 16-27, source d2 — MOCK
    fa = Finding(
        type="causality_strengthened",
        color="changed",
        post_span=Span(start=16, end=27),
        source_doc="d2",
        source_quote="MOCK quote A",
        source_quote_verified=True,
    )
    # B: post_span 7-15, source d1 — MOCK
    fb = Finding(
        type="causality_strengthened",
        color="changed",
        post_span=Span(start=7, end=15),
        source_doc="d1",
        source_quote="MOCK quote B",
        source_quote_verified=True,
    )
    # A again — same values, different object
    fa2 = Finding(
        type="causality_strengthened",
        color="changed",
        post_span=Span(start=16, end=27),
        source_doc="d2",
        source_quote="MOCK quote A",
        source_quote_verified=True,
    )
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[claim("c1")],
        findings_by_claim={"c1": [fa, fb, fa2]},
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    result_findings = ann.claims[0].findings
    assert len(result_findings) == 3
    assert result_findings[0] == fa
    assert result_findings[0].post_span == Span(start=16, end=27)
    assert result_findings[0].source_doc == "d2"
    assert result_findings[1] == fb
    assert result_findings[1].post_span == Span(start=7, end=15)
    assert result_findings[1].source_doc == "d1"
    assert result_findings[2] == fa2
    assert result_findings[2].post_span == Span(start=16, end=27)
    assert result_findings[2].source_doc == "d2"


# ---------------------------------------------------------------------------
# Criterion: Orphan findings are ignored
# ---------------------------------------------------------------------------

def test_orphan_findings_ignored():
    """Findings under key c9 (not a claim) do not appear in the annotation."""
    # MOCK: c1 gets a 'changed' finding; c9 (orphan) gets a 'contradicts' finding
    c1_finding = finding("changed")
    c9_finding = finding("contradicts")
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[claim("c1")],
        findings_by_claim={
            "c1": [c1_finding],
            "c9": [c9_finding],
        },
        sources=[source("d1"), source("d2")],
        provenance=[],
    )
    # No claim with claim_id c9
    assert all(c.claim_id != "c9" for c in ann.claims)
    # Exactly one claim (c1) with exactly one finding (c1's finding, not c9's)
    assert len(ann.claims) == 1
    assert len(ann.claims[0].findings) == 1
    # The retained finding is the one belonging to c1, not to c9
    assert ann.claims[0].findings[0] == c1_finding


# ---------------------------------------------------------------------------
# Criterion: No claims
# ---------------------------------------------------------------------------

def test_no_claims():
    """claims=[] → annotation has claims=[], status=complete, sources and provenance preserved."""
    # MOCK sources and provenance
    src_d1 = source("d1")
    src_d2 = source("d2")
    prov_edge = ProvenanceEdge(**{"from": "post", "to": "d1", "basis": "post_link"})
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[],
        findings_by_claim={},
        sources=[src_d1, src_d2],
        provenance=[prov_edge],
    )
    assert ann.claims == []
    assert ann.status == "complete"
    # Sources returned in given order with same contents
    assert ann.sources == [src_d1, src_d2]
    # Provenance returned in given order with same contents
    assert ann.provenance == [prov_edge]


# ---------------------------------------------------------------------------
# Criterion: Post and trace
# ---------------------------------------------------------------------------

def test_post_and_trace_defaults():
    """PostRef(platform='web') with no prompt_version → platform=web, trace=compare-v4."""
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[],
        findings_by_claim={},
        sources=[],
        provenance=[],
    )
    assert ann.post.platform == "web"
    assert ann.post.post_id is None
    assert ann.post.created_at is None
    dumped_post = ann.model_dump(by_alias=True, exclude_none=True)["post"]
    assert dumped_post == {"platform": "web"}
    assert ann.trace.prompt_version == "compare-v4"


def test_trace_custom_prompt_version():
    ann = assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=[],
        findings_by_claim={},
        sources=[],
        provenance=[],
        prompt_version="compare-v2",
    )
    assert ann.trace.prompt_version == "compare-v2"


# ---------------------------------------------------------------------------
# Criterion: The inputs are not changed
# ---------------------------------------------------------------------------

def test_inputs_not_mutated():
    """assemble does not mutate any of its input collections or their elements."""
    # MOCK inputs — snapshot field values before calling assemble
    c1 = claim("c1")
    c2 = claim("c2", start=20, end=30)
    claims_in = [c1, c2]
    fa = finding("changed", doc="d1")
    fb = finding("contradicts", doc="d2")
    findings_in = {"c1": [fa], "c2": [fb]}
    src_d1 = source("d1")
    src_d2 = source("d2")
    sources_in = [src_d1, src_d2]
    prov_edge = ProvenanceEdge(**{"from": "post", "to": "d1", "basis": "post_link"})
    prov_in = [prov_edge]

    # Snapshot list contents and element field values independently.
    # deep=True ensures nested objects (Span inside a claim or finding) are
    # copied by value, so a mutation of the original's nested field would not
    # also change the snapshot and silently pass the check.
    claims_snapshot = [c.model_copy(deep=True) for c in claims_in]
    sources_snapshot = [s.model_copy(deep=True) for s in sources_in]
    prov_snapshot = [p.model_copy(deep=True) for p in prov_in]
    findings_c1_snapshot = [f.model_copy(deep=True) for f in findings_in["c1"]]
    findings_c2_snapshot = [f.model_copy(deep=True) for f in findings_in["c2"]]

    assemble(
        check_id="chk_mock",
        post=PostRef(platform="web"),
        claims=claims_in,
        findings_by_claim=findings_in,
        sources=sources_in,
        provenance=prov_in,
    )

    # Lists are not reordered or truncated
    assert len(claims_in) == len(claims_snapshot)
    assert len(sources_in) == len(sources_snapshot)
    assert len(prov_in) == len(prov_snapshot)
    assert len(findings_in["c1"]) == len(findings_c1_snapshot)
    assert len(findings_in["c2"]) == len(findings_c2_snapshot)

    # Individual element field values are not changed
    for original, snap in zip(claims_in, claims_snapshot):
        assert original.model_dump() == snap.model_dump()
    for original, snap in zip(sources_in, sources_snapshot):
        assert original.model_dump() == snap.model_dump()
    for original, snap in zip(prov_in, prov_snapshot):
        assert original.model_dump() == snap.model_dump()
    for original, snap in zip(findings_in["c1"], findings_c1_snapshot):
        assert original.model_dump() == snap.model_dump()
    for original, snap in zip(findings_in["c2"], findings_c2_snapshot):
        assert original.model_dump() == snap.model_dump()


# ---------------------------------------------------------------------------
# Criterion: Module text does not contain forbidden strings
# ---------------------------------------------------------------------------

def test_assemble_module_forbidden_strings():
    """assemble.py must not contain print(, import logging, score or %.

    Until 2026-12-01 it also had to be free of the word "supported". The night branch adds that verdict
    for a claim whose only findings are verified "matches" findings (see test_supported_verdict below)."""
    text = _ASSEMBLE_PATH.read_text(encoding="utf-8")
    assert "print(" not in text
    assert "import logging" not in text
    assert "score" not in text
    assert "%" not in text


# ---------------------------------------------------------------------------
# Night branch 2026-12-01 (written by Claude): the "supported" verdict
# ---------------------------------------------------------------------------


def _mock_finding(color: str, verified: bool = True) -> Finding:
    return Finding(type="matches_source" if color == "matches" else "causality_strengthened", color=color,
                   post_span=Span(start=0, end=4), source_doc="d1", source_quote="MOCK quote",
                   source_quote_verified=verified, post_quote="MOCK")


def test_supported_verdict():
    """MOCK: only verified 'matches' findings give 'supported'; anything else does not."""
    from app.assemble import claim_verdict
    assert claim_verdict([_mock_finding("matches")]) == "supported"
    assert claim_verdict([_mock_finding("matches", verified=False)]) == "not_established"
    assert claim_verdict([_mock_finding("matches"), _mock_finding("changed")]) == "not_established"
    assert claim_verdict([_mock_finding("matches"), _mock_finding("contradicts")]) == "contradicted"
    assert claim_verdict([]) == "not_established"
