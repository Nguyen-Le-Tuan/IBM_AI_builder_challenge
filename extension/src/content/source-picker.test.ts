import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  createSourcePicker,
  SEARCHING_TEXT,
  PICK_LEGEND,
  PICK_HINT,
  SEARCHED_FOR_PREFIX,
  PICK_ERROR_TEXT,
  NO_SOURCES_TEXT,
  SEARCH_UNAVAILABLE_TEXT,
  MAX_CANDIDATES,
  type PickerCandidate,
  type SourcePickerHandlers,
} from "./source-picker.js";

// ── MOCK data ─────────────────────────────────────────────────────────────────
// MOCK
const mockResponse = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/source_search_response.example.json"), "utf-8")
);
// MOCK
const mockCandidates: PickerCandidate[] = mockResponse.candidates.map((c: {
  title: string;
  venue: string | null;
  year: number | null;
  type: string;
  source_url: string;
  text: string;
}) => ({
  title: c.title,
  venue: c.venue,
  year: c.year,
  type: c.type,
  source_url: c.source_url,
  text: c.text,
}));

// ── helpers ───────────────────────────────────────────────────────────────────

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function makeHandlers() {
  const picked: PickerCandidate[] = [];
  let noneCount = 0;
  let pasteCount = 0;
  let cancelCount = 0;
  const handlers: SourcePickerHandlers = {
    onPick: (c) => { picked.push(c); },
    onNone: () => { noneCount += 1; },
    onPasteInstead: () => { pasteCount += 1; },
    onCancel: () => { cancelCount += 1; },
  };
  return { handlers, picked, get noneCount() { return noneCount; }, get pasteCount() { return pasteCount; }, get cancelCount() { return cancelCount; } };
}

function getPasteBtn(picker: ReturnType<typeof createSourcePicker>) {
  return picker.element.shadowRoot!.querySelector('[data-part="paste"]') as HTMLButtonElement;
}

function getCancelBtn(picker: ReturnType<typeof createSourcePicker>) {
  return picker.element.shadowRoot!.querySelector('[data-part="cancel"]') as HTMLButtonElement;
}

function getStatus(picker: ReturnType<typeof createSourcePicker>) {
  return picker.element.shadowRoot!.querySelector('[data-part="status"]') as HTMLElement;
}

// ── Built closed ──────────────────────────────────────────────────────────────

test("createSourcePicker: built closed - exactly one host, has hidden, isOpen false", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);

  const all = doc.body.querySelectorAll("[data-ieh-source-picker]");
  assert.equal(all.length, 1);

  assert.ok(picker.element.hasAttribute("hidden"), "host should have hidden attribute");
  assert.equal(picker.element.style.display, "none", "host should have style.display = none when closed");
  assert.equal(picker.isOpen(), false);
});

test("createSourcePicker: built closed - style properties", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);

  assert.equal(picker.element.style.position, "fixed");
  assert.equal(picker.element.style.right, "16px");
  assert.equal(picker.element.style.bottom, "16px");
  assert.equal(picker.element.style.zIndex, "2147483647");
});

test("createSourcePicker: built closed - shadow root has panel with role dialog and correct aria-label", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);

  const panels = picker.element.shadowRoot!.querySelectorAll('[data-part="panel"]');
  assert.equal(panels.length, 1);

  const panel = panels[0];
  assert.equal(panel.getAttribute("role"), "dialog");
  assert.equal(panel.getAttribute("aria-label"), "Possible sources");
});

// ── Searching state ───────────────────────────────────────────────────────────

test("createSourcePicker: openSearching - host has no hidden, isOpen true", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const { handlers } = makeHandlers();

  picker.openSearching(handlers);

  assert.ok(!picker.element.hasAttribute("hidden"), "host should not have hidden attribute");
  assert.equal(picker.isOpen(), true);
});

test("createSourcePicker: openSearching - panel children in order: status, paste, cancel", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const { handlers } = makeHandlers();

  picker.openSearching(handlers);

  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  const children = panel.children;
  assert.equal(children.length, 3);

  const status = children[0] as HTMLElement;
  assert.equal(status.getAttribute("data-part"), "status");
  assert.equal(status.getAttribute("role"), "status");
  assert.equal(status.textContent, SEARCHING_TEXT);

  const paste = children[1] as HTMLElement;
  assert.equal(paste.getAttribute("data-part"), "paste");
  assert.equal(paste.textContent, "Paste a link instead");

  const cancel = children[2] as HTMLElement;
  assert.equal(cancel.getAttribute("data-part"), "cancel");
  assert.equal(cancel.textContent, "Cancel");
});

test("createSourcePicker: openSearching - activeElement is paste button", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const { handlers } = makeHandlers();

  picker.openSearching(handlers);

  const pasteBtn = getPasteBtn(picker);
  assert.equal(picker.element.shadowRoot!.activeElement, pasteBtn);
});

// ── Paste instead and Cancel ──────────────────────────────────────────────────

test("createSourcePicker: paste button calls onPasteInstead once and closes", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  getPasteBtn(picker).click();

  assert.equal(h.pasteCount, 1, "onPasteInstead must be called once");
  assert.equal(h.cancelCount, 0, "onCancel must not be called");
  assert.equal(h.noneCount, 0, "onNone must not be called");
  assert.equal(h.picked.length, 0, "onPick must not be called");
  assert.equal(picker.isOpen(), false);
  assert.ok(picker.element.hasAttribute("hidden"));
});

test("createSourcePicker: cancel button calls onCancel once and closes", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  getCancelBtn(picker).click();

  assert.equal(h.cancelCount, 1, "onCancel must be called once");
  assert.equal(h.pasteCount, 0, "onPasteInstead must not be called");
  assert.equal(h.noneCount, 0, "onNone must not be called");
  assert.equal(h.picked.length, 0, "onPick must not be called");
  assert.equal(picker.isOpen(), false);
  assert.ok(picker.element.hasAttribute("hidden"));
});

// ── Escape in searching state ─────────────────────────────────────────────────

test("createSourcePicker: Escape on button inside panel calls onCancel once and closes", () => {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  const cancelBtn = getCancelBtn(picker);
  cancelBtn.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );

  assert.equal(h.cancelCount, 1, "onCancel must be called once");
  assert.equal(h.pasteCount, 0, "onPasteInstead must not be called");
  assert.equal(picker.isOpen(), false);
});

// ── Inert when closed ─────────────────────────────────────────────────────────

test("createSourcePicker: closed panel - buttons and Escape are inert", () => {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  // Open, hold refs to buttons, then close
  picker.openSearching(h.handlers);
  const pasteBtn = getPasteBtn(picker);
  const cancelBtn = getCancelBtn(picker);
  picker.close();

  pasteBtn.click();
  assert.equal(h.pasteCount, 0, "onPasteInstead must not be called after close");

  cancelBtn.click();
  assert.equal(h.cancelCount, 0, "onCancel must not be called after close");

  cancelBtn.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(h.cancelCount, 0, "onCancel must not be called by Escape on closed panel");
});

test("createSourcePicker: close() calls no callback", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  picker.close();

  assert.equal(h.pasteCount, 0);
  assert.equal(h.cancelCount, 0);
  assert.equal(h.noneCount, 0);
  assert.equal(h.picked.length, 0);
});

test("createSourcePicker: showResults before openSearching - host keeps hidden", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);

  // MOCK
  picker.showResults("coffee Alzheimer", mockCandidates);

  assert.ok(picker.element.hasAttribute("hidden"), "host should still have hidden");
  assert.equal(picker.isOpen(), false);
});

test("createSourcePicker: showResults after close() - host keeps hidden", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  picker.close();

  // MOCK
  picker.showResults("coffee Alzheimer", mockCandidates);

  assert.ok(picker.element.hasAttribute("hidden"), "host should still have hidden after close+showResults");
  assert.equal(picker.isOpen(), false);
});

test("createSourcePicker: showResults with empty candidates on open panel - searching state unchanged, isOpen true", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);

  // showResults with [] must not change anything (this task: showResults does nothing)
  picker.showResults("coffee Alzheimer", []);

  assert.ok(!picker.element.hasAttribute("hidden"), "host should still not have hidden");
  assert.equal(picker.isOpen(), true);

  // Panel should still show the full searching state: status, paste, cancel — in order
  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  const children = panel.children;
  assert.equal(children.length, 3, "panel should still have exactly 3 children");

  const status = children[0] as HTMLElement;
  assert.equal(status.getAttribute("data-part"), "status");
  assert.equal(status.getAttribute("role"), "status");
  assert.equal(status.textContent, SEARCHING_TEXT);

  const paste = children[1] as HTMLElement;
  assert.equal(paste.getAttribute("data-part"), "paste");
  assert.equal(paste.textContent, "Paste a link instead");

  const cancel = children[2] as HTMLElement;
  assert.equal(cancel.getAttribute("data-part"), "cancel");
  assert.equal(cancel.textContent, "Cancel");
});

// ── The constants ─────────────────────────────────────────────────────────────

test("constants: SEARCHING_TEXT exact value", () => {
  assert.equal(SEARCHING_TEXT, "No link in this post. Looking for the study\u2026");
});

test("constants: PICK_LEGEND exact value", () => {
  assert.equal(PICK_LEGEND, "Possible sources \u2014 pick one");
});

test("constants: PICK_HINT exact value", () => {
  assert.equal(PICK_HINT, "Pick one only if it is the study the post means.");
});

test("constants: SEARCHED_FOR_PREFIX exact value", () => {
  assert.equal(SEARCHED_FOR_PREFIX, "Searched for: ");
});

test("constants: PICK_ERROR_TEXT exact value", () => {
  assert.equal(PICK_ERROR_TEXT, "Pick one of the studies first.");
});

test("constants: NO_SOURCES_TEXT exact value", () => {
  assert.equal(NO_SOURCES_TEXT, "No possible sources found. Paste the link to the source:");
});

test("constants: SEARCH_UNAVAILABLE_TEXT exact value", () => {
  assert.equal(SEARCH_UNAVAILABLE_TEXT, "Search is not available right now. Paste the link to the source:");
});

test("constants: MAX_CANDIDATES is 5", () => {
  assert.equal(MAX_CANDIDATES, 5);
});

// ── Page events ───────────────────────────────────────────────────────────────

test("createSourcePicker: events do not propagate to doc", () => {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();
  picker.openSearching(h.handlers);

  const ISOLATED_EVENTS = [
    "keydown", "keyup", "keypress",
    "mousedown", "mouseup", "click", "dblclick", "contextmenu",
    "pointerdown", "pointerup",
    "paste", "copy", "cut", "beforeinput", "input",
  ];

  const status = getStatus(picker);
  const reached: string[] = [];

  for (const type of ISOLATED_EVENTS) {
    (doc as unknown as EventTarget).addEventListener(type, () => { reached.push(type); });
  }
  (doc as unknown as EventTarget).addEventListener("ieh-test", () => { reached.push("ieh-test"); });

  for (const type of ISOLATED_EVENTS) {
    status.dispatchEvent(
      new window.Event(type, { bubbles: true, composed: true }) as unknown as Event
    );
  }

  // Control: ieh-test should reach doc
  status.dispatchEvent(
    new window.Event("ieh-test", { bubbles: true, composed: true }) as unknown as Event
  );

  for (const type of ISOLATED_EVENTS) {
    assert.ok(!reached.includes(type), `event ${type} should not reach doc`);
  }
  assert.ok(reached.includes("ieh-test"), "ieh-test control event should reach doc");
});

// ── Look and source ───────────────────────────────────────────────────────────

test("createSourcePicker: style contains :host([hidden]) and no gradient or url(", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);

  const styleEl = picker.element.shadowRoot!.querySelector("style")!;
  const css = styleEl.textContent ?? "";

  assert.ok(css.includes(":host([hidden])"), "style should contain :host([hidden])");
  assert.ok(!css.includes("gradient"), "style should not contain gradient");
  assert.ok(!css.includes("url("), "style should not contain url(");
});

test("source-picker.ts: does not contain forbidden strings", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/content/source-picker.ts"),
    "utf-8"
  );

  const forbidden = [
    "innerHTML",
    "outerHTML",
    "insertAdjacentHTML",
    "fetch(",
    "XMLHttpRequest",
    "chrome.",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "console.",
  ];

  for (const pattern of forbidden) {
    assert.ok(
      !src.includes(pattern),
      `source-picker.ts must not contain "${pattern}"`
    );
  }
});
