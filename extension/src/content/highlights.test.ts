import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  HIGHLIGHT_COLORS,
  highlightName,
  rangeForSpan,
  ensureHighlightStyles,
  clearHighlights,
  paintAnnotation,
  type HighlightLike,
  type HighlightDeps,
  type PaintedFinding,
} from "./highlights.js";

import type { Annotation, Finding, Span } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json (fictional fixture data)
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const mockAnnotation = JSON.parse(readFileSync(examplePath, "utf-8")) as Annotation;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Creates a fresh happy-dom window/document for each test. */
function makeDoc() {
  const window = new Window();
  return window.document as unknown as Document;
}

/** Fake registry backed by a Map. */
function makeRegistry() {
  const map = new Map<string, HighlightLike & { ranges?: Range[] }>();
  const registry = {
    set(name: string, h: HighlightLike) { map.set(name, h); },
    delete(name: string) { return map.delete(name); },
  };
  return { map, registry };
}

/** Fake createHighlight: stores the ranges array and returns a mutable object. */
function makeDeps(doc: Document): { deps: HighlightDeps; map: Map<string, HighlightLike & { ranges?: Range[] }> } {
  const { map, registry } = makeRegistry();
  const deps: HighlightDeps = {
    doc,
    registry,
    createHighlight(ranges: Range[]) {
      return { priority: 0, ranges } as HighlightLike & { ranges: Range[] };
    },
  };
  return { deps, map };
}

// ---------------------------------------------------------------------------
// Criterion: One text node
// ---------------------------------------------------------------------------
test("rangeForSpan – one text node: span 7-15 gives 'prevents'", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  const r = rangeForSpan(root, { start: 7, end: 15 }, doc);
  assert.ok(r !== null, "range must not be null");
  assert.equal(r!.toString(), "prevents");
  assert.equal(r!.startContainer.nodeType, 3, "startContainer must be a text node");
  assert.equal(r!.endContainer.nodeType, 3, "endContainer must be a text node");
});

test("rangeForSpan – one text node: span 16-27 gives 'Alzheimer\\'s' (straight apostrophe)", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  const r = rangeForSpan(root, { start: 16, end: 27 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "Alzheimer's");
  assert.equal(r!.startContainer.nodeType, 3);
  assert.equal(r!.endContainer.nodeType, 3);
});

// ---------------------------------------------------------------------------
// Criterion: Across elements
// ---------------------------------------------------------------------------
test("rangeForSpan – across elements: span 7-15 gives 'prevents', cross-node", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>Coffee <b>prev</b>ents Alzheimer's</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  const r = rangeForSpan(root, { start: 7, end: 15 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "prevents");
  // Start container must be the text inside <b>
  const b = doc.body.querySelector("b")!;
  assert.equal(r!.startContainer, b.firstChild, "startContainer must be text inside <b>");
  // End container must be the text node after <b>
  assert.equal(r!.endContainer.nodeType, 3);
  assert.ok(r!.endContainer !== b.firstChild, "endContainer must be outside <b>");
});

// ---------------------------------------------------------------------------
// Regression: reviewer Finding 1 – element-node boundaries
// Example A: setEnd(p2, 0) with text in a sibling before p2
// Example B: setStart(p1, 1) with offset past p1's last child
// Example C: (element, 0) end boundary on a nested element
// ---------------------------------------------------------------------------
test("rangeForSpan – regression A: setEnd(nextSibling, 0) finds text in preceding sibling subtree", () => {
  const doc = makeDoc();
  // <div><p id="p1">One two</p><p id="p2">three four</p></div>
  doc.body.innerHTML = "<div><p id='p1'>One two</p><p id='p2'>three four</p></div>";
  const p1 = doc.body.querySelector("#p1")!;
  const p2 = doc.body.querySelector("#p2")!;
  const root = doc.createRange();
  // Start at the text node in p1, end at (p2, 0) — before all of p2's children
  root.setStart(p1.firstChild!, 0);
  root.setEnd(p2, 0);
  // root.toString() should be "One two" (p2's content not included)
  assert.equal(root.toString(), "One two");

  const r = rangeForSpan(root, { start: 4, end: 7 }, doc);
  assert.ok(r !== null, "range must not be null for (p2, 0) end boundary");
  assert.equal(r!.toString(), "two");
});

test("rangeForSpan – regression B: setStart(element, childCount) finds text in following sibling subtree", () => {
  const doc = makeDoc();
  // <div><p id="p1">One two</p><p id="p2">three four</p></div>
  doc.body.innerHTML = "<div><p id='p1'>One two</p><p id='p2'>three four</p></div>";
  const p1 = doc.body.querySelector("#p1")!;
  const p2 = doc.body.querySelector("#p2")!;
  const root = doc.createRange();
  // Start at (p1, 1) — after p1's only child — end at (p2, 1)
  root.setStart(p1, 1);
  root.setEnd(p2, 1);
  // root.toString() should be "three four" (p1's content not included)
  assert.equal(root.toString(), "three four");

  const r = rangeForSpan(root, { start: 0, end: 5 }, doc);
  assert.ok(r !== null, "range must not be null for (p1, childCount) start boundary");
  assert.equal(r!.toString(), "three");
});

test("rangeForSpan – regression C: (element, 0) end boundary on a nested element", () => {
  const doc = makeDoc();
  // <div><p><b>bold</b>after</p></div>
  doc.body.innerHTML = "<div><p><b>bold</b>after</p></div>";
  const b = doc.body.querySelector("b")!;
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  // Start at start of <b>'s text, end at (p, 0) — before <b> element itself
  // This range is degenerate (empty), so root.toString() === ""
  // Instead, use setEnd(b, 0) — before <b>'s first child:
  // root spans from (p, 0) start to (b, 0) end — still empty
  // Better example: start = (div, 0), end = (p, 0) — before <p>
  const div = doc.body.querySelector("div")!;
  root.setStart(div, 0);
  root.setEnd(p, 0);
  // root.toString() === "" (before p's children)
  assert.equal(root.toString(), "");
  // For a valid range, rangeForSpan should return null (no text in range)
  assert.equal(rangeForSpan(root, { start: 0, end: 1 }, doc), null,
    "range with no text must yield null for any span");
});

test("rangeForSpan – regression C2: setEnd(p, 1) captures only first child of p", () => {
  const doc = makeDoc();
  // <div><p><b>bold</b><span>span</span></p></div>
  doc.body.innerHTML = "<div><p><b>bold</b><span>after</span></p></div>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  // Start = (p, 0), End = (p, 1) — only the <b> child is included
  root.setStart(p, 0);
  root.setEnd(p, 1);
  assert.equal(root.toString(), "bold");

  const r = rangeForSpan(root, { start: 0, end: 4 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "bold");

  // Span beyond "bold" must return null (only 4 chars in range)
  assert.equal(rangeForSpan(root, { start: 0, end: 9 }, doc), null);
});

// ---------------------------------------------------------------------------
// Regression: element child-offset boundaries respected (reviewer Finding 1)
// ---------------------------------------------------------------------------
test("rangeForSpan – root uses element child offsets: setStart(p,1) setEnd(p,2) selects only <b> child", () => {
  const doc = makeDoc();
  // <p> has three children: textNode("before"), <b>("target"), textNode("after")
  doc.body.innerHTML = "<p>before<b>target</b>after</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  // Start between child 0 ("before") and child 1 (<b>), end between child 1 (<b>) and child 2 ("after")
  root.setStart(p, 1);
  root.setEnd(p, 2);
  // root.toString() should be "target"
  assert.equal(root.toString(), "target");

  // span 0-6 should give "target", not "before"
  const r = rangeForSpan(root, { start: 0, end: 6 }, doc);
  assert.ok(r !== null, "range must not be null");
  assert.equal(r!.toString(), "target", "must map to 'target', not 'before'");
});

test("rangeForSpan – root uses element child offsets: setStart(p,0) setEnd(p,1) selects only text before <b>", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>before<b>target</b>after</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  // Start at child 0 ("before"), end at child 1 (<b>) — selects only "before"
  root.setStart(p, 0);
  root.setEnd(p, 1);
  assert.equal(root.toString(), "before");

  const r = rangeForSpan(root, { start: 0, end: 6 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "before");
});

test("rangeForSpan – root spans from mid-child to end: setStart(p,1) selectNodeContents includes b and after", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>before<b>target</b>after</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  // Start between child 0 and child 1, end at the end of p's children
  root.setStart(p, 1);
  root.setEnd(p, 3); // 3 children total
  assert.equal(root.toString(), "targetafter");

  const r = rangeForSpan(root, { start: 0, end: 6 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "target");

  const r2 = rangeForSpan(root, { start: 6, end: 11 }, doc);
  assert.ok(r2 !== null);
  assert.equal(r2!.toString(), "after");
});

// ---------------------------------------------------------------------------
// Criterion: Root inside a text node
// ---------------------------------------------------------------------------
test("rangeForSpan – root starts mid-text-node: span 0-8 gives 'prevents'", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const textNode = doc.body.querySelector("p")!.firstChild as Text;
  // root starts at offset 7 ("prevents...") and ends at offset 27 ("Alzheimer's")
  const root = doc.createRange();
  root.setStart(textNode, 7);
  root.setEnd(textNode, 27);
  // root.toString() === "prevents Alzheimer's"

  const r = rangeForSpan(root, { start: 0, end: 8 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "prevents");
});

// ---------------------------------------------------------------------------
// Criterion: Root over two blocks
// ---------------------------------------------------------------------------
test("rangeForSpan – root over two blocks: root.toString() and span 4-12 gives 'twothree'", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<div><p>One two</p><p>three four</p></div>";
  const div = doc.body.querySelector("div")!;
  const root = doc.createRange();
  root.selectNodeContents(div);

  // Verify root.toString() concatenates without separator
  assert.equal(root.toString(), "One twothree four");

  const r = rangeForSpan(root, { start: 4, end: 12 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "twothree");
});

// ---------------------------------------------------------------------------
// Criterion: UTF-16 offsets (emoji = 2 code units)
// ---------------------------------------------------------------------------
test("rangeForSpan – UTF-16: emoji counts as 2 code units, span 3-11 gives 'prevents'", () => {
  const doc = makeDoc();
  // "😀 prevents" — "😀" is U+1F600, 2 UTF-16 code units, then space then "prevents"
  doc.body.innerHTML = "<p>\uD83D\uDE00 prevents</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  // root.toString() === "😀 prevents" — "😀" is 2 code units, " " is 1, "prevents" starts at 3
  assert.equal(root.toString(), "\uD83D\uDE00 prevents");
  const r = rangeForSpan(root, { start: 3, end: 11 }, doc);
  assert.ok(r !== null);
  assert.equal(r!.toString(), "prevents");
});

// ---------------------------------------------------------------------------
// Criterion: rangeForSpan returns null for invalid spans
// ---------------------------------------------------------------------------
test("rangeForSpan – returns null for negative start", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>hello world</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const before = root.toString();
  assert.equal(rangeForSpan(root, { start: -1, end: 5 }, doc), null);
  assert.equal(root.toString(), before);
});

test("rangeForSpan – returns null for end beyond text length", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>hello</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const before = root.toString();
  assert.equal(rangeForSpan(root, { start: 0, end: 999 }, doc), null);
  assert.equal(root.toString(), before);
});

test("rangeForSpan – returns null when start === end (empty span)", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>hello</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const before = root.toString();
  assert.equal(rangeForSpan(root, { start: 2, end: 2 }, doc), null);
  assert.equal(root.toString(), before);
});

test("rangeForSpan – returns null when start > end", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>hello</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const before = root.toString();
  assert.equal(rangeForSpan(root, { start: 4, end: 2 }, doc), null);
  assert.equal(root.toString(), before);
});

test("rangeForSpan – returns null for non-integer offset", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>hello</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const before = root.toString();
  assert.equal(rangeForSpan(root, { start: 1.5, end: 4 }, doc), null);
  assert.equal(root.toString(), before);
});

// ---------------------------------------------------------------------------
// Criterion: paintAnnotation with the MOCK contract example
// ---------------------------------------------------------------------------
test("paintAnnotation – MOCK contract: registry holds exactly ieh-changed, priority 4, two ranges, two PaintedFindings with claim_id c1", () => {
  const doc = makeDoc();
  // MOCK fixture text matches contracts/annotation.example.json post_quote (straight apostrophe)
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const bodyBefore = doc.body.innerHTML;

  const { deps, map } = makeDeps(doc);

  // MOCK annotation from contracts/annotation.example.json (fictional data)
  const result = paintAnnotation(root, mockAnnotation, deps);

  // Only ieh-changed should be in registry
  assert.equal(map.size, 1, "registry must hold exactly one entry");
  assert.ok(map.has("ieh-changed"), "must have ieh-changed");
  assert.ok(!map.has("ieh-matches"), "must not have ieh-matches");

  const h = map.get("ieh-changed") as HighlightLike & { ranges?: Range[] };
  assert.equal(h.priority, 4);

  const ranges = (h as unknown as { ranges: Range[] }).ranges;
  assert.equal(ranges.length, 2);
  const rangeTexts = ranges.map((r) => r.toString()).sort();
  // Straight apostrophe, matching the MOCK contract fixture
  assert.deepEqual(rangeTexts, ["Alzheimer's", "prevents"]);

  assert.equal(result.length, 2);
  assert.ok(result.every((pf) => pf.claim_id === "c1"), "all results must have claim_id c1");

  // Page content must be untouched
  assert.equal(doc.body.innerHTML, bodyBefore);
});

// ---------------------------------------------------------------------------
// Criterion: page content untouched; second call leaves exactly one style element
// ---------------------------------------------------------------------------
test("paintAnnotation – body.innerHTML unchanged; calling twice leaves exactly one style[data-ieh-highlights]", () => {
  const doc = makeDoc();
  // Straight apostrophe, matching the MOCK contract fixture
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const bodyBefore = doc.body.innerHTML;

  const { deps } = makeDeps(doc);

  paintAnnotation(root, mockAnnotation, deps);
  paintAnnotation(root, mockAnnotation, deps);

  assert.equal(doc.body.innerHTML, bodyBefore, "body must not change");

  const styles = doc.head.querySelectorAll("style[data-ieh-highlights]");
  assert.equal(styles.length, 1, "must have exactly one style[data-ieh-highlights]");
});

// ---------------------------------------------------------------------------
// Criterion: MOCK annotation with one finding per colour
// ---------------------------------------------------------------------------
test("paintAnnotation – one finding per color: registry holds five names with correct priorities", () => {
  const doc = makeDoc();
  // Text: "aaaaabbbbbcccccdddddeeeee" (25 chars, 5 chars each slot)
  doc.body.innerHTML = "<p>aaaaabbbbbcccccdddddeeeee</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  const { deps, map } = makeDeps(doc);

  // MOCK annotation with one finding per color (fictional data)
  const mockAll: Annotation = {
    check_id: "mock-all-colors",
    status: "complete",
    post: { platform: "fixture", post_id: "px", created_at: "2026-01-01T00:00:00Z" },
    sources: [],
    provenance: [],
    claims: [
      {
        claim_id: "cx",
        post_quote: "aaaaabbbbbcccccdddddeeeee",
        span: { start: 0, end: 25 },
        verdict: "not_established",
        relative_to: [],
        findings: [
          { type: "t", color: "matches",      post_span: { start:  0, end:  5 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          { type: "t", color: "changed",      post_span: { start:  5, end: 10 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          { type: "t", color: "contradicts",  post_span: { start: 10, end: 15 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          { type: "t", color: "time_mismatch",post_span: { start: 15, end: 20 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          { type: "t", color: "not_found",    post_span: { start: 20, end: 25 }, source_doc: "d", source_quote: "", source_quote_verified: false },
        ],
      },
    ],
    trace: { prompt_version: "mock" },
  };

  paintAnnotation(root, mockAll, deps);

  assert.equal(map.size, 5);
  assert.equal((map.get("ieh-matches") as HighlightLike).priority, 1);
  assert.equal((map.get("ieh-changed") as HighlightLike).priority, 4);
  assert.equal((map.get("ieh-contradicts") as HighlightLike).priority, 5);
  assert.equal((map.get("ieh-time_mismatch") as HighlightLike).priority, 3);
  assert.equal((map.get("ieh-not_found") as HighlightLike).priority, 2);
});

// ---------------------------------------------------------------------------
// Criterion: unknown color and out-of-range span are skipped
// ---------------------------------------------------------------------------
test("paintAnnotation – 'purple' color and out-of-range span skipped; valid finding is painted", () => {
  const doc = makeDoc();
  // Straight apostrophe, matching the MOCK contract fixture
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const textLen = root.toString().length;

  const { deps, map } = makeDeps(doc);

  // MOCK annotation with an invalid color, an out-of-bounds span, and one valid finding
  const mockSkip: Annotation = {
    check_id: "mock-skip",
    status: "complete",
    post: { platform: "fixture", post_id: "ps", created_at: "2026-01-01T00:00:00Z" },
    sources: [],
    provenance: [],
    claims: [
      {
        claim_id: "cs",
        post_quote: "",
        span: { start: 0, end: 5 },
        verdict: "not_established",
        relative_to: [],
        findings: [
          // bad color
          { type: "t", color: "purple", post_span: { start: 0, end: 7 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          // out-of-range span (end beyond text length)
          { type: "t", color: "matches", post_span: { start: 0, end: textLen + 10 }, source_doc: "d", source_quote: "", source_quote_verified: false },
          // valid
          { type: "t", color: "changed", post_span: { start: 7, end: 15 }, source_doc: "d", source_quote: "", source_quote_verified: false },
        ],
      },
    ],
    trace: { prompt_version: "mock" },
  };

  const result = paintAnnotation(root, mockSkip, deps);

  assert.ok(!map.has("ieh-purple" as unknown as string), "must not have ieh-purple");
  assert.ok(!map.has("ieh-matches"), "must not have ieh-matches (bad span)");
  assert.ok(map.has("ieh-changed"), "must have ieh-changed");

  assert.equal(result.length, 1);
  assert.equal(result[0]!.finding.color, "changed");
});

// ---------------------------------------------------------------------------
// Criterion: painting with findings then empty claims leaves no ieh- names
// ---------------------------------------------------------------------------
test("paintAnnotation – painting then painting empty claims clears registry", () => {
  const doc = makeDoc();
  // Straight apostrophe, matching the MOCK contract fixture
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);

  const { deps, map } = makeDeps(doc);

  paintAnnotation(root, mockAnnotation, deps);
  assert.ok(map.size > 0, "should have entries after first paint");

  // MOCK empty annotation (fictional data)
  const mockEmpty: Annotation = {
    check_id: "mock-empty",
    status: "complete",
    post: { platform: "fixture", post_id: "pe", created_at: "2026-01-01T00:00:00Z" },
    sources: [],
    provenance: [],
    claims: [],
    trace: { prompt_version: "mock" },
  };

  paintAnnotation(root, mockEmpty, deps);

  for (const color of HIGHLIGHT_COLORS) {
    assert.ok(!map.has(`ieh-${color}`), `must not have ieh-${color} after empty paint`);
  }
});

// ---------------------------------------------------------------------------
// Criterion: clearHighlights deletes only the five ieh- names
// ---------------------------------------------------------------------------
test("clearHighlights – deletes five ieh- names, leaves 'other' in registry", () => {
  const { map, registry } = makeRegistry();

  // Pre-populate with all five plus an extra
  for (const color of HIGHLIGHT_COLORS) {
    map.set(`ieh-${color}`, { priority: 1 });
  }
  map.set("other", { priority: 99 });

  clearHighlights(registry);

  for (const color of HIGHLIGHT_COLORS) {
    assert.ok(!map.has(`ieh-${color}`), `must not have ieh-${color}`);
  }
  assert.ok(map.has("other"), "must still have 'other'");
});

// ---------------------------------------------------------------------------
// Criterion: style element text contains the correct rules, no gradient
// ---------------------------------------------------------------------------
test("ensureHighlightStyles – style contains all five rules, no gradient", () => {
  const doc = makeDoc();
  const style = ensureHighlightStyles(doc);
  const text = style.textContent ?? "";

  // Check selectors and background-color values
  assert.ok(text.includes("::highlight(ieh-matches)"), "must include ieh-matches selector");
  assert.ok(text.includes("background-color: #D5F2E1"), "must include matches background");

  assert.ok(text.includes("::highlight(ieh-changed)"), "must include ieh-changed selector");
  assert.ok(text.includes("background-color: #FCEBC0"), "must include changed background");

  assert.ok(text.includes("::highlight(ieh-contradicts)"), "must include ieh-contradicts selector");
  assert.ok(text.includes("background-color: #FAD7CF"), "must include contradicts background");

  assert.ok(text.includes("::highlight(ieh-time_mismatch)"), "must include ieh-time_mismatch selector");
  assert.ok(text.includes("background-color: #E6E0F8"), "must include time_mismatch background");

  assert.ok(text.includes("::highlight(ieh-not_found)"), "must include ieh-not_found selector");
  assert.ok(text.includes("background-color: #E5E9EE"), "must include not_found background");

  assert.ok(!text.includes("gradient"), "must not contain 'gradient'");
});

test("ensureHighlightStyles – second call returns same element, no duplicate added", () => {
  const doc = makeDoc();
  const style1 = ensureHighlightStyles(doc);
  const style2 = ensureHighlightStyles(doc);
  assert.equal(style1, style2, "must return the same element");
  const all = doc.head.querySelectorAll("style[data-ieh-highlights]");
  assert.equal(all.length, 1);
});

// ---------------------------------------------------------------------------
// Criterion: highlights.ts does not contain forbidden strings
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Regression: boundary child with no text (reviewer Finding 1)
// <br> at start → firstTextNodeAtOrAfter must skip it and find the next sibling
// ---------------------------------------------------------------------------
test("rangeForSpan – <br> at start of selection: selectNodeContents(<p><br>target</p>) span 0-6 gives 'target'", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p><br>target</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  // root.toString() should be "target" (br contributes no text)
  assert.equal(root.toString(), "target");

  const r = rangeForSpan(root, { start: 0, end: 6 }, doc);
  assert.ok(r !== null, "range must not be null for <br>-prefixed content");
  assert.equal(r!.toString(), "target");
  assert.equal(r!.startContainer.nodeType, 3, "startContainer must be a text node");
  assert.equal(r!.endContainer.nodeType, 3, "endContainer must be a text node");
});

test("rangeForSpan – <br> at end of selection: selectNodeContents(<p>target<br></p>) span 0-6 gives 'target'", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>target<br></p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  // root.toString() should be "target" (br contributes no text)
  assert.equal(root.toString(), "target");

  const r = rangeForSpan(root, { start: 0, end: 6 }, doc);
  assert.ok(r !== null, "range must not be null for <br>-suffixed content");
  assert.equal(r!.toString(), "target");
  assert.equal(r!.startContainer.nodeType, 3, "startContainer must be a text node");
  assert.equal(r!.endContainer.nodeType, 3, "endContainer must be a text node");
});

// ---------------------------------------------------------------------------
// Criterion: highlights.ts does not contain forbidden strings
// ---------------------------------------------------------------------------
test("highlights.ts source does not contain innerHTML, chrome.storage, localStorage, indexedDB, console.", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/highlights.ts"), "utf-8");
  const forbidden = ["innerHTML", "chrome.storage", "localStorage", "indexedDB", "console."];
  for (const word of forbidden) {
    assert.ok(!src.includes(word), `source must not contain '${word}'`);
  }
});
