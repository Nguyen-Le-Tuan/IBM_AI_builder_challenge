import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK findings — copied structure from provenance-strip-host.test.ts F
const F: Finding = {
  type: "test",
  color: "changed",
  post_span: { start: 0, end: 1 },
  source_doc: "d1",
  source_quote: "MOCK source quote",
  source_quote_verified: true,
  post_quote: "MOCK post quote",
};

const FN: Finding = { ...F, explanation: "MOCK main note" };
const O1: Finding = { ...F, color: "contradicts", explanation: "MOCK note one" };
const O2: Finding = { ...F, color: "time_mismatch", context_note: "MOCK note two" };
const O3: Finding = { ...F, color: "not_found" };
const O4: Finding = { ...F, color: "purple" };
const O5: Finding = { ...F, color: "matches", explanation: "MOCK explanation", context_note: "MOCK context" };
const O6: Finding = { ...F, color: "matches", explanation: "", context_note: "MOCK context" };

const URL = "https://news.example/coffee-study";
const copy = async (_text: string) => {};

function makeDoc(): Document {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

// ── Two other findings ────────────────────────────────────────────────────────

test("Two other findings: section present, H2 text, two items, correct icons/labels/notes", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O1, O2]);
  const shadow = card.shadowRoot!;

  // exactly one [data-ieh-also] element
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 1, "exactly one [data-ieh-also]");
  const section = shadow.querySelector("[data-ieh-also]")!;
  assert.equal(section.tagName, "SECTION", "is a SECTION");
  assert.ok(section.classList.contains("card-also"), "has class card-also");

  // first child is H2 "Also flagged here"
  const h2 = section.firstElementChild!;
  assert.equal(h2.tagName, "H2", "first child is H2");
  assert.equal(h2.textContent, "Also flagged here", "H2 text");

  // exactly two [data-ieh-also-item] elements
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 2, "exactly two items");
  const items = shadow.querySelectorAll("[data-ieh-also-item]");

  // first item: O1 (contradicts, "MOCK note one")
  const item0 = items[0]!;
  const icon0 = item0.querySelector(".card-also-icon")!;
  assert.equal(icon0.textContent, "\u2715", "first icon is ✕");
  assert.equal(icon0.getAttribute("aria-hidden"), "true", "first icon aria-hidden");
  const label0 = item0.querySelector(".card-also-label")!;
  assert.equal(label0.textContent, "Contradicts source", "first label");
  const note0 = item0.querySelector(".card-also-note")!;
  assert.equal(note0.textContent, "MOCK note one", "first note");

  // second item: O2 (time_mismatch, "MOCK note two")
  const item1 = items[1]!;
  const icon1 = item1.querySelector(".card-also-icon")!;
  assert.equal(icon1.textContent, "\u23F1", "second icon is ⏱");
  assert.equal(icon1.getAttribute("aria-hidden"), "true", "second icon aria-hidden");
  const label1 = item1.querySelector(".card-also-label")!;
  assert.equal(label1.textContent, "Time mismatch", "second label");
  const note1 = item1.querySelector(".card-also-note")!;
  assert.equal(note1.textContent, "MOCK note two", "second note");
});

// ── The order given ───────────────────────────────────────────────────────────

test("The order given: [O2, O1] gives Time mismatch then Contradicts source", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O2, O1]);
  const shadow = card.shadowRoot!;
  const items = shadow.querySelectorAll("[data-ieh-also-item]");
  assert.equal(items.length, 2, "two items");
  assert.equal(items[0]!.querySelector(".card-also-label")!.textContent, "Time mismatch", "first is Time mismatch");
  assert.equal(items[1]!.querySelector(".card-also-label")!.textContent, "Contradicts source", "second is Contradicts source");
});

// ── No note ───────────────────────────────────────────────────────────────────

test("No note: [O3] item has icon ∅ and label Not found in source, no .card-also-note", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O3]);
  const shadow = card.shadowRoot!;
  const items = shadow.querySelectorAll("[data-ieh-also-item]");
  assert.equal(items.length, 1, "one item");
  const item = items[0]!;
  assert.equal(item.querySelector(".card-also-icon")!.textContent, "\u2205", "icon is ∅");
  assert.equal(item.querySelector(".card-also-label")!.textContent, "Not found in source", "label");
  assert.equal(item.querySelector(".card-also-note"), null, "no .card-also-note for O3");
});

test("No note: [O6] item has no .card-also-note (explanation is empty string)", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O6]);
  const shadow = card.shadowRoot!;
  const items = shadow.querySelectorAll("[data-ieh-also-item]");
  assert.equal(items.length, 1, "one item");
  const item = items[0]!;
  assert.equal(item.querySelector(".card-also-note"), null, "no .card-also-note for O6");
});

// ── Which note ────────────────────────────────────────────────────────────────

test("Which note: [O5] uses explanation when both explanation and context_note present", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O5]);
  const shadow = card.shadowRoot!;
  const item = shadow.querySelector("[data-ieh-also-item]")!;
  assert.equal(item.querySelector(".card-also-note")!.textContent, "MOCK explanation", "uses explanation");
});

// ── An unknown colour ─────────────────────────────────────────────────────────

test("Unknown colour: [O4] icon is ? and label is Unrecognised label", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O4]);
  const shadow = card.shadowRoot!;
  const item = shadow.querySelector("[data-ieh-also-item]")!;
  assert.equal(item.querySelector(".card-also-icon")!.textContent, "?", "unknown icon");
  assert.equal(item.querySelector(".card-also-label")!.textContent, "Unrecognised label", "unknown label");
});

// ── The main finding is not listed ────────────────────────────────────────────

test("Main finding not listed: [F, O1] has exactly one item with label Contradicts source", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [F, O1]);
  const shadow = card.shadowRoot!;
  const items = shadow.querySelectorAll("[data-ieh-also-item]");
  assert.equal(items.length, 1, "exactly one item");
  assert.equal(items[0]!.querySelector(".card-also-label")!.textContent, "Contradicts source", "label is Contradicts source");
});

// ── No section ────────────────────────────────────────────────────────────────

test("No section: createCard(F, doc) has no [data-ieh-also] or [data-ieh-also-item]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 0, "no [data-ieh-also]");
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 0, "no [data-ieh-also-item]");
});

test("No section: others=undefined gives no [data-ieh-also]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, undefined);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 0, "no [data-ieh-also] for undefined");
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 0, "no items");
});

test("No section: others=[] gives no [data-ieh-also]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, []);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 0, "no [data-ieh-also] for []");
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 0, "no items");
});

test("No section: others=[F] (only main finding) gives no [data-ieh-also]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [F]);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 0, "no [data-ieh-also] for [F]");
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 0, "no items");
});

test("No section: others=[null] gives no [data-ieh-also]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [null] as unknown as Finding[]);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also]").length, 0, "no [data-ieh-also] for [null]");
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 0, "no items");
});

// ── The main content stays ────────────────────────────────────────────────────

test("Main content stays: createCard(F, doc, undefined, undefined, undefined, [O1]) keeps F's label/icon/theme", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O1]);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelector(".card-label")!.textContent, "Changed from source", ".card-label text");
  assert.equal(shadow.querySelector(".card-icon")!.textContent, "\u2260", ".card-icon text is ≠");
  assert.ok(card.classList.contains("theme-changed"), "host has theme-changed");
});

// ── Its place ─────────────────────────────────────────────────────────────────

test("Its place: .card-note nextSibling is [data-ieh-also], then .card-actions, actions is last child of body", () => {
  const doc = makeDoc();
  const card = createCard(FN, doc, { sourceUrl: URL, copy }, undefined, undefined, [O1]);
  const shadow = card.shadowRoot!;

  const noteEl = shadow.querySelector(".card-note")!;
  const alsoEl = shadow.querySelector("[data-ieh-also]")!;
  const actionsEl = shadow.querySelector(".card-actions")!;
  const bodyEl = shadow.querySelector(".card-body")!;

  assert.ok(noteEl.nextElementSibling === alsoEl, ".card-note nextElementSibling is [data-ieh-also]");
  assert.ok(alsoEl.nextElementSibling === actionsEl, "[data-ieh-also] nextElementSibling is .card-actions");
  assert.ok(bodyEl.lastElementChild === actionsEl, ".card-actions is last child of .card-body");
});

// ── Through the controller ────────────────────────────────────────────────────

test("Through the controller: show with [O1], no sourceUrl gives one [data-ieh-also-item]", () => {
  const doc = makeDoc();
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, { left: 0, top: 100, right: 100, bottom: 120 }, { x: 50, y: 110 }, undefined, undefined, undefined, [O1]);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-also-item]").length, 1, "one [data-ieh-also-item]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

test("Through the controller: show with [O1] and URL gives one [data-ieh-also-item]", () => {
  const doc2 = makeDoc();
  const ctrl2 = createCardController(doc2);
  const card2 = ctrl2.show(F, { left: 0, top: 100, right: 100, bottom: 120 }, { x: 50, y: 110 }, URL, undefined, undefined, [O1]);
  const shadow2 = card2.shadowRoot!;
  assert.equal(shadow2.querySelectorAll("[data-ieh-also-item]").length, 1, "one [data-ieh-also-item] with URL");
  assert.equal(doc2.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] with URL");
});

test("Through the controller: show without list gives no [data-ieh-also-item]", () => {
  const doc3 = makeDoc();
  const ctrl3 = createCardController(doc3);
  const card3 = ctrl3.show(F, { left: 0, top: 100, right: 100, bottom: 120 }, { x: 50, y: 110 });
  const shadow3 = card3.shadowRoot!;
  assert.equal(shadow3.querySelectorAll("[data-ieh-also-item]").length, 0, "no items without list");
  assert.equal(doc3.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] without list");
});

// ── The style ─────────────────────────────────────────────────────────────────

test("The style: shadow style contains .card-also-item rule with correct properties", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, undefined, [O1]);
  const shadow = card.shadowRoot!;
  const styleEl = shadow.querySelector("style")!;
  const styleText = styleEl.textContent!;

  assert.ok(styleText.includes(".card-also-item"), "style contains .card-also-item");

  // extract from .card-also-item { to next }
  const start = styleText.indexOf(".card-also-item {");
  const end = styleText.indexOf("}", start);
  const ruleText = styleText.slice(start, end + 1);

  assert.ok(ruleText.includes("color: var(--card-text)"), "rule has color: var(--card-text)");
  assert.ok(!ruleText.includes("gradient"), "no gradient");
  assert.ok(!ruleText.includes("shadow"), "no shadow");
  assert.ok(!ruleText.includes("animation"), "no animation");
  assert.ok(!ruleText.includes("transition"), "no transition");
  assert.ok(!ruleText.includes("background"), "no background");
});

// ── Input unchanged ───────────────────────────────────────────────────────────

test("Input unchanged: JSON.stringify([O1, O2]) same before and after createCard", () => {
  const doc = makeDoc();
  const before = JSON.stringify([O1, O2]);
  createCard(F, doc, undefined, undefined, undefined, [O1, O2]);
  const after = JSON.stringify([O1, O2]);
  assert.equal(before, after, "input array unchanged");
});
