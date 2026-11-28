import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { initContentScript, handleMenuMessage } from "./content-script.js";
import type { HighlightDeps, HighlightLike } from "./highlights.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json (fictional fixture data)
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const EX = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// Helpers (copied from wiring.test.ts)
// ---------------------------------------------------------------------------

/** Creates a fresh happy-dom window/document for each test. */
function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/feed.html", settings: { disableErrorCapturing: true } });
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

/** Stub doc.getSelection() to return a fake selection with one real range. */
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

/**
 * Build a test post body HTML:
 * - withLink=false: article with just a <p>
 * - withLink=true: article with <p> and <a href="https://news.example/coffee-study">news</a>
 */
function makePostHTML(withLink: boolean): string {
  if (withLink) {
    return `<article><p>Coffee prevents Alzheimer's, a new study shows.</p><a href="https://news.example/coffee-study">news</a></article>`;
  }
  return `<article><p>Coffee prevents Alzheimer's, a new study shows.</p></article>`;
}

// ---------------------------------------------------------------------------
// Criterion: The menu checks the kept selection.
// ---------------------------------------------------------------------------
test("menu checks the kept selection: controller.check() sends one CHECK_SELECTION message and hides the button", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);
  const p = doc.body.querySelector("p")!;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  const controller = initContentScript(doc, send as never);

  // Keep the selection via mouseup
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  // Check button's host should not have hidden attribute after keeping selection
  const checkHost = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(!checkHost.hasAttribute("hidden"), "check button host must not be hidden before check()");

  // Call controller.check()
  controller.check();

  assert.equal(messages.length, 1, "must send exactly one message");
  assert.deepEqual(messages[0], {
    type: "CHECK_SELECTION",
    post_text: "Coffee prevents Alzheimer's, a new study shows.",
    source_url: "https://news.example/coffee-study",
  });
  assert.ok(checkHost.hasAttribute("hidden"), "check button host must be hidden after check()");

  void resolveMsg;
});

// ---------------------------------------------------------------------------
// Criterion: The same as the button.
// ---------------------------------------------------------------------------
test("same as the button: clicking the Check button sends the same message as controller.check()", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);
  const p = doc.body.querySelector("p")!;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  initContentScript(doc, send as never);

  // Keep the selection via mouseup
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  // Click the Check button
  clickCheck(window, doc);

  assert.equal(messages.length, 1, "must send exactly one message");
  assert.deepEqual(messages[0], {
    type: "CHECK_SELECTION",
    post_text: "Coffee prevents Alzheimer's, a new study shows.",
    source_url: "https://news.example/coffee-study",
  });

  void resolveMsg;
});

// ---------------------------------------------------------------------------
// Criterion: Then it paints.
// ---------------------------------------------------------------------------
test("then it paints: check() paints the annotation, then second check() while pending clears", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);
  const p = doc.body.querySelector("p")!;

  const { deps, map } = makeDeps(doc);

  let resolveFirst!: (v: unknown) => void;
  let resolveSecond!: (v: unknown) => void;
  let callCount = 0;
  const send = (_m: unknown): Promise<unknown> => {
    callCount++;
    if (callCount === 1) return new Promise((r) => { resolveFirst = r; });
    return new Promise((r) => { resolveSecond = r; });
  };

  const controller = initContentScript(doc, send as never, deps);

  // Keep the selection and call check()
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  controller.check();

  // Resolve first send with the contract example
  resolveFirst({ ok: true, annotation: EX }); // MOCK
  await macrotask();

  // Registry holds exactly one name: ieh-changed
  assert.equal(map.size, 1, "registry must hold exactly one name after first check");
  assert.ok(map.has("ieh-changed"), "registry must have ieh-changed");
  assert.equal(controller.painted().length, 2, "painted() must have 2 entries");

  // Keep the selection again and call check() a second time while second send is still pending
  const range2 = makeRange(doc, p);
  const { restore: restore2 } = stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  restore2();

  controller.check();

  // While second send is pending: registry cleared, painted() empty
  assert.equal(map.size, 0, "registry must be empty after second check while pending");
  assert.equal(controller.painted().length, 0, "painted() must be 0 after second check while pending");

  void resolveSecond;
});

// ---------------------------------------------------------------------------
// Criterion: Nothing kept, nothing sent.
// ---------------------------------------------------------------------------
test("nothing kept, nothing sent: check() before selection sends nothing, and after empty selection sends nothing", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);

  const messages: unknown[] = [];
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return Promise.resolve(undefined);
  };

  const controller = initContentScript(doc, send as never);

  // No selection kept yet - check() must not throw and not send
  let threw = false;
  try {
    controller.check();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "check() must not throw when nothing is kept");
  assert.equal(messages.length, 0, "no messages when nothing is kept");

  // Keep the selection, then mouseup with empty selection, then check() sends nothing
  const p = doc.body.querySelector("p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  // Now mouseup with empty selection
  const restoreEmpty = stubEmptySelection(doc);
  dispatchMouseup(window, doc);
  restoreEmpty();

  controller.check();
  assert.equal(messages.length, 0, "no messages when selection is empty after empty mouseup");
});

// ---------------------------------------------------------------------------
// Criterion: The prompt.
// ---------------------------------------------------------------------------
test("the prompt: check() with no link opens prompt and sends nothing", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(false); // no link
  const p = doc.body.querySelector("p")!;

  const messages: unknown[] = [];
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return Promise.resolve(undefined);
  };

  const controller = initContentScript(doc, send as never, null, true);

  // Keep the selection
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  // Call check()
  controller.check();

  assert.equal(messages.length, 0, "no messages sent when prompt opens");

  // Prompt host must exist and not be hidden
  const promptHost = doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(promptHost !== null, "prompt host must exist");
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt host must not be hidden");
});

// ---------------------------------------------------------------------------
// Criterion: It never throws.
// ---------------------------------------------------------------------------
test("it never throws: check() does not throw when send throws", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);
  const p = doc.body.querySelector("p")!;

  const send = (_m: unknown): Promise<unknown> => {
    throw new Error("send exploded"); // MOCK
  };

  const controller = initContentScript(doc, send as never);

  // Keep the selection
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  let threw = false;
  try {
    controller.check();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "check() must not throw when send throws");
});

test("it never throws: check() does not throw when registry.delete throws", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = makePostHTML(true);
  const p = doc.body.querySelector("p")!;

  const { map } = makeRegistry();
  // Build deps with a registry whose delete throws
  const throwingRegistry = {
    set(name: string, h: HighlightLike) { map.set(name, h); },
    delete(_name: string): boolean { throw new Error("delete exploded"); }, // MOCK
  };
  const deps: HighlightDeps = {
    doc,
    registry: throwingRegistry,
    createHighlight(ranges: Range[]) {
      return { priority: 0, ranges } as HighlightLike & { ranges: Range[] };
    },
  };

  const messages: unknown[] = [];
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return Promise.resolve(undefined);
  };

  const controller = initContentScript(doc, send as never, deps);

  // Keep the selection
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  let threw = false;
  try {
    controller.check();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "check() must not throw when registry.delete throws");
});

// ---------------------------------------------------------------------------
// Criterion: handleMenuMessage
// ---------------------------------------------------------------------------
test("handleMenuMessage: CHECK_FROM_MENU returns true and calls check() once", () => {
  let callCount = 0;
  const controller = { check() { callCount++; } };

  const result = handleMenuMessage({ type: "CHECK_FROM_MENU" }, controller); // MOCK
  assert.equal(result, true, "must return true for CHECK_FROM_MENU");
  assert.equal(callCount, 1, "check() must be called exactly once");
});

test("handleMenuMessage: non-matching messages return false and check() is never called", () => {
  let callCount = 0;
  const controller = { check() { callCount++; } };

  const cases: unknown[] = [
    null,
    undefined,
    "CHECK_FROM_MENU",
    1,
    {},
    { type: "check_from_menu" },
    { type: "CHECK_SELECTION", post_text: "MOCK", source_url: null }, // MOCK
  ];

  for (const msg of cases) {
    const result = handleMenuMessage(msg, controller);
    assert.equal(result, false, `must return false for ${JSON.stringify(msg)}`);
  }
  assert.equal(callCount, 0, "check() must never be called for non-matching messages");
});

test("handleMenuMessage: does not throw and returns true when check() throws", () => {
  const controller = {
    check() { throw new Error("check exploded"); }, // MOCK
  };

  let threw = false;
  let result: boolean | undefined;
  try {
    result = handleMenuMessage({ type: "CHECK_FROM_MENU" }, controller); // MOCK
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "handleMenuMessage must not throw when check() throws");
  assert.equal(result, true, "must return true even when check() throws");
});

// ---------------------------------------------------------------------------
// Criterion: The browser block.
// ---------------------------------------------------------------------------
test("the browser block: content-script.ts contains required strings and none of the forbidden strings", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/content-script.ts"), "utf-8");

  // Required strings
  assert.ok(
    src.includes("chrome.runtime.onMessage.addListener("),
    "must contain chrome.runtime.onMessage.addListener(",
  );
  assert.ok(
    src.includes("handleMenuMessage(message, controller)"),
    "must contain handleMenuMessage(message, controller)",
  );
  assert.ok(
    src.includes("initHover(document, () => controller.painted(), createCardController(document))"),
    "must contain initHover(document, () => controller.painted(), createCardController(document))",
  );

  // Forbidden strings
  assert.ok(!src.includes("sendResponse"), "must not contain sendResponse");
  assert.ok(!src.includes("selectionText"), "must not contain selectionText");
  assert.ok(!src.includes("=> handleMenuMessage("), "must not contain => handleMenuMessage(");
  assert.ok(!src.includes("return handleMenuMessage("), "must not contain return handleMenuMessage(");
});
