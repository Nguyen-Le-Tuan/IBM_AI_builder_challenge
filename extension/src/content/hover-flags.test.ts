import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  paintAnnotation,
  type HighlightLike,
  type HighlightDeps,
  type PaintedFinding,
} from "./highlights.js";

import { findingAt, findingsAt, initHover } from "./hover.js";
import type { RectsOf } from "./hover.js";
import { createCardController } from "../card/hover-card.js";
import type { AnchorRect, CardController } from "../card/hover-card.js";
import type { CardChain } from "../card/provenance-strip.js";
import type { Annotation, Finding } from "../shared/annotation.js";
import type { CardClaim } from "../card/verdict-line.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json (fictional fixture data)
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const EX = JSON.parse(readFileSync(examplePath, "utf-8")) as Annotation;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWindow() {
  return new Window({ settings: { disableErrorCapturing: true } });
}

function makeDoc() {
  return makeWindow().document as unknown as Document;
}

function makeRegistry() {
  const map = new Map<string, HighlightLike & { ranges?: Range[] }>();
  const registry = {
    set(name: string, h: HighlightLike) { map.set(name, h); },
    delete(name: string) { return map.delete(name); },
  };
  return { map, registry };
}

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

/** Paint EX onto a fresh doc and return [painted, deps, doc]. */
function paintEX(annotation?: Annotation): { painted: PaintedFinding[]; doc: Document } {
  const doc = makeDoc();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const root = doc.createRange();
  root.selectNodeContents(p);
  const { deps } = makeDeps(doc);
  const painted = paintAnnotation(root, annotation ?? EX, deps);
  return { painted, doc };
}

/** RectsOf that assigns each range its own distinct rectangle. */
function makeRectsOf(entries: Array<{ range: Range; rect: AnchorRect }>): RectsOf {
  const map = new Map<Range, AnchorRect[]>(entries.map(({ range, rect }) => [range, [rect]]));
  return (r: Range) => map.get(r) ?? [];
}

/** Extract claim_ids from a PaintedFinding list. */
function ids(list: PaintedFinding[]): string[] {
  return list.map((e) => e.claim_id);
}

// ---------------------------------------------------------------------------
// MOCK findings and rectangles
// ---------------------------------------------------------------------------
const R1: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
const R2: AnchorRect = { left: 300, top: 200, right: 400, bottom: 220 };
const R_INF: AnchorRect = { left: 100, top: 200, right: Infinity, bottom: 220 };

function makeFinding(color: string): Finding {
  return {
    type: "MOCK",
    color,
    post_span: { start: 0, end: 1 },
    source_doc: "MOCK",
    source_quote: "MOCK",
    source_quote_verified: false,
  };
}

function makeEntry(doc: Document, claimId: string, color: string, rect: AnchorRect): PaintedFinding & { _rect: AnchorRect } {
  const range = doc.createRange();
  const finding = makeFinding(color);
  return { claim_id: claimId, finding, range, _rect: rect };
}

// We need a shared doc for ranges
const _sharedDoc = makeDoc();

const E1 = makeEntry(_sharedDoc, "e1", "changed",    R1);
const E2 = makeEntry(_sharedDoc, "e2", "contradicts", R1);
const E3 = makeEntry(_sharedDoc, "e3", "changed",    R1);
const E4 = makeEntry(_sharedDoc, "e4", "matches",    R2);
const E5 = makeEntry(_sharedDoc, "e5", "purple",     R1);
const E6 = makeEntry(_sharedDoc, "e6", "matches",    R_INF);

const allEntries = [E1, E2, E3, E4, E5, E6];

const rectsOf = makeRectsOf(
  allEntries.map((e) => ({ range: e.range, rect: e._rect }))
);

// ---------------------------------------------------------------------------
// Criterion: findingsAt, by priority
// ---------------------------------------------------------------------------
test("findingsAt – by priority: [E1,E2,E3,E4] at three points", () => {
  const list = [E1, E2, E3, E4];

  // at R1 center: should give E2 (contradicts=5), E1 (changed=4), E3 (changed=4), no E4
  const at1 = findingsAt(list, { x: 140, y: 210 }, rectsOf);
  assert.deepEqual(ids(at1), ["e2", "e1", "e3"], "at (140,210): contradicts first, then changed in painted order");

  // at R2 center: should give E4 only
  const at2 = findingsAt(list, { x: 350, y: 210 }, rectsOf);
  assert.deepEqual(ids(at2), ["e4"], "at (350,210): only E4");

  // at a miss: nothing
  const at3 = findingsAt(list, { x: 250, y: 210 }, rectsOf);
  assert.deepEqual(ids(at3), [], "at (250,210): no findings");
});

// ---------------------------------------------------------------------------
// Criterion: Equal priority keeps painted order, unknown colour comes last
// ---------------------------------------------------------------------------
test("findingsAt – equal priority keeps painted order", () => {
  // [E3, E1]: both changed (priority 4), painted order preserved
  const a = findingsAt([E3, E1], { x: 140, y: 210 }, rectsOf);
  assert.deepEqual(ids(a), ["e3", "e1"], "[E3,E1] at R1: painted order preserved");
});

test("findingsAt – unknown colour comes last", () => {
  // [E5, E1, E2]: E2=contradicts(5), E1=changed(4), E5=purple(0)
  const b = findingsAt([E5, E1, E2], { x: 140, y: 210 }, rectsOf);
  assert.deepEqual(ids(b), ["e2", "e1", "e5"], "[E5,E1,E2]: unknown colour last");

  // [E5, E6]: E6=matches(1)>E5=purple(0), so E6 first
  // Note: E6 uses R_INF which has right:Infinity — but the point (140,210) must be finite
  // and E6's rect has left:100,top:200,right:Infinity,bottom:220, so 100<=140<=Inf and 200<=210<=220 → under
  const c = findingsAt([E5, E6], { x: 140, y: 210 }, rectsOf);
  assert.deepEqual(ids(c), ["e6", "e5"], "[E5,E6]: matches>unknown");
});

// ---------------------------------------------------------------------------
// Criterion: Not a point
// ---------------------------------------------------------------------------
test("findingsAt – returns [] when point is not finite", () => {
  // NaN x
  const a = findingsAt([E1, E2], { x: NaN, y: 210 }, rectsOf);
  assert.deepEqual(ids(a), [], "NaN x → []");

  // Infinity y
  const b = findingsAt([E1, E2], { x: 140, y: Infinity }, rectsOf);
  assert.deepEqual(ids(b), [], "Infinity y → []");

  // Infinity x with E6 (whose rect has right:Infinity)
  // Without the finite check, Infinity ≤ Infinity is true so E6 would match
  const c = findingsAt([E6], { x: Infinity, y: 210 }, rectsOf);
  assert.deepEqual(ids(c), [], "Infinity x with E6's inf rect → [] (guarded by finite check)");
});

// ---------------------------------------------------------------------------
// Criterion: A new array, input unchanged
// ---------------------------------------------------------------------------
test("findingsAt – returns new array and does not mutate painted", () => {
  const list = [E1, E2, E3, E4];
  const originalIds = ids(list);

  const result = findingsAt(list, { x: 140, y: 210 }, rectsOf);

  // Not the same array reference
  assert.ok(result !== list, "result must not be the same array as input");

  // Input array is unchanged
  assert.deepEqual(ids(list), originalIds, "input array ids unchanged after call");
  assert.deepEqual(originalIds, ["e1", "e2", "e3", "e4"], "input was [e1,e2,e3,e4]");
});

// ---------------------------------------------------------------------------
// Criterion: findingAt agrees with findingsAt
// ---------------------------------------------------------------------------
test("findingAt agrees with findingsAt – for two lists and three points", () => {
  const lists = [
    [E1, E2, E3, E4, E5],
    [E3, E1],
  ];
  const points = [
    { x: 140, y: 210 },
    { x: 350, y: 210 },
    { x: 250, y: 210 },
  ];

  for (const list of lists) {
    for (const point of points) {
      const all = findingsAt(list, point, rectsOf);
      const single = findingAt(list, point, rectsOf);

      if (all.length === 0) {
        assert.ok(single === null, `findingAt must be null when findingsAt is empty (point ${point.x},${point.y})`);
      } else {
        assert.ok(single === all[0], `findingAt must be === findingsAt[0] (point ${point.x},${point.y})`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Criterion: The hover passes the others
// ---------------------------------------------------------------------------
test("The hover passes the others – initHover shows first finding and passes rest as others", () => {
  const doc = makeDoc();

  const claimE2: CardClaim = { verdict: "contradicted", relative_to: ["d2"] };

  // Create entries with fresh ranges in this doc
  const makeLocalEntry = (claimId: string, color: string, rect: AnchorRect): PaintedFinding & { _rect: AnchorRect } => {
    const range = doc.createRange();
    const finding = makeFinding(color);
    return { claim_id: claimId, finding, range, _rect: rect };
  };

  const lE1 = makeLocalEntry("e1", "changed",    R1);
  const lE2: PaintedFinding & { _rect: AnchorRect } = {
    ...makeLocalEntry("e2", "contradicts", R1),
    claim: claimE2,
  };
  const lE3 = makeLocalEntry("e3", "changed",    R1);
  const lE4 = makeLocalEntry("e4", "matches",    R2);

  const localEntries = [lE1, lE2, lE3, lE4];

  const localRectsOf = makeRectsOf(
    localEntries.map((e) => ({ range: e.range, rect: e._rect }))
  );

  type ShowArgs = {
    finding: Finding;
    anchor: AnchorRect;
    pointer: { x: number; y: number };
    sourceUrl: unknown;
    chain: unknown;
    claim: unknown;
    others: unknown;
  };
  const showCalls: ShowArgs[] = [];

  const fakeController: CardController = {
    show(finding, anchor, pointer, sourceUrl, chain, claim, others) {
      const el = doc.createElement("div");
      showCalls.push({ finding, anchor, pointer, sourceUrl, chain, claim, others });
      return el;
    },
    hide() {},
    current() { return null; },
  };

  const handle = initHover(doc, () => [lE1, lE2, lE3, lE4], fakeController, localRectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Mousemove over R1 at (140, 210): E2 is highest priority (contradicts=5)
  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 1, "show called once after moving over R1");

  // First argument is E2.finding
  assert.ok(showCalls[0]!.finding === lE2.finding, "first argument must be E2.finding (highest priority)");

  // Sixth argument is E2.claim
  assert.ok(showCalls[0]!.claim === claimE2, "sixth argument must be E2.claim");

  // Seventh argument is an array of length 2 with E1.finding then E3.finding
  const others0 = showCalls[0]!.others as Finding[];
  assert.ok(Array.isArray(others0), "others must be an array");
  assert.equal(others0.length, 2, "others must have length 2");
  assert.ok(others0[0] === lE1.finding, "others[0] must be E1.finding");
  assert.ok(others0[1] === lE3.finding, "others[1] must be E3.finding");

  // Mousemove over R2 at (350, 210): only E4
  doc.dispatchEvent(new ME("mousemove", { clientX: 350, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 2, "show called second time after moving over R2");

  // First argument is E4.finding
  assert.ok(showCalls[1]!.finding === lE4.finding, "second show: first argument must be E4.finding");

  // Seventh argument is an empty array
  const others1 = showCalls[1]!.others as Finding[];
  assert.ok(Array.isArray(others1), "others must be an array for E4");
  assert.equal(others1.length, 0, "others must have length 0 for E4 (no other findings)");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Through the real card
// ---------------------------------------------------------------------------
test("Through the real card – also-flagged section shows other findings", () => {
  // Build OV: a MOCK copy of EX whose one claim has four findings
  // A: first finding of EX ("prevents", "changed")
  // B: copy of A with color "contradicts" and explanation "MOCK contradicts note"
  // C: copy of A with explanation "MOCK second changed note"
  // D: second finding of EX ("Alzheimer's")
  const A: Finding = { ...EX.claims[0]!.findings[0]! };
  const B: Finding = { ...A, color: "contradicts", explanation: "MOCK contradicts note" };
  const C: Finding = { ...A, explanation: "MOCK second changed note" };
  const D: Finding = { ...EX.claims[0]!.findings[1]! };

  const OV: Annotation = {
    ...EX,
    claims: [
      {
        ...EX.claims[0]!,
        claim_id: "c1",
        findings: [A, B, C, D],
      },
    ],
  } as unknown as Annotation;

  // Paint OV
  const { painted, doc } = paintEX(OV);

  // painted should have 4 entries (one per finding)
  assert.equal(painted.length, 4, "must have exactly four painted findings");

  // Assign rectangles:
  // A, B, C → R1; D → { left: 200, top: 200, right: 320, bottom: 220 }
  const rectD: AnchorRect = { left: 200, top: 200, right: 320, bottom: 220 };

  // Find the ranges for A, B, C, D by matching findings by reference
  // paintAnnotation creates entries in finding order, so painted[0]=A, [1]=B, [2]=C, [3]=D
  const rangeA = painted[0]!.range;
  const rangeB = painted[1]!.range;
  const rangeC = painted[2]!.range;
  const rangeD = painted[3]!.range;

  const localRectsOf = makeRectsOf([
    { range: rangeA, rect: R1 },
    { range: rangeB, rect: R1 },
    { range: rangeC, rect: R1 },
    { range: rangeD, rect: rectD },
  ]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => painted, controller, localRectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Mousemove at (140, 210): inside R1, hits A (changed), B (contradicts), C (changed)
  // B has highest priority (contradicts=5), so it's the main finding
  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cards1 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards1.length, 1, "exactly one [data-ieh-card] after mousemove over R1");

  const shadow1 = cards1[0]!.shadowRoot!;

  // Main finding's label is "Contradicts source"
  const cardLabel1 = shadow1.querySelector(".card-label");
  assert.ok(cardLabel1 !== null, ".card-label must exist");
  assert.equal(cardLabel1!.textContent, "Contradicts source", "card label must be Contradicts source");

  // Exactly two [data-ieh-also-item] elements (A and C, the other two changed)
  const alsoItems1 = shadow1.querySelectorAll("[data-ieh-also-item]");
  assert.equal(alsoItems1.length, 2, "must have exactly two [data-ieh-also-item]");

  // Both labels are "Changed from source"
  const alsoLabel0 = alsoItems1[0]!.querySelector(".card-also-label");
  const alsoLabel1 = alsoItems1[1]!.querySelector(".card-also-label");
  assert.ok(alsoLabel0 !== null, "first also-item must have .card-also-label");
  assert.ok(alsoLabel1 !== null, "second also-item must have .card-also-label");
  assert.equal(alsoLabel0!.textContent, "Changed from source", "first also-item label must be Changed from source");
  assert.equal(alsoLabel1!.textContent, "Changed from source", "second also-item label must be Changed from source");

  // Notes: first is A.explanation, second is C.explanation
  const alsoNote0 = alsoItems1[0]!.querySelector(".card-also-note");
  const alsoNote1 = alsoItems1[1]!.querySelector(".card-also-note");
  assert.ok(alsoNote0 !== null, "first also-item must have .card-also-note");
  assert.ok(alsoNote1 !== null, "second also-item must have .card-also-note");
  assert.equal(alsoNote0!.textContent, A.explanation, "first also-note text must be A.explanation");
  assert.equal(alsoNote1!.textContent, "MOCK second changed note", "second also-note text must be MOCK second changed note");

  // Exactly one [data-ieh-verdict] with the right text
  const verdicts1 = shadow1.querySelectorAll("[data-ieh-verdict]");
  assert.equal(verdicts1.length, 1, "exactly one [data-ieh-verdict]");
  assert.equal(verdicts1[0]!.textContent, "Claim not established by journal.example", "verdict text correct");

  // Mousemove at (260, 210): inside rectD, hits only D
  doc.dispatchEvent(new ME("mousemove", { clientX: 260, clientY: 210, bubbles: true }));

  const cards2 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards2.length, 1, "exactly one [data-ieh-card] after mousemove over D");

  const shadow2 = cards2[0]!.shadowRoot!;

  // D is "changed" → label is "Changed from source"
  const cardLabel2 = shadow2.querySelector(".card-label");
  assert.ok(cardLabel2 !== null, ".card-label must exist for D");
  assert.equal(cardLabel2!.textContent, "Changed from source", "card label for D must be Changed from source");

  // No [data-ieh-also] element
  const also2 = shadow2.querySelectorAll("[data-ieh-also]");
  assert.equal(also2.length, 0, "no [data-ieh-also] when only one finding under pointer");

  handle.dispose();
});
