import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { initContentScript } from "./content-script.js";
import type { HighlightDeps, HighlightLike, PaintedFinding } from "./highlights.js";
import type { Annotation } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK annotation from contracts/annotation.example.json
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const mockAnnotation: Annotation = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// MOCK page markup (fictional fixture markup, link, article text)
// ---------------------------------------------------------------------------
const MOCK_HTML = `
<main class="feed">
<article class="post" id="a1">
  <p class="post-text">Coffee prevents Alzheimer's, a new study shows.</p>
  <a class="post-link" href="http://127.0.0.1:8200/coffee-news.html">News Example: coffee study</a>
</article>
<article class="post" id="a2">
  <p class="post-text">A post without a link.</p>
</article>
<article class="post" id="a3">
  <p class="post-text">Coffee prevents Alzheimer's, a new study shows.</p>
</article>
</main>
`;

// ---------------------------------------------------------------------------
// Helpers (copied from wiring.test.ts)
// ---------------------------------------------------------------------------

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

/** Get the prompt host element. */
function getPromptHost(doc: Document): HTMLElement {
  return doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
}

/** Get the prompt's shadow root parts. */
function getPromptParts(doc: Document) {
  const host = getPromptHost(doc);
  const shadow = host.shadowRoot!;
  const field = shadow.querySelector('[data-part="input"]') as HTMLInputElement;
  const errorEl = shadow.querySelector('[data-part="error"]') as HTMLElement;
  const submitBtn = shadow.querySelector('[data-part="submit"]') as HTMLButtonElement;
  const cancelBtn = shadow.querySelector('[data-part="cancel"]') as HTMLButtonElement;
  return { host, field, errorEl, submitBtn, cancelBtn };
}

/** Click a button in a Window context. */
function clickButton(window: Window, btn: HTMLButtonElement) {
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  btn.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

// Criterion: Off by default
test("off by default: no source-prompt element, sendMessage gets one message with source_url null", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };

  initContentScript(doc, sendMessage as never);

  // No prompt element
  assert.equal(doc.querySelector("[data-ieh-source-prompt]"), null, "no prompt element when off");

  // Select #a2 (no link) and press Check
  const range = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], null, "source_url is null");
});

// Criterion: On: one prompt, closed
test("on: one prompt element exists and has hidden attribute", () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const sendMessage = (_m: unknown): Promise<unknown> => Promise.resolve(undefined);
  initContentScript(doc, sendMessage as never, null, true);

  const prompts = doc.querySelectorAll("[data-ieh-source-prompt]");
  assert.equal(prompts.length, 1, "exactly one prompt element");
  const host = prompts[0] as HTMLElement;
  assert.ok(host.hasAttribute("hidden"), "prompt has hidden attribute");
});

// Criterion: On, link found
test("on, link found: sendMessage receives one message with source_url, prompt stays hidden", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Select #a1 (has a link)
  const range = makeRange(doc, doc.querySelector("#a1 p")!);
  stubSelection(doc, range);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], "http://127.0.0.1:8200/coffee-news.html", "source_url from link");

  const { host } = getPromptParts(doc);
  assert.ok(host.hasAttribute("hidden"), "prompt stays hidden");
});

// Criterion: On, no link: the prompt opens
test("on, no link: prompt opens, sendMessage receives nothing, check button hidden", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Select #a2 (no link)
  const range = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);
  await macrotask();

  assert.equal(messages.length, 0, "no messages sent");
  const { host } = getPromptParts(doc);
  assert.ok(!host.hasAttribute("hidden"), "prompt is open (no hidden attribute)");

  const checkHost = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(checkHost.hasAttribute("hidden"), "check button is hidden");
});

// Criterion: Submit sends the check
test("submit sends the check with correct message", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Select #a2, press Check (opens prompt)
  const range = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Set field and submit
  const { field, submitBtn, host } = getPromptParts(doc);
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.deepEqual(msg, {
    type: "CHECK_SELECTION",
    post_text: "A post without a link.", // MOCK text
    source_url: "https://news.example/coffee-study", // MOCK URL
  });
  assert.ok(host.hasAttribute("hidden"), "prompt is hidden after submit");
});

// Criterion: A refused value sends nothing
test("refused value: no message sent, prompt stays open with error; valid value sends one message", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  const { field, errorEl, submitBtn, host } = getPromptParts(doc);

  // Set a refused (invalid) value
  field.value = "news.example/coffee-study"; // MOCK - no protocol
  clickButton(window, submitBtn);
  await macrotask();

  assert.equal(messages.length, 0, "no messages on refused value");
  assert.ok(!host.hasAttribute("hidden"), "prompt stays open");
  assert.ok(!errorEl.hasAttribute("hidden"), "error element visible");

  // Now set a valid value and submit
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message after valid submit");
});

// Criterion: Cancel sends nothing
test("cancel sends nothing, then a1 press sends one message", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range2 = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  const { cancelBtn, host } = getPromptParts(doc);
  clickButton(window, cancelBtn);
  await macrotask();

  assert.ok(host.hasAttribute("hidden"), "prompt hidden after cancel");
  assert.equal(messages.length, 0, "no messages sent on cancel");

  // Select #a1 and press Check
  const range1 = makeRange(doc, doc.querySelector("#a1 p")!);
  stubSelection(doc, range1);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message for a1");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], "http://127.0.0.1:8200/coffee-news.html"); // MOCK link from a1
});

// Criterion: The text of the press is sent
test("text of the press is sent: changing selection while prompt is open does not change post_text", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range2 = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Change selection to #a1 (mouseup, no Check)
  const range1 = makeRange(doc, doc.querySelector("#a1 p")!);
  stubSelection(doc, range1);
  dispatchMouseup(window, doc);

  // Prompt still open
  const { host, field, submitBtn } = getPromptParts(doc);
  assert.ok(!host.hasAttribute("hidden"), "prompt still open");

  // Submit
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  assert.equal(messages.length, 1, "one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["post_text"], "A post without a link.", "post_text is from #a2, not #a1"); // MOCK
});

// Criterion: A new press replaces a waiting prompt
test("new press closes prompt and sends message for new press with link", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range2 = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  const { host } = getPromptParts(doc);
  assert.ok(!host.hasAttribute("hidden"), "prompt open for a2");

  // Now select #a1 and press Check (new press, has a link)
  const range1 = makeRange(doc, doc.querySelector("#a1 p")!);
  stubSelection(doc, range1);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);
  await macrotask();

  assert.ok(host.hasAttribute("hidden"), "prompt closed by new press");
  assert.equal(messages.length, 1, "exactly one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], "http://127.0.0.1:8200/coffee-news.html", "message is for a1 with link"); // MOCK
  // No message for a2
  assert.ok(messages.every((m) => (m as Record<string, unknown>)["post_text"] !== "A post without a link."), "no a2 message");
});

// Criterion: A second question starts clean
test("second question starts clean: field is empty, correct text sent", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve(undefined);
  };
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range2 = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Type something in the field
  const { field: field2 } = getPromptParts(doc);
  field2.value = "abc";

  // Now select #a3 and press Check (also no link, opens new prompt)
  const range3 = makeRange(doc, doc.querySelector("#a3 p")!);
  stubSelection(doc, range3);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Prompt is open (a3 has no link either)
  const { host, field, submitBtn } = getPromptParts(doc);
  assert.ok(!host.hasAttribute("hidden"), "prompt open for a3");
  assert.equal(field.value, "", "field is empty for new question");

  // Submit for a3
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  assert.equal(messages.length, 1, "exactly one message");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["post_text"], "Coffee prevents Alzheimer's, a new study shows.", "post_text is from #a3"); // MOCK
});

// Criterion: A prompted check paints
test("prompted check paints: submit resolves annotation, painted() has two entries", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const { deps } = makeDeps(doc);
  const sendMessage = (_m: unknown): Promise<unknown> =>
    Promise.resolve({ ok: true, annotation: mockAnnotation }); // MOCK

  const ctrl = initContentScript(doc, sendMessage as never, deps, true);

  // Select #a3, press Check, submit URL
  const range3 = makeRange(doc, doc.querySelector("#a3 p")!);
  stubSelection(doc, range3);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  const { field, submitBtn } = getPromptParts(doc);
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  const painted: PaintedFinding[] = ctrl.painted();
  assert.equal(painted.length, 2, "painted() has two entries");
});

// Criterion: A cancelled check paints nothing
test("cancelled check paints nothing: cancel, macrotask, painted() empty, no messages", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const { deps } = makeDeps(doc);
  const messages: unknown[] = [];
  const sendMessage = (m: unknown): Promise<unknown> => {
    messages.push(m);
    return Promise.resolve({ ok: true, annotation: mockAnnotation }); // MOCK
  };

  const ctrl = initContentScript(doc, sendMessage as never, deps, true);

  // Select #a3, press Check
  const range3 = makeRange(doc, doc.querySelector("#a3 p")!);
  stubSelection(doc, range3);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Cancel
  const { cancelBtn } = getPromptParts(doc);
  clickButton(window, cancelBtn);
  await macrotask();

  assert.equal(ctrl.painted().length, 0, "painted() is empty after cancel");
  assert.equal(messages.length, 0, "sendMessage not called after cancel");
});

// Criterion: The range of the press is painted
test("range of the press is painted: selecting a1 after check on a3 still paints a3's range", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const { deps } = makeDeps(doc);
  const sendMessage = (_m: unknown): Promise<unknown> =>
    Promise.resolve({ ok: true, annotation: mockAnnotation }); // MOCK

  const ctrl = initContentScript(doc, sendMessage as never, deps, true);

  // Select #a3, press Check
  const range3 = makeRange(doc, doc.querySelector("#a3 p")!);
  stubSelection(doc, range3);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  // Now change selection to #a1 without pressing Check
  const range1 = makeRange(doc, doc.querySelector("#a1 p")!);
  stubSelection(doc, range1);
  dispatchMouseup(window, doc);

  // Submit URL for the original #a3 press
  const { field, submitBtn } = getPromptParts(doc);
  field.value = "https://news.example/coffee-study"; // MOCK URL
  clickButton(window, submitBtn);
  await macrotask();

  const painted: PaintedFinding[] = ctrl.painted();
  assert.equal(painted.length, 2, "painted() has two entries");

  const a3 = doc.querySelector("#a3")!;
  for (const pf of painted) {
    assert.ok(
      a3.contains(pf.range.startContainer),
      "startContainer must be inside #a3, not #a1",
    );
  }
});

// Criterion: Page events do not close the prompt
test("page events do not close the prompt", async () => {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const sendMessage = (_m: unknown): Promise<unknown> => Promise.resolve(undefined);
  initContentScript(doc, sendMessage as never, null, true);

  // Open prompt for #a2
  const range2 = makeRange(doc, doc.querySelector("#a2 p")!);
  stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  clickCheck(window, doc);

  const { host } = getPromptParts(doc);
  assert.ok(!host.hasAttribute("hidden"), "prompt open");

  // Dispatch keyup and selectionchange
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("keyup", { bubbles: true }) as unknown as Event);
  doc.dispatchEvent(new WinEvent("selectionchange", { bubbles: true }) as unknown as Event);

  assert.ok(!host.hasAttribute("hidden"), "prompt still open after page events");
});

// Criterion: The real start-up asks for the link
test("the real start-up: initContentScript call at the bottom passes true", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/content/content-script.ts"),
    "utf-8",
  );
  const lastIdx = src.lastIndexOf("initContentScript(");
  assert.ok(lastIdx >= 0, "initContentScript call not found");
  const afterCall = src.slice(lastIdx);
  assert.ok(afterCall.includes("true"), "last initContentScript call must include true");
});
