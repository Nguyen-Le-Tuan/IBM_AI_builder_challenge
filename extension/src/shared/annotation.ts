export interface Span {
  start: number;
  end: number;
}

export interface PostRef {
  platform: string;
  post_id?: string;
  created_at?: string;
}

export interface SourceDoc {
  doc_id: string;
  url: string;
  kind: string;
  published_at: string;
  retrieved_at?: string;
}

export interface ProvenanceEdge {
  from: string;
  to: string;
  basis: string;
  anchor_text?: string;
}

export interface Finding {
  type: string;
  color: string;
  post_span: Span;
  source_doc: string;
  source_quote: string;
  source_quote_verified: boolean;
  post_quote?: string;
  explanation?: string;
  anchor_reason?: string;
  lost_at_hop?: string;
  context_note?: string;
}

export interface Claim {
  claim_id: string;
  post_quote: string;
  span: Span;
  verdict: string;
  relative_to: string[];
  findings: Finding[];
}

export interface Trace {
  prompt_version: string;
}

export interface Annotation {
  check_id: string;
  status: string;
  post: PostRef;
  sources: SourceDoc[];
  provenance: ProvenanceEdge[];
  claims: Claim[];
  trace: Trace;
}

export function isAnnotation(value: unknown): value is Annotation {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (typeof v["check_id"] !== "string") return false;
  if (typeof v["status"] !== "string") return false;
  if (!Array.isArray(v["sources"])) return false;
  if (!Array.isArray(v["provenance"])) return false;
  if (!Array.isArray(v["claims"])) return false;
  for (const claim of v["claims"] as unknown[]) {
    if (claim === null || typeof claim !== "object") return false;
    const c = claim as Record<string, unknown>;
    if (typeof c["claim_id"] !== "string") return false;
    if (!Array.isArray(c["findings"])) return false;
  }
  return true;
}
