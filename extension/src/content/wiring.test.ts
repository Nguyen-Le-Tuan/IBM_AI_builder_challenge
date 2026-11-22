import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  initContentScript,
  annotationFromResponse,
  browserHighlightDeps,
  type HighlightScope,
} from "./content-script.js";
import type { HighlightDeps, HighlightLike, PaintedFinding } from "./highlights.js";
import type { Annotation } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json (fictional fixture data)
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const mockAnnotation: Annotation = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Creates a fresh happy-dom window/document for each test. */
function makeWindow() {
  const window = new Window();
  const doc = window.document as unknown as Document;
  return { window, doc };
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

/** Build fake HighlightDeps with a Map-backed registry and a simple createHighlight. */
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

/**
 * Stub doc.getSelection() to return a fake selection with one real range.
 */
function stubSelection(doc: Document, range: Range) {
  const sel = {
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
  };
  const orig = doc.getSelection.bind(doc);
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => sel;
  return {
    restore: () => { (doc as unknown as Record<string, unknown>)["getSelection"] = orig; },
  };
}

/** Stub doc.getSelection to return empty (rangeCount 0). */
function stubEmptySelection(doc: Document) {
  const orig = doc.getSelection.bind(doc);
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 0,
    getRangeAt(_i: number) { throw new Error("no ranges"); },
  });
  return () => { (doc as unknown as Record<string, unknown>)["getSelection"] = orig; };
}

/** Dispatch a mouseup on doc to trigger selection capture. */
function dispatchMouseup(window: Window, doc: Document) {
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);
}

/** Click the Check button inside the shadow root of [data-ieh-check]. */
function clickCheck(window: Window, doc: Document) {
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host, "host element must exist");
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  assert.ok(button, "button must exist in shadow root");
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  button.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent,
  );
}

/** Wait one macrotask. */
function macrotask(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

/** Build a real happy-dom range that selects the contents of an element and add getBoundingClientRect if missing. */
function makeRange(doc: Document, el: Element): Range {
  const range = doc.createRange();
  range.selectNodeContents(el);
  if (!(range as unknown as Record<string, unknown>)["getBoundingClientRect"]) {
    (range as unknown as Record<string, unknown>)["getBoundingClientRect"] = () =>
      ({ left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 });
  }
  return range;
}

// ---------------------------------------------------------------------------
// Criterion: Paint on success
// ---------------------------------------------------------------------------
test("paint on success: registry holds ieh-changed with two ranges, painted() has two entries, outerHTML unchanged", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const outerBefore = p.outerHTML;

  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // resolve with MOCK annotation
  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  // registry holds exactly one name: ieh-changed
  assert.equal(map.size, 1, "registry must hold exactly one name");
  assert.ok(map.has("ieh-changed"), "must have ieh-changed");

  const h = map.get("ieh-changed") as HighlightLike & { ranges?: Range[] };
  const ranges = (h as unknown as { ranges: Range[] }).ranges;
  assert.equal(ranges.length, 2, "ieh-changed must have two ranges");
  const texts = ranges.map((r) => r.toString()).sort();
  assert.deepEqual(texts, ["Alzheimer's", "prevents"]);

  // painted() has two entries, both with claim_id c1
  const painted: PaintedFinding[] = ctrl.painted();
  assert.equal(painted.length, 2);
  assert.ok(painted.every((pf) => pf.claim_id === "c1"), "all painted entries must have claim_id c1");

  // outerHTML of <p> unchanged
  assert.equal(p.outerHTML, outerBefore, "outerHTML must not change");
});

// ---------------------------------------------------------------------------
// Criterion: The range is captured at the press
// ---------------------------------------------------------------------------
test("range captured at press: mouseup with empty selection after click does not prevent painting", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  // First: mouseup with the full selection
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // Now simulate a mouseup with an empty selection (kept() becomes null)
  const restoreEmpty = stubEmptySelection(doc);
  dispatchMouseup(window, doc);
  restoreEmpty();

  // kept() is null
  assert.equal(ctrl.kept(), null, "kept() must be null after empty mouseup");

  // Now resolve the promise — the captured range must still paint
  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  // Should have painted the two ranges despite kept() being null
  const painted: PaintedFinding[] = ctrl.painted();
  assert.equal(painted.length, 2, "must still paint from captured range");
  assert.ok(map.has("ieh-changed"), "registry must have ieh-changed");
  const h = map.get("ieh-changed") as HighlightLike & { ranges?: Range[] };
  const rangeObjs = (h as unknown as { ranges: Range[] }).ranges;
  assert.equal(rangeObjs.length, 2);
});

// ---------------------------------------------------------------------------
// Criterion: A failed check paints nothing
// ---------------------------------------------------------------------------
const failCases: Array<{ label: string; response: unknown }> = [
  { label: "ok:false error:network", response: { ok: false, error: "network" } },
  { label: "undefined", response: undefined },
  { label: "null", response: null },
  { label: "ok:true no annotation", response: { ok: true } },
  { label: "ok:true invalid annotation (check_id:1)", response: { ok: true, annotation: { check_id: 1 } } },
];

for (const { label, response } of failCases) {
  test(`failed check paints nothing: response = ${label}`, async () => {
    const { window, doc } = makeWindow();
    doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
    const p = doc.body.querySelector("p")!;

    const range = makeRange(doc, p);
    const { deps, map } = makeDeps(doc);

    let resolveMsg!: (v: unknown) => void;
    const sendMessage = (_m: unknown): Promise<unknown> =>
      new Promise((r) => { resolveMsg = r; });

    const ctrl = initContentScript(doc, sendMessage as never, deps);

    const { restore } = stubSelection(doc, range);
    dispatchMouseup(window, doc);
    restore();
    clickCheck(window, doc);

    resolveMsg(response);
    await macrotask();

    // No ieh- name in registry
    for (const [name] of map) {
      assert.ok(!name.startsWith("ieh-"), `registry must not have ieh- name but has ${name}`);
    }
    assert.deepEqual(ctrl.painted(), [], "painted() must be []");
  });
}

// ---------------------------------------------------------------------------
// Criterion: A new press clears the old result
// ---------------------------------------------------------------------------
test("new press clears old result: registry empty and painted() [] while second check is pending", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  const { deps, map } = makeDeps(doc);
  let resolveFirst!: (v: unknown) => void;
  let callCount = 0;
  const sendMessage = (_m: unknown): Promise<unknown> => {
    callCount++;
    if (callCount === 1) return new Promise((r) => { resolveFirst = r; });
    return new Promise(() => { /* pending forever */ });
  };

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  // First selection + click
  {
    const range = makeRange(doc, p);
    const { restore } = stubSelection(doc, range);
    dispatchMouseup(window, doc);
    restore();
  }
  clickCheck(window, doc);

  // Resolve first check with MOCK annotation
  resolveFirst({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  // After first success, painted() has two entries
  assert.equal(ctrl.painted().length, 2, "first paint must have 2 entries");
  assert.ok(map.has("ieh-changed"), "first paint must have ieh-changed");

  // Second selection + click (second range; same content is fine)
  {
    const range2 = makeRange(doc, p);
    const { restore } = stubSelection(doc, range2);
    dispatchMouseup(window, doc);
    restore();
  }
  clickCheck(window, doc);

  // After the second click but before it resolves:
  // registry must be cleared, painted() must be []
  for (const [name] of map) {
    assert.ok(!name.startsWith("ieh-"), `registry must be cleared but has ${name}`);
  }
  assert.deepEqual(ctrl.painted(), [], "painted() must be [] while second check is pending");
});

// ---------------------------------------------------------------------------
// Criterion: Only the latest press paints
// ---------------------------------------------------------------------------
test("only the latest press paints: B resolves first with contradicts, then A resolves; registry holds ieh-contradicts", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  // MOCK annotation for press B: one finding with color 'contradicts'
  const mockB: Annotation = { // MOCK
    check_id: "mock-b",
    status: "complete",
    post: { platform: "fixture", post_id: "pb", created_at: "2026-01-01T00:00:00Z" },
    sources: [],
    provenance: [],
    claims: [
      {
        claim_id: "cb",
        post_quote: "prevents",
        span: { start: 7, end: 15 },
        verdict: "not_established",
        relative_to: [],
        findings: [
          {
            type: "t",
            color: "contradicts",
            post_span: { start: 7, end: 15 },
            source_doc: "d",
            source_quote: "",
            source_quote_verified: false,
          },
        ],
      },
    ],
    trace: { prompt_version: "mock" },
  };

  const { deps, map } = makeDeps(doc);

  let resolveA!: (v: unknown) => void;
  let resolveB!: (v: unknown) => void;
  let callCount = 0;

  const sendMessage = (_m: unknown): Promise<unknown> => {
    callCount++;
    if (callCount === 1) return new Promise((r) => { resolveA = r; });
    return new Promise((r) => { resolveB = r; });
  };

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  // Press A
  {
    const rangeA = makeRange(doc, p);
    const { restore } = stubSelection(doc, rangeA);
    dispatchMouseup(window, doc);
    restore();
  }
  clickCheck(window, doc);

  // Press B
  {
    const rangeB = makeRange(doc, p);
    const { restore } = stubSelection(doc, rangeB);
    dispatchMouseup(window, doc);
    restore();
  }
  clickCheck(window, doc);

  // B resolves first with mockB (contradicts)
  resolveB({ ok: true, annotation: mockB }); // MOCK
  await macrotask();

  // Then A resolves with the standard MOCK annotation (changed)
  resolveA({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  // Only B's result should be in the registry (ieh-contradicts), not A's (ieh-changed)
  assert.ok(map.has("ieh-contradicts"), "registry must hold ieh-contradicts (B's result)");
  assert.ok(!map.has("ieh-changed"), "registry must not hold ieh-changed (A's stale result)");
  assert.equal(map.size, 1, "registry must hold exactly one name");

  void ctrl;
});

// ---------------------------------------------------------------------------
// Criterion: A changed page is not painted
// ---------------------------------------------------------------------------
test("changed page not painted: mutating text node after click prevents paint", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const textNode = p.firstChild as Text;

  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // Mutate the text node after the click but before the promise resolves
  textNode.data = "Coffee prevents Alzheimer's, a new study shows. CHANGED";

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  // range.toString() now differs from captured text, so paint must not happen
  for (const [name] of map) {
    assert.ok(!name.startsWith("ieh-"), `registry must be empty but has ${name}`);
  }
  assert.deepEqual(ctrl.painted(), [], "painted() must be []");
});

// ---------------------------------------------------------------------------
// Criterion: A painter failure does not escape
// ---------------------------------------------------------------------------
test("painter failure does not escape: null finding causes throw, nothing paints, no unhandled rejection", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // MOCK bad annotation: a claim with findings: [null] will cause paintAnnotation to throw
  // when it tries to access finding.color on null
  const badAnnotation: Annotation = { // MOCK
    check_id: "mock-bad",
    status: "complete",
    post: { platform: "fixture", post_id: "pb2", created_at: "2026-01-01T00:00:00Z" },
    sources: [],
    provenance: [],
    claims: [
      {
        claim_id: "cb2",
        post_quote: "",
        span: { start: 0, end: 1 },
        verdict: "not_established",
        relative_to: [],
        findings: [null as unknown as never],
      },
    ],
    trace: { prompt_version: "mock" },
  };

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: badAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "nothing must throw or reject");
  for (const [name] of map) {
    assert.ok(!name.startsWith("ieh-"), `registry must be cleared but has ${name}`);
  }
  assert.deepEqual(ctrl.painted(), [], "painted() must be []");
});

// ---------------------------------------------------------------------------
// Regression: throwing guard does not escape (reviewer finding #1)
// When root.toString() throws inside the response handler, the exception must
// be caught: no unhandled rejection, registry cleared, painted() stays [].
// ---------------------------------------------------------------------------
test("throwing guard does not escape: root.toString() throws, no unhandled rejection, registry cleared, painted() []", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  // Build a fake range that cloneRange() returns a clone whose toString we can flip to throw.
  // initContentScript stores keptRange = range.cloneRange(), so we intercept the clone.
  const TEXT = "Coffee prevents Alzheimer's, a new study shows.";
  let throwOnCloneToString = false;
  const clone: Record<string, unknown> = {
    collapsed: false,
    toString() {
      if (throwOnCloneToString) throw new Error("range detached");
      return TEXT;
    },
    getBoundingClientRect() { return { left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 }; },
  };
  const fakeRangeForThrow: Record<string, unknown> = {
    collapsed: false,
    toString() { return TEXT; },
    cloneRange() { return clone; },
    getBoundingClientRect() { return { left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 }; },
  };

  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  const { restore } = stubSelection(doc, fakeRangeForThrow as unknown as Range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // Now make the cloned range's toString throw before the promise resolves
  throwOnCloneToString = true;
  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "nothing must throw or reject when guard throws");
  for (const [name] of map) {
    assert.ok(!name.startsWith("ieh-"), `registry must be empty but has ${name}`);
  }
  assert.deepEqual(ctrl.painted(), [], "painted() must be [] when guard throws");
});

// ---------------------------------------------------------------------------
// Criterion: Without highlight dependencies
// ---------------------------------------------------------------------------
test("without highlight dependencies (two-arg form): MOCK response throws nothing, painted() is []", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  const range = makeRange(doc, p);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // No deps — two-arg form
  const ctrl = initContentScript(doc, sendMessage as never);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "must not throw");
  assert.deepEqual(ctrl.painted(), [], "painted() must be []");
});

test("without highlight dependencies (explicit null): MOCK response throws nothing, painted() is []", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;

  const range = makeRange(doc, p);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Explicit null
  const ctrl = initContentScript(doc, sendMessage as never, null);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "must not throw with explicit null");
  assert.deepEqual(ctrl.painted(), [], "painted() must be [] with explicit null");
});

// ---------------------------------------------------------------------------
// Criterion: annotationFromResponse
// ---------------------------------------------------------------------------
test("annotationFromResponse returns annotation for { ok: true, annotation: MOCK }", () => {
  const result = annotationFromResponse({ ok: true, annotation: mockAnnotation }); // MOCK
  assert.deepEqual(result, mockAnnotation);
});

test("annotationFromResponse returns null for null", () => {
  assert.equal(annotationFromResponse(null), null);
});

test("annotationFromResponse returns null for undefined", () => {
  assert.equal(annotationFromResponse(undefined), null);
});

test("annotationFromResponse returns null for a string", () => {
  assert.equal(annotationFromResponse("hello"), null);
});

test("annotationFromResponse returns null for { ok: false, error: 'http' }", () => {
  assert.equal(annotationFromResponse({ ok: false, error: "http" }), null);
});

test("annotationFromResponse returns null for { ok: true } (no annotation field)", () => {
  assert.equal(annotationFromResponse({ ok: true }), null);
});

test("annotationFromResponse returns null for { ok: 'yes', annotation: MOCK } (ok not boolean true)", () => {
  assert.equal(annotationFromResponse({ ok: "yes", annotation: mockAnnotation }), null); // MOCK
});

// ---------------------------------------------------------------------------
// Criterion: browserHighlightDeps
// ---------------------------------------------------------------------------

class FakeHighlight implements HighlightLike {
  priority = 0;
  args: Range[];
  constructor(...ranges: Range[]) {
    this.args = ranges;
  }
}

test("browserHighlightDeps returns null for scope {}", () => {
  const { doc } = makeWindow();
  assert.equal(browserHighlightDeps(doc, {}), null);
});

test("browserHighlightDeps returns null for scope { CSS: {} }", () => {
  const { doc } = makeWindow();
  assert.equal(browserHighlightDeps(doc, { CSS: {} }), null);
});

test("browserHighlightDeps returns null for scope { CSS: { highlights: registry } } (no Highlight)", () => {
  const { doc } = makeWindow();
  const { registry } = makeRegistry();
  assert.equal(browserHighlightDeps(doc, { CSS: { highlights: registry } } as HighlightScope), null);
});

test("browserHighlightDeps returns null for scope { Highlight: FakeHighlight } (no CSS)", () => {
  const { doc } = makeWindow();
  assert.equal(
    browserHighlightDeps(doc, { Highlight: FakeHighlight } as unknown as HighlightScope),
    null,
  );
});

test("browserHighlightDeps returns valid deps for complete scope; createHighlight spreads ranges as args", () => {
  const { doc } = makeWindow();
  const { registry } = makeRegistry();

  const result = browserHighlightDeps(doc, {
    CSS: { highlights: registry },
    Highlight: FakeHighlight,
  } as unknown as HighlightScope);

  assert.ok(result !== null, "must not be null");
  assert.equal(result!.doc, doc, "doc must match");
  assert.equal(result!.registry, registry, "registry must match");

  // createHighlight spreads ranges as separate constructor args, not as one array
  const r1 = {} as unknown as Range;
  const r2 = {} as unknown as Range;
  const h = result!.createHighlight([r1, r2]) as unknown as FakeHighlight;
  assert.ok(h instanceof FakeHighlight, "must be a FakeHighlight instance");
  assert.equal(h.args.length, 2, "must have been called with two args");
  assert.equal(h.args[0], r1);
  assert.equal(h.args[1], r2);
});

// ---------------------------------------------------------------------------
// Criterion: content-script.ts does not contain forbidden strings
// ---------------------------------------------------------------------------
test("content-script.ts does not contain forbidden strings", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/content-script.ts"), "utf-8");
  const forbidden = ["innerHTML", "chrome.storage", "localStorage", "sessionStorage", "indexedDB", "console."];
  for (const word of forbidden) {
    assert.ok(!src.includes(word), `source must not contain '${word}'`);
  }
});
