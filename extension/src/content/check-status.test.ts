import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { createCheckStatus } from "./check-status.js";
import { initContentScript } from "./content-script.js";
import type { HighlightDeps, HighlightLike } from "./highlights.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts/annotation.example.json
// ---------------------------------------------------------------------------
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const EX = JSON.parse(readFileSync(examplePath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// MOCK page fixture (fictional post texts, link, article IDs)
// ---------------------------------------------------------------------------
const PAGE_HTML = `<main class="feed"><article id="a1"><p>Coffee prevents Alzheimer's, a new study shows.</p><a href="https://news.example/coffee-study">news</a></article><article id="a2"><p>A post without a link.</p></article></main>`; // MOCK

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/feed.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { window, doc };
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

function clickButton(window: Window, btn: HTMLButtonElement) {
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  btn.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent,
  );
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

function getStatusHost(doc: Document): HTMLElement {
  return doc.querySelector("[data-ieh-status]") as HTMLElement;
}

function getStatusText(doc: Document): string {
  const host = getStatusHost(doc);
  const span = host.shadowRoot!.querySelector('[role="status"]')!;
  return span.textContent ?? "";
}

function getPromptParts(doc: Document) {
  const host = doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  const shadow = host.shadowRoot!;
  const field = shadow.querySelector('[data-part="input"]') as HTMLInputElement;
  const submitBtn = shadow.querySelector('[data-part="submit"]') as HTMLButtonElement;
  const cancelBtn = shadow.querySelector('[data-part="cancel"]') as HTMLButtonElement;
  return { host, field, submitBtn, cancelBtn };
}

// ---------------------------------------------------------------------------
// Criterion: The element
// ---------------------------------------------------------------------------
test("the element: createCheckStatus adds exactly one [data-ieh-status] with correct structure", () => {
  const { doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const cs = createCheckStatus(doc);

  // Exactly one [data-ieh-status] in the document
  assert.equal(doc.querySelectorAll("[data-ieh-status]").length, 1, "exactly one [data-ieh-status]");

  // Has hidden attribute
  assert.ok(cs.element.hasAttribute("hidden"), "must have hidden attribute initially");

  // Open shadow root
  assert.ok(cs.element.shadowRoot !== null, "shadow root must exist");
  assert.equal(cs.element.shadowRoot!.mode, "open", "shadow root must be open");

  // Shadow root has exactly 2 elements
  assert.equal(cs.element.shadowRoot!.querySelectorAll("*").length, 2, "shadow root must have 2 elements");

  // Shadow root has exactly 1 role=status element
  assert.equal(cs.element.shadowRoot!.querySelectorAll('[role="status"]').length, 1, "must have 1 role=status element");

  // Its text is exactly "Checking…" (length 9)
  const statusEl = cs.element.shadowRoot!.querySelector('[role="status"]')!;
  assert.equal(statusEl.textContent, "Checking\u2026", "text must be Checking…");
  assert.equal((statusEl.textContent ?? "").length, 9, "text length must be 9");

  // show({ left: 40, bottom: 100 }) removes hidden
  cs.show({ left: 40, bottom: 100 });
  assert.ok(!cs.element.hasAttribute("hidden"), "must not have hidden after show");
  assert.equal(cs.element.style.left, "40px", "style.left must be 40px");
  assert.equal(cs.element.style.top, "106px", "style.top must be 106px (100 + BUTTON_GAP 6)");

  // hide() adds hidden again
  cs.hide();
  assert.ok(cs.element.hasAttribute("hidden"), "must have hidden after hide");

  // A second show and hide do not throw, and document still holds exactly one [data-ieh-status]
  let threw = false;
  try {
    cs.show({ left: 40, bottom: 100 });
    cs.hide();
  } catch {
    threw = true;
  }
  assert.equal(threw, false, "second show/hide must not throw");
  assert.equal(doc.querySelectorAll("[data-ieh-status]").length, 1, "still exactly one [data-ieh-status]");
});

// ---------------------------------------------------------------------------
// Criterion: Shown from the press
// ---------------------------------------------------------------------------
test("shown from the press: status shown after clicking Check button", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  initContentScript(doc, send as never);

  // Document holds exactly one status and it is hidden
  assert.equal(doc.querySelectorAll("[data-ieh-status]").length, 1, "exactly one status");
  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status must be hidden initially");

  // Keep post 1 and click Check button
  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  clickCheck(window, doc);

  // send got exactly one message
  assert.equal(messages.length, 1, "send got exactly one message");

  // Status is shown immediately after click
  assert.ok(!statusHost.hasAttribute("hidden"), "status must be shown after Check click");

  // Its text is "Checking…"
  assert.equal(getStatusText(doc), "Checking\u2026", "status text must be Checking…");

  // One wait, promise still pending: status must still be shown and text unchanged
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(!statusHost.hasAttribute("hidden"), "status still shown after one wait with pending promise");
  assert.equal(getStatusText(doc), "Checking\u2026", "status text unchanged after one wait");

  void resolveMsg;
});

test("shown from the press: status shown after controller.check()", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const statusHost = getStatusHost(doc);
  assert.equal(messages.length, 1, "send got exactly one message");
  assert.ok(!statusHost.hasAttribute("hidden"), "status must be shown after controller.check()");
  assert.equal(getStatusText(doc), "Checking\u2026", "status text must be Checking…");

  void resolveMsg;
});

test("shown from the press: status still shown while promise pending after one wait", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  // One wait, promise still pending
  await new Promise((resolve) => setTimeout(resolve, 0));

  const statusHost = getStatusHost(doc);
  assert.ok(!statusHost.hasAttribute("hidden"), "status still shown after one wait with pending promise");
  assert.equal(getStatusText(doc), "Checking\u2026", "status text still Checking…");

  void resolveMsg;
});

test("shown from the press: status shows at the correct position from range.getBoundingClientRect", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();

  // Give the kept range a custom getBoundingClientRect (by plain assignment, no "if missing" check)
  const keptRange = controller.kept()!.range;
  (keptRange as unknown as Record<string, unknown>)["getBoundingClientRect"] = () =>
    ({ left: 40, bottom: 100, top: 90, right: 80, width: 40, height: 10 });

  controller.check();

  const statusHost = getStatusHost(doc);
  assert.equal(statusHost.style.left, "40px", "style.left must be 40px");
  assert.equal(statusHost.style.top, "106px", "style.top must be 106px");

  void window;
  void resolveMsg;
});

// ---------------------------------------------------------------------------
// Criterion: Hidden when the answer arrives
// ---------------------------------------------------------------------------
test("hidden when the answer arrives: status hidden after resolve with ok:true annotation", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const { deps, map } = makeDeps(doc);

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
  await new Promise((resolve) => setTimeout(resolve, 0));

  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status must be hidden after answer arrives");
  assert.equal(map.size, 1, "registry holds exactly one name");
  assert.ok(map.has("ieh-changed"), "registry has ieh-changed");
  assert.equal(controller.painted().length, 2, "painted() length is 2");
});

// ---------------------------------------------------------------------------
// Criterion: Hidden when the check fails
// ---------------------------------------------------------------------------
test("hidden when check fails: (1) resolve with ok:false", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const statusHost = getStatusHost(doc);
  // Shown before the promise settles
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown before promise settles");

  resolveMsg({ ok: false, error: "network" }); // MOCK
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after resolve with ok:false");
});

test("hidden when check fails: (2) resolve with undefined", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((r) => { resolveMsg = r; });

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const statusHost = getStatusHost(doc);
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown before promise settles");

  resolveMsg(undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after resolve with undefined");
});

test("hidden when check fails: (3) reject with Error", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  let rejectMsg!: (e: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => new Promise((_r, rej) => { rejectMsg = rej; });

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const statusHost = getStatusHost(doc);
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown before promise settles");

  rejectMsg(new Error("MOCK"));
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after promise rejection");
});

test("hidden when check fails: (4) send that throws", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const send = (_m: unknown): Promise<unknown> => { throw new Error("MOCK"); };

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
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
  assert.equal(threw, false, "controller.check() must not throw when send throws");

  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status hidden when send throws");
});

test("hidden when check fails: (5) send that returns undefined", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const send = (_m: unknown): Promise<unknown> => undefined as unknown as Promise<unknown>;

  const controller = initContentScript(doc, send as never);

  const p = doc.querySelector("#a1 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status hidden when send returns undefined");
});

// ---------------------------------------------------------------------------
// Criterion: Only the latest check
// ---------------------------------------------------------------------------
test("only the latest check: first resolve does not hide status, second does", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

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

  // Keep post 1 and check() twice
  const p = doc.querySelector("#a1 p")!;

  const range1 = makeRange(doc, p);
  const { restore: r1 } = stubSelection(doc, range1);
  dispatchMouseup(window, doc);
  r1();
  controller.check();

  const range2 = makeRange(doc, p);
  const { restore: r2 } = stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  r2();
  controller.check();

  const statusHost = getStatusHost(doc);
  // Status is shown (second check called show)
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown after two checks");

  // Resolve the first promise - status must still be shown, registry must be empty
  resolveFirst({ ok: true, annotation: EX }); // MOCK
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(!statusHost.hasAttribute("hidden"), "status still shown after first resolve");
  assert.equal(map.size, 0, "registry empty after first resolve (outdated press)");

  // Resolve the second promise - status must now be hidden
  resolveSecond({ ok: true, annotation: EX }); // MOCK
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after second resolve");
  assert.equal(map.size, 1, "registry holds exactly one name after second resolve");
});

// ---------------------------------------------------------------------------
// Criterion: The prompt
// ---------------------------------------------------------------------------
test("the prompt: no link found, prompt opens, status is hidden", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  const controller = initContentScript(doc, send as never, null, true);

  // Keep post 2 (no link) and check()
  const p = doc.querySelector("#a2 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  // No message sent
  assert.equal(messages.length, 0, "no message sent when prompt opens");

  // Prompt is open
  const { host: promptHost } = getPromptParts(doc);
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt must not be hidden");

  // Status is hidden (not shown while waiting for prompt)
  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status must be hidden while prompt is waiting");

  void resolveMsg;
});

test("the prompt: submit sends message, status shown then hidden after resolve", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveMsg!: (v: unknown) => void;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise((r) => { resolveMsg = r; });
  };

  const controller = initContentScript(doc, send as never, null, true);

  const p = doc.querySelector("#a2 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const { field, submitBtn } = getPromptParts(doc);
  field.value = "https://news.example/coffee-study"; // MOCK
  clickButton(window, submitBtn);

  // After submit, status is shown
  assert.equal(messages.length, 1, "exactly one message after submit");
  const msg = messages[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], "https://news.example/coffee-study", "source_url correct"); // MOCK

  const statusHost = getStatusHost(doc);
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown after submit");

  // Resolve with ok:false to trigger end
  resolveMsg({ ok: false, error: "network" }); // MOCK
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after resolve");
});

test("the prompt: cancel sends nothing, status stays hidden", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    return new Promise(() => { /* pending */ });
  };

  const controller = initContentScript(doc, send as never, null, true);

  const p = doc.querySelector("#a2 p")!;
  const range = makeRange(doc, p);
  const { restore } = stubSelection(doc, range);
  dispatchMouseup(window, doc);
  restore();
  controller.check();

  const { cancelBtn } = getPromptParts(doc);
  clickButton(window, cancelBtn);

  assert.equal(messages.length, 0, "no message sent after cancel");
  const statusHost = getStatusHost(doc);
  assert.ok(statusHost.hasAttribute("hidden"), "status still hidden after cancel");
});

// ---------------------------------------------------------------------------
// Criterion: A new press ends an earlier state
// ---------------------------------------------------------------------------
test("a new press ends an earlier state", async () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = PAGE_HTML;

  const messages: unknown[] = [];
  let resolveFirst!: (v: unknown) => void;
  let callCount = 0;
  const send = (_m: unknown): Promise<unknown> => {
    messages.push(_m);
    callCount++;
    if (callCount === 1) return new Promise((r) => { resolveFirst = r; });
    return new Promise(() => { /* pending */ });
  };

  const controller = initContentScript(doc, send as never, null, true);

  // Keep post 1 and check() - sends one message, shows status
  const p1 = doc.querySelector("#a1 p")!;
  const range1 = makeRange(doc, p1);
  const { restore: r1 } = stubSelection(doc, range1);
  dispatchMouseup(window, doc);
  r1();
  controller.check();

  assert.equal(messages.length, 1, "send got one message after first check");
  const statusHost = getStatusHost(doc);
  assert.ok(!statusHost.hasAttribute("hidden"), "status shown after first check");

  // Keep post 2 (no link) and check() - opens prompt, hides status
  const p2 = doc.querySelector("#a2 p")!;
  const range2 = makeRange(doc, p2);
  const { restore: r2 } = stubSelection(doc, range2);
  dispatchMouseup(window, doc);
  r2();
  controller.check();

  assert.equal(messages.length, 1, "no new message after second check (prompt opened)");
  const { host: promptHost, cancelBtn } = getPromptParts(doc);
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt open after second check");
  assert.ok(statusHost.hasAttribute("hidden"), "status hidden after second check");

  // Click cancel
  clickButton(window, cancelBtn);

  // Resolve the first promise - status must still be hidden (press 1 is outdated)
  resolveFirst({ ok: true, annotation: EX }); // MOCK
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.ok(statusHost.hasAttribute("hidden"), "status still hidden after first promise resolves");
});

// ---------------------------------------------------------------------------
// Criterion: Plain, with no timing
// ---------------------------------------------------------------------------
test("plain with no timing: check-status.ts contains no forbidden strings", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/check-status.ts"), "utf-8");

  // D-043 (U2, Ink & Marker): the status is the toolbar's pill (with its shadow) and has a spinner, so
  // "animation" and "box-shadow" are no longer forbidden. It still has no timer and no fake progress,
  // and the spinner stops under prefers-reduced-motion (next test).
  const forbidden = [
    "setTimeout", "setInterval", "requestAnimationFrame",
    "@keyframes", "transition",
    "gradient",
    "innerHTML", "console.", "localStorage", "sessionStorage", "indexedDB", "chrome.storage",
  ];

  for (const word of forbidden) {
    assert.ok(!src.includes(word), `check-status.ts must not contain "${word}"`);
  }
});

test("Ink & Marker: the status spinner stops under prefers-reduced-motion", () => {
  const window = new Window({ url: "http://127.0.0.1:8100/feed.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  const cs = createCheckStatus(doc);
  const css = cs.element.shadowRoot!.querySelector("style")!.textContent ?? "";
  assert.ok(css.includes("span::before"), "spinner is the span's ::before");
  assert.ok(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*:host, \*, \*::before, \*::after \{ animation: none !important;/.test(css));
});

test("plain with no timing: content-script.ts contains no timer strings", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/content-script.ts"), "utf-8");

  const forbidden = ["setTimeout", "setInterval", "requestAnimationFrame"];

  for (const word of forbidden) {
    assert.ok(!src.includes(word), `content-script.ts must not contain "${word}"`);
  }
});
