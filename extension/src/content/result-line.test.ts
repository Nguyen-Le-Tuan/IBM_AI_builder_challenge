import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { resultMessage, createResultLine } from "./result-line.js";
import { initContentScript } from "./content-script.js";
import type { HighlightDeps, HighlightLike } from "./highlights.js";
import type { Annotation } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const EX = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// MOCK page fixture
// ---------------------------------------------------------------------------
const PAGE_HTML = `<main><article id="a1"><p>Coffee prevents Alzheimer's, a new study shows.</p><a href="https://news.example/coffee-study">news</a></article></main>`; // MOCK

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/feed.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function makeDeps(doc: Document): { deps: HighlightDeps; map: Map<string, HighlightLike & { ranges?: Range[] }> } {
  const map = new Map<string, HighlightLike & { ranges?: Range[] }>();
  const registry = {
    set(name: string, h: HighlightLike) { map.set(name, h); },
    delete(name: string) { return map.delete(name); },
  };
  const deps: HighlightDeps = {
    doc,
    registry,
    createHighlight(ranges: Range[]) {
      return { priority: 0, ranges } as HighlightLike & { ranges: Range[] };
    },
  };
  return { deps, map };
}

function makeRange(doc: Document, el: Element): Range {
  const range = doc.createRange();
  range.selectNodeContents(el);
  if (!(range as unknown as Record<string, unknown>)["getBoundingClientRect"]) {
    (range as unknown as Record<string, unknown>)["getBoundingClientRect"] = () =>
      ({ left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 });
  }
  return range;
}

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

function dispatchMouseup(window: Window, doc: Document) {
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);
}

// ---------------------------------------------------------------------------
// Helpers for building MOCK annotations
// ---------------------------------------------------------------------------

function makeAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    check_id: "chk_mock",
    status: "complete",
    post: { platform: "mock" },
    sources: [],
    provenance: [],
    claims: [],
    trace: { prompt_version: "0" },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Criterion: The four rules
// ---------------------------------------------------------------------------

test("resultMessage: no sources → 'Source unavailable — not judged'", () => {
  const ann = makeAnnotation({ sources: [] }); // MOCK
  assert.equal(resultMessage(ann), "Source unavailable \u2014 not judged");
});

test("resultMessage: source present, no claims → 'No checkable claim found in the selection'", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [{ doc_id: "d1", url: "https://example.com/article", kind: "news", published_at: "2026-01-01" }],
    claims: [],
  });
  assert.equal(resultMessage(ann), "No checkable claim found in the selection");
});

test("resultMessage: two sources same host, one claim no findings → names both as host/segment", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [
      { doc_id: "d1", url: "https://example.com/article-one", kind: "news", published_at: "2026-01-01" },
      { doc_id: "d2", url: "https://example.com/article-two", kind: "news", published_at: "2026-01-01" },
    ],
    claims: [{
      claim_id: "c1", post_quote: "test", span: { start: 0, end: 4 },
      verdict: "not_established", relative_to: ["d1", "d2"], findings: [],
    }],
  });
  const msg = resultMessage(ann);
  assert.equal(msg, "No differences found against example.com/article-one, example.com/article-two");
});

test("resultMessage: one claim with a finding → null", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [{ doc_id: "d1", url: "https://example.com/article", kind: "news", published_at: "2026-01-01" }],
    claims: [{
      claim_id: "c1", post_quote: "test", span: { start: 0, end: 4 },
      verdict: "contradicted", relative_to: ["d1"],
      findings: [{
        type: "contradiction", color: "red",
        post_span: { start: 0, end: 4 }, source_doc: "d1",
        source_quote: "actually false", source_quote_verified: true,
      }],
    }],
  });
  assert.equal(resultMessage(ann), null);
});

// ---------------------------------------------------------------------------
// Criterion: No source name
// ---------------------------------------------------------------------------

test("resultMessage: source url empty, one claim no findings → 'No differences found against the source'", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [{ doc_id: "d1", url: "", kind: "news", published_at: "2026-01-01" }],
    claims: [{
      claim_id: "c1", post_quote: "test", span: { start: 0, end: 4 },
      verdict: "not_established", relative_to: ["d1"], findings: [],
    }],
  });
  assert.equal(resultMessage(ann), "No differences found against the source");
});

// ---------------------------------------------------------------------------
// Criterion: Lazy
// ---------------------------------------------------------------------------

test("lazy: createResultLine does not add [data-ieh-result] before show", () => {
  const { doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  createResultLine(doc);

  assert.equal(doc.querySelectorAll("[data-ieh-result]").length, 0, "no [data-ieh-result] before first show");
});

// ---------------------------------------------------------------------------
// Criterion: One element, isShown, hide
// ---------------------------------------------------------------------------

test("one element: two shows → exactly one [data-ieh-result], isShown, hide", () => {
  const { doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const rl = createResultLine(doc);

  rl.show({ left: 10, bottom: 20 }, "No checkable claim found in the selection");
  rl.show({ left: 10, bottom: 20 }, "No checkable claim found in the selection");

  assert.equal(doc.querySelectorAll("[data-ieh-result]").length, 1, "exactly one [data-ieh-result]");
  assert.ok(rl.isShown(), "isShown() must be true after show");

  const host = doc.querySelector("[data-ieh-result]") as HTMLElement;
  assert.ok(!host.hasAttribute("hidden"), "host must not have hidden after show");

  const span = host.shadowRoot!.querySelector('[role="status"]')!;
  assert.ok(span !== null, "span with role=status must exist");
  const text = span.textContent ?? "";
  // text = icon + space + message; · is U+00B7
  assert.equal(text, "\u00B7 No checkable claim found in the selection", "span text is exactly icon + space + message");

  rl.hide();
  assert.ok(host.hasAttribute("hidden"), "host has hidden after hide");
  assert.equal(rl.isShown(), false, "isShown() must be false after hide");
});

// ---------------------------------------------------------------------------
// Criterion: Shown after a check (integration)
// ---------------------------------------------------------------------------

test("shown after a check: annotation with no sources → [data-ieh-result] shown, text ends with message", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  const noSourceAnnotation = makeAnnotation({ sources: [] }); // MOCK

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  resolveMsg({ ok: true, annotation: noSourceAnnotation });
  await new Promise((r) => setTimeout(r, 0));

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost !== null, "[data-ieh-result] must exist after answer");
  assert.ok(!resultHost!.hasAttribute("hidden"), "[data-ieh-result] must not be hidden");

  const span = resultHost!.shadowRoot!.querySelector('[role="status"]')!;
  const text = span.textContent ?? "";
  assert.ok(text.endsWith("Source unavailable \u2014 not judged"), "text ends with the message");

  // "Checking…" element must be hidden
  const statusHost = doc.querySelector("[data-ieh-status]") as HTMLElement;
  assert.ok(statusHost.hasAttribute("hidden"), "[data-ieh-status] must be hidden");
});

// ---------------------------------------------------------------------------
// Criterion: Not shown when painted
// ---------------------------------------------------------------------------

test("not shown when painted: example annotation that paints → no [data-ieh-result]", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  resolveMsg({ ok: true, annotation: EX }); // MOCK
  await new Promise((r) => setTimeout(r, 0));

  assert.ok(controller.painted().length > 0, "annotation must have painted at least one finding");

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost === null, "[data-ieh-result] must not exist when annotation paints");
});

// ---------------------------------------------------------------------------
// Criterion (night branch 2026-12-01, written by Claude): a failed check says so.
// Until then the criterion was "not shown on failure": the reader saw "Checking…" go away and nothing else.
// ---------------------------------------------------------------------------

test("failure: ok:false → the line says the check failed", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  resolveMsg({ ok: false, error: "network" }); // MOCK
  await new Promise((r) => setTimeout(r, 0));

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost !== null, "[data-ieh-result] must exist on ok:false");
  assert.equal(resultHost!.hasAttribute("hidden"), false);
  const span = resultHost!.shadowRoot!.querySelector("[role=status]")!;
  assert.equal(span.textContent, "! Check failed \u2014 try again");
  assert.equal(span.className, "failed");
  assert.equal(controller.painted().length, 0);
});

test("failure: rejected promise → the line says the check failed", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  let rejectMsg!: (e: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((_r, rej) => { rejectMsg = rej; });

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  rejectMsg(new Error("MOCK"));
  await new Promise((r) => setTimeout(r, 0));

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost !== null, "[data-ieh-result] must exist on rejection");
  const span = resultHost!.shadowRoot!.querySelector("[role=status]")!;
  assert.equal(span.textContent, "! Check failed \u2014 try again");
});

// ---------------------------------------------------------------------------
// Criterion: Hidden by a new selection
// ---------------------------------------------------------------------------

test("hidden by a new selection: mouseup after shown hides the result line", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  const noSourceAnnotation = makeAnnotation({ sources: [] }); // MOCK

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  resolveMsg({ ok: true, annotation: noSourceAnnotation });
  await new Promise((r) => setTimeout(r, 0));

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost !== null, "[data-ieh-result] must exist before mouseup");
  assert.ok(!resultHost!.hasAttribute("hidden"), "result line shown before mouseup");

  // Fire a new mouseup with the same range stubbed (simulates a new selection)
  const range2 = makeRange(doc, p);
  const { restore: r2 } = stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  r2();

  assert.ok(resultHost!.hasAttribute("hidden"), "result line hidden after mouseup with new selection");
});

// ---------------------------------------------------------------------------
// Criterion: Hidden by the next press
// ---------------------------------------------------------------------------

test("hidden by the next press: controller.check() hides result line before answer arrives", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  const noSourceAnnotation = makeAnnotation({ sources: [] }); // MOCK

  let resolveFirst!: (v: unknown) => void;
  let callCount = 0;
  const send = (_m: unknown): Promise<unknown> => {
    callCount++;
    if (callCount === 1) return new Promise((r) => { resolveFirst = r; });
    return new Promise(() => { /* pending */ });
  };

  const controller = initContentScript(doc, send as never, deps);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  resolveFirst({ ok: true, annotation: noSourceAnnotation });
  await new Promise((r) => setTimeout(r, 0));

  const resultHost = doc.querySelector("[data-ieh-result]") as HTMLElement | null;
  assert.ok(resultHost !== null, "[data-ieh-result] must exist after first answer");
  assert.ok(!resultHost!.hasAttribute("hidden"), "result line shown after first answer");

  // Second press: check again directly (no mouseup before it — criterion says "with no mouseup before it")
  controller.check();

  // Result line must be hidden immediately (before the second answer)
  assert.ok(resultHost!.hasAttribute("hidden"), "result line hidden immediately after second press");

  void window;
});

// ---------------------------------------------------------------------------
// Criterion: Never throws
// ---------------------------------------------------------------------------

test("never throws: doc.body.appendChild throws → no exception, painted is [], status hidden", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps } = makeDeps(doc);

  const noSourceAnnotation = makeAnnotation({ sources: [] }); // MOCK

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never, deps);

  // Replace doc.body.appendChild with a throwing function AFTER initContentScript
  const origAppendChild = doc.body.appendChild.bind(doc.body);
  (doc.body as unknown as Record<string, unknown>)["appendChild"] = () => { throw new Error("MOCK appendChild error"); };

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  let threw = false;
  let unhandled = false;
  const unhandledHandler = () => { unhandled = true; };
  process.on("unhandledRejection", unhandledHandler);

  try {
    resolveMsg({ ok: true, annotation: noSourceAnnotation });
    await new Promise((r) => setTimeout(r, 0));
  } catch {
    threw = true;
  }

  process.off("unhandledRejection", unhandledHandler);

  assert.equal(threw, false, "must not throw");
  assert.equal(unhandled, false, "must not have unhandled rejection");
  assert.deepEqual(controller.painted(), [], "painted() must be []");

  const statusHost = doc.querySelector("[data-ieh-status]") as HTMLElement;
  assert.ok(statusHost.hasAttribute("hidden"), "[data-ieh-status] must be hidden");

  // Restore
  (doc.body as unknown as Record<string, unknown>)["appendChild"] = origAppendChild;

  void window;
});
