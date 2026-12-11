import type { Annotation, Finding, Span, SourceDoc, ProvenanceEdge } from "../shared/annotation";
import type { CardChain } from "../card/provenance-strip.js";
import type { CardClaim } from "../card/verdict-line.js";
import { pageTheme } from "../shared/theme.js";
import type { Theme } from "../shared/theme.js";

export const HIGHLIGHT_COLORS = ["matches", "changed", "contradicts", "time_mismatch", "not_found"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export interface HighlightLike { priority: number; }
export interface HighlightDeps {
  doc: Document;
  registry: { set(name: string, highlight: HighlightLike): unknown; delete(name: string): boolean };
  createHighlight: (ranges: Range[]) => HighlightLike;
}
export interface PaintedFinding {
  claim_id: string;
  finding: Finding;
  range: Range;
  sourceUrl?: string;
  chain?: CardChain;
  claim?: CardClaim;
}

export function cardClaimOf(claim: unknown): CardClaim | undefined {
  if (claim === null || typeof claim !== "object") return undefined;
  const c = claim as Record<string, unknown>;
  if (typeof c["verdict"] !== "string") return undefined;
  if (!Array.isArray(c["relative_to"])) return undefined;
  const verdict = c["verdict"] as string;
  const relative_to = (c["relative_to"] as unknown[]).filter((item): item is string => typeof item === "string");
  return { verdict, relative_to };
}

export function sourceUrlOf(sources: readonly unknown[], docId: string): string | undefined {
  for (const entry of sources) {
    if (entry === null || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    if (e["doc_id"] === docId) {
      return typeof e["url"] === "string" ? e["url"] as string : undefined;
    }
  }
  return undefined;
}

export function cardChainOf(annotation: Annotation): CardChain {
  const rawSources: unknown = (annotation as unknown as Record<string, unknown>)["sources"];
  const rawProvenance: unknown = (annotation as unknown as Record<string, unknown>)["provenance"];
  const sources = Array.isArray(rawSources)
    ? (rawSources as unknown[]).filter((e): e is object => e !== null && typeof e === "object") as SourceDoc[]
    : [] as SourceDoc[];
  const provenance = Array.isArray(rawProvenance)
    ? (rawProvenance as unknown[]).filter((e): e is object => e !== null && typeof e === "object") as ProvenanceEdge[]
    : [] as ProvenanceEdge[];
  return { sources, provenance };
}

/** Returns the CSS Custom Highlight name for a given color. */
export function highlightName(color: HighlightColor): string {
  return "ieh-" + color;
}

/**
 * Collects text segments that are inside `root`, in document order.
 * Each segment is { node, start, length } where start/length are offsets
 * into the text node's .data that lie within the range.
 *
 * Uses compareDocumentPosition to resolve element-node boundaries correctly,
 * including (element, 0) end boundaries and (element, childCount) start boundaries.
 */
function collectTextSegments(root: Range): Array<{ node: Text; start: number; length: number }> {
  const segments: Array<{ node: Text; start: number; length: number }> = [];
  const ancestor = root.commonAncestorContainer;

  // compareDocumentPosition bit constants
  const DOCUMENT_POSITION_FOLLOWING = 4;
  const DOCUMENT_POSITION_CONTAINS = 8;
  const DOCUMENT_POSITION_CONTAINED_BY = 16;

  /**
   * Returns true if text node `t` is at or after the range's start position.
   *
   * - If startContainer is a text node: true when t === startContainer (we
   *   clip segStart to startOffset) or t follows startContainer.
   * - If startContainer is an element: the start position is before
   *   childNodes[startOffset]. True when startOffset is past all children
   *   (t must follow the container), or when t is a descendant of or follows
   *   childNodes[startOffset].
   */
  function isAtOrAfterStart(t: Text): boolean {
    const sc = root.startContainer;
    const so = root.startOffset;
    if (sc === t) return true;
    if (sc.nodeType === 3 /* text node */) {
      return !!(sc.compareDocumentPosition(t) & DOCUMENT_POSITION_FOLLOWING);
    }
    // sc is an element
    if (so >= sc.childNodes.length) {
      // position is after all children of sc; t must follow sc, not be a descendant of it
      const pos = sc.compareDocumentPosition(t);
      return !!(pos & DOCUMENT_POSITION_FOLLOWING) && !(pos & DOCUMENT_POSITION_CONTAINED_BY);
    }
    const startRef = sc.childNodes[so]!;
    if (t === startRef) return true;
    const pos = startRef.compareDocumentPosition(t);
    // t follows startRef, or t is a descendant of startRef
    return !!(pos & DOCUMENT_POSITION_FOLLOWING) || !!(pos & DOCUMENT_POSITION_CONTAINED_BY);
  }

  /**
   * Returns true if text node `t` has content that is strictly before the
   * range's end position.
   *
   * - If endContainer is a text node: true when t === endContainer (endOffset > 0
   *   is guaranteed by the outer span validation) or t precedes endContainer.
   * - If endContainer is an element: the end position is before childNodes[endOffset].
   *   False when endOffset === 0 (nothing included). Otherwise true when t is a
   *   descendant of or precedes childNodes[endOffset - 1].
   */
  function isBeforeEnd(t: Text): boolean {
    const ec = root.endContainer;
    const eo = root.endOffset;
    if (ec === t) return true; // segEnd will be clipped to eo
    if (ec.nodeType === 3 /* text node */) {
      return !!(t.compareDocumentPosition(ec) & DOCUMENT_POSITION_FOLLOWING);
    }
    // ec is an element
    if (eo === 0) {
      // position is before all children of ec; t must precede ec entirely (not be inside it)
      return !!(t.compareDocumentPosition(ec) & DOCUMENT_POSITION_FOLLOWING);
    }
    const endRef = ec.childNodes[eo - 1]!;
    if (t === endRef) return true;
    const pos = t.compareDocumentPosition(endRef);
    // endRef follows t (t precedes endRef), or endRef is an ancestor of t (t is inside endRef)
    return !!(pos & DOCUMENT_POSITION_FOLLOWING) || !!(pos & DOCUMENT_POSITION_CONTAINS);
  }

  function walk(node: Node): void {
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const t = node as Text;
      if (!isAtOrAfterStart(t) || !isBeforeEnd(t)) return;
      const dataLen = t.data.length;
      let segStart = 0;
      let segEnd = dataLen;
      if (root.startContainer === t) segStart = root.startOffset;
      if (root.endContainer === t) segEnd = root.endOffset;
      if (segStart < segEnd) {
        segments.push({ node: t, start: segStart, length: segEnd - segStart });
      }
    } else {
      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        walk(children[i]!);
      }
    }
  }

  walk(ancestor);
  return segments;
}

/**
 * Returns a new Range whose text equals `root.toString().slice(span.start, span.end)`,
 * or null if the span is invalid.
 */
export function rangeForSpan(root: Range, span: Span, doc: Document): Range | null {
  // Validate span
  if (!Number.isInteger(span.start) || !Number.isInteger(span.end)) return null;
  const rootText = root.toString();
  const len = rootText.length;
  if (span.start < 0 || span.end <= span.start || span.end > len) return null;

  const segments = collectTextSegments(root);

  let charPos = 0;
  let rangeStart: { node: Text; offset: number } | null = null;
  let rangeEnd: { node: Text; offset: number } | null = null;

  for (const seg of segments) {
    const segLen = seg.length;
    const segAbsStart = charPos;
    const segAbsEnd = charPos + segLen;

    // Does span.start fall within this segment?
    if (rangeStart === null && span.start >= segAbsStart && span.start < segAbsEnd) {
      rangeStart = { node: seg.node, offset: seg.start + (span.start - segAbsStart) };
    }

    // Does span.end fall within or at the end of this segment?
    if (rangeEnd === null && span.end > segAbsStart && span.end <= segAbsEnd) {
      rangeEnd = { node: seg.node, offset: seg.start + (span.end - segAbsStart) };
    }

    charPos = segAbsEnd;
    if (rangeStart !== null && rangeEnd !== null) break;
  }

  if (rangeStart === null || rangeEnd === null) return null;

  const r = doc.createRange();
  r.setStart(rangeStart.node, rangeStart.offset);
  r.setEnd(rangeEnd.node, rangeEnd.offset);
  return r;
}

const STYLE_ATTR = "data-ieh-highlights";

/** Today's pastels, for light pages. They keep the page's text colour. */
export const LIGHT_TINTS: Record<HighlightColor, string> = {
  matches: "#D5F2E1",
  changed: "#FCEBC0",
  contradicts: "#FAD7CF",
  time_mismatch: "#E6E0F8",
  not_found: "#E5E9EE",
};

/**
 * U4 (D-043): deeper, translucent tints for dark pages, where light text on a pastel is hard to read.
 * They also keep the page's text colour.
 */
export const DARK_TINTS: Record<HighlightColor, string> = {
  matches: "rgba(52,168,103,0.38)",
  changed: "rgba(242,185,59,0.40)",
  contradicts: "rgba(229,94,72,0.42)",
  time_mismatch: "rgba(156,136,212,0.42)",
  not_found: "rgba(160,170,184,0.32)",
};

/** The text of the one highlight style element for a page theme. */
export function highlightStyleText(theme: Theme): string {
  const tints = theme === "dark" ? DARK_TINTS : LIGHT_TINTS;
  return HIGHLIGHT_COLORS.map((c) => `::highlight(ieh-${c}) { background-color: ${tints[c]}; color: inherit; }`).join("\n");
}

const STYLE_TEXT = highlightStyleText("light");

/**
 * Ensures exactly one <style data-ieh-highlights> in doc.head. Returns it. A new element holds the light
 * rules. With *theme*, the element's text is rewritten for that theme. The ::highlight rules stay in the
 * page's head, never in a shadow root, where they would not reach the page's text.
 */
export function ensureHighlightStyles(doc: Document, theme?: Theme): HTMLStyleElement {
  let style = doc.head.querySelector(`style[${STYLE_ATTR}]`) as HTMLStyleElement | null;
  if (style === null) {
    style = doc.createElement("style");
    style.setAttribute(STYLE_ATTR, "");
    style.textContent = STYLE_TEXT;
    doc.head.appendChild(style);
  }
  if (theme !== undefined) {
    const text = highlightStyleText(theme);
    if (style.textContent !== text) style.textContent = text;
  }
  return style;
}

/** Deletes the five ieh-<color> names from the registry, nothing else. */
export function clearHighlights(registry: HighlightDeps["registry"]): void {
  for (const color of HIGHLIGHT_COLORS) {
    registry.delete(highlightName(color));
  }
}

export const PRIORITY: Record<HighlightColor, number> = {
  contradicts: 5,
  changed: 4,
  time_mismatch: 3,
  not_found: 2,
  matches: 1,
};

/**
 * Paints an annotation onto the page using the CSS Custom Highlight API (via deps).
 * Returns one PaintedFinding per successfully painted finding, in order.
 */
export function paintAnnotation(root: Range, annotation: Annotation, deps: HighlightDeps): PaintedFinding[] {
  // The tints follow the theme of the page where the checked range sits (U4).
  let theme: Theme = "light";
  try {
    theme = pageTheme(root.commonAncestorContainer, deps.doc);
  } catch {
    theme = "light";
  }
  ensureHighlightStyles(deps.doc, theme);
  clearHighlights(deps.registry);

  // Collect ranges per color, preserving claim/finding order
  const colorRanges = new Map<HighlightColor, Array<{ finding: Finding; claim_id: string; range: Range }>>();

  for (const claim of annotation.claims) {
    for (const finding of claim.findings) {
      const color = finding.color as HighlightColor;
      if (!(HIGHLIGHT_COLORS as readonly string[]).includes(color)) continue;

      const range = rangeForSpan(root, finding.post_span, deps.doc);
      if (range === null) continue;

      let list = colorRanges.get(color);
      if (!list) {
        list = [];
        colorRanges.set(color, list);
      }
      list.push({ finding, claim_id: claim.claim_id, range });
    }
  }

  // Build results in original claim/finding order
  const chain = cardChainOf(annotation);
  const ordered: PaintedFinding[] = [];
  for (const claim of annotation.claims) {
    const cardClaim = cardClaimOf(claim);
    for (const finding of claim.findings) {
      const color = finding.color as HighlightColor;
      if (!(HIGHLIGHT_COLORS as readonly string[]).includes(color)) continue;
      const entries = colorRanges.get(color);
      if (!entries) continue;
      const entry = entries.find((e) => e.finding === finding);
      if (entry) {
        ordered.push({
          claim_id: entry.claim_id,
          finding: entry.finding,
          range: entry.range,
          sourceUrl: sourceUrlOf(chain.sources, entry.finding.source_doc),
          chain,
          claim: cardClaim,
        });
      }
    }
  }

  // Register highlights per color
  for (const color of HIGHLIGHT_COLORS) {
    const entries = colorRanges.get(color);
    if (!entries || entries.length === 0) continue;

    const ranges = entries.map((e) => e.range);
    const h = deps.createHighlight(ranges);
    h.priority = PRIORITY[color];
    deps.registry.set(highlightName(color), h);
  }

  return ordered;
}
