import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import {
  placeCard,
  createCardController,
  CARD_GAP,
  CARD_MARGIN,
  FALLBACK_CARD_WIDTH,
  FALLBACK_CARD_HEIGHT,
} from "./hover-card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK finding used by controller tests
const mockFinding: Finding = {
  type: "causality_strengthened",
  color: "changed",
  post_span: { start: 0, end: 8 },
  source_doc: "doc1",
  source_quote: "was associated with a lower incidence of",
  source_quote_verified: true,
  post_quote: "prevents",
  explanation: "MOCK explanation",
};

const mockFinding2: Finding = {
  type: "population_omitted",
  color: "changed",
  post_span: { start: 10, end: 20 },
  source_doc: "doc2",
  source_quote: "in aged mice",
  source_quote_verified: false,
  post_quote: "in humans",
  context_note: "Study population: mice.",
};

function makeDoc(width = 1000, height = 800): { doc: Document; window: InstanceType<typeof Window> } {
  const window = new Window({ width, height });
  const doc = window.document as unknown as Document;
  return { doc, window };
}

// --- placeCard unit tests ---

// AC: Below, centred on the pointer
test("placeCard: below, centred on the pointer", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.side, "below");
  assert.equal(result.top, 228);    // 220 + 8
  assert.equal(result.left, 100);   // 250 - 150
});

// AC: Above when it does not fit below
test("placeCard: above when it does not fit below", () => {
  const result = placeCard(
    { left: 100, top: 700, right: 400, bottom: 720 },
    { x: 250, y: 710 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.side, "above");
  assert.equal(result.top, 592);   // 700 - 8 - 100
  assert.equal(result.left, 100);  // 250 - 150
});

// AC: Exactly fitting below — boundary conditions
test("placeCard: exactly fitting below at anchor.bottom=684", () => {
  // belowTop=692, 692+100=792=800-8 → fits below
  const r1 = placeCard(
    { left: 100, top: 664, right: 400, bottom: 684 },
    { x: 250, y: 674 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(r1.side, "below");
  assert.equal(r1.top, 692);

  // anchor.bottom=685 → belowTop=693, 693+100=793 > 792 → does not fit below; fits above? aboveTop=665-8-100=557>=8 yes
  const r2 = placeCard(
    { left: 100, top: 665, right: 400, bottom: 685 },
    { x: 250, y: 675 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(r2.side, "above");
  assert.equal(r2.top, 557);
});

// AC: Fits neither, more room below
test("placeCard: fits neither, more room below", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
    { width: 300, height: 500 },
    { width: 1000, height: 600 },
  );
  assert.equal(result.side, "below");
  assert.equal(result.top, 228);  // 220 + 8
});

// AC: Fits neither, more room above
test("placeCard: fits neither, more room above", () => {
  const result = placeCard(
    { left: 100, top: 380, right: 400, bottom: 400 },
    { x: 250, y: 390 },
    { width: 300, height: 500 },
    { width: 1000, height: 600 },
  );
  assert.equal(result.side, "above");
  assert.equal(result.top, 8);  // anchor.top - CARD_GAP - room = 380 - 8 - 364 = 8
});

// AC: Fits neither, equal room → below wins
test("placeCard: fits neither, equal room → below", () => {
  // anchor top=290, bottom=310, spaceBelow=600-8-318=274, spaceAbove=290-8-8=274
  const result = placeCard(
    { left: 100, top: 290, right: 400, bottom: 310 },
    { x: 250, y: 300 },
    { width: 300, height: 500 },
    { width: 1000, height: 600 },
  );
  assert.equal(result.side, "below");
  assert.equal(result.top, 318);  // 310 + 8
});

// AC: Left and right edges
test("placeCard: left edge clamped to CARD_MARGIN", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 20, y: 210 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.left, CARD_MARGIN);  // 8
});

test("placeCard: right edge clamped", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 990, y: 210 },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.left, 692);  // 1000 - 8 - 300
});

test("placeCard: card wider than window starts at CARD_MARGIN", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 500, y: 210 },
    { width: 1200, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.left, CARD_MARGIN);  // 8
});

// AC: Fallback sizes
test("placeCard: fallback card size when width=0, height=NaN", () => {
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 500, y: 210 },
    { width: 0, height: NaN },
    { width: 1000, height: 800 },
  );
  assert.equal(result.side, "below");
  assert.equal(result.top, 228);
  // left = 500 - 360/2 = 320; clamped within [8, 1000-8-360=632] → 320
  assert.equal(result.left, 320);
});

test("placeCard: fallback when pointer.x is NaN", () => {
  // pointer.x NaN → use anchor.left=100; left=100-150=-50; clamped to 8
  const result = placeCard(
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: NaN, y: NaN },
    { width: 300, height: 100 },
    { width: 1000, height: 800 },
  );
  assert.equal(result.left, CARD_MARGIN);  // 8
});

// AC: No usable window
test("placeCard: no usable window (viewport 0×0)", () => {
  const result = placeCard(
    { left: 100, top: 700, right: 400, bottom: 720 },
    { x: 50, y: 710 },
    { width: 300, height: 100 },
    { width: 0, height: 0 },
  );
  // height not usable → side below, top=728
  assert.equal(result.side, "below");
  assert.equal(result.top, 728);
  // width not usable → left = 50 - 150 = -100 (not clamped)
  assert.equal(result.left, -100);
});

// AC: Never covers the phrase (grid test)
test("placeCard: never covers the phrase (grid test)", () => {
  const viewport = { width: 1000, height: 800 };
  const cardWidth = 300;
  const anchorHeight = 20;
  const anchorLeft = 100;
  const anchorRight = 400;

  for (let anchorTop = 0; anchorTop <= 800; anchorTop += 50) {
    const anchorBottom = anchorTop + anchorHeight;
    for (const cardHeight of [50, 200, 400, 900]) {
      for (const pointerX of [0, 500, 1000]) {
        const anchor = { left: anchorLeft, top: anchorTop, right: anchorRight, bottom: anchorBottom };
        const pointer = { x: pointerX, y: anchorTop + anchorHeight / 2 };
        const card = { width: cardWidth, height: cardHeight };
        const result = placeCard(anchor, pointer, card, viewport);
        const shownHeight = result.maxHeight === undefined ? cardHeight : Math.min(cardHeight, result.maxHeight);

        if (result.side === "below") {
          assert.ok(
            result.top >= anchorBottom + CARD_GAP,
            `below: top ${result.top} should be >= ${anchorBottom + CARD_GAP} (anchorTop=${anchorTop}, cardHeight=${cardHeight}, pointerX=${pointerX})`,
          );
        } else {
          assert.ok(
            result.top + shownHeight <= anchorTop - CARD_GAP,
            `above: top+h ${result.top + shownHeight} should be <= ${anchorTop - CARD_GAP} (anchorTop=${anchorTop}, cardHeight=${cardHeight}, pointerX=${pointerX})`,
          );
        }
      }
    }
  }
});

// --- CardController tests ---

// AC: show adds one card
test("createCardController: show adds one card to doc.body", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  const el = ctrl.show(
    mockFinding,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );

  // element is in body
  assert.ok(doc.body.contains(el), "card should be in doc.body");
  // has data-ieh-card
  assert.ok(el.hasAttribute("data-ieh-card"), "should have data-ieh-card");
  // position fixed
  assert.equal(el.style.position, "fixed");
  // zIndex
  assert.equal(el.style.zIndex, "2147483647");
  // top: happy-dom measures 0×0, so fallback: belowTop=228, side=below
  assert.equal(el.style.top, "228px");
  // left: 250 - 360/2 = 70, within viewport → 70
  assert.equal(el.style.left, "70px");
  // data-ieh-side
  assert.equal(el.getAttribute("data-ieh-side"), "below");
  // current() returns the element
  assert.ok(ctrl.current() === el, "current() should return the shown element");
});

// AC: One card at a time
test("createCardController: second show replaces first card", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  const el1 = ctrl.show(
    mockFinding,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );
  const el2 = ctrl.show(
    mockFinding2,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );

  // exactly one [data-ieh-card] in document
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1);
  // it is the new one
  assert.ok(ctrl.current() === el2, "current() should be the second card");
  // the first is no longer connected
  assert.ok(!el1.isConnected, "first card should not be connected");
});

// AC: hide
test("createCardController: hide removes card and clears current()", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  ctrl.show(
    mockFinding,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );
  ctrl.hide();
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 0);
  assert.ok(ctrl.current() === null, "current() should be null after hide()");
});

test("createCardController: hide on new controller does not throw", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  assert.doesNotThrow(() => ctrl.hide());
  assert.ok(ctrl.current() === null, "current() should be null");
});

test("createCardController: second hide does not throw", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  ctrl.show(
    mockFinding,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );
  ctrl.hide();
  assert.doesNotThrow(() => ctrl.hide());
  assert.ok(ctrl.current() === null, "current() should still be null");
});

// AC: Above in the controller
test("createCardController: above with anchor near bottom", () => {
  const { doc } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);
  const el = ctrl.show(
    mockFinding,
    { left: 100, top: 700, right: 400, bottom: 720 },
    { x: 250, y: 710 },
  );
  assert.equal(el.getAttribute("data-ieh-side"), "above");
  // fallback height=160; top = 700 - 8 - 160 = 532
  assert.equal(el.style.top, "532px");
});

// AC: Measured size and window width in the controller
test("createCardController: measured size and window width", () => {
  const { doc, window } = makeDoc(1000, 800);
  const ctrl = createCardController(doc);

  // Stub getBoundingClientRect on HTMLElement.prototype
  const HEProto = (window as unknown as { HTMLElement: { prototype: { getBoundingClientRect: () => DOMRect } } }).HTMLElement.prototype;
  const saved = HEProto.getBoundingClientRect;
  HEProto.getBoundingClientRect = function () {
    return { width: 300, height: 100, top: 0, left: 0, right: 300, bottom: 100, x: 0, y: 0, toJSON() { return {}; } } as DOMRect;
  };

  try {
    // Override clientWidth to 900 (smaller than innerWidth 1000)
    Object.defineProperty(doc.documentElement, "clientWidth", { value: 900, configurable: true });

    // First show: pointer.x=990, anchor bottom=220 → belowTop=228, side=below
    // viewport width: min(900, 1000)=900; left = min(990-150, 900-8-300)=min(840,592)=592 → 592
    const el1 = ctrl.show(
      mockFinding,
      { left: 100, top: 200, right: 400, bottom: 220 },
      { x: 990, y: 210 },
    );
    assert.equal(el1.style.left, "592px");
    assert.equal(el1.style.top, "228px");

    // Second show: anchor top=700, bottom=720, side=above
    // aboveTop = 700 - 8 - 100 = 592; left = min(250-150, 592)=min(100,592)=100 → max(100,8)=100
    const el2 = ctrl.show(
      mockFinding,
      { left: 100, top: 700, right: 400, bottom: 720 },
      { x: 250, y: 710 },
    );
    assert.equal(el2.getAttribute("data-ieh-side"), "above");
    assert.equal(el2.style.left, "100px");
    assert.equal(el2.style.top, "592px");
  } finally {
    HEProto.getBoundingClientRect = saved;
  }
});

// AC: The page is not changed
test("createCardController: original body content unchanged after show and hide", () => {
  const { doc } = makeDoc(1000, 800);
  doc.body.innerHTML = '<p id="post">Coffee prevents dementia</p>'; // MOCK
  const before = doc.body.innerHTML;

  const ctrl = createCardController(doc);
  ctrl.show(
    mockFinding,
    { left: 100, top: 200, right: 400, bottom: 220 },
    { x: 250, y: 210 },
  );
  ctrl.hide();

  assert.equal(doc.body.innerHTML, before);
});
