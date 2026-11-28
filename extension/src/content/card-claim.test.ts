import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  paintAnnotation,
  cardClaimOf,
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

// ---------------------------------------------------------------------------
// Criterion: cardClaimOf
// ---------------------------------------------------------------------------
test("cardClaimOf – EX.claims[0] deep-equals expected shape, two keys, relative_to is new array", () => {
  const before = JSON.stringify(EX);

  const result = cardClaimOf(EX.claims[0]);

  assert.deepEqual(result, { verdict: "not_established", relative_to: ["d2"] });
  assert.deepEqual(Object.keys(result!).sort(), ["relative_to", "verdict"]);
  assert.ok(result!.relative_to !== (EX.claims[0] as unknown as { relative_to: unknown[] }).relative_to, "relative_to must be a new array");

  // EX must not be mutated
  assert.equal(JSON.stringify(EX), before, "EX must not be mutated by cardClaimOf");
});

test("cardClaimOf – mixed relative_to filters non-string items", () => {
  const result = cardClaimOf({ verdict: "contradicted", relative_to: ["d1", 2, null, "d2"] });
  assert.deepEqual(result, { verdict: "contradicted", relative_to: ["d1", "d2"] });
});

// ---------------------------------------------------------------------------
// Criterion: No claim
// ---------------------------------------------------------------------------
test("cardClaimOf – returns undefined for null", () => {
  assert.equal(cardClaimOf(null), undefined);
});

test("cardClaimOf – returns undefined for undefined", () => {
  assert.equal(cardClaimOf(undefined), undefined);
});

test("cardClaimOf – returns undefined for string", () => {
  assert.equal(cardClaimOf("c1"), undefined);
});

test("cardClaimOf – returns undefined when verdict is not a string", () => {
  assert.equal(cardClaimOf({ verdict: 5, relative_to: ["d2"] }), undefined);
});

test("cardClaimOf – returns undefined when relative_to is missing", () => {
  assert.equal(cardClaimOf({ verdict: "contradicted" }), undefined);
});

test("cardClaimOf – returns undefined when relative_to is not an array", () => {
  assert.equal(cardClaimOf({ verdict: "contradicted", relative_to: "d2" }), undefined);
});

// ---------------------------------------------------------------------------
// Criterion: Input unchanged
// ---------------------------------------------------------------------------
test("Input unchanged – EX unchanged after cardClaimOf and paintEX", () => {
  const before = JSON.stringify(EX);
  cardClaimOf(EX.claims[0]);
  assert.equal(JSON.stringify(EX), before, "EX must not change after cardClaimOf");

  paintEX();
  assert.equal(JSON.stringify(EX), before, "EX must not change after paintEX");
});

// ---------------------------------------------------------------------------
// Criterion: The painted entries carry the claim
// ---------------------------------------------------------------------------
test("The painted entries carry the claim – two entries, claim deep-equals expected", () => {
  const { painted } = paintEX();

  assert.equal(painted.length, 2, "must have exactly two painted findings");
  assert.deepEqual(painted[0]!.claim, { verdict: "not_established", relative_to: ["d2"] });
  assert.deepEqual(painted[1]!.claim, { verdict: "not_established", relative_to: ["d2"] });
});

// ---------------------------------------------------------------------------
// Criterion: Each finding gets its own claim
// ---------------------------------------------------------------------------
test("Each finding gets its own claim – two claims, each finding carries the right claim", () => {
  // Build a MOCK annotation with two claims, one finding each
  const mockAnnotation: Annotation = {
    ...EX,
    claims: [
      {
        ...EX.claims[0]!,
        claim_id: "c1",
        verdict: "contradicted",
        relative_to: ["d2"],
        findings: [EX.claims[0]!.findings[0]!],
      },
      {
        ...EX.claims[0]!,
        claim_id: "c2",
        verdict: "not_established",
        relative_to: ["d1"],
        findings: [EX.claims[0]!.findings[1]!],
      },
    ],
  } as unknown as Annotation;

  const { painted } = paintEX(mockAnnotation);

  assert.equal(painted.length, 2, "must have exactly two painted findings");

  const entryA = painted.find((e) => e.claim_id === "c1");
  const entryB = painted.find((e) => e.claim_id === "c2");

  assert.ok(entryA !== undefined, "must have an entry with claim_id c1");
  assert.ok(entryB !== undefined, "must have an entry with claim_id c2");

  assert.deepEqual(entryA!.claim, { verdict: "contradicted", relative_to: ["d2"] });
  assert.deepEqual(entryB!.claim, { verdict: "not_established", relative_to: ["d1"] });
});

// ---------------------------------------------------------------------------
// Criterion: A rejected claim still paints
// ---------------------------------------------------------------------------
test("A rejected claim still paints – verdict=5 gives claim: undefined, two entries", () => {
  const copy = JSON.parse(JSON.stringify(EX)) as Annotation;
  (copy.claims[0] as unknown as Record<string, unknown>)["verdict"] = 5;

  const { painted } = paintEX(copy);

  assert.equal(painted.length, 2, "must still have two painted findings");
  assert.equal(painted[0]!.claim, undefined, "claim must be undefined when verdict is invalid");
  assert.equal(painted[1]!.claim, undefined, "claim must be undefined when verdict is invalid");
});

// ---------------------------------------------------------------------------
// Criterion: The hover passes the claim
// ---------------------------------------------------------------------------
test("The hover passes the claim – show receives claim as sixth argument", () => {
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
  const claimA: CardClaim = { verdict: "contradicted", relative_to: ["d2"] };

  const rangeA = doc.createRange();
  const rangeB = doc.createRange();

  const paintedA: PaintedFinding = { claim_id: "c1", finding: findingA, range: rangeA, sourceUrl: "https://journal.example/abs/123", chain: chainC, claim: claimA };
  const paintedB: PaintedFinding = { claim_id: "c2", finding: findingB, range: rangeB };

  type ShowArgs = { finding: Finding; anchor: AnchorRect; pointer: { x: number; y: number }; sourceUrl: unknown; chain: unknown; claim: unknown };
  const showCalls: ShowArgs[] = [];

  const fakeController: CardController = {
    show(finding, anchor, pointer, sourceUrl, chain, claim) {
      const el = doc.createElement("div");
      showCalls.push({ finding, anchor, pointer, sourceUrl, chain, claim });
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
  assert.ok(showCalls[0]!.claim === claimA, "claim argument must be paintedA.claim object itself");

  // Mousemove over B
  doc.dispatchEvent(new ME("mousemove", { clientX: 350, clientY: 210, bubbles: true }));
  assert.equal(showCalls.length, 2, "show called second time after moving over B");
  assert.equal(showCalls[1]!.claim, undefined, "B has no claim");

  handle.dispose();
});

// ---------------------------------------------------------------------------
// Criterion: Through the real card
// ---------------------------------------------------------------------------
test("Through the real card – verdict line shown for prevents and Alzheimer's; unknown verdict has no line", () => {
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
  assert.equal(shadow1.querySelectorAll("[data-ieh-verdict]").length, 1, "prevents: exactly one [data-ieh-verdict]");
  assert.equal(shadow1.querySelector("[data-ieh-verdict]")!.textContent, "Claim not established by journal.example");

  // Hover over "Alzheimer's"
  doc.dispatchEvent(new ME("mousemove", { clientX: 260, clientY: 210, bubbles: true }));

  const cards2 = doc.querySelectorAll("[data-ieh-card]");
  assert.equal(cards2.length, 1, "exactly one [data-ieh-card] after mousemove over Alzheimer's");

  const shadow2 = cards2[0]!.shadowRoot!;
  assert.equal(shadow2.querySelectorAll("[data-ieh-verdict]").length, 1, "Alzheimer's: exactly one [data-ieh-verdict]");
  assert.equal(shadow2.querySelector("[data-ieh-verdict]")!.textContent, "Claim not established by journal.example");

  handle.dispose();

  // Test with verdict "unknown" — card should have no [data-ieh-verdict]
  const copyUnknown = JSON.parse(JSON.stringify(EX)) as Annotation;
  (copyUnknown.claims[0] as unknown as Record<string, unknown>)["verdict"] = "unknown";

  const { painted: paintedUnknown, doc: doc2 } = paintEX(copyUnknown);

  const rangeA2 = paintedUnknown[0]!.range;
  const rangeB2 = paintedUnknown[1]!.range;
  const rectA2: AnchorRect = { left: 100, top: 200, right: 180, bottom: 220 };
  const rectB2: AnchorRect = { left: 200, top: 200, right: 320, bottom: 220 };
  const rectsOf2 = makeRectsOf([{ range: rangeA2, rect: rectA2 }, { range: rangeB2, rect: rectB2 }]);

  const controller2 = createCardController(doc2);
  const handle2 = initHover(doc2, () => paintedUnknown, controller2, rectsOf2);

  const win2 = (doc2 as unknown as { defaultView: Window }).defaultView!;
  const ME2 = (win2 as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent;

  doc2.dispatchEvent(new ME2("mousemove", { clientX: 140, clientY: 210, bubbles: true }));

  const cardsUnknown = doc2.querySelectorAll("[data-ieh-card]");
  assert.equal(cardsUnknown.length, 1, "exactly one [data-ieh-card] for unknown verdict");
  const shadowUnknown = cardsUnknown[0]!.shadowRoot!;
  assert.equal(shadowUnknown.querySelectorAll("[data-ieh-verdict]").length, 0, "no [data-ieh-verdict] for unknown verdict");

  handle2.dispose();
});
