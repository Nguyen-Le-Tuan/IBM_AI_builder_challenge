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

// ── NEW TESTS for issue #75 ────────────────────────────────────────────────

// AC-new-1: labelFor returns exact label+icon for all five colours
test("labelFor returns exact label and icon for all five colour values", () => {
  assert.deepEqual(labelFor("matches"),       { label: "Matches source",        icon: "✓" });
  assert.deepEqual(labelFor("changed"),       { label: "Changed from source",   icon: "≠" });
  assert.deepEqual(labelFor("contradicts"),   { label: "Contradicts source",    icon: "✕" });
  assert.deepEqual(labelFor("time_mismatch"), { label: "Time mismatch",         icon: "⏱" });
  assert.deepEqual(labelFor("not_found"),     { label: "Not found in source",   icon: "∅" });
});

// AC-new-1b: unrecognised values
test('labelFor(""), labelFor("Changed"), labelFor("unknown"), labelFor("constructor") all return Unrecognised label / ?', () => {
  for (const v of ["", "Changed", "unknown", "constructor"]) {
    const r = labelFor(v);
    assert.equal(r.label, "Unrecognised label", `label for "${v}"`);
    assert.equal(r.icon,  "?",                  `icon for "${v}"`);
  }
});

// AC-new-2: five labels are pairwise different; five icons are pairwise different
test("five colour labels are pairwise different and five icons are pairwise different", () => {
  const colours = ["matches", "changed", "contradicts", "time_mismatch", "not_found"] as const;
  const labels = colours.map(c => labelFor(c).label);
  const icons  = colours.map(c => labelFor(c).icon);
  for (let i = 0; i < colours.length; i++) {
    for (let j = i + 1; j < colours.length; j++) {
      assert.notEqual(labels[i], labels[j], `labels[${i}] vs labels[${j}]`);
      assert.notEqual(icons[i],  icons[j],  `icons[${i}]  vs icons[${j}]`);
    }
  }
});

// AC-new-3: className and shadow-root label/icon for all five colours + "unknown"
function makeFinding(color: string): Finding {
  return {
    type: "test",
    color,
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "some source",
    source_quote_verified: true,
    post_quote: "some post",
  };
}

test("createCard sets correct className and shadow label/icon for each colour + unknown", () => {
  const doc = makeDoc();
  const cases: Array<[string, string]> = [
    ["matches",       "theme-matches"],
    ["changed",       "theme-changed"],
    ["contradicts",   "theme-contradicts"],
    ["time_mismatch", "theme-time-mismatch"],
    ["not_found",     "theme-not-found"],
    ["unknown",       "theme-unrecognised"],
  ];
  for (const [color, expectedClass] of cases) {
    const card  = createCard(makeFinding(color), doc);
    const shadow = card.shadowRoot!;
    assert.equal(card.className, expectedClass, `className for color="${color}"`);
    const { label, icon } = labelFor(color);
    const labelEl = shadow.querySelector(".card-label");
    const iconEl  = shadow.querySelector(".card-icon");
    assert.ok(labelEl !== null, `.card-label missing for color="${color}"`);
    assert.ok(iconEl  !== null, `.card-icon missing for color="${color}"`);
    assert.equal(labelEl!.textContent, label, `.card-label text for color="${color}"`);
    assert.equal(iconEl!.textContent,  icon,  `.card-icon text for color="${color}"`);
  }
});

// AC-new-4: style contains all six theme selectors and no gradient
test("STYLES contains all six :host theme selectors and no gradient", () => {
  const doc = makeDoc();
  const card = createCard(makeFinding("changed"), doc);
  const shadow = card.shadowRoot!;
  const styleText = shadow.querySelector("style")!.textContent!;
  for (const sel of [
    ":host(.theme-matches)",
    ":host(.theme-changed)",
    ":host(.theme-contradicts)",
    ":host(.theme-time-mismatch)",
    ":host(.theme-not-found)",
    ":host(.theme-unrecognised)",
  ]) {
    assert.ok(styleText.includes(sel), `STYLES missing "${sel}"`);
  }
  assert.equal(styleText.includes("gradient"), false, "STYLES must not contain gradient");
});

// AC-new-5: source_quote_verified: false → card-unverified class + note paragraph
test("source_quote_verified false: blockquote has card-unverified and note follows", () => {
  const doc = makeDoc();
  const f: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "in aged mice",
    source_quote_verified: false,
    post_quote: "some post",
  };
  const card = createCard(f, doc);
  const shadow = card.shadowRoot!;

  const bq = shadow.querySelector(".card-source blockquote");
  assert.ok(bq !== null, ".card-source blockquote should exist");
  assert.ok(bq!.classList.contains("card-unverified"), "blockquote should have class card-unverified");
  assert.equal(bq!.textContent, "in aged mice");

  const notes = shadow.querySelectorAll(".card-unverified-note");
  assert.equal(notes.length, 1, "exactly one .card-unverified-note");
  assert.equal(notes[0]!.textContent, "This quote was not found word for word in the source.");
  assert.ok(bq!.nextElementSibling === notes[0], ".card-unverified-note is next sibling of blockquote");
});

// AC-new-6: both findings of annotation.example.json are verified — no unverified state
test("annotation.example.json findings (both verified): no card-unverified or card-unverified-note", () => {
  const doc = makeDoc();
  for (const f of [finding1, finding2]) {
    const card = createCard(f, doc);
    const shadow = card.shadowRoot!;
    assert.equal(shadow.querySelectorAll(".card-unverified").length, 0, "no .card-unverified");
    assert.equal(shadow.querySelectorAll(".card-unverified-note").length, 0, "no .card-unverified-note");
  }
});

// AC-new-7a: missing source_quote_verified field → unverified state
test("missing source_quote_verified field shows unverified state", () => {
  const doc = makeDoc();
  const base: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "some quote",
    source_quote_verified: true,
    post_quote: "some post",
  };
  const noField = { ...base } as unknown as Record<string, unknown>;
  delete noField["source_quote_verified"];
  const card = createCard(noField as unknown as Finding, doc);
  const shadow = card.shadowRoot!;

  const bq = shadow.querySelector(".card-source blockquote");
  assert.ok(bq !== null, ".card-source blockquote should exist");
  assert.ok(bq!.classList.contains("card-unverified"), "blockquote should have class card-unverified");
  assert.equal(bq!.textContent, "some quote");

  const notes = shadow.querySelectorAll(".card-unverified-note");
  assert.equal(notes.length, 1, "unverified note expected when field missing");
  assert.equal(notes[0]!.textContent, "This quote was not found word for word in the source.");
  assert.ok(bq!.nextElementSibling === notes[0], ".card-unverified-note is next sibling of blockquote");
});

// AC-new-7b: source_quote_verified as string "true" → unverified state
test('source_quote_verified="true" (string) shows unverified state', () => {
  const doc = makeDoc();
  const f = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "some quote",
    source_quote_verified: "true" as unknown as boolean,
    post_quote: "some post",
  } as Finding;
  const card = createCard(f, doc);
  const shadow = card.shadowRoot!;

  const bq = shadow.querySelector(".card-source blockquote");
  assert.ok(bq !== null, ".card-source blockquote should exist");
  assert.ok(bq!.classList.contains("card-unverified"), "blockquote should have class card-unverified");
  assert.equal(bq!.textContent, "some quote");

  const notes = shadow.querySelectorAll(".card-unverified-note");
  assert.equal(notes.length, 1, "unverified note expected when value is string 'true'");
  assert.equal(notes[0]!.textContent, "This quote was not found word for word in the source.");
  assert.ok(bq!.nextElementSibling === notes[0], ".card-unverified-note is next sibling of blockquote");
});

// AC-new-8a: empty source_quote + verified → .card-missing, no blockquote, no unverified-note
test("empty source_quote + verified: .card-missing present, no blockquote, no unverified-note", () => {
  const doc = makeDoc();
  const f: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "",
    source_quote_verified: true,
    post_quote: "some post",
  };
  const card = createCard(f, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll(".card-source blockquote").length, 0, "no blockquote");
  const missing = shadow.querySelectorAll(".card-missing");
  assert.equal(missing.length, 1, "exactly one .card-missing");
  assert.equal(missing[0]!.textContent, "No quote from the source");
  assert.equal(shadow.querySelectorAll(".card-unverified-note").length, 0, "no unverified-note");
});

// AC-new-8b: empty source_quote + unverified → .card-missing followed by .card-unverified-note
test("empty source_quote + unverified: .card-missing followed by .card-unverified-note", () => {
  const doc = makeDoc();
  const f: Finding = {
    type: "test",
    color: "changed",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "",
    source_quote_verified: false,
    post_quote: "some post",
  };
  const card = createCard(f, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll(".card-source blockquote").length, 0, "no blockquote");
  const missing = shadow.querySelector(".card-missing");
  assert.ok(missing !== null, ".card-missing should exist");
  assert.equal(missing!.textContent, "No quote from the source");
  const note = shadow.querySelector(".card-unverified-note");
  assert.ok(note !== null, ".card-unverified-note should exist");
  assert.ok(missing!.nextElementSibling === note, ".card-unverified-note is next sibling of .card-missing");
});

// AC-new-9: color not_found + unverified + HTML source_quote → no <b> element, textContent is literal
test("color not_found, unverified, HTML in source_quote: no b element, textContent is literal", () => {
  const doc = makeDoc();
  const f: Finding = {
    type: "test",
    color: "not_found",
    post_span: { start: 0, end: 1 },
    source_doc: "d1",
    source_quote: "<b>x</b>",
    source_quote_verified: false,
    post_quote: "some post",
  };
  const card = createCard(f, doc);
  const shadow = card.shadowRoot!;
  assert.equal(card.className, "theme-not-found");
  const labelEl = shadow.querySelector(".card-label");
  assert.equal(labelEl!.textContent, "Not found in source");
  assert.equal(shadow.querySelectorAll("b").length, 0, "no <b> element in shadow root");
  const bq = shadow.querySelector(".card-source blockquote");
  assert.ok(bq !== null, ".card-source blockquote should exist");
  assert.equal(bq!.textContent, "<b>x</b>");
});
