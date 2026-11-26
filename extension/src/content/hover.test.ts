import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { findingAt, anchorOf, initHover } from "./hover.js";
import type { RectsOf, CardRectOf } from "./hover.js";
import { PRIORITY } from "./highlights.js";
import type { PaintedFinding } from "./highlights.js";
import { createCardController } from "../card/hover-card.js";
import type { AnchorRect, CardController, Point } from "../card/hover-card.js";
import type { Finding } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWindow() {
  return new Window();
}

function makeDoc() {
  return makeWindow().document as unknown as Document;
}

function makeErrorDoc() {
  return (new Window({ settings: { disableErrorCapturing: true } })).document as unknown as Document;
}

/** Build a minimal MOCK Finding with the given color. */
function makeFinding(color: string): Finding {
  return {
    type: "t",
    color,
    post_span: { start: 0, end: 1 },
    source_doc: "d",
    source_quote: "",
    source_quote_verified: false,
  };
}

/** Build a MOCK PaintedFinding with a fresh Range from doc. */
function makePainted(doc: Document, color: string): PaintedFinding {
  return {
    claim_id: "mock",
    finding: makeFinding(color),
    range: doc.createRange(),
  };
}

/** A RectsOf that returns fixed rects per Range object via a Map. */
function makeRectsOf(map: Map<Range, AnchorRect[]>): RectsOf {
  return (range: Range) => map.get(range) ?? [];
}

/** A fake CardController that records calls and optionally appends an element. */
function makeFakeController(doc: Document, appendOnShow = false): CardController & {
  showCalls: Array<{ finding: Finding; anchor: AnchorRect; pointer: Point }>;
  hideCalls: number;
  _el: HTMLElement | null;
} {
  let _el: HTMLElement | null = null;
  const showCalls: Array<{ finding: Finding; anchor: AnchorRect; pointer: Point }> = [];
  let hideCalls = 0;
  return {
    showCalls,
    hideCalls,
    _el,
    show(finding: Finding, anchor: AnchorRect, pointer: Point): HTMLElement {
      const el = doc.createElement("div");
      if (appendOnShow) doc.body.appendChild(el);
      _el = el;
      (this as { _el: HTMLElement | null })._el = el;
      this.showCalls.push({ finding, anchor, pointer });
      (this as { hideCalls: number }).hideCalls = hideCalls;
      return el;
    },
    hide(): void {
      hideCalls++;
      (this as { hideCalls: number }).hideCalls = hideCalls;
      _el = null;
      (this as { _el: HTMLElement | null })._el = null;
    },
    current(): HTMLElement | null {
      return _el;
    },
  };
}

// ---------------------------------------------------------------------------
// Setup: MOCK findings A and B
// ---------------------------------------------------------------------------
// A: color=changed, rect { left:100, top:200, right:180, bottom:220 }
// B: color=contradicts, two rects:
//    { left:150, top:200, right:260, bottom:220 }
//    { left:0,   top:230, right:40,  bottom:250 }

// ---------------------------------------------------------------------------
// Criterion: findingAt
// ---------------------------------------------------------------------------
test("findingAt – returns A at (120,210) and at edge (100,200)", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const painted: PaintedFinding[] = [A, B];

  const r1 = findingAt(painted, { x: 120, y: 210 }, rectsOf);
  assert.ok(r1 === A, "should return A at (120,210)");

  const r2 = findingAt(painted, { x: 100, y: 200 }, rectsOf);
  assert.ok(r2 === A, "should return A at edge (100,200)");
});

test("findingAt – returns B at (170,210) due to higher priority; and at (20,240) second line", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const painted: PaintedFinding[] = [A, B];

  const r3 = findingAt(painted, { x: 170, y: 210 }, rectsOf);
  assert.ok(r3 === B, "should return B at (170,210) since contradicts=5 beats changed=4");

  const r4 = findingAt(painted, { x: 20, y: 240 }, rectsOf);
  assert.ok(r4 === B, "should return B at (20,240) in B's second line");
});

test("findingAt – returns null at (300,210), (99.9,210), (NaN,210), and empty list", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const painted: PaintedFinding[] = [A, B];

  assert.ok(findingAt(painted, { x: 300, y: 210 }, rectsOf) === null, "null at (300,210)");
  assert.ok(findingAt(painted, { x: 99.9, y: 210 }, rectsOf) === null, "null at (99.9,210)");
  assert.ok(findingAt(painted, { x: NaN, y: 210 }, rectsOf) === null, "null at (NaN,210)");
  assert.ok(findingAt([], { x: 120, y: 210 }, rectsOf) === null, "null for empty list");
});

// ---------------------------------------------------------------------------
// Criterion: Equal and unknown priorities
// ---------------------------------------------------------------------------
test("findingAt – equal priority returns first in list; constructor color counts as 0, matches beats it", () => {
  const doc = makeDoc();
  // Two changed findings, same rect
  const C1 = makePainted(doc, "changed");
  const C2 = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [C1.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [C2.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const r = findingAt([C1, C2], { x: 140, y: 210 }, rectsOf);
  assert.ok(r === C1, "equal priority: first in list wins");

  // constructor vs matches: matches has priority 1, constructor 0
  const ctor = makePainted(doc, "constructor" as never);
  const matchF = makePainted(doc, "matches");
  const rectsMap2 = new Map<Range, AnchorRect[]>([
    [ctor.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [matchF.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf2 = makeRectsOf(rectsMap2);
  const r2 = findingAt([ctor, matchF], { x: 140, y: 210 }, rectsOf2);
  assert.ok(r2 === matchF, "matches(1) beats constructor(0)");

  // lone constructor finding: should still be returned
  const r3 = findingAt([ctor], { x: 140, y: 210 }, rectsOf2);
  assert.ok(r3 === ctor, "lone constructor finding is returned");
});

// ---------------------------------------------------------------------------
// Criterion: anchorOf
// ---------------------------------------------------------------------------
test("anchorOf – two rects yields bounding box; empty list yields null", () => {
  const rects: AnchorRect[] = [
    { left: 150, top: 200, right: 260, bottom: 220 },
    { left: 0, top: 230, right: 40, bottom: 250 },
  ];
  const result = anchorOf(rects);
  assert.ok(result !== null, "result must not be null");
  assert.equal(result!.left, 0);
  assert.equal(result!.top, 200);
  assert.equal(result!.right, 260);
  assert.equal(result!.bottom, 250);

  assert.ok(anchorOf([]) === null, "empty list yields null");
});

// ---------------------------------------------------------------------------
// Criterion: Show on hover
// ---------------------------------------------------------------------------
test("Show on hover – mousemove at (120,210) calls show once with A's finding, correct anchor and pointer", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => [A, B], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  doc.dispatchEvent(new (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent("mousemove", { clientX: 120, clientY: 210, bubbles: true, cancelable: true }));

  assert.equal(ctrl.showCalls.length, 1, "show must be called once");
  assert.ok(ctrl.showCalls[0]!.finding === A.finding, "show must receive A's finding");
  assert.deepEqual(ctrl.showCalls[0]!.anchor, { left: 100, top: 200, right: 180, bottom: 220 });
  assert.deepEqual(ctrl.showCalls[0]!.pointer, { x: 120, y: 210 });

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: No flicker
// ---------------------------------------------------------------------------
test("No flicker – second mousemove at (130,212) does not call show again; (170,210) shows B", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => [A, B], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "one show after first move");

  doc.dispatchEvent(new ME("mousemove", { clientX: 130, clientY: 212, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "no second show for same finding");

  doc.dispatchEvent(new ME("mousemove", { clientX: 170, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 2, "show called again for B");
  assert.ok(ctrl.showCalls[1]!.finding === B.finding, "second show is B's finding");
  assert.deepEqual(ctrl.showCalls[1]!.anchor, { left: 0, top: 200, right: 260, bottom: 250 });

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Hide
// ---------------------------------------------------------------------------
test("Hide – mousemove at (300,210) calls hide once; Escape hides; 'a' does not; scroll hides; none when nothing shown", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;
  const KE = (win as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;

  // Test: nothing shown — hide not called
  const ctrl1 = makeFakeController(doc);
  const handle1 = initHover(doc, () => [A, B], ctrl1, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 300, clientY: 210, bubbles: true }));
  assert.equal(ctrl1.hideCalls, 0, "hide not called when nothing shown and miss");
  doc.dispatchEvent(new KE("keydown", { key: "Escape", bubbles: true }));
  assert.equal(ctrl1.hideCalls, 0, "Escape does not hide when nothing shown");
  const bodyEl = doc.createElement("div");
  doc.body.appendChild(bodyEl);
  bodyEl.dispatchEvent(new (win as unknown as { Event: typeof Event }).Event("scroll", { bubbles: false }));
  assert.equal(ctrl1.hideCalls, 0, "scroll does not hide when nothing shown");
  handle1.dispose();

  // Test: show then miss hides
  const ctrl2 = makeFakeController(doc);
  const handle2 = initHover(doc, () => [A, B], ctrl2, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl2.showCalls.length, 1, "show called");
  doc.dispatchEvent(new ME("mousemove", { clientX: 300, clientY: 210, bubbles: true }));
  assert.equal(ctrl2.hideCalls, 1, "hide called once after miss");
  handle2.dispose();

  // Test: Escape hides; "a" while card shown does not hide
  const ctrl3 = makeFakeController(doc);
  const handle3 = initHover(doc, () => [A, B], ctrl3, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl3.showCalls.length, 1, "card shown before 'a' key test");
  // Dispatch "a" while card is shown — must not hide
  doc.dispatchEvent(new KE("keydown", { key: "a", bubbles: true }));
  assert.equal(ctrl3.hideCalls, 0, "'a' does not hide a shown card");
  assert.equal(ctrl3.showCalls.length, 1, "'a' does not trigger another show");
  // Now Escape hides it
  doc.dispatchEvent(new KE("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(ctrl3.hideCalls, 1, "Escape hides card");
  handle3.dispose();

  // Test: scroll on doc hides
  const ctrl4 = makeFakeController(doc);
  const handle4 = initHover(doc, () => [A, B], ctrl4, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  doc.dispatchEvent(new (win as unknown as { Event: typeof Event }).Event("scroll", { bubbles: true }));
  assert.equal(ctrl4.hideCalls, 1, "scroll on doc hides card");
  handle4.dispose();

  // Test: scroll on inner element (no bubbles) hides via capture
  const ctrl5 = makeFakeController(doc);
  const handle5 = initHover(doc, () => [A, B], ctrl5, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  const inner = doc.createElement("div");
  doc.body.appendChild(inner);
  inner.dispatchEvent(new (win as unknown as { Event: typeof Event }).Event("scroll", { bubbles: false }));
  assert.equal(ctrl5.hideCalls, 1, "scroll on inner element (capture) hides card");
  handle5.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Over the card
// ---------------------------------------------------------------------------
test("Over the card – mousemove on card element calls neither hide nor show", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const ctrl = makeFakeController(doc, true /* appendOnShow */);
  const handle = initHover(doc, () => [A, B], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "show called once");

  const cardEl = ctrl._el!;
  assert.ok(cardEl !== null, "card element must exist");
  // Dispatch on card element (bubbles: true so it reaches document)
  cardEl.dispatchEvent(new ME("mousemove", { clientX: 300, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "show not called again");
  assert.equal(ctrl.hideCalls, 0, "hide not called");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Nothing painted, then painted
// ---------------------------------------------------------------------------
test("Nothing painted, then painted – mousemove with empty list never calls show; then [A,B] shows A", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  let currentPainted: PaintedFinding[] = [];
  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => currentPainted, ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 0, "show not called with empty list");

  currentPainted = [A, B];
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "show called once after list is populated");
  assert.ok(ctrl.showCalls[0]!.finding === A.finding, "shows A");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Errors stay inside
// ---------------------------------------------------------------------------
test("Errors stay inside – throwing rectsOf does not throw out of dispatchEvent; after recovery show works again", () => {
  const doc = makeErrorDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);

  let shouldThrow = false;
  const rectsOf: RectsOf = (range) => {
    if (shouldThrow) throw new Error("test error");
    return rectsMap.get(range) ?? [];
  };

  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => [A, B], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Throwing rectsOf: mousemove should not throw, show should not be called
  shouldThrow = true;
  let threw = false;
  try {
    doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  } catch {
    threw = true;
  }
  assert.ok(!threw, "dispatchEvent must not throw even with throwing rectsOf");
  assert.equal(ctrl.showCalls.length, 0, "show not called when rectsOf throws");

  // Show A, then rectsOf throws: hide should be called once (increment check)
  const hidesBefore = ctrl.hideCalls;
  shouldThrow = false;
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "A shown");

  shouldThrow = true;
  doc.dispatchEvent(new ME("mousemove", { clientX: 130, clientY: 212, bubbles: true }));
  assert.equal(ctrl.hideCalls - hidesBefore, 1, "hide called once after rectsOf throws mid-session");

  // Recovery: rectsOf works again, show A
  shouldThrow = false;
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 2, "show called again after recovery");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: The page's events are left alone
// ---------------------------------------------------------------------------
test("Events left alone – cancelable mousemove and Escape keydown remain not defaultPrevented", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => [A], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;
  const KE = (win as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;

  const moveEvent = new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true, cancelable: true });
  doc.dispatchEvent(moveEvent);
  assert.equal((moveEvent as MouseEvent).defaultPrevented, false, "mousemove defaultPrevented must be false");

  const escapeEvent = new KE("keydown", { key: "Escape", bubbles: true, cancelable: true });
  doc.dispatchEvent(escapeEvent);
  assert.equal((escapeEvent as KeyboardEvent).defaultPrevented, false, "Escape defaultPrevented must be false");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: dispose
// ---------------------------------------------------------------------------
test("dispose – after dispose, mousemove no longer calls show", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const ctrl = makeFakeController(doc);
  const handle = initHover(doc, () => [A], ctrl, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Show once
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "show called before dispose");

  // dispose (should hide the shown card)
  handle.dispose();
  assert.equal(ctrl.hideCalls, 1, "dispose hides the card");

  // After dispose, no more show
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "show not called after dispose");
});

test("dispose – listeners removed even when controller.hide throws", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);

  // Build a controller whose hide throws; track show calls and current element
  let hideThrows = false;
  const showCalls: Array<{ finding: Finding; anchor: AnchorRect; pointer: Point }> = [];
  let _el: HTMLElement | null = null;
  const throwingCtrl: CardController = {
    show(finding: Finding, anchor: AnchorRect, pointer: Point): HTMLElement {
      const el = doc.createElement("div");
      _el = el;
      showCalls.push({ finding, anchor, pointer });
      return el;
    },
    hide(): void {
      if (hideThrows) throw new Error("hide error");
      _el = null;
    },
    current(): HTMLElement | null {
      return _el;
    },
  };

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  const handle = initHover(doc, () => [A], throwingCtrl, rectsOf);
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 1, "A shown");

  // dispose with throwing hide must not throw, and listeners must be removed
  hideThrows = true;
  let threw = false;
  try {
    handle.dispose();
  } catch {
    threw = true;
  }
  assert.ok(!threw, "dispose must not throw even when hide throws");

  // Listeners must be removed: mousemove after dispose does not trigger show again
  hideThrows = false;
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 1, "show not called after dispose (listeners removed)");
});

// ---------------------------------------------------------------------------
// Criterion: The way to the card
// ---------------------------------------------------------------------------
test("The way to the card – corridor keeps card open; B inside corridor triggers show(B); outside hides", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const B = makePainted(doc, "contradicts");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
    [B.range, [{ left: 150, top: 200, right: 260, bottom: 220 }, { left: 0, top: 230, right: 40, bottom: 250 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);

  // cardRectOf returns A's card rect when A is shown, B's card rect when B is shown
  // We use a fixed card rect: { left: 100, top: 228, right: 400, bottom: 388 }
  const cardRect: AnchorRect = { left: 100, top: 228, right: 400, bottom: 388 };
  const cardRectOf: CardRectOf = (_card) => cardRect;

  const ctrl = makeFakeController(doc, true);
  const handle = initHover(doc, () => [A, B], ctrl, rectsOf, cardRectOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Show A
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "A shown");

  // (120,224): in the gap between A's rect (bottom=220) and card (top=228), inside corridor
  // Corridor while A shown: anchor={ left:100, top:200, right:180, bottom:220 }, card={ left:100, top:228, right:400, bottom:388 }
  // corridor = { left: min(100,100)=100, top: min(200,228)=200, right: max(180,400)=400, bottom: max(220,388)=388 }
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 224, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "(120,224) in corridor: no show again");
  assert.equal(ctrl.hideCalls, 0, "(120,224) in corridor: no hide");

  // (300,300): inside card's box, dispatched on doc (not on card element), still in corridor
  doc.dispatchEvent(new ME("mousemove", { clientX: 300, clientY: 300, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "(300,300) in corridor: no show");
  assert.equal(ctrl.hideCalls, 0, "(300,300) in corridor: no hide");

  // (170,210): B's area, inside corridor — calls show with B
  doc.dispatchEvent(new ME("mousemove", { clientX: 170, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 2, "(170,210) on B: show B");
  assert.ok(ctrl.showCalls[1]!.finding === B.finding, "shows B");
  // B's shownAnchor = { left: 0, top: 200, right: 260, bottom: 250 }
  // corridor with B = { left: min(0,100)=0, top: min(200,228)=200, right: max(260,400)=400, bottom: max(250,388)=388 }

  // (500,300): outside corridor for B
  doc.dispatchEvent(new ME("mousemove", { clientX: 500, clientY: 300, bubbles: true }));
  assert.equal(ctrl.hideCalls, 1, "(500,300) outside corridor: hide once");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: No corridor without a size
// ---------------------------------------------------------------------------
test("No corridor without a size – cardRectOf returning no-size rect means (120,224) triggers hide", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  // Zero-size card rect
  const zeroRect: AnchorRect = { left: 400, top: 388, right: 400, bottom: 388 };
  const cardRectOf: CardRectOf = (_card) => zeroRect;

  const ctrl = makeFakeController(doc, true);
  const handle = initHover(doc, () => [A], ctrl, rectsOf, cardRectOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(ctrl.showCalls.length, 1, "A shown");

  // (120,224) is outside A's rect (bottom=220) and card has no size
  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 224, bubbles: true }));
  assert.equal(ctrl.hideCalls, 1, "(120,224) with no-size card: hide called");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: With the real controller
// ---------------------------------------------------------------------------
test("With the real controller – mousemove at (120,210) leaves exactly one [data-ieh-card]; (300,210) leaves none", () => {
  const doc = makeDoc();
  const A = makePainted(doc, "changed");
  const rectsMap = new Map<Range, AnchorRect[]>([
    [A.range, [{ left: 100, top: 200, right: 180, bottom: 220 }]],
  ]);
  const rectsOf = makeRectsOf(rectsMap);
  const controller = createCardController(doc);
  const handle = initHover(doc, () => [A], controller, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 120, clientY: 210, bubbles: true }));
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "exactly one [data-ieh-card] after show");

  doc.dispatchEvent(new ME("mousemove", { clientX: 300, clientY: 210, bubbles: true }));
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 0, "no [data-ieh-card] after hide");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: PRIORITY
// ---------------------------------------------------------------------------
test("PRIORITY – exported from highlights.ts with correct values", () => {
  assert.equal(PRIORITY["contradicts"], 5);
  assert.equal(PRIORITY["changed"], 4);
  assert.equal(PRIORITY["time_mismatch"], 3);
  assert.equal(PRIORITY["not_found"], 2);
  assert.equal(PRIORITY["matches"], 1);
});

// ---------------------------------------------------------------------------
// Criterion: Wiring
// ---------------------------------------------------------------------------
test("Wiring – content-script.ts contains initHover call with correct args", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/content-script.ts"), "utf-8");
  assert.ok(
    src.includes("initHover(document, () => controller.painted(), createCardController(document))"),
    "content-script.ts must contain the correct initHover call"
  );
});
