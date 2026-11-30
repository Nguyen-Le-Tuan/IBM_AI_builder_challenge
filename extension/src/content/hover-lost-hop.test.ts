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
import type { Annotation, Finding } from "../shared/annotation.js";
import { LOST_AT_POST, LOST_AT_ARTICLE, LOST_AT_POST_TEXT } from "../card/provenance-strip.js";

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

/** RectsOf that assigns each range its own distinct rectangle. */
function makeRectsOf(entries: Array<{ range: Range; rect: AnchorRect }>): RectsOf {
  const map = new Map<Range, AnchorRect[]>(entries.map(({ range, rect }) => [range, [rect]]));
  return (r: Range) => map.get(r) ?? [];
}

/** Extract claim_ids from a PaintedFinding list. */
function ids(list: PaintedFinding[]): string[] {
  return list.map((e) => e.claim_id);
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

/** Paint EX (or a passed annotation) onto a fresh doc and return { painted, doc }. */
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

// ---------------------------------------------------------------------------
// MOCK findings and rectangles  (all data is MOCK)
// ---------------------------------------------------------------------------

// R1 is the shared rectangle used in criteria
const R1: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };

function makeFinding(color: string, lostAtHop?: unknown): Finding {
  const f: Finding = {
    type: "MOCK",
    color,
    post_span: { start: 0, end: 1 },
    source_doc: "MOCK",
    source_quote: "MOCK",
    source_quote_verified: false,
  };
  if (lostAtHop !== undefined) {
    (f as unknown as Record<string, unknown>)["lost_at_hop"] = lostAtHop;
  }
  return f;
}

// Shared doc for all static entries
const _sharedDoc = makeDoc();

function makeEntry(
  doc: Document,
  claimId: string,
  color: string,
  rect: AnchorRect,
  lostAtHop?: unknown,
): PaintedFinding & { _rect: AnchorRect } {
  const range = doc.createRange();
  const finding = makeFinding(color, lostAtHop);
  return { claim_id: claimId, finding, range, _rect: rect };
}

// Entries L1–L9 as defined in the acceptance criteria
const L1 = makeEntry(_sharedDoc, "l1", "changed",     R1);                       // no lost_at_hop
const L2 = makeEntry(_sharedDoc, "l2", "changed",     R1, LOST_AT_POST);         // string
const L3 = makeEntry(_sharedDoc, "l3", "changed",     R1, LOST_AT_ARTICLE);      // string
const L4 = makeEntry(_sharedDoc, "l4", "contradicts", R1);                       // no lost_at_hop
const L5 = makeEntry(_sharedDoc, "l5", "contradicts", R1, LOST_AT_POST);         // string
const L6 = makeEntry(_sharedDoc, "l6", "matches",     R1, LOST_AT_POST);         // string but lower priority
const L7 = makeEntry(_sharedDoc, "l7", "changed",     R1, "");                   // empty string — counts as string
const L8 = makeEntry(_sharedDoc, "l8", "changed",     R1, null as unknown);      // null — does NOT count
const L9 = makeEntry(_sharedDoc, "l9", "changed",     R1, 5 as unknown);         // number — does NOT count

const allEntries = [L1, L2, L3, L4, L5, L6, L7, L8, L9];

// Build rectsOf from all static entries
const rectsOf = makeRectsOf(allEntries.map((e) => ({ range: e.range, rect: e._rect })));

// Convenience wrapper
function at(list: PaintedFinding[]): string[] {
  return ids(findingsAt(list, { x: 140, y: 210 }, rectsOf));
}

// ---------------------------------------------------------------------------
// Criterion: A lost hop comes first among equals
// ---------------------------------------------------------------------------
test("lost-hop: a lost hop comes first among equals", () => {
  assert.deepEqual(at([L1, L2]), ["l2", "l1"], "at([L1, L2]) must be [l2, l1]");
  assert.deepEqual(at([L2, L1]), ["l2", "l1"], "at([L2, L1]) must be [l2, l1]");
});

// ---------------------------------------------------------------------------
// Criterion: Two with a lost hop keep the painted order
// ---------------------------------------------------------------------------
test("lost-hop: two with a lost hop keep the painted order", () => {
  assert.deepEqual(at([L1, L2, L3]), ["l2", "l3", "l1"], "at([L1, L2, L3]) must be [l2, l3, l1]");
  assert.deepEqual(at([L3, L1, L2]), ["l3", "l2", "l1"], "at([L3, L1, L2]) must be [l3, l2, l1]");
});

// ---------------------------------------------------------------------------
// Criterion: The priority still comes first
// ---------------------------------------------------------------------------
test("lost-hop: the priority still comes first", () => {
  assert.deepEqual(at([L2, L4]), ["l4", "l2"], "at([L2, L4]): contradicts beats changed despite lost hop");
  assert.deepEqual(at([L6, L1]), ["l1", "l6"], "at([L6, L1]): changed beats matches despite lost hop");
  assert.deepEqual(at([L4, L5, L1, L2]), ["l5", "l4", "l2", "l1"], "at([L4, L5, L1, L2]): priority first, lost-hop second");
});

// ---------------------------------------------------------------------------
// Criterion: Only a string counts
// ---------------------------------------------------------------------------
test("lost-hop: only a string counts as a lost hop", () => {
  // L7 has empty string — counts as string, comes first
  assert.deepEqual(at([L1, L7]), ["l7", "l1"], "at([L1, L7]): empty string counts");
  // L8 has null, L9 has number — neither counts
  assert.deepEqual(at([L1, L8, L9]), ["l1", "l8", "l9"], "at([L1, L8, L9]): null and number do not count");
});

// ---------------------------------------------------------------------------
// Criterion: No lost hop, nothing changes
// ---------------------------------------------------------------------------
test("lost-hop: no lost hop, painted order is kept", () => {
  const doc2 = makeDoc();
  const M1 = makeEntry(doc2, "m1", "changed", R1);
  const M2 = makeEntry(doc2, "m2", "changed", R1);
  const extraRectsOf = makeRectsOf([
    { range: M1.range, rect: R1 },
    { range: M2.range, rect: R1 },
    { range: L1.range, rect: R1 },
  ]);
  const result = ids(findingsAt([M2, L1, M1], { x: 140, y: 210 }, extraRectsOf));
  assert.equal(result[0], "m2", "first must be m2 (painted first)");
  assert.equal(result[1], "l1", "second must be l1");
  assert.equal(result[2], M1.claim_id, "third must be m1 (painted last)");
});

// ---------------------------------------------------------------------------
// Criterion: A new array, input unchanged
// ---------------------------------------------------------------------------
test("lost-hop: findingsAt returns a new array and does not mutate painted", () => {
  const list = [L1, L2, L3];
  const originalIds = ids(list);

  const result = findingsAt(list, { x: 140, y: 210 }, rectsOf);

  assert.ok(result !== list, "result must not be the same array reference as input");
  assert.deepEqual(ids(list), originalIds, "input array must be unchanged after the call");
  assert.deepEqual(originalIds, ["l1", "l2", "l3"], "original ids are l1, l2, l3");
});

// ---------------------------------------------------------------------------
// Criterion: findingAt agrees
// ---------------------------------------------------------------------------
test("lost-hop: findingAt agrees with findingsAt", () => {
  const lists = [
    [L1, L2],
    [L1, L2, L3],
    [L2, L4],
    [L6, L1],
    [L1, L8, L9],
  ];
  const points = [
    { x: 140, y: 210 },
    { x: 250, y: 210 }, // miss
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

  // NaN check
  const nanResult = findingAt([L1, L2], { x: NaN, y: 210 }, rectsOf);
  assert.ok(nanResult === null, "findingAt with NaN x must return null");
});

// ---------------------------------------------------------------------------
// Criterion: The hover shows the finding with the lost hop
// ---------------------------------------------------------------------------
test("lost-hop: initHover with fake controller shows lost-hop finding first", () => {
  const doc = makeDoc();

  // Create local entries with this doc's ranges
  const lL1 = makeEntry(doc, "l1", "changed", R1);
  const lL2 = makeEntry(doc, "l2", "changed", R1, LOST_AT_POST);

  const localRectsOf = makeRectsOf([
    { range: lL1.range, rect: R1 },
    { range: lL2.range, rect: R1 },
  ]);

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

  const handle = initHover(doc, () => [lL1, lL2], fakeController, localRectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  assert.equal(showCalls.length, 1, "show must be called exactly once");

  // First argument is lL2.finding (the one with lost_at_hop)
  assert.ok(showCalls[0]!.finding === lL2.finding, "first argument must be lL2.finding");

  // Seventh argument is an array of length 1 holding lL1.finding
  const others = showCalls[0]!.others as Finding[];
  assert.ok(Array.isArray(others), "seventh argument must be an array");
  assert.equal(others.length, 1, "others must have length 1");
  assert.ok(others[0] === lL1.finding, "others[0] must be lL1.finding");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Through the real card
// ---------------------------------------------------------------------------
test("lost-hop: through the real card — card shows lost-hop sentence and also-flagged", () => {
  // Build OH: a MOCK copy of EX whose one claim has two findings:
  // A: first finding of EX ("prevents", "changed"), no lost_at_hop
  // B: copy of second finding of EX, same post_span as A, lost_at_hop = LOST_AT_POST,
  //    context_note = "Study population: mice."
  const A: Finding = { ...EX.claims[0]!.findings[0]! };
  const secondFinding = EX.claims[0]!.findings[1]!;
  const B: Finding = {
    ...secondFinding,
    post_span: A.post_span,
  };

  const OH: Annotation = {
    ...EX,
    claims: [
      {
        ...EX.claims[0]!,
        claim_id: "c1",
        findings: [A, B],
      },
    ],
  } as unknown as Annotation;

  const { painted, doc } = paintEX(OH);

  assert.equal(painted.length, 2, "must have exactly two painted findings");

  // painted[0] = A, painted[1] = B
  const rangeA = painted[0]!.range;
  const rangeB = painted[1]!.range;

  // Give both ranges R1
  const localRectsOf = makeRectsOf([
    { range: rangeA, rect: R1 },
    { range: rangeB, rect: R1 },
  ]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => painted, controller, localRectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Mousemove at (140, 210): inside R1
  // A has no lost_at_hop, B has LOST_AT_POST → B comes first
  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cards = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards.length, 1, "exactly one [data-ieh-card] after mousemove");

  const shadow = cards[0]!.shadowRoot!;

  // Both A and B are "changed", so label must be "Changed from source"
  const cardLabel = shadow.querySelector(".card-label");
  assert.ok(cardLabel !== null, ".card-label must exist");
  assert.equal(cardLabel!.textContent, "Changed from source", "card-label must be 'Changed from source'");

  // Exactly one [data-ieh-lost-hop] with text LOST_AT_POST_TEXT
  const lostHopEls = shadow.querySelectorAll("[data-ieh-lost-hop]");
  assert.equal(lostHopEls.length, 1, "exactly one [data-ieh-lost-hop] element");
  assert.equal(lostHopEls[0]!.textContent, LOST_AT_POST_TEXT, "[data-ieh-lost-hop] text must be LOST_AT_POST_TEXT");

  // .card-note text is B.context_note = "Study population: mice."
  const cardNote = shadow.querySelector(".card-note");
  assert.ok(cardNote !== null, ".card-note must exist");
  assert.equal(cardNote!.textContent, "Study population: mice.", ".card-note must be 'Study population: mice.'");

  // Exactly one [data-ieh-also-item], whose .card-also-note text is A.explanation
  const alsoItems = shadow.querySelectorAll("[data-ieh-also-item]");
  assert.equal(alsoItems.length, 1, "exactly one [data-ieh-also-item]");
  const alsoNote = alsoItems[0]!.querySelector(".card-also-note");
  assert.ok(alsoNote !== null, ".card-also-note must exist");
  assert.equal(alsoNote!.textContent, A.explanation, ".card-also-note must be A.explanation");

  handle.dispose();
});
