import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import { labelFor, createCard } from "./card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK data loaded from contracts/annotation.example.json (fictional fixture)
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

// MOCK findings from the contract
const finding1: Finding = example.claims[0].findings[0]; // causality_strengthened, color: "changed"
const finding2: Finding = example.claims[0].findings[1]; // population_omitted, no post_quote

function makeDoc(): Document {
  const window = new Window();
  return window.document as unknown as Document;
}

// AC1: labelFor("changed") and labelFor("anything-else")
test('labelFor("changed") returns correct label and non-empty icon', () => {
  const result = labelFor("changed");
  assert.equal(result.label, "Changed from source");
  assert.ok(result.icon.length > 0, "icon should be non-empty");
});

test('labelFor("anything-else") returns unrecognised label and non-empty icon', () => {
  const result = labelFor("anything-else");
  assert.equal(result.label, "Unrecognised label");
  assert.ok(result.icon.length > 0, "icon should be non-empty");
});

// AC2: createCard returns element with data-ieh-card, non-null shadowRoot, not attached to body
test("createCard returns element with data-ieh-card, shadowRoot, not attached to body", () => {
  const doc = makeDoc();
  const card = createCard(finding1, doc);
  assert.ok(card.hasAttribute("data-ieh-card"), "should have data-ieh-card attribute");
  assert.ok(card.shadowRoot !== null, "shadowRoot should be non-null");
  assert.equal(doc.body.contains(card), false, "card should not be attached to doc.body");
});

// AC3: first MOCK finding (causality_strengthened)
test("MOCK finding1 (causality_strengthened): shadow root has correct content", () => {
  const doc = makeDoc();
  const card = createCard(finding1, doc);
  const shadow = card.shadowRoot!;

  const cardLabel = shadow.querySelector(".card-label");
  assert.ok(cardLabel !== null, ".card-label should exist");
  assert.equal(cardLabel!.textContent, "Changed from source");

  const cardIcon = shadow.querySelector(".card-icon");
  assert.ok(cardIcon !== null, ".card-icon should exist");
  assert.equal(cardIcon!.getAttribute("aria-hidden"), "true");

  const postBq = shadow.querySelector(".card-post blockquote");
  assert.ok(postBq !== null, ".card-post blockquote should exist");
  assert.equal(postBq!.textContent, "prevents");

  const sourceBq = shadow.querySelector(".card-source blockquote");
  assert.ok(sourceBq !== null, ".card-source blockquote should exist");
  assert.equal(sourceBq!.textContent, "was associated with a lower incidence of");

  const note = shadow.querySelector(".card-note");
  assert.ok(note !== null, ".card-note should exist");
  assert.equal(note!.textContent, finding1.explanation);
});

// AC4: second MOCK finding (population_omitted, no post_quote)
test("MOCK finding2 (population_omitted): no post_quote, card-missing, source blockquote, note", () => {
  const doc = makeDoc();
  const card = createCard(finding2, doc);
  const shadow = card.shadowRoot!;

  const missing = shadow.querySelector(".card-post .card-missing");
  assert.ok(missing !== null, ".card-missing should exist in .card-post");
  assert.equal(missing!.textContent, "Not stated in the post");

  const postBq = shadow.querySelector(".card-post blockquote");
  assert.equal(postBq, null, ".card-post should have no blockquote");

  const sourceBq = shadow.querySelector(".card-source blockquote");
  assert.ok(sourceBq !== null, ".card-source blockquote should exist");
  assert.equal(sourceBq!.textContent, "in aged mice");

  const note = shadow.querySelector(".card-note");
  assert.ok(note !== null, ".card-note should exist");
  assert.equal(note!.textContent, "Study population: mice.");
});

// AC5: finding without explanation and context_note produces no .card-note
test("finding without explanation and context_note produces no .card-note", () => {
  const doc = makeDoc();
  const noNoteFinding: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "some source",
    source_quote_verified: false,
    post_quote: "some post",
  };
  const card = createCard(noNoteFinding, doc);
  const shadow = card.shadowRoot!;
  const note = shadow.querySelector(".card-note");
  assert.equal(note, null, ".card-note should not exist when both explanation and context_note are absent");
});

// AC6: XSS safety — untrusted source_quote with HTML is treated as plain text
test("untrusted source_quote is treated as plain text, no img element in shadow root", () => {
  const doc = makeDoc();
  const xssFinding: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: '<img src=x onerror="alert(1)">',
    source_quote_verified: false,
    post_quote: "safe post text",
  };
  const card = createCard(xssFinding, doc);
  const shadow = card.shadowRoot!;

  const img = shadow.querySelector("img");
  assert.equal(img, null, "no img element should exist in the shadow root");

  const sourceBq = shadow.querySelector(".card-source blockquote");
  assert.ok(sourceBq !== null, ".card-source blockquote should exist");
  assert.equal(sourceBq!.textContent, '<img src=x onerror="alert(1)">');
});

// AC7: style element does not contain the word "gradient"
test('style element in shadow root does not contain "gradient"', () => {
  const doc = makeDoc();
  const card = createCard(finding1, doc);
  const shadow = card.shadowRoot!;

  const styleEl = shadow.querySelector("style");
  assert.ok(styleEl !== null, "<style> element should exist in shadow root");
  assert.equal(
    styleEl!.textContent!.includes("gradient"),
    false,
    'style must not contain "gradient"'
  );
});
