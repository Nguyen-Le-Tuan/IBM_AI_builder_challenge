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
  foundText,
  candidateMeta,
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

/** The data-part values of an element's children, in order. */
function parts(el: Element): (string | null)[] {
  return Array.from(el.children).map((c) => c.getAttribute("data-part"));
}

// D-043 (U3, Ink & Marker): the panel is docked top right with a header (brand mark, title, close),
// the status, a scrolling list and a sticky footer. The close button keeps data-part="cancel" and does
// what Cancel did; it shows an icon and is named "Close". These layout tests were changed on purpose.
const SEARCHING_PARTS = ["header", "status", "scroller", "footer"];
const RESULTS_PARTS = ["header", "status", "query", "hint", "scroller", "footer"];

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
  // U3: docked at the top right, 380 px wide (the window is wider than 720 px)
  assert.equal(picker.element.style.top, "72px");
  assert.equal(picker.element.style.right, "16px");
  assert.equal(picker.element.style.width, "380px");
  assert.equal(picker.element.style.bottom, "auto");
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

test("createSourcePicker: openSearching - panel: header, status, three skeleton rows, footer with paste", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const { handlers } = makeHandlers();

  picker.openSearching(handlers);

  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  assert.deepEqual(parts(panel), SEARCHING_PARTS);

  const status = panel.children[1] as HTMLElement;
  assert.equal(status.getAttribute("role"), "status");
  assert.equal(status.textContent, SEARCHING_TEXT);
  assert.equal(status.getAttribute("data-state"), "searching");

  const scroller = panel.children[2] as HTMLElement;
  assert.deepEqual(parts(scroller), ["skeleton", "skeleton", "skeleton"]);
  assert.equal(scroller.getAttribute("aria-hidden"), "true");

  const paste = getPasteBtn(picker);
  assert.equal(paste.textContent, "Paste a link instead");

  const cancel = getCancelBtn(picker);
  assert.equal(cancel.parentElement!.getAttribute("data-part"), "header");
  assert.equal(cancel.getAttribute("aria-label"), "Close");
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

test("createSourcePicker: showResults before openSearching or after close() — DOM is unchanged", () => {
  // Case 1: showResults on a fresh (never opened) picker
  const { doc: doc1 } = makeWindow();
  const picker1 = createSourcePicker(doc1);

  // MOCK
  picker1.showResults("coffee consumption Alzheimer disease incidence", mockCandidates);

  assert.ok(picker1.element.hasAttribute("hidden"), "host should still have hidden (never opened)");
  assert.equal(picker1.isOpen(), false);
  const shadow1 = picker1.element.shadowRoot!;
  // Status text unchanged (empty, never set)
  const status1 = shadow1.querySelector('[data-part="status"]')!;
  assert.equal(status1.textContent, "", "status should be empty (never opened)");
  assert.equal(shadow1.querySelector('[data-part="list"]'), null, "should be no list element");
  assert.equal(shadow1.querySelectorAll('[data-part="candidate"]').length, 0, "should be no candidate blocks");

  // Case 2: showResults after openSearching + close()
  const { doc: doc2 } = makeWindow();
  const picker2 = createSourcePicker(doc2);
  const h2 = makeHandlers();

  picker2.openSearching(h2.handlers);
  picker2.close();

  // Record panel children before the spurious showResults call
  const panel2 = picker2.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  const childrenBefore = Array.from(panel2.children).map(c => c.getAttribute("data-part"));

  // MOCK — should be a no-op
  picker2.showResults("coffee consumption Alzheimer disease incidence", mockCandidates);

  assert.ok(picker2.element.hasAttribute("hidden"), "host should still have hidden after close+showResults");
  assert.equal(picker2.isOpen(), false);
  const shadow2 = picker2.element.shadowRoot!;
  assert.equal(shadow2.querySelector('[data-part="list"]'), null, "should be no list element after spurious call");
  assert.equal(shadow2.querySelectorAll('[data-part="candidate"]').length, 0, "should be no candidate blocks after spurious call");
  // Panel children unchanged
  const childrenAfter = Array.from(panel2.children).map(c => c.getAttribute("data-part"));
  assert.deepEqual(childrenAfter, childrenBefore, "panel children should be unchanged after spurious showResults");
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

  // Panel should still show the full searching state
  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  assert.deepEqual(parts(panel), SEARCHING_PARTS);
  assert.equal(getStatus(picker).textContent, SEARCHING_TEXT);
  assert.equal(getPasteBtn(picker).textContent, "Paste a link instead");
  assert.equal(getCancelBtn(picker).getAttribute("aria-label"), "Close");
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

// ── T86b: Helper functions ────────────────────────────────────────────────────

test("foundText: 1 gives '1 possible source found'", () => {
  assert.equal(foundText(1), "1 possible source found");
});

test("foundText: 4 gives '4 possible sources found'", () => {
  assert.equal(foundText(4), "4 possible sources found");
});

// U3: the text availability moved from the meta line to its own chip (textChip).
test("candidateMeta: three contract strings", () => {
  // MOCK — from contracts/source_search_response.example.json
  assert.equal(candidateMeta(mockCandidates[0]), "Journal Example \u00b7 2026");
  assert.equal(candidateMeta(mockCandidates[1]), "Review Example \u00b7 2025");
  assert.equal(candidateMeta(mockCandidates[2]), "Preprint");
});

test("candidateMeta: conference abstract with venue, year, text=abstract", () => {
  // MOCK
  const c: PickerCandidate = {
    title: "MOCK Meeting Paper",
    venue: "Meeting Example",
    year: 2024,
    type: "conference-abstract",
    source_url: "https://doi.org/10.5555/mock.ca1",
    text: "abstract",
  };
  assert.equal(candidateMeta(c), "Meeting Example \u00b7 2024 \u00b7 Conference abstract");
});

test("candidateMeta: article with null venue/year and text=open_access gives empty string", () => {
  // MOCK
  const c: PickerCandidate = { title: "MOCK", venue: null, year: null, type: "article", source_url: "https://doi.org/10.5555/mock.9", text: "open_access" };
  assert.equal(candidateMeta(c), "");
});

// ── T86b: Results state ───────────────────────────────────────────────────────

test("createSourcePicker: showResults — status text is foundText(3)", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee consumption Alzheimer disease incidence", mockCandidates);

  const status = getStatus(picker);
  assert.equal(status.textContent, "3 possible sources found");
});

test("createSourcePicker: showResults — panel: header, status, query, hint, scrolling list, footer", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee consumption Alzheimer disease incidence", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const panel = shadow.querySelector('[data-part="panel"]')!;
  assert.deepEqual(parts(panel), RESULTS_PARTS);
  assert.deepEqual(parts(panel.children[4]!), ["list"]);
  const footer = shadow.querySelector('[data-part="footer"]')!;
  assert.deepEqual(parts(footer), ["error", "pick", "actions", "footnote"]);
  assert.deepEqual(parts(shadow.querySelector('[data-part="actions"]')!), ["none", "paste"]);
  assert.deepEqual(parts(shadow.querySelector('[data-part="header"]')!), [null, "heading", "cancel"]);
});

test("createSourcePicker: showResults — legend is PICK_LEGEND", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const legend = picker.element.shadowRoot!.querySelector('[data-part="list"] legend')!;
  assert.equal(legend.textContent, PICK_LEGEND);
});

test("createSourcePicker: showResults — 3 candidate blocks with 3 radios named ieh-source-pick, none checked", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const blocks = shadow.querySelectorAll('[data-part="candidate"]');
  assert.equal(blocks.length, 3);

  const radios = shadow.querySelectorAll('input[type="radio"]');
  assert.equal(radios.length, 3);
  for (let i = 0; i < radios.length; i++) {
    assert.equal((radios[i] as HTMLInputElement).getAttribute("name"), "ieh-source-pick");
    assert.equal((radios[i] as HTMLInputElement).checked, false);
  }
});

test("createSourcePicker: showResults — titles and three meta lines are correct", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const titles = shadow.querySelectorAll('[data-part="title"]');
  assert.equal(titles[0].textContent, mockCandidates[0].title);
  assert.equal(titles[1].textContent, mockCandidates[1].title);
  assert.equal(titles[2].textContent, mockCandidates[2].title);

  const metas = shadow.querySelectorAll('[data-part="meta"]');
  assert.equal(metas[0].textContent, "Journal Example \u00b7 2026");
  assert.equal(metas[1].textContent, "Review Example \u00b7 2025");
  assert.equal(metas[2].textContent, "Preprint");
  const chips = shadow.querySelectorAll('[data-part="chip"]');
  assert.equal(chips[0].textContent, "Abstract available");
  assert.equal(chips[1].textContent, "Abstract available");
  assert.equal(chips[2].textContent, "No text available");
});

test("createSourcePicker: showResults — view links have correct href, target, rel", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const links = shadow.querySelectorAll('[data-part="view"]');
  assert.equal(links.length, 3);
  for (let i = 0; i < links.length; i++) {
    const link = links[i] as HTMLAnchorElement;
    assert.equal(link.getAttribute("href"), mockCandidates[i].source_url);
    assert.equal(link.getAttribute("target"), "_blank");
    assert.equal(link.getAttribute("rel"), "noopener noreferrer");
  }
});

test("createSourcePicker: showResults — hint, query, error hidden, button texts", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee consumption Alzheimer disease incidence", mockCandidates);

  const shadow = picker.element.shadowRoot!;

  const hint = shadow.querySelector('[data-part="hint"]')!;
  assert.equal(hint.textContent, PICK_HINT);

  const query = shadow.querySelector('[data-part="query"]')!;
  assert.equal(query.textContent, SEARCHED_FOR_PREFIX + "coffee consumption Alzheimer disease incidence");

  const error = shadow.querySelector('[data-part="error"]')!;
  assert.ok(error.hasAttribute("hidden"), "error should have hidden");

  const pick = shadow.querySelector('[data-part="pick"]')!;
  assert.equal(pick.textContent, "Check against this study");

  const none = shadow.querySelector('[data-part="none"]')!;
  assert.equal(none.textContent, "None of these");

  const cancel = shadow.querySelector('[data-part="cancel"]')!;
  assert.equal(cancel.getAttribute("aria-label"), "Close");
  assert.equal(cancel.textContent, "", "an icon only");
});

test("createSourcePicker: showResults — activeElement is the first radio", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const firstRadio = shadow.querySelector('input[type="radio"]')!;
  assert.equal(shadow.activeElement, firstRadio);
});

test("createSourcePicker: showResults with empty query — no [data-part='query'] element", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const queryEl = shadow.querySelector('[data-part="query"]');
  assert.equal(queryEl, null, "should be no query element when query is empty");
});

// ── T86b: Cancel and Escape in results state ──────────────────────────────────

test("createSourcePicker: results state — Cancel calls onCancel once and closes", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const cancelBtn = picker.element.shadowRoot!.querySelector('[data-part="cancel"]') as HTMLButtonElement;
  cancelBtn.click();

  assert.equal(h.cancelCount, 1);
  assert.equal(picker.isOpen(), false);
  assert.ok(picker.element.hasAttribute("hidden"));
});

test("createSourcePicker: results state — Escape calls onCancel once and closes", () => {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const pickBtn = shadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  pickBtn.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );

  assert.equal(h.cancelCount, 1);
  assert.equal(picker.isOpen(), false);
});

// ── T86b: Nothing picked ──────────────────────────────────────────────────────

test("createSourcePicker: results state — pick with no radio checked shows error, stays open, no callback", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const pickBtn = shadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  pickBtn.click();

  const errorEl = shadow.querySelector('[data-part="error"]')!;
  assert.ok(!errorEl.hasAttribute("hidden"), "error should not be hidden after empty pick");
  assert.equal(errorEl.textContent, PICK_ERROR_TEXT);
  assert.equal(picker.isOpen(), true);
  assert.equal(h.picked.length, 0);
  assert.equal(h.cancelCount, 0);
  assert.equal(h.noneCount, 0);
});

// ── T86b: A pick ──────────────────────────────────────────────────────────────

test("createSourcePicker: results state — pick second radio calls onPick with candidates[1], closes, second click inert", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const radios = shadow.querySelectorAll('input[type="radio"]');
  (radios[1] as HTMLInputElement).checked = true;

  const pickBtn = shadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  pickBtn.click();

  assert.equal(h.picked.length, 1);
  assert.equal(h.picked[0], mockCandidates[1], "should be the same object reference as candidates[1]");
  assert.equal(picker.isOpen(), false);
  assert.ok(picker.element.hasAttribute("hidden"));

  // second click — panel is closed, nothing should happen
  pickBtn.click();
  assert.equal(h.picked.length, 1, "second click should not call onPick again");
});

// ── T86b: None of these ───────────────────────────────────────────────────────

test("createSourcePicker: results state — 'None of these' calls onNone once and closes", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const noneBtn = picker.element.shadowRoot!.querySelector('[data-part="none"]') as HTMLButtonElement;
  noneBtn.click();

  assert.equal(h.noneCount, 1);
  assert.equal(picker.isOpen(), false);
  assert.ok(picker.element.hasAttribute("hidden"));
});

// ── T86b: At most five ────────────────────────────────────────────────────────

test("createSourcePicker: showResults with 7 MOCK candidates — shows 5, status '5 possible sources found'", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  // MOCK — 7 candidates
  const sevenCandidates: PickerCandidate[] = Array.from({ length: 7 }, (_, i) => ({
    title: `MOCK Study ${i}`,
    venue: null,
    year: null,
    type: "article",
    source_url: `https://doi.org/10.5555/mock.${i}`,
    text: "none",
  }));

  picker.openSearching(h.handlers);
  picker.showResults("test query", sevenCandidates);

  const shadow = picker.element.shadowRoot!;
  const blocks = shadow.querySelectorAll('[data-part="candidate"]');
  assert.equal(blocks.length, 5);

  const status = getStatus(picker);
  assert.equal(status.textContent, "5 possible sources found");
});

// ── T86b: Inert when closed or empty ─────────────────────────────────────────

test("createSourcePicker: showResults with empty candidates keeps searching state", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK — empty
  picker.showResults("coffee", []);

  // Still in searching state
  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  assert.deepEqual(parts(panel), SEARCHING_PARTS, "should still have searching state children");
  assert.equal(getStatus(picker).textContent, SEARCHING_TEXT);
  assert.equal(picker.isOpen(), true);
});

test("createSourcePicker: closed panel — pick, none, cancel from results state all call nothing after close", () => {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  const shadow = picker.element.shadowRoot!;
  const pickBtn = shadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  const noneBtn = shadow.querySelector('[data-part="none"]') as HTMLButtonElement;
  const cancelBtn = shadow.querySelector('[data-part="cancel"]') as HTMLButtonElement;

  picker.close();

  pickBtn.click();
  assert.equal(h.picked.length, 0);

  noneBtn.click();
  assert.equal(h.noneCount, 0);

  cancelBtn.click();
  assert.equal(h.cancelCount, 0);

  cancelBtn.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(h.cancelCount, 0);
});

test("createSourcePicker: close() after results state calls no callback", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);
  picker.close();

  assert.equal(h.picked.length, 0);
  assert.equal(h.noneCount, 0);
  assert.equal(h.cancelCount, 0);
  assert.equal(h.pasteCount, 0);
});

// ── T86b: Starts clean ────────────────────────────────────────────────────────

test("createSourcePicker: openSearching after results state shows searching state again, no candidate blocks, no error", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  picker.openSearching(h.handlers);
  // MOCK
  picker.showResults("coffee", mockCandidates);

  // Now open searching again
  picker.openSearching(h.handlers);

  const panel = picker.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  assert.deepEqual(parts(panel), SEARCHING_PARTS);
  assert.equal(getStatus(picker).textContent, SEARCHING_TEXT);
  assert.equal(getStatus(picker).getAttribute("data-state"), "searching");

  const shadow = picker.element.shadowRoot!;
  assert.equal(shadow.querySelectorAll('[data-part="candidate"]').length, 0);
  assert.equal(shadow.querySelector('[data-part="error"]'), null);
});

// ── T86b: Untrusted text ──────────────────────────────────────────────────────

test("createSourcePicker: untrusted text — XSS in title/venue/query is escaped, no img element", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  const xss = '<img src=x onerror=alert(1)>';
  // MOCK — candidate with XSS in title and venue
  const maliciousCandidate: PickerCandidate = {
    title: xss,
    venue: xss,
    year: 2024,
    type: "article",
    source_url: "https://doi.org/10.5555/mock.xss",
    text: "abstract",
  };

  picker.openSearching(h.handlers);
  picker.showResults(xss, [maliciousCandidate]);

  const shadow = picker.element.shadowRoot!;

  // No img elements anywhere in the shadow root
  assert.equal(shadow.querySelectorAll("img").length, 0, "should not have any img elements");

  // Title textContent should be the literal string
  const titleEl = shadow.querySelector('[data-part="title"]')!;
  assert.equal(titleEl.textContent, xss);

  // Meta textContent should include venue literally
  const metaEl = shadow.querySelector('[data-part="meta"]')!;
  assert.ok(metaEl.textContent!.includes(xss), "meta should contain venue as literal text");

  // Query textContent should contain the XSS string literally
  const queryEl = shadow.querySelector('[data-part="query"]')!;
  assert.ok(queryEl.textContent!.includes(xss), "query element should contain xss text literally");
});

test("createSourcePicker: untrusted source_url — javascript: URL gets no view link", () => {
  const { doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const h = makeHandlers();

  // MOCK
  const maliciousCandidate: PickerCandidate = {
    title: "MOCK Title",
    venue: "MOCK Venue",
    year: 2024,
    type: "article",
    source_url: "javascript:alert(1)",
    text: "abstract",
  };

  picker.openSearching(h.handlers);
  picker.showResults("test", [maliciousCandidate]);

  const shadow = picker.element.shadowRoot!;
  const viewLink = shadow.querySelector('[data-part="view"]');
  assert.equal(viewLink, null, "should not have a view link for javascript: URLs");
});
