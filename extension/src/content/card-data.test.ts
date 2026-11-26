import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  paintAnnotation,
  sourceUrlOf,
  cardChainOf,
  type HighlightLike,
  type HighlightDeps,
  type PaintedFinding,
} from "./highlights.js";

import { initHover } from "./hover.js";
import type { RectsOf } from "./hover.js";
import { createCardController } from "../card/hover-card.js";
import type { AnchorRect, CardController } from "../card/hover-card.js";
import type { CardChain } from "../card/provenance-strip.js";
import type { Annotation, Finding } from "../shared/annotation.js";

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

// ---------------------------------------------------------------------------
// Criterion: sourceUrlOf
// ---------------------------------------------------------------------------
test("sourceUrlOf – returns correct URLs from EX.sources", () => {
  assert.equal(sourceUrlOf(EX.sources, "d1"), "https://news.example/coffee-study");
  assert.equal(sourceUrlOf(EX.sources, "d2"), "https://journal.example/abs/123");
  assert.equal(sourceUrlOf(EX.sources, "d3"), undefined);
  assert.equal(sourceUrlOf(EX.sources, ""), undefined);
});

test("sourceUrlOf – empty array gives undefined", () => {
  assert.equal(sourceUrlOf([], "d1"), undefined);
});

test("sourceUrlOf – skips null, number, string; returns first matching url", () => {
  const sources = [null, 1, "d2", { doc_id: "d2", url: "https://a.example/x" }, { doc_id: "d2", url: "https://b.example/y" }];
  assert.equal(sourceUrlOf(sources, "d2"), "https://a.example/x");
});

test("sourceUrlOf – returns undefined when first match has non-string url", () => {
  const sources = [{ doc_id: "d2", url: 5 }, { doc_id: "d2", url: "https://b.example/y" }];
  assert.equal(sourceUrlOf(sources, "d2"), undefined);
});

// ---------------------------------------------------------------------------
// Criterion: cardChainOf
// ---------------------------------------------------------------------------
test("cardChainOf – EX: sources and provenance deep-equal, new arrays, same object references", () => {
  const before = JSON.stringify(EX);
  const chain = cardChainOf(EX);

  assert.deepEqual(chain.sources, EX.sources);
  assert.deepEqual(chain.provenance, EX.provenance);

  assert.ok(chain.sources !== EX.sources, "sources must be a new array");
  assert.ok(chain.provenance !== EX.provenance, "provenance must be a new array");
  assert.ok(chain.sources[0] === EX.sources[0], "sources[0] must be same object reference");

  assert.equal(JSON.stringify(EX), before, "EX must not be mutated");
});

test("cardChainOf – filters null and non-object entries", () => {
  const copy = {
    ...EX,
    sources: [null, EX.sources[0], 3] as unknown as typeof EX.sources,
    provenance: [null, EX.provenance[0], "x"] as unknown as typeof EX.provenance,
  };
  const chain = cardChainOf(copy);
  assert.deepEqual(chain.sources, [EX.sources[0]]);
  assert.deepEqual(chain.provenance, [EX.provenance[0]]);
});

test("cardChainOf – missing sources/provenance gives empty arrays", () => {
  const minimal = { check_id: "chk_mock", status: "complete", claims: [] } as unknown as Annotation;
  let threw = false;
  let result: CardChain | undefined;
  try {
    result = cardChainOf(minimal);
  } catch {
    threw = true;
  }
  assert.ok(!threw, "cardChainOf must not throw");
  assert.deepEqual(result, { sources: [], provenance: [] });
});

// ---------------------------------------------------------------------------
// Criterion: Painted findings carry the data
// ---------------------------------------------------------------------------
test("Painted findings carry the data – two entries, claim_id c1, correct sourceUrl and chain", () => {
  const { painted } = paintEX();

  assert.equal(painted.length, 2, "must have exactly two painted findings");
  assert.equal(painted[0]!.claim_id, "c1");
  assert.equal(painted[1]!.claim_id, "c1");

  assert.equal(painted[0]!.sourceUrl, "https://journal.example/abs/123");
  assert.equal(painted[1]!.sourceUrl, "https://journal.example/abs/123");

  assert.deepEqual(painted[0]!.chain!.sources, EX.sources);
  assert.deepEqual(painted[0]!.chain!.provenance, EX.provenance);
  assert.deepEqual(painted[1]!.chain!.sources, EX.sources);
  assert.deepEqual(painted[1]!.chain!.provenance, EX.provenance);

  assert.ok(painted[0]!.chain === painted[1]!.chain, "both entries must hold the same chain object");

  assert.ok(painted[0]!.finding === EX.claims[0]!.findings[0], "first finding must be EX.claims[0].findings[0] itself");
  assert.ok(painted[1]!.finding === EX.claims[0]!.findings[1], "second finding must be EX.claims[0].findings[1] itself");

  assert.equal(painted[0]!.range.toString(), "prevents");
  assert.equal(painted[1]!.range.toString(), "Alzheimer's");
});

// ---------------------------------------------------------------------------
// Criterion: No address when no source has the id
// ---------------------------------------------------------------------------
test("No address when no source has the id – d9 gives undefined sourceUrl, chain still present", () => {
  const copy = JSON.parse(JSON.stringify(EX)) as Annotation;
  copy.claims[0]!.findings[0]!.source_doc = "d9";

  const { painted } = paintEX(copy);

  assert.equal(painted.length, 2, "must still have two painted findings");
  assert.equal(painted[0]!.sourceUrl, undefined, "first finding with d9 must have no sourceUrl");
  assert.ok(painted[0]!.chain !== undefined, "first finding must still have a chain");
  assert.equal(painted[1]!.sourceUrl, "https://journal.example/abs/123", "second finding still has correct sourceUrl");
});

// ---------------------------------------------------------------------------
// Criterion: initHover passes both
// ---------------------------------------------------------------------------
test("initHover passes both – show receives sourceUrl and chain; B without fields gets undefined", () => {
  const doc = makeDoc();

  const findingA: Finding = {
    type: "t", color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d2", source_quote: "sq", source_quote_verified: true,
  };
  const findingB: Finding = {
    type: "t", color: "changed",
    post_span: { start: 2, end: 3 },
    source_doc: "d2", source_quote: "", source_quote_verified: false,
  };
  const chainC: CardChain = { sources: EX.sources, provenance: EX.provenance };

  const rangeA = doc.createRange();
  const rangeB = doc.createRange();

  const paintedA: PaintedFinding = { claim_id: "c1", finding: findingA, range: rangeA, sourceUrl: "https://journal.example/abs/123", chain: chainC };
  const paintedB: PaintedFinding = { claim_id: "c1", finding: findingB, range: rangeB };

  type ShowArgs = { finding: Finding; anchor: AnchorRect; pointer: { x: number; y: number }; sourceUrl: unknown; chain: unknown };
  const showCalls: ShowArgs[] = [];

  const fakeController: CardController = {
    show(finding, anchor, pointer, sourceUrl, chain) {
      const el = doc.createElement("div");
      showCalls.push({ finding, anchor, pointer, sourceUrl, chain });
      return el;
    },
    hide() {},
    current() { return null; },
  };

  const rectA: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
  const rectB: AnchorRect = { left: 300, top: 200, right: 400, bottom: 220 };
  const rectsOf = makeRectsOf([{ range: rangeA, rect: rectA }, { range: rangeB, rect: rectB }]);

  const handle = initHover(doc, () => [paintedA, paintedB], fakeController, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Mousemove over A
  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 1, "show called once after moving over A");
  assert.equal(showCalls[0]!.sourceUrl, "https://journal.example/abs/123");
  assert.ok(showCalls[0]!.chain === chainC, "chain must be the same chainC object");

  // Mousemove over B
  doc.dispatchEvent(new ME("mousemove", { clientX: 350, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 2, "show called second time after moving over B");
  assert.equal(showCalls[1]!.sourceUrl, undefined, "B has no sourceUrl");
  assert.equal(showCalls[1]!.chain, undefined, "B has no chain");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Through the real card
// ---------------------------------------------------------------------------
test("Through the real card – prevents: chain, copy, no lost-hop; Alzheimer's: chain, copy, lost-hop", () => {
  const { painted, doc } = paintEX();

  assert.equal(painted.length, 2);

  const rangeA = painted[0]!.range;
  const rangeB = painted[1]!.range;

  const rectA: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
  const rectB: AnchorRect = { left: 200, top: 200, right: 320, bottom: 220 };
  const rectsOf = makeRectsOf([{ range: rangeA, rect: rectA }, { range: rangeB, rect: rectB }]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => painted, controller, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  // Hover over "prevents"
  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cards1 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards1.length, 1, "exactly one [data-ieh-card] after mousemove over prevents");

  const shadow1 = cards1[0]!.shadowRoot!;
  assert.equal(shadow1.querySelectorAll("[data-ieh-chain]").length, 1, "prevents: exactly one [data-ieh-chain]");
  assert.equal(shadow1.querySelector("[data-ieh-chain]")!.textContent, "Post → news.example (2026-11-08) → journal.example (2026-10-29)");
  assert.equal(shadow1.querySelectorAll("[data-ieh-copy]").length, 1, "prevents: exactly one [data-ieh-copy]");
  assert.equal(shadow1.querySelector("[data-ieh-copy]")!.textContent, "Copy evidence note");
  assert.equal(shadow1.querySelectorAll("[data-ieh-lost-hop]").length, 0, "prevents: no [data-ieh-lost-hop]");

  // Hover over "Alzheimer's"
  doc.dispatchEvent(new ME("mousemove", { clientX: 260, clientY: 210, bubbles: true }));

  const cards2 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards2.length, 1, "exactly one [data-ieh-card] after mousemove over Alzheimer's");

  const shadow2 = cards2[0]!.shadowRoot!;
  assert.equal(shadow2.querySelectorAll("[data-ieh-chain]").length, 1, "Alzheimer's: exactly one [data-ieh-chain]");
  assert.equal(shadow2.querySelectorAll("[data-ieh-copy]").length, 1, "Alzheimer's: exactly one [data-ieh-copy]");
  assert.equal(shadow2.querySelectorAll("[data-ieh-lost-hop]").length, 1, "Alzheimer's: exactly one [data-ieh-lost-hop]");
  assert.equal(shadow2.querySelector("[data-ieh-lost-hop]")!.textContent, "Not in the post; the article has it.");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: No address, no button
// ---------------------------------------------------------------------------
test("No address, no button – d9 on first finding: prevents has no [data-ieh-copy], still has [data-ieh-chain]", () => {
  const copy = JSON.parse(JSON.stringify(EX)) as Annotation;
  copy.claims[0]!.findings[0]!.source_doc = "d9";

  const { painted, doc } = paintEX(copy);
  assert.equal(painted.length, 2);

  const rangeA = painted[0]!.range;
  const rangeB = painted[1]!.range;
  const rectA: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
  const rectB: AnchorRect = { left: 200, top: 200, right: 320, bottom: 220 };
  const rectsOf = makeRectsOf([{ range: rangeA, rect: rectA }, { range: rangeB, rect: rectB }]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => painted, controller, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cards = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards.length, 1);
  const shadow = cards[0]!.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy] when no sourceUrl");
  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "still one [data-ieh-chain]");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: A null source does not break the card
// ---------------------------------------------------------------------------
test("A null source does not break the card – null in sources is filtered; card shows chain", () => {
  const copy = JSON.parse(JSON.stringify(EX)) as Annotation;
  copy.sources = [null, EX.sources[0], EX.sources[1]] as unknown as typeof EX.sources;

  const { painted, doc } = paintEX(copy);
  assert.equal(painted.length, 2);
  assert.deepEqual(painted[0]!.chain!.sources, EX.sources, "null filtered from chain.sources");

  const rangeA = painted[0]!.range;
  const rangeB = painted[1]!.range;
  const rectA: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
  const rectB: AnchorRect = { left: 200, top: 200, right: 320, bottom: 220 };
  const rectsOf = makeRectsOf([{ range: rangeA, rect: rectA }, { range: rangeB, rect: rectB }]);

  const controller = createCardController(doc);
  const handle = initHover(doc, () => painted, controller, rectsOf);

  const win = (doc as unknown as { defaultView: Window }).defaultView!;
  const ME = (win as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc.dispatchEvent(new ME("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cards = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards.length, 1, "exactly one [data-ieh-card]");
  const shadow = cards[0]!.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "exactly one [data-ieh-chain]");

  handle.dispose();
});
