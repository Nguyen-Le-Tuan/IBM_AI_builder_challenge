import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import { isCheckSelectionMessage } from "../shared/messages.js";
import { textFromRange, MAX_SELECTION_CHARS } from "./selection.js";
import { createCheckButton } from "./check-button.js";
import { initContentScript } from "./content-script.js";

// ── helpers ───────────────────────────────────────────────────────────────────

function makeWindow() {
  const window = new Window();
  const doc = window.document as unknown as Document;
  return { window, doc };
}

/** Build a minimal fake range object. */
function fakeRange(opts: { collapsed?: boolean; text?: string }) {
  return {
    collapsed: opts.collapsed ?? false,
    toString() {
      return opts.text ?? "";
    },
  };
}

/** Build a fake sendMessage that records calls and resolves immediately. */
function makeSendMessage(opts: { throws?: boolean; rejects?: boolean } = {}) {
  const calls: unknown[] = [];
  const fn = (msg: unknown): Promise<unknown> => {
    calls.push(msg);
    if (opts.throws) throw new Error("Extension context invalidated");
    if (opts.rejects) return Promise.reject(new Error("rejected"));
    return Promise.resolve(undefined);
  };
  return { fn, calls };
}

/**
 * Stub doc.getSelection() to return a fake selection with one range.
 * Returns a restore function.
 */
function stubSelection(doc: Document, text: string, collapsed = false) {
  const range = {
    collapsed,
    toString() { return text; },
    cloneRange() {
      return {
        collapsed,
        toString() { return text; },
        getBoundingClientRect() { return { left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 }; },
      };
    },
    getBoundingClientRect() {
      return { left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 };
    },
  };
  const sel = {
    rangeCount: collapsed ? 1 : 1,
    getRangeAt(_i: number) { return range; },
  };
  const orig = doc.getSelection.bind(doc);
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => sel;
  return { restore: () => { (doc as unknown as Record<string, unknown>)["getSelection"] = orig; }, sel, range };
}

function stubEmptySelection(doc: Document) {
  const orig = doc.getSelection.bind(doc);
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 0,
    getRangeAt(_i: number) { throw new Error("no ranges"); },
  });
  return () => { (doc as unknown as Record<string, unknown>)["getSelection"] = orig; };
}

function stubCollapsedSelection(doc: Document) {
  const range = {
    collapsed: true,
    toString() { return ""; },
    cloneRange() { return this; },
    getBoundingClientRect() { return { left: 0, bottom: 0, top: 0, right: 0, width: 0, height: 0 }; },
  };
  const orig = doc.getSelection.bind(doc);
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
  });
  return () => { (doc as unknown as Record<string, unknown>)["getSelection"] = orig; };
}

// ── isCheckSelectionMessage ───────────────────────────────────────────────────

// MOCK: synthetic message payloads used as test fixtures (not real network data)
test("isCheckSelectionMessage: true for valid message with null source_url", () => {
  assert.equal(isCheckSelectionMessage({ type: "CHECK_SELECTION", post_text: "x", source_url: null }), true); // MOCK
});

test("isCheckSelectionMessage: true for valid message with string source_url", () => {
  assert.equal(isCheckSelectionMessage({ type: "CHECK_SELECTION", post_text: "x", source_url: "https://example.com" }), true); // MOCK URL
});

test("isCheckSelectionMessage: false for null", () => {
  assert.equal(isCheckSelectionMessage(null), false);
});

test("isCheckSelectionMessage: false for empty object", () => {
  assert.equal(isCheckSelectionMessage({}), false);
});

test("isCheckSelectionMessage: false for wrong type", () => {
  assert.equal(isCheckSelectionMessage({ type: "OTHER", post_text: "x", source_url: null }), false);
});

test("isCheckSelectionMessage: false for missing post_text", () => {
  assert.equal(isCheckSelectionMessage({ type: "CHECK_SELECTION", source_url: null }), false);
});

// ── textFromRange ─────────────────────────────────────────────────────────────

test("textFromRange: returns null for null", () => {
  assert.equal(textFromRange(null), null);
});

test("textFromRange: returns null for collapsed range", () => {
  assert.equal(textFromRange(fakeRange({ collapsed: true, text: "hello" })), null);
});

test("textFromRange: returns null for whitespace-only text", () => {
  assert.equal(textFromRange(fakeRange({ collapsed: false, text: "   \n\t  " })), null);
});

test("textFromRange: returns null for text longer than MAX_SELECTION_CHARS", () => {
  assert.equal(textFromRange(fakeRange({ collapsed: false, text: "x".repeat(MAX_SELECTION_CHARS + 1) })), null);
});

test("textFromRange: returns text unchanged for valid range", () => {
  const text = "  hello world  ";
  assert.equal(textFromRange(fakeRange({ collapsed: false, text })), text);
});

test("textFromRange: returns text at exactly MAX_SELECTION_CHARS", () => {
  const text = "x".repeat(MAX_SELECTION_CHARS);
  assert.equal(textFromRange(fakeRange({ collapsed: false, text })), text);
});

test("textFromRange: preserves leading and trailing spaces", () => {
  const text = "  leading and trailing  ";
  assert.equal(textFromRange(fakeRange({ collapsed: false, text })), text);
});

// ── createCheckButton ─────────────────────────────────────────────────────────

test("createCheckButton: appends hidden host with data-ieh-check to doc.body", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  assert.ok(doc.body.contains(btn.element), "host is in body");
  assert.ok(btn.element.hasAttribute("data-ieh-check"), "has data-ieh-check");
  assert.ok(btn.element.hasAttribute("hidden"), "starts hidden");
});

test("createCheckButton: shadow root has button with correct text and aria-label", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const shadow = btn.element.shadowRoot!;
  assert.ok(shadow, "has shadow root");
  const button = shadow.querySelector("button");
  assert.ok(button, "shadow has button");
  assert.equal(button!.textContent, "Check");
  assert.equal(button!.getAttribute("aria-label"), "Check this selection against its source");
});

test("createCheckButton: show removes hidden, clears display, sets left and top", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 40, bottom: 100 });
  assert.equal(btn.element.hasAttribute("hidden"), false);
  assert.equal(btn.element.style.display, "");
  assert.equal(btn.element.style.left, "40px");
  assert.equal(btn.element.style.top, "106px");
});

test("createCheckButton: show after hide clears inline display back to empty", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  // First hide to set display:none, then show must clear it
  btn.hide();
  assert.equal(btn.element.style.display, "none", "display is none after hide");
  btn.show({ left: 10, bottom: 50 });
  assert.equal(btn.element.hasAttribute("hidden"), false, "hidden removed after show");
  assert.equal(btn.element.style.display, "", "display cleared after show");
});

test("createCheckButton: hide sets hidden and display none", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 40, bottom: 100 });
  btn.hide();
  assert.ok(btn.element.hasAttribute("hidden"), "has hidden after hide");
  assert.equal(btn.element.style.display, "none");
});

test("createCheckButton: shadow style contains :host([hidden]) with display none !important", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const shadow = btn.element.shadowRoot!;
  const styleEl = shadow.querySelector("style");
  assert.ok(styleEl, "has style element");
  const css = styleEl!.textContent ?? "";
  assert.ok(css.includes(":host([hidden])"), "contains :host([hidden])");
  assert.ok(css.includes("display: none !important"), "contains display: none !important");
});

test("createCheckButton: host has z-index 2147483647", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  assert.equal(btn.element.style.zIndex, "2147483647");
});

test("createCheckButton: shadow style does not contain gradient", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const shadow = btn.element.shadowRoot!;
  const styleEl = shadow.querySelector("style");
  const css = styleEl!.textContent ?? "";
  assert.equal(css.includes("gradient"), false, "no gradient in styles");
});

test("createCheckButton: mousedown on button is cancelable and sets defaultPrevented", () => {
  const { window, doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const shadow = btn.element.shadowRoot!;
  const button = shadow.querySelector("button")!;
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  const ev = new WinMouseEvent("mousedown", { bubbles: true, cancelable: true }) as unknown as MouseEvent;
  button.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true);
});

test("createCheckButton: clicking button calls onCheck exactly once", () => {
  const { window, doc } = makeWindow();
  let count = 0;
  const btn = createCheckButton(doc, () => { count++; });
  const shadow = btn.element.shadowRoot!;
  const button = shadow.querySelector("button")!;
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  const ev = new WinMouseEvent("click", { bubbles: true, cancelable: true }) as unknown as MouseEvent;
  button.dispatchEvent(ev);
  assert.equal(count, 1);
});

// ── initContentScript ─────────────────────────────────────────────────────────

test("initContentScript: mouseup with non-empty selection shows button and sendMessage called with correct payload", async () => {
  const { window, doc } = makeWindow();
  const { fn, calls } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const { restore } = stubSelection(doc, "hello world");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  // Check button should now be shown (not hidden)
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host, "host element in page");
  assert.equal(host.hasAttribute("hidden"), false, "button is shown");

  // Click the button
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  button.dispatchEvent(new (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"]("click", { bubbles: true }) as unknown as MouseEvent);

  // Give microtasks time to settle
  await Promise.resolve();

  assert.equal(calls.length, 1, "sendMessage called once");
  const msg = calls[0] as Record<string, unknown>;
  assert.equal(msg["type"], "CHECK_SELECTION");
  assert.equal(msg["post_text"], "hello world");
  assert.equal(msg["source_url"], null);

  // Button should be hidden after click
  assert.ok(host.hasAttribute("hidden"), "button hidden after check");

  void ctrl;
});

test("initContentScript: keyup with non-empty selection shows button", () => {
  const { window, doc } = makeWindow();
  const { fn } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const { restore } = stubSelection(doc, "keyup text");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("keyup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.equal(host.hasAttribute("hidden"), false, "button shown after keyup");
  void ctrl;
});

test("initContentScript: kept() returns text and cloned range after mouseup", () => {
  const { window, doc } = makeWindow();
  const { fn } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const { restore, sel } = stubSelection(doc, "my text");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const kept = ctrl.kept();
  assert.ok(kept !== null, "kept is not null");
  assert.equal(kept!.text, "my text");
  // range must be a clone, not the selection's range object
  assert.notEqual(kept!.range, sel.getRangeAt(0));
});

test("initContentScript: kept() returns null with no selection", () => {
  const { doc } = makeWindow();
  const { fn } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);
  assert.equal(ctrl.kept(), null);
});

test("initContentScript: mouseup with collapsed selection leaves button hidden, no sendMessage", () => {
  const { window, doc } = makeWindow();
  const { fn, calls } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const restore = stubCollapsedSelection(doc);
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host.hasAttribute("hidden"), "button stays hidden");
  assert.equal(calls.length, 0);
  void ctrl;
});

test("initContentScript: mouseup with empty selection leaves button hidden", () => {
  const { window, doc } = makeWindow();
  const { fn, calls } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const restore = stubEmptySelection(doc);
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host.hasAttribute("hidden"), "button stays hidden");
  assert.equal(calls.length, 0);
  void ctrl;
});

test("initContentScript: selectionchange with collapsed selection hides shown button", () => {
  const { window, doc } = makeWindow();
  const { fn } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  // First show the button
  const { restore } = stubSelection(doc, "visible text");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.equal(host.hasAttribute("hidden"), false, "button shown first");

  // Now simulate selectionchange with collapsed selection
  const restoreCollapsed = stubCollapsedSelection(doc);
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("selectionchange", { bubbles: true }) as unknown as Event);
  restoreCollapsed();

  assert.ok(host.hasAttribute("hidden"), "button hidden after selectionchange");
  void ctrl;
});

test("initContentScript: sendMessage rejection does not cause unhandled rejection", async () => {
  const { window, doc } = makeWindow();
  const { fn } = makeSendMessage({ rejects: true });
  const ctrl = initContentScript(doc, fn);

  const { restore } = stubSelection(doc, "test rejection");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  // Should not throw
  button.dispatchEvent(new (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"]("click", { bubbles: true }) as unknown as MouseEvent);

  // Let promise settle
  await new Promise((r) => setTimeout(r, 10));
  // If we got here without an unhandled rejection, test passes
  assert.ok(true, "no unhandled rejection");
  void ctrl;
});

test("initContentScript: sendMessage synchronous throw does not propagate", () => {
  const { window, doc } = makeWindow();
  const { fn, calls } = makeSendMessage({ throws: true });
  const ctrl = initContentScript(doc, fn);

  const { restore } = stubSelection(doc, "test throw");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;

  // Listen for window errors: Happy DOM routes uncaught listener exceptions through
  // window's error event. Assert none fire when the click is dispatched.
  const windowErrors: ErrorEvent[] = [];
  const WinWindow = window as unknown as EventTarget;
  const errorHandler = (e: Event) => { windowErrors.push(e as ErrorEvent); };
  WinWindow.addEventListener("error", errorHandler);

  button.dispatchEvent(new (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"]("click", { bubbles: true }) as unknown as MouseEvent);

  WinWindow.removeEventListener("error", errorHandler);

  // The throwing fake must have been called (so we know the try/catch wrapped it)
  assert.equal(calls.length, 1, "throwing sendMessage was called");
  // No window errors should have been produced by the listener
  assert.equal(windowErrors.length, 0, "no uncaught errors from listener");
  void ctrl;
});

test("initContentScript: kept() range is not the same object as selection range", () => {
  const { window, doc } = makeWindow();
  const { fn } = makeSendMessage();
  const ctrl = initContentScript(doc, fn);

  const { restore, sel } = stubSelection(doc, "clone test");
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event })["Event"]("mouseup", { bubbles: true }) as unknown as Event);
  restore();

  const kept = ctrl.kept();
  assert.ok(kept !== null);
  // The kept range should be a clone, not the same object reference
  assert.notStrictEqual(kept!.range, sel.getRangeAt(0));
  void ctrl;
});

// ── no forbidden strings in source files ─────────────────────────────────────

const forbiddenStrings = ["chrome.storage", "localStorage", "sessionStorage", "indexedDB"];
const sourceFiles = [
  "src/shared/messages.ts",
  "src/content/selection.ts",
  "src/content/check-button.ts",
  "src/content/content-script.ts",
];

for (const relPath of sourceFiles) {
  for (const forbidden of forbiddenStrings) {
    test(`${relPath} does not contain "${forbidden}"`, () => {
      const fullPath = resolve(process.cwd(), relPath);
      const contents = readFileSync(fullPath, "utf-8");
      assert.equal(
        contents.includes(forbidden),
        false,
        `Found "${forbidden}" in ${relPath}`
      );
    });
  }
}
