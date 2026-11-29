import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { initContentScript } from "./content-script.js";
import type { HighlightDeps, HighlightLike } from "./highlights.js";
import type { Annotation } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json (fictional fixture data)
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const mockAnnotation: Annotation = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// EMPTY: MOCK copy of the example annotation with claims: []
const EMPTY: Annotation = { ...mockAnnotation, claims: [] }; // MOCK

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Creates a fresh happy-dom window/document for each test. */
function makeWindow() {
  const window = new Window({ settings: { disableErrorCapturing: true } });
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

/** Dispatch a mouseup on doc to trigger selection capture. */
function dispatchMouseup(window: Window, doc: Document) {
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);
}

/** Click the Check button inside the shadow root of [data-ieh-check]. */
function clickCheck(window: Window, doc: Document) {
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host !== null, "host element must exist");
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  assert.ok(button !== null, "button must exist in shadow root");
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  button.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent,
  );
}

/** Wait one macrotask. */
function macrotask(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

/**
 * A fake selection object as described in the brief.
 * rangeCount starts at 1, getRangeAt returns r,
 * removeAllRanges() sets rangeCount to 0 and increments `removed`.
 */
function fakeSelection(r: Range) {
  const sel = {
    rangeCount: 1,
    removed: 0,
    getRangeAt(_i: number) { return r; },
    removeAllRanges() {
      this.rangeCount = 0;
      this.removed += 1;
    },
  };
  return sel;
}

/** Install a fake selection on doc.getSelection (returns the given sel object). */
function installSelection(doc: Document, sel: unknown) {
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => sel;
}

// ---------------------------------------------------------------------------
// Criterion: Painted, so the selection is removed
// ---------------------------------------------------------------------------
test("painted, so the selection is removed: sel.removed is 1, rangeCount 0, painted 2, registry has ieh-changed, kept not null", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const sel = fakeSelection(range);

  // Install sel for the whole flow
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  assert.equal(sel.removed, 1, "sel.removed must be 1");
  assert.equal(sel.rangeCount, 0, "sel.rangeCount must be 0");
  assert.equal(ctrl.painted().length, 2, "painted().length must be 2");

  // registry still holds ieh-changed with two ranges
  assert.ok(map.has("ieh-changed"), "registry must have ieh-changed");
  const h = map.get("ieh-changed") as HighlightLike & { ranges?: Range[] };
  const ranges = (h as unknown as { ranges: Range[] }).ranges;
  assert.equal(ranges.length, 2, "ieh-changed must have two ranges");

  // kept is not null, with the right text
  const kept = ctrl.kept();
  assert.ok(kept !== null, "kept() must not be null");
  assert.equal(kept!.text, "Coffee prevents Alzheimer's, a new study shows.", "kept().text must match");
});

// ---------------------------------------------------------------------------
// Criterion: The context-menu path
// ---------------------------------------------------------------------------
test("context-menu path: sel.removed is 1 and painted().length is 2 when using ctrl.check()", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  // Use mouseup to capture the selection, then ctrl.check() instead of button click
  dispatchMouseup(window, doc);
  ctrl.check();

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  assert.equal(sel.removed, 1, "sel.removed must be 1 via context-menu path");
  assert.equal(ctrl.painted().length, 2, "painted().length must be 2 via context-menu path");

  void window;
});

// ---------------------------------------------------------------------------
// Criterion: Nothing painted, so the selection stays
// ---------------------------------------------------------------------------
test("nothing painted, so the selection stays: sel.removed is 0, rangeCount 1, painted().length is 0", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  resolveMsg({ ok: true, annotation: EMPTY }); // MOCK empty
  await macrotask();

  assert.equal(sel.removed, 0, "sel.removed must be 0 when nothing painted");
  assert.equal(sel.rangeCount, 1, "sel.rangeCount must remain 1");
  assert.equal(ctrl.painted().length, 0, "painted().length must be 0");
});

// ---------------------------------------------------------------------------
// Criterion: A failed check keeps the selection
// ---------------------------------------------------------------------------
test("failed check keeps the selection: ok:false, sel.removed is 0", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  resolveMsg({ ok: false, error: "http" });
  await macrotask();

  assert.equal(sel.removed, 0, "sel.removed must be 0 on ok:false");

  void ctrl;
});

test("failed check keeps the selection: rejected promise, sel.removed is 0", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let rejectMsg!: (e: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((_resolve, reject) => { rejectMsg = reject; });

  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  rejectMsg(new Error("network")); // MOCK
  await macrotask();

  assert.equal(sel.removed, 0, "sel.removed must be 0 on rejected promise");

  void ctrl;
});

// ---------------------------------------------------------------------------
// Criterion: A page that changed keeps the selection
// ---------------------------------------------------------------------------
test("page that changed keeps the selection: nothing painted and sel.removed is 0", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const textNode = p.firstChild as Text;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Mutate the text node after click but before answer
  textNode.data = "Coffee prevents Alzheimer's, a new study shows. CHANGED";

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  assert.equal(ctrl.painted().length, 0, "nothing must paint when page changed");
  assert.equal(sel.removed, 0, "sel.removed must be 0 when page changed");
});

// ---------------------------------------------------------------------------
// Criterion: Another selection is not touched
// ---------------------------------------------------------------------------
test("another selection (different paragraph) is not touched: other.removed is 0, still paints", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p><p>MOCK other text.</p>";
  const p = doc.body.querySelector("p")!;
  const p2 = doc.body.querySelectorAll("p")[1]!;
  const range = makeRange(doc, p);
  const r2 = makeRange(doc, p2);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install sel for mouseup/check
  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // After click, replace getSelection with one returning r2 (different paragraph)
  const other = fakeSelection(r2);
  installSelection(doc, other);

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  assert.equal(ctrl.painted().length, 2, "must still paint");
  assert.equal(other.removed, 0, "other.removed must be 0 (different paragraph selection)");
});

test("another selection (same start but collapsed) is not touched: other.removed is 0, still paints", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p><p>MOCK other text.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install sel for mouseup/check
  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // After click, replace with a collapsed range that starts at same position as range
  // (same startContainer, same startOffset, but end is same as start — collapsed)
  const r2 = doc.createRange();
  r2.setStart(range.startContainer, range.startOffset);
  r2.setEnd(range.startContainer, range.startOffset);
  if (!(r2 as unknown as Record<string, unknown>)["getBoundingClientRect"]) {
    (r2 as unknown as Record<string, unknown>)["getBoundingClientRect"] = () =>
      ({ left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 });
  }

  const other = fakeSelection(r2);
  installSelection(doc, other);

  resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
  await macrotask();

  assert.equal(ctrl.painted().length, 2, "must still paint with collapsed r2");
  assert.equal(other.removed, 0, "other.removed must be 0 (collapsed range, different end)");
});

// ---------------------------------------------------------------------------
// Criterion: No selection
// ---------------------------------------------------------------------------
test("no selection: doc.getSelection() returns null, still paints, nothing thrown", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install real selection for mouseup
  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // After click, make getSelection return null
  installSelection(doc, null);

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "must not throw when getSelection returns null");
  assert.equal(ctrl.painted().length, 2, "must still paint when getSelection returns null");
});

test("no selection: getSelection returns object with rangeCount 0 (getRangeAt throws), still paints, nothing thrown", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install real selection for mouseup
  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // After click, make getSelection return an empty selection (rangeCount 0, getRangeAt throws)
  installSelection(doc, {
    rangeCount: 0,
    getRangeAt(_i: number) { throw new Error("no ranges"); },
  });

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "must not throw when rangeCount is 0");
  assert.equal(ctrl.painted().length, 2, "must still paint when rangeCount is 0");
});

// ---------------------------------------------------------------------------
// Criterion: A failure is contained
// ---------------------------------------------------------------------------
test("failure contained: removeAllRanges throws, painted().length is 2, registry has ieh-changed, no exception", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install sel for the whole flow; sel has a removeAllRanges that throws
  const badSel = {
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
    removeAllRanges() { throw new Error("removeAllRanges threw"); },
  };
  installSelection(doc, badSel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "must not throw when removeAllRanges throws");
  assert.equal(ctrl.painted().length, 2, "painted().length must be 2");
  assert.ok(map.has("ieh-changed"), "registry must still have ieh-changed");
});

test("failure contained: selection has no removeAllRanges, painted().length is 2, no exception", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // A selection object that has no removeAllRanges method (like wiring.test.ts stubs)
  const noRemoveSel = {
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
    // no removeAllRanges
  };
  installSelection(doc, noRemoveSel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "must not throw when removeAllRanges is missing");
  assert.equal(ctrl.painted().length, 2, "painted().length must be 2");
  assert.ok(map.has("ieh-changed"), "registry must still have ieh-changed");
});

test("failure contained: doc.getSelection throws after click, painted().length is 2, no exception", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { deps, map } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const sendMessage = (_m: unknown): Promise<unknown> =>
    new Promise((r) => { resolveMsg = r; });

  // Install real selection for mouseup
  const sel = fakeSelection(range);
  installSelection(doc, sel);

  const ctrl = initContentScript(doc, sendMessage as never, deps);

  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // After click, make getSelection throw
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => {
    throw new Error("getSelection threw");
  };

  let threw = false;
  try {
    resolveMsg({ ok: true, annotation: mockAnnotation }); // MOCK
    await macrotask();
  } catch {
    threw = true;
  }

  assert.equal(threw, false, "must not throw when getSelection throws");
  assert.equal(ctrl.painted().length, 2, "painted().length must be 2");
  assert.ok(map.has("ieh-changed"), "registry must still have ieh-changed");
});
