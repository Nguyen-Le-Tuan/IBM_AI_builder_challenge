import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

import { initHover } from "./hover.js";
import type { RectsOf } from "./hover.js";
import { createCardController } from "../card/hover-card.js";
import type { AnchorRect, CardController } from "../card/hover-card.js";
import type { CardChain } from "../card/provenance-strip.js";
import type { CardClaim } from "../card/verdict-line.js";
import type { PaintedFinding } from "./highlights.js";
import type { Finding } from "../shared/annotation.js";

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

function makeEntry(doc: Document, color: string, rect: AnchorRect): PaintedFinding & { _rect: AnchorRect } {
  const range = doc.createRange();
  const finding = makeFinding(color);
  return { claim_id: "MOCK", finding, range, _rect: rect };
}

type ShowArgs = {
  finding: Finding;
  anchor: AnchorRect;
  pointer: { x: number; y: number };
  sourceUrl: unknown;
  chain: unknown;
  claim: unknown;
  others: Finding[];
};

/** Fake CardController that records show calls; current() returns a stable element
 *  until hide() is called. Optionally appends the element to a container on show. */
function makeFakeController(doc: Document, appendTo?: HTMLElement): {
  controller: CardController;
  showCalls: ShowArgs[];
  hideCalls: number;
  el: HTMLElement;
} {
  const el = doc.createElement("div");
  let _current: HTMLElement | null = null;
  const showCalls: ShowArgs[] = [];
  let hideCalls = 0;

  const controller: CardController = {
    show(finding, anchor, pointer, sourceUrl, chain, claim, others) {
      showCalls.push({ finding, anchor, pointer, sourceUrl, chain, claim, others: (others ?? []) as Finding[] });
      _current = el;
      if (appendTo) appendTo.appendChild(el);
      return el;
    },
    hide() {
      hideCalls++;
      if (appendTo && el.parentNode) el.parentNode.removeChild(el);
      _current = null;
    },
    current() { return _current; },
  };

  return { controller, showCalls, hideCalls: 0, el };
}

function dispatchMove(doc: Document, x: number, y: number): void {
  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;
  doc.dispatchEvent(new ME("mousemove", { clientX: x, clientY: y, bubbles: true }));
}

function dispatchEscape(doc: Document): void {
  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const KE = (win as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
  doc.dispatchEvent(new KE("keydown", { key: "Escape", bubbles: true }));
}

// ---------------------------------------------------------------------------
// MOCK rectangles for N1, N2, N3
// ---------------------------------------------------------------------------
// N1: { left: 100, top: 200, right: 300, bottom: 220 }
// N2: { left: 200, top: 200, right: 400, bottom: 220 }
// N3: { left: 310, top: 200, right: 400, bottom: 220 }
//
// At (150, 210): only N1 → hit = N1
// At (250, 210): N1 and N2 overlap → hits = [N1, N2] (both "changed", same priority, painted order)
// At (305, 210): only N2 → hit = N2 (N1 ends at 300, N3 starts at 310)
// At (350, 210): N2 and N3 overlap → hits = [N2, N3]
// At (900, 900): miss

const RECT_N1: AnchorRect = { left: 100, top: 200, right: 300, bottom: 220 };
const RECT_N2: AnchorRect = { left: 200, top: 200, right: 400, bottom: 220 };
const RECT_N3: AnchorRect = { left: 310, top: 200, right: 400, bottom: 220 };

// ---------------------------------------------------------------------------
// Test: The list follows the pointer
// ---------------------------------------------------------------------------
test("The list follows the pointer", () => {
  const doc = makeDoc();
  const N1 = makeEntry(doc, "changed", RECT_N1);
  const N2 = makeEntry(doc, "changed", RECT_N2);
  const N3 = makeEntry(doc, "changed", RECT_N3);

  const rectsOf = makeRectsOf([
    { range: N1.range, rect: RECT_N1 },
    { range: N2.range, rect: RECT_N2 },
    { range: N3.range, rect: RECT_N3 },
  ]);

  const { controller, showCalls } = makeFakeController(doc);
  const handle = initHover(doc, () => [N1, N2, N3], controller, rectsOf);

  // Move 1: (150, 210) — only N1 → show(N1.finding, ..., others=[])
  dispatchMove(doc, 150, 210);
  assert.equal(showCalls.length, 1, "move 1: show called once");
  assert.ok(showCalls[0]!.finding === N1.finding, "move 1: first arg is N1.finding");
  assert.equal(showCalls[0]!.others.length, 0, "move 1: others is empty");
  assert.equal(showCalls[0]!.pointer.x, 150, "move 1: pointer.x is 150");
  assert.equal(showCalls[0]!.pointer.y, 210, "move 1: pointer.y is 210");

  // Move 2: (250, 210) — N1 and N2 → show(N1.finding, ..., others=[N2.finding])
  dispatchMove(doc, 250, 210);
  assert.equal(showCalls.length, 2, "move 2: show called again (others changed)");
  assert.ok(showCalls[1]!.finding === N1.finding, "move 2: first arg is N1.finding");
  assert.equal(showCalls[1]!.others.length, 1, "move 2: others has length 1");
  assert.ok(showCalls[1]!.others[0] === N2.finding, "move 2: others[0] is N2.finding");
  assert.equal(showCalls[1]!.pointer.x, 250, "move 2: pointer.x is 250");
  assert.equal(showCalls[1]!.pointer.y, 210, "move 2: pointer.y is 210");

  // Move 3: (250, 212) — same hits → no new call
  dispatchMove(doc, 250, 212);
  assert.equal(showCalls.length, 2, "move 3: no new call (same finding and same others)");

  // Move 4: (305, 210) — only N2 → show(N2.finding, ..., others=[])
  dispatchMove(doc, 305, 210);
  assert.equal(showCalls.length, 3, "move 4: show called (main finding changed)");
  assert.ok(showCalls[2]!.finding === N2.finding, "move 4: first arg is N2.finding");
  assert.equal(showCalls[2]!.others.length, 0, "move 4: others is empty");
  assert.equal(showCalls[2]!.pointer.x, 305, "move 4: pointer.x is 305");
  assert.equal(showCalls[2]!.pointer.y, 210, "move 4: pointer.y is 210");

  // Move 5: (350, 210) — N2 and N3 → show(N2.finding, ..., others=[N3.finding])
  dispatchMove(doc, 350, 210);
  assert.equal(showCalls.length, 4, "move 5: show called again (others changed)");
  assert.ok(showCalls[3]!.finding === N2.finding, "move 5: first arg is N2.finding");
  assert.equal(showCalls[3]!.others.length, 1, "move 5: others has length 1");
  assert.ok(showCalls[3]!.others[0] === N3.finding, "move 5: others[0] is N3.finding");
  assert.equal(showCalls[3]!.pointer.x, 350, "move 5: pointer.x is 350");
  assert.equal(showCalls[3]!.pointer.y, 210, "move 5: pointer.y is 210");

  // Move 6: (305, 210) — only N2 again → show called (others changed from [N3] to [])
  dispatchMove(doc, 305, 210);
  assert.equal(showCalls.length, 5, "move 6: show called again (others changed back to empty)");
  assert.ok(showCalls[4]!.finding === N2.finding, "move 6: first arg is N2.finding");
  assert.equal(showCalls[4]!.others.length, 0, "move 6: others is empty");
  assert.equal(showCalls[4]!.pointer.x, 305, "move 6: pointer.x is 305");
  assert.equal(showCalls[4]!.pointer.y, 210, "move 6: pointer.y is 210");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Test: The same length, another finding
// ---------------------------------------------------------------------------
test("The same length, another finding", () => {
  const doc = makeDoc();

  // P: left:100, right:400 (covers all x in test)
  // Q: left:100, right:240
  // R: left:260, right:400
  const RECT_P: AnchorRect = { left: 100, top: 200, right: 400, bottom: 220 };
  const RECT_Q: AnchorRect = { left: 100, top: 200, right: 240, bottom: 220 };
  const RECT_R: AnchorRect = { left: 260, top: 200, right: 400, bottom: 220 };

  const P = makeEntry(doc, "changed", RECT_P);
  const Q = makeEntry(doc, "changed", RECT_Q);
  const R = makeEntry(doc, "changed", RECT_R);

  const rectsOf = makeRectsOf([
    { range: P.range, rect: RECT_P },
    { range: Q.range, rect: RECT_Q },
    { range: R.range, rect: RECT_R },
  ]);

  const { controller, showCalls } = makeFakeController(doc);
  const handle = initHover(doc, () => [P, Q, R], controller, rectsOf);

  // (150, 210): hits P (index 0), Q (index 1) — same priority, painted order
  // P is first → show(P.finding, ..., others=[Q.finding])
  dispatchMove(doc, 150, 210);
  assert.equal(showCalls.length, 1, "(150,210): show called once");
  assert.ok(showCalls[0]!.finding === P.finding, "(150,210): first arg is P.finding");
  assert.equal(showCalls[0]!.others.length, 1, "(150,210): others has length 1");
  assert.ok(showCalls[0]!.others[0] === Q.finding, "(150,210): others[0] is Q.finding");

  // (300, 210): hits P (index 0), R (index 2) — same length (1) but different finding at [0]
  dispatchMove(doc, 300, 210);
  assert.equal(showCalls.length, 2, "(300,210): show called again (others[0] changed)");
  assert.ok(showCalls[1]!.finding === P.finding, "(300,210): first arg is P.finding");
  assert.equal(showCalls[1]!.others.length, 1, "(300,210): others has length 1");
  assert.ok(showCalls[1]!.others[0] === R.finding, "(300,210): others[0] is R.finding");

  // (310, 210): hits P and R — same as (300,210), no new call
  dispatchMove(doc, 310, 210);
  assert.equal(showCalls.length, 2, "(310,210): no new call (same finding and same others)");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Test: After the card is hidden
// ---------------------------------------------------------------------------
test("After the card is hidden", () => {
  const doc = makeDoc();
  const N1 = makeEntry(doc, "changed", RECT_N1);
  const N2 = makeEntry(doc, "changed", RECT_N2);
  const N3 = makeEntry(doc, "changed", RECT_N3);

  const rectsOf = makeRectsOf([
    { range: N1.range, rect: RECT_N1 },
    { range: N2.range, rect: RECT_N2 },
    { range: N3.range, rect: RECT_N3 },
  ]);

  const { controller, showCalls } = makeFakeController(doc);
  const handle = initHover(doc, () => [N1, N2, N3], controller, rectsOf);

  // Move to (250, 210): show called with N1.finding and others=[N2.finding]
  dispatchMove(doc, 250, 210);
  assert.equal(showCalls.length, 1, "first move: show called");
  assert.ok(showCalls[0]!.finding === N1.finding, "first move: N1.finding");
  assert.equal(showCalls[0]!.others.length, 1, "first move: others length 1");
  assert.ok(showCalls[0]!.others[0] === N2.finding, "first move: others[0] is N2.finding");

  // Escape: hides
  dispatchEscape(doc);

  // Move to (250, 211): show called again (card was hidden, shownOthers reset)
  dispatchMove(doc, 250, 211);
  assert.equal(showCalls.length, 2, "after escape + move: show called again");
  assert.ok(showCalls[1]!.finding === N1.finding, "second show: N1.finding");
  assert.equal(showCalls[1]!.others.length, 1, "second show: others length 1");
  assert.ok(showCalls[1]!.others[0] === N2.finding, "second show: others[0] is N2.finding");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Test: A miss still hides
// ---------------------------------------------------------------------------
test("A miss still hides", () => {
  const doc = makeDoc();
  const N1 = makeEntry(doc, "changed", RECT_N1);
  const N2 = makeEntry(doc, "changed", RECT_N2);
  const N3 = makeEntry(doc, "changed", RECT_N3);

  const rectsOf = makeRectsOf([
    { range: N1.range, rect: RECT_N1 },
    { range: N2.range, rect: RECT_N2 },
    { range: N3.range, rect: RECT_N3 },
  ]);

  // Track hide calls via a wrapper
  const { controller, showCalls } = makeFakeController(doc);
  let hideCallCount = 0;
  const origHide = controller.hide.bind(controller);
  const wrappedController: CardController = {
    ...controller,
    hide() { hideCallCount++; origHide(); },
  };

  const handle = initHover(doc, () => [N1, N2, N3], wrappedController, rectsOf);

  // Move to (250, 210): show called
  dispatchMove(doc, 250, 210);
  assert.equal(showCalls.length, 1, "first move: show called");

  // Move to (900, 900): miss → hide called
  dispatchMove(doc, 900, 900);
  assert.ok(hideCallCount > 0, "miss: hide was called");

  // Move back to (250, 210): show called again
  dispatchMove(doc, 250, 210);
  assert.equal(showCalls.length, 2, "move back: show called again");
  assert.ok(showCalls[1]!.finding === N1.finding, "move back: N1.finding");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Test: Through the real card
// ---------------------------------------------------------------------------
test("Through the real card", () => {
  const doc = makeDoc();
  const N1 = makeEntry(doc, "changed", RECT_N1);
  const N2 = makeEntry(doc, "changed", RECT_N2);
  const N3 = makeEntry(doc, "changed", RECT_N3);

  // Give N1 a sourceUrl so the real card renders properly
  (N1 as PaintedFinding).sourceUrl = "https://example.com/MOCK";

  const rectsOf = makeRectsOf([
    { range: N1.range, rect: RECT_N1 },
    { range: N2.range, rect: RECT_N2 },
    { range: N3.range, rect: RECT_N3 },
  ]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => [N1, N2, N3], controller, rectsOf);

  // Move to (150, 210): only N1 → one card, no [data-ieh-also]
  dispatchMove(doc, 150, 210);
  const cards1 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards1.length, 1, "(150,210): exactly one [data-ieh-card]");
  const shadow1 = cards1[0]!.shadowRoot!;
  const alsoItems1 = shadow1.querySelectorAll("[data-ieh-also]");
  assert.equal(alsoItems1.length, 0, "(150,210): no [data-ieh-also] in shadow root");

  // Move to (250, 210): N1 and N2 → one card with one [data-ieh-also-item]
  dispatchMove(doc, 250, 210);
  const cards2 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards2.length, 1, "(250,210): exactly one [data-ieh-card]");
  const shadow2 = cards2[0]!.shadowRoot!;
  const alsoItems2 = shadow2.querySelectorAll("[data-ieh-also-item]");
  assert.equal(alsoItems2.length, 1, "(250,210): exactly one [data-ieh-also-item]");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Test: The pointer over the card
// ---------------------------------------------------------------------------
test("The pointer over the card", () => {
  const doc = makeDoc();
  const N1 = makeEntry(doc, "changed", RECT_N1);
  const N2 = makeEntry(doc, "changed", RECT_N2);
  const N3 = makeEntry(doc, "changed", RECT_N3);

  const rectsOf = makeRectsOf([
    { range: N1.range, rect: RECT_N1 },
    { range: N2.range, rect: RECT_N2 },
    { range: N3.range, rect: RECT_N3 },
  ]);

  // Fake controller whose show appends the element to doc.body
  const { controller, showCalls } = makeFakeController(doc, doc.body as unknown as HTMLElement);

  const handle = initHover(doc, () => [N1, N2, N3], controller, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Move to (150, 210) on the document
  dispatchMove(doc, 150, 210);
  assert.equal(showCalls.length, 1, "first move on document: show called once");

  // Get the element that current() returns
  const cardEl = controller.current();
  assert.ok(cardEl !== null, "current() must return the card element");

  // Dispatch mousemove at (250, 210) on the card element itself with bubbles:true
  // Step 1 checks e.target === cur, so this should return early
  cardEl!.dispatchEvent(new ME("mousemove", { clientX: 250, clientY: 210, bubbles: true }));

  // No new call: show has been called exactly once
  assert.equal(showCalls.length, 1, "mousemove on card element: no new show call (Step 1 guard)");

  handle.dispose();
});
