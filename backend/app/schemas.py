"""Pydantic v2 schemas mirroring the frozen MOCK contract in contracts/annotation.example.json."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

DOI_LINK_PREFIX = "https://doi.org/"


class Span(BaseModel):
    model_config = {"extra": "forbid"}

    start: int
    end: int


class PostRef(BaseModel):
    model_config = {"extra": "forbid"}

    platform: str
    post_id: Optional[str] = None
    created_at: Optional[str] = None


class SourceDoc(BaseModel):
    model_config = {"extra": "forbid"}

    doc_id: str
    url: str
    kind: str
    published_at: str
    retrieved_at: Optional[str] = None


class ProvenanceEdge(BaseModel):
    model_config = {"extra": "forbid", "populate_by_name": True}

    from_: str = Field(alias="from")
    to: str
    basis: str
    anchor_text: Optional[str] = None


class Finding(BaseModel):
    model_config = {"extra": "forbid"}

    type: str
    color: str
    post_span: Span
    source_doc: str
    source_quote: str
    source_quote_verified: bool
    post_quote: Optional[str] = None
    explanation: Optional[str] = None
    anchor_reason: Optional[str] = None
    lost_at_hop: Optional[str] = None
    context_note: Optional[str] = None


class Claim(BaseModel):
    model_config = {"extra": "forbid"}

    claim_id: str
    post_quote: str
    span: Span
    verdict: str
    relative_to: list[str]
    findings: list[Finding]


class Trace(BaseModel):
    model_config = {"extra": "forbid"}

    prompt_version: str


class Annotation(BaseModel):
    model_config = {"extra": "forbid"}

    check_id: str
    status: str
    post: PostRef
    sources: list[SourceDoc]
    provenance: list[ProvenanceEdge]
    claims: list[Claim]
    trace: Trace


class CheckRequest(BaseModel):
    model_config = {"extra": "forbid"}

    post_text: str = Field(min_length=1)
    source_url: Optional[str] = None
    source_origin: Optional[Literal["search_pick"]] = None


class CheckAccepted(BaseModel):
    model_config = {"extra": "forbid"}

    check_id: str
    status: str


class SourceSearchRequest(BaseModel):
    model_config = {"extra": "forbid"}

    post_text: str = Field(min_length=1)


class SourceCandidate(BaseModel):
    model_config = {"extra": "forbid"}

    title: str
    venue: Optional[str] = None
    year: Optional[int] = None
    type: str
    doi: str
    source_url: str
    text: Literal["abstract", "open_access", "none"]
    found_by: str


class ApiStatus(BaseModel):
    model_config = {"extra": "forbid"}

    name: str
    status: Literal["ok", "timeout", "rate_limited", "error"]


class SourceSearchResponse(BaseModel):
    model_config = {"extra": "forbid"}

    query: str
    candidates: list[SourceCandidate] = Field(max_length=5)
    apis: list[ApiStatus]
