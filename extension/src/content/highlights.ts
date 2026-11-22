import type { Annotation, Finding, Span } from "../shared/annotation";

export const HIGHLIGHT_COLORS = ["matches", "changed", "contradicts", "time_mismatch", "not_found"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export interface HighlightLike { priority: number; }
export interface HighlightDeps {
  doc: Document;
  registry: { set(name: string, highlight: HighlightLike): unknown; delete(name: string): boolean };
  createHighlight: (ranges: Range[]) => HighlightLike;
}
export interface PaintedFinding { claim_id: string; finding: Finding; range: Range; }

/** Returns the CSS Custom Highlight name for a given color. */
export function highlightName(color: HighlightColor): string {
  return "ieh-" + color;
}

/**
 * Collects text segments that are inside `root`, in document order.
 * Each segment is { node, start, length } where start/length are offsets
 * into the text node's .data that lie within the range.
 *
 * Works when root's startContainer/endContainer are element nodes
 * (e.g. from selectNodeContents) or text nodes (setStart/setEnd).
 * Correctly handles element child offsets: only children at or after
 * startOffset (and before endOffset) are visited.
 */
function collectTextSegments(root: Range): Array<{ node: Text; start: number; length: number }> {
  const segments: Array<{ node: Text; start: number; length: number }> = [];

  /**
   * Returns the first text node at or after the given container+offset position.
   * - If container is a text node: returns it.
   * - If container is an element: walks forward from childNodes[offset] until a
   *   child's subtree contains a text node, skipping children with no text
   *   (e.g. <br> elements). Returns null only when no text node exists from
   *   that position onwards within container.
   */
  function firstTextNodeAtOrAfter(container: Node, offset: number): Text | null {
    if (container.nodeType === 3 /* TEXT_NODE */) return container as Text;
    for (let i = offset; i < container.childNodes.length; i++) {
      const t = firstTextIn(container.childNodes[i]!);
      if (t) return t;
    }
    return null;
  }

  /** Returns the first text node inside a subtree (depth-first). */
  function firstTextIn(node: Node): Text | null {
    if (node.nodeType === 3) return node as Text;
    for (let i = 0; i < node.childNodes.length; i++) {
      const t = firstTextIn(node.childNodes[i]!);
      if (t) return t;
    }
    return null;
  }

  /**
   * Returns the last text node strictly before the given container+offset position.
   * - If container is a text node: returns it (the offset is into it; it is the end node).
   * - If container is an element and offset === 0: no text before, returns null.
   * - If container is an element: walks backward from childNodes[offset-1] until a
   *   child's subtree contains a text node, skipping children with no text
   *   (e.g. <br> elements). Returns null only when no text node exists before
   *   that position within container.
   */
  function lastTextNodeBefore(container: Node, offset: number): Text | null {
    if (container.nodeType === 3 /* TEXT_NODE */) return container as Text;
    if (offset === 0) return null;
    for (let i = offset - 1; i >= 0; i--) {
      const t = lastTextIn(container.childNodes[i]!);
      if (t) return t;
    }
    return null;
  }

  /** Returns the last text node inside a subtree (depth-first, rightmost). */
  function lastTextIn(node: Node): Text | null {
    if (node.nodeType === 3) return node as Text;
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const t = lastTextIn(node.childNodes[i]!);
      if (t) return t;
    }
    return null;
  }

  const firstNode = firstTextNodeAtOrAfter(root.startContainer, root.startOffset);
  const lastNode = lastTextNodeBefore(root.endContainer, root.endOffset);

  // If there are no text nodes in the range, return empty.
  if (!firstNode || !lastNode) return segments;

  const ancestor = root.commonAncestorContainer;

  // Walk depth-first collecting text nodes in document order.
  // We collect nodes from firstNode to lastNode (inclusive) by tracking whether
  // we have started (seen firstNode) and stopping after lastNode.
  let started = false;
  let done = false;

  function walk(node: Node): void {
    if (done) return;
    if (node.nodeType === 3 /* TEXT_NODE */) {
      const text = node as Text;
      if (!started) {
        if (text === firstNode) started = true;
        else return; // not yet reached the first node
      }
      const dataLen = text.data.length;
      let segStart = 0;
      let segEnd = dataLen;
      if (root.startContainer === text) segStart = root.startOffset;
      if (root.endContainer === text) segEnd = root.endOffset;
      if (segStart < segEnd) {
        segments.push({ node: text, start: segStart, length: segEnd - segStart });
      }
      if (text === lastNode) done = true;
    } else {
      const children = node.childNodes;
      for (let i = 0; i < children.length; i++) {
        if (done) return;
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

const STYLE_TEXT = [
  "::highlight(ieh-matches) { background-color: #D5F2E1; color: inherit; }",
  "::highlight(ieh-changed) { background-color: #FCEBC0; color: inherit; }",
  "::highlight(ieh-contradicts) { background-color: #FAD7CF; color: inherit; }",
  "::highlight(ieh-time_mismatch) { background-color: #E6E0F8; color: inherit; }",
  "::highlight(ieh-not_found) { background-color: #E5E9EE; color: inherit; }",
].join("\n");

/** Ensures exactly one <style data-ieh-highlights> in doc.head. Returns it. */
export function ensureHighlightStyles(doc: Document): HTMLStyleElement {
  const existing = doc.head.querySelector(`style[${STYLE_ATTR}]`);
  if (existing) return existing as HTMLStyleElement;
  const style = doc.createElement("style");
  style.setAttribute(STYLE_ATTR, "");
  style.textContent = STYLE_TEXT;
  doc.head.appendChild(style);
  return style;
}

/** Deletes the five ieh-<color> names from the registry, nothing else. */
export function clearHighlights(registry: HighlightDeps["registry"]): void {
  for (const color of HIGHLIGHT_COLORS) {
    registry.delete(highlightName(color));
  }
}

const PRIORITY: Record<HighlightColor, number> = {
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
  ensureHighlightStyles(deps.doc);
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
  const ordered: PaintedFinding[] = [];
  for (const claim of annotation.claims) {
    for (const finding of claim.findings) {
      const color = finding.color as HighlightColor;
      if (!(HIGHLIGHT_COLORS as readonly string[]).includes(color)) continue;
      const entries = colorRanges.get(color);
      if (!entries) continue;
      const entry = entries.find((e) => e.finding === finding);
      if (entry) {
        ordered.push({ claim_id: entry.claim_id, finding: entry.finding, range: entry.range });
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
