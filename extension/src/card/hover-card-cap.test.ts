import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import {
  placeCard,
  createCardController,
  CARD_GAP,
  CARD_MARGIN,
} from "./hover-card.js";
import { createCard } from "./card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK finding used by all tests in this file
const mockFinding: Finding = {
  type: "causality_strengthened",
  color: "changed",
  post_span: { start: 0, end: 8 },
  source_doc: "doc1",
  source_quote: "was associated with a lower incidence of",
  source_quote_verified: true,
  post_quote: "prevents",
  explanation: "MOCK explanation for cap tests",
};

function makeDoc(width: number, height: number): { doc: Document; window: InstanceType<typeof Window> } {
  const window = new Window({ width, height, settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { doc, window };
}

// Helper: short form for placeCard with canonical anchor/pointer layout
// place(anchorTop, anchorBottom, cardHeight, windowHeight)
function place(anchorTop: number, anchorBottom: number, cardHeight: number, windowHeight: number) {
  return placeCard(
    { left: 100, top: anchorTop, right: 400, bottom: anchorBottom },
    { x: 250, y: anchorTop + 10 },
    { width: 300, height: cardHeight },
    { width: 1000, height: windowHeight },
  );
}

// --- AC: The case that was seen ---
test("placeCard cap: the case that was seen (B-07)", () => {
  const result = placeCard(
    { left: 600, top: 449, right: 800, bottom: 466 },
    { x: 700, y: 457 },
    { width: 360, height: 469 },
    { width: 1440, height: 900 },
  );
  assert.equal(result.side, "above");
  assert.equal(result.top, 8);
  assert.equal(result.maxHeight, 433);
  assert.equal(result.left, 520);
});

// --- AC: More room below ---
test("placeCard cap: more room below", () => {
  const result = place(200, 220, 500, 600);
  assert.equal(result.side, "below");
  assert.equal(result.top, 228);
  assert.equal(result.maxHeight, 364);
});

// --- AC: More room above ---
test("placeCard cap: more room above", () => {
  const result = place(380, 400, 500, 600);
  assert.equal(result.side, "above");
  assert.equal(result.top, 8);
  assert.equal(result.maxHeight, 364);
});

// --- AC: Equal room, below wins ---
test("placeCard cap: equal room, below wins", () => {
  const result = place(290, 310, 500, 600);
  assert.equal(result.side, "below");
  assert.equal(result.top, 318);
  assert.equal(result.maxHeight, 274);
});

// --- AC: Exactly the minimum ---
test("placeCard cap: exactly the minimum room", () => {
  const result = place(120, 140, 200, 276);
  assert.equal(result.side, "below");
  assert.equal(result.top, 148);
  assert.equal(result.maxHeight, 120);
});

// --- AC: Below the minimum, nothing changes ---
test("placeCard cap: below the minimum — below side, no maxHeight", () => {
  const result = place(120, 140, 200, 275);
  assert.equal(result.side, "below");
  assert.equal(result.top, 148);
  assert.ok(!("maxHeight" in result), "maxHeight should not be present when room < MIN_CAPPED_HEIGHT");
});

test("placeCard cap: below the minimum — above side, no maxHeight", () => {
  const result = place(130, 150, 200, 260);
  assert.equal(result.side, "above");
  assert.equal(result.top, -78);
  assert.ok(!("maxHeight" in result), "maxHeight should not be present when room < MIN_CAPPED_HEIGHT");
});

// --- AC: Inside the window and off the phrase (all five capped cases) ---
test("placeCard cap: capped card stays inside window and off phrase — B-07 case", () => {
  const anchor = { left: 600, top: 449, right: 800, bottom: 466 };
  const viewport = { width: 1440, height: 900 };
  const result = placeCard(anchor, { x: 700, y: 457 }, { width: 360, height: 469 }, viewport);
  const mh = result.maxHeight as number;
  assert.ok(result.top >= CARD_MARGIN,
    `top ${result.top} should be >= ${CARD_MARGIN}`);
  assert.ok(result.top + mh <= viewport.height - CARD_MARGIN,
    `top+maxHeight ${result.top + mh} should be <= ${viewport.height - CARD_MARGIN}`);
  assert.ok(result.top + mh <= anchor.top - CARD_GAP,
    `above: top+maxHeight ${result.top + mh} should be <= ${anchor.top - CARD_GAP}`);
});

test("placeCard cap: capped card stays inside window and off phrase — more room below", () => {
  const anchorBottom = 220;
  const anchorTop = 200;
  const windowHeight = 600;
  const result = place(anchorTop, anchorBottom, 500, windowHeight);
  const mh = result.maxHeight as number;
  assert.ok(result.top >= CARD_MARGIN,
    `top ${result.top} should be >= ${CARD_MARGIN}`);
  assert.ok(result.top + mh <= windowHeight - CARD_MARGIN,
    `top+maxHeight ${result.top + mh} should be <= ${windowHeight - CARD_MARGIN}`);
  assert.ok(result.top >= anchorBottom + CARD_GAP,
    `below: top ${result.top} should be >= ${anchorBottom + CARD_GAP}`);
});

test("placeCard cap: capped card stays inside window and off phrase — more room above", () => {
  const anchorTop = 380;
  const anchorBottom = 400;
  const windowHeight = 600;
  const result = place(anchorTop, anchorBottom, 500, windowHeight);
  const mh = result.maxHeight as number;
  assert.ok(result.top >= CARD_MARGIN,
    `top ${result.top} should be >= ${CARD_MARGIN}`);
  assert.ok(result.top + mh <= windowHeight - CARD_MARGIN,
    `top+maxHeight ${result.top + mh} should be <= ${windowHeight - CARD_MARGIN}`);
  assert.ok(result.top + mh <= anchorTop - CARD_GAP,
    `above: top+maxHeight ${result.top + mh} should be <= ${anchorTop - CARD_GAP}`);
});

test("placeCard cap: capped card stays inside window and off phrase — equal room", () => {
  const anchorBottom = 310;
  const anchorTop = 290;
  const windowHeight = 600;
  const result = place(anchorTop, anchorBottom, 500, windowHeight);
  const mh = result.maxHeight as number;
  assert.ok(result.top >= CARD_MARGIN,
    `top ${result.top} should be >= ${CARD_MARGIN}`);
  assert.ok(result.top + mh <= windowHeight - CARD_MARGIN,
    `top+maxHeight ${result.top + mh} should be <= ${windowHeight - CARD_MARGIN}`);
  assert.ok(result.top >= anchorBottom + CARD_GAP,
    `below: top ${result.top} should be >= ${anchorBottom + CARD_GAP}`);
});

test("placeCard cap: capped card stays inside window and off phrase — exactly minimum", () => {
  const anchorBottom = 140;
  const anchorTop = 120;
  const windowHeight = 276;
  const result = place(anchorTop, anchorBottom, 200, windowHeight);
  const mh = result.maxHeight as number;
  assert.ok(result.top >= CARD_MARGIN,
    `top ${result.top} should be >= ${CARD_MARGIN}`);
  assert.ok(result.top + mh <= windowHeight - CARD_MARGIN,
    `top+maxHeight ${result.top + mh} should be <= ${windowHeight - CARD_MARGIN}`);
  assert.ok(result.top >= anchorBottom + CARD_GAP,
    `below: top ${result.top} should be >= ${anchorBottom + CARD_GAP}`);
});

// --- AC: A card that fits is not capped ---
test("placeCard cap: a card that fits below is not capped", () => {
  const result = place(200, 220, 100, 800);
  assert.equal(result.side, "below");
  assert.equal(result.top, 228);
  assert.ok(!("maxHeight" in result), "maxHeight should not be present for a fitting card");
});

test("placeCard cap: a card that fits above is not capped", () => {
  const result = place(700, 720, 100, 800);
  assert.equal(result.side, "above");
  assert.equal(result.top, 592);
  assert.ok(!("maxHeight" in result), "maxHeight should not be present for a fitting card");
});

test("placeCard cap: no usable viewport is not capped", () => {
  const result = placeCard(
    { left: 100, top: 700, right: 400, bottom: 720 },
    { x: 50, y: 710 },
    { width: 300, height: 100 },
    { width: 0, height: 0 },
  );
  assert.equal(result.side, "below");
  assert.equal(result.top, 728);
  assert.equal(result.left, -100);
  assert.ok(!("maxHeight" in result), "maxHeight should not be present for no-usable-viewport case");
});

// --- AC: The controller caps a card above ---
test("createCardController: caps a card above", () => {
  const { doc } = makeDoc(1000, 300);
  const ctrl = createCardController(doc);
  // happy-dom measures 0×0 → fallback 360×160
  // anchor top=150, bottom=170; belowTop=178, aboveTop=150-8-160=-18
  // spaceBelow=300-8-178=114, spaceAbove=150-8-8=134 → above
  // room=134>=120: top=150-8-134=8, maxHeight=134
  const el = ctrl.show(
    mockFinding,
    { left: 100, top: 150, right: 400, bottom: 170 },
    { x: 250, y: 160 },
  );
  assert.equal(el.style.top, "8px");
  assert.equal(el.style.maxHeight, "134px");
  assert.equal(el.style.boxSizing, "border-box");
  assert.ok(el.hasAttribute("data-ieh-capped"), "should have data-ieh-capped attribute");
  assert.equal(el.getAttribute("data-ieh-side"), "above");
});

// --- AC: The controller caps a card below ---
test("createCardController: caps a card below", () => {
  const { doc } = makeDoc(1000, 300);
  const ctrl = createCardController(doc);
  // anchor top=120, bottom=140; belowTop=148, aboveTop=120-8-160=-48
  // spaceBelow=300-8-148=144, spaceAbove=120-8-8=104 → below
  // room=144>=120: top=148, maxHeight=144
  const el = ctrl.show(
    mockFinding,
    { left: 100, top: 120, right: 400, bottom: 140 },
    { x: 250, y: 130 },
  );
  assert.equal(el.style.top, "148px");
  assert.equal(el.style.maxHeight, "144px");
  assert.ok(el.hasAttribute("data-ieh-capped"), "should have data-ieh-capped attribute");
  assert.equal(el.getAttribute("data-ieh-side"), "below");
});

// --- AC: The controller leaves a card that fits alone ---
test("createCardController: leaves a card that fits alone uncapped", () => {
  const { doc } = makeDoc(1000, 300);
  const ctrl = createCardController(doc);
  // First show a capped card to verify no state leaks between shows
  ctrl.show(
    mockFinding,
    { left: 100, top: 150, right: 400, bottom: 170 },
    { x: 250, y: 160 },
  );
  // Now show a card that fits below: anchor top=10, bottom=30; belowTop=38
  // fitsBelow: 38+160=198 <= 300-8=292 → yes; side=below, top=38, no cap
  const el = ctrl.show(
    mockFinding,
    { left: 100, top: 10, right: 400, bottom: 30 },
    { x: 250, y: 20 },
  );
  assert.equal(el.style.top, "38px");
  assert.equal(el.style.maxHeight, "");
  assert.equal(el.style.boxSizing, "");
  assert.ok(!el.hasAttribute("data-ieh-capped"), "should not have data-ieh-capped attribute");
  // Exactly one [data-ieh-card] element in the document
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1);
});

// --- AC: The styles ---
test("card styles: contains capped rules and required strings", () => {
  const { doc } = makeDoc(1000, 800);
  const card = createCard(mockFinding, doc);
  const shadow = card.shadowRoot as ShadowRoot;
  const styleEl = shadow.querySelector("style");
  assert.ok(styleEl !== null, "style element should exist in shadow root");
  const css = (styleEl as HTMLStyleElement).textContent ?? "";

  // Required capped selectors
  assert.ok(css.includes(":host([data-ieh-capped]) {"), "should contain :host([data-ieh-capped]) {");
  assert.ok(css.includes(":host([data-ieh-capped]) .card-header {"), "should contain :host([data-ieh-capped]) .card-header {");
  assert.ok(css.includes(":host([data-ieh-capped]) .card-body {"), "should contain :host([data-ieh-capped]) .card-body {");
  assert.ok(css.includes(":host([data-ieh-capped]) .card-actions {"), "should contain :host([data-ieh-capped]) .card-actions {");
  assert.ok(css.includes("overflow-y: auto"), "should contain overflow-y: auto");
  assert.ok(css.includes("overscroll-behavior: contain"), "should contain overscroll-behavior: contain");
  assert.ok(css.includes("position: sticky"), "should contain position: sticky");

  // Existing rule still present
  assert.ok(css.includes("max-width: 360px"), "should still contain max-width: 360px");

  // No gradients
  assert.ok(!css.includes("gradient"), "should not contain gradient");

  // The first :host([data-ieh-capped]) comes after the last .card-open {
  const lastCardOpenIdx = css.lastIndexOf(".card-open {");
  const firstCappedIdx = css.indexOf(":host([data-ieh-capped])");
  assert.ok(lastCardOpenIdx !== -1, ".card-open { should exist in styles");
  assert.ok(firstCappedIdx !== -1, ":host([data-ieh-capped]) should exist in styles");
  assert.ok(firstCappedIdx > lastCardOpenIdx,
    `first :host([data-ieh-capped]) (at ${firstCappedIdx}) should come after last .card-open { (at ${lastCardOpenIdx})`);
});
