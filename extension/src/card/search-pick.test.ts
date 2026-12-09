import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  type CardChain,
  pickedFromSearch,
  originLine,
  basisLine,
  READER_PICK_TEXT,
  ABSTRACT_ONLY_TEXT,
  PICKED_SOURCE_NAME,
} from "./provenance-strip.js";
import { type CardClaim, sourceNames, verdictLine } from "./verdict-line.js";
import { createCard } from "./card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK data loaded from contracts
const spPath = resolve(process.cwd(), "../contracts/annotation_search_pick.example.json");
const exPath = resolve(process.cwd(), "../contracts/annotation.example.json");

const spExample = JSON.parse(readFileSync(spPath, "utf-8")); // MOCK
const exExample = JSON.parse(readFileSync(exPath, "utf-8")); // MOCK

// SP = { sources, provenance } from annotation_search_pick.example.json
// d1: kind "paper_abstract", url "https://doi.org/10.5555/mock.0001", edge reader→d1 search_pick
const SP: CardChain = { sources: spExample.sources, provenance: spExample.provenance };

// F1 = first finding of SP
const F1: Finding = spExample.claims[0].findings[0] as Finding;

// C1 = { verdict, relative_to } of SP's claim
const C1: CardClaim = { verdict: spExample.claims[0].verdict, relative_to: spExample.claims[0].relative_to };

// EX = { sources, provenance } from annotation.example.json
// edges: post→d1, d1→d2
const EX: CardChain = { sources: exExample.sources, provenance: exExample.provenance };

// E1 = first finding of EX
const E1: Finding = exExample.claims[0].findings[0] as Finding;

// CX = { verdict, relative_to } of EX's claim
const CX: CardClaim = { verdict: exExample.claims[0].verdict, relative_to: exExample.claims[0].relative_to };

function makeDoc(): Document {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

// ── Which sources were picked ─────────────────────────────────────────────────

test("pickedFromSearch: pickedFromSearch('d1', SP) is true", () => {
  assert.equal(pickedFromSearch("d1", SP), true);
});

test("pickedFromSearch: pickedFromSearch('d1', EX) is false", () => {
  assert.equal(pickedFromSearch("d1", EX), false);
});

test("pickedFromSearch: pickedFromSearch('d2', EX) is false", () => {
  assert.equal(pickedFromSearch("d2", EX), false);
});

test("pickedFromSearch: edge from=post basis=search_pick gives false (not from reader)", () => {
  // MOCK chain whose only edge is { from: "post", to: "d1", basis: "search_pick" }
  const mockChain: CardChain = {
    sources: SP.sources,
    provenance: [{ from: "post", to: "d1", basis: "search_pick" }],
  };
  assert.equal(pickedFromSearch("d1", mockChain), false);
});

test("pickedFromSearch: null before valid reader edge gives true without throwing", () => {
  // MOCK chain whose provenance holds null before a valid reader edge
  const mockChain = {
    sources: SP.sources,
    provenance: [null, { from: "reader", to: "d1", basis: "search_pick" }],
  } as unknown as CardChain;
  assert.doesNotThrow(() => {
    assert.equal(pickedFromSearch("d1", mockChain), true);
  });
});

// ── The lines ─────────────────────────────────────────────────────────────────

test("originLine: for F1 of SP, originLine is READER_PICK_TEXT", () => {
  assert.equal(originLine(F1, SP), READER_PICK_TEXT);
  assert.equal(originLine(F1, SP), "Source chosen by you from search results \u2014 the post did not link it.");
});

test("basisLine: for F1 of SP (kind paper_abstract), basisLine is ABSTRACT_ONLY_TEXT", () => {
  assert.equal(basisLine(F1, SP), ABSTRACT_ONLY_TEXT);
  assert.equal(basisLine(F1, SP), "Compared with the study's abstract only, not the full paper.");
});

test("basisLine: with SP d1 changed to kind paper_full_text, basisLine is null", () => {
  // MOCK copy of SP with d1 kind changed to paper_full_text
  const mockSP: CardChain = {
    sources: [{ ...SP.sources[0]!, kind: "paper_full_text" }],
    provenance: SP.provenance,
  };
  assert.equal(originLine(F1, mockSP), READER_PICK_TEXT);
  assert.equal(basisLine(F1, mockSP), null);
});

test("originLine: for E1 of EX, originLine is null", () => {
  assert.equal(originLine(E1, EX), null);
});

test("basisLine: for E1 of EX, basisLine is null", () => {
  assert.equal(basisLine(E1, EX), null);
});

test("originLine: for second finding of EX, originLine is null", () => {
  const f2: Finding = exExample.claims[0].findings[1] as Finding;
  assert.equal(originLine(f2, EX), null);
});

test("basisLine: for second finding of EX, basisLine is null", () => {
  const f2: Finding = exExample.claims[0].findings[1] as Finding;
  assert.equal(basisLine(f2, EX), null);
});

// ── The names ─────────────────────────────────────────────────────────────────

test("sourceNames: sourceNames(['d1'], SP) is ['the study you picked']", () => {
  assert.deepEqual(sourceNames(["d1"], SP), [PICKED_SOURCE_NAME]);
  assert.deepEqual(sourceNames(["d1"], SP), ["the study you picked"]);
});

test("verdictLine: verdictLine(C1, SP) is 'Claim not established by the study you picked'", () => {
  assert.equal(verdictLine(C1, SP), "Claim not established by the study you picked");
  assert.equal(verdictLine({ verdict: "not_established", relative_to: ["d1"] }, SP), "Claim not established by " + PICKED_SOURCE_NAME);
});

test("sourceNames: sourceNames(['d1', 'd2'], EX) is still ['news.example', 'journal.example']", () => {
  assert.deepEqual(sourceNames(["d1", "d2"], EX), ["news.example", "journal.example"]);
});

test("verdictLine: verdictLine(CX, EX) is still 'Claim not established by journal.example'", () => {
  assert.equal(verdictLine(CX, EX), "Claim not established by journal.example");
});

// ── The card for a picked source ──────────────────────────────────────────────

test("Card for SP: has [data-ieh-origin] with READER_PICK_TEXT and [data-ieh-basis] with ABSTRACT_ONLY_TEXT", () => {
  const doc = makeDoc();
  const card = createCard(F1, doc, undefined, SP, C1);
  const shadow = card.shadowRoot!;

  const originEls = shadow.querySelectorAll("[data-ieh-origin]");
  assert.equal(originEls.length, 1, "exactly one [data-ieh-origin]");
  assert.equal(originEls[0]!.textContent, READER_PICK_TEXT);

  const basisEls = shadow.querySelectorAll("[data-ieh-basis]");
  assert.equal(basisEls.length, 1, "exactly one [data-ieh-basis]");
  assert.equal(basisEls[0]!.textContent, ABSTRACT_ONLY_TEXT);
});

test("Card for SP: has no [data-ieh-chain] and no [data-ieh-lost-hop]", () => {
  const doc = makeDoc();
  const card = createCard(F1, doc, undefined, SP, C1);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 0, "no [data-ieh-lost-hop]");
});

test("Card for SP: [data-ieh-verdict] text is 'Claim not established by the study you picked'", () => {
  const doc = makeDoc();
  const card = createCard(F1, doc, undefined, SP, C1);
  const shadow = card.shadowRoot!;

  const verdictEl = shadow.querySelector("[data-ieh-verdict]");
  assert.ok(verdictEl !== null, "verdict element exists");
  assert.equal(verdictEl!.textContent, "Claim not established by the study you picked");
});

test("Card for SP: .card-body children in order: card-quotes, card-verdict, card-origin, card-basis, card-note", () => {
  const doc = makeDoc();
  const card = createCard(F1, doc, undefined, SP, C1);
  const shadow = card.shadowRoot!;

  const body = shadow.querySelector(".card-body");
  assert.ok(body !== null, ".card-body exists");
  const children = Array.from(body!.children).map((c) => (c as Element).className);

  assert.equal(children[0], "card-quotes",  "first child is card-quotes");
  assert.equal(children[1], "card-verdict", "second child is card-verdict");
  assert.equal(children[2], "card-origin",  "third child is card-origin");
  assert.equal(children[3], "card-basis",   "fourth child is card-basis");
  assert.equal(children[4], "card-note",    "fifth child is card-note");
  assert.equal(children.length, 5,          "exactly 5 children");
});

// ── No new link ───────────────────────────────────────────────────────────────

test("No new link: card with SP has exactly one <a> element (the [data-ieh-open] link) with doi.org href", () => {
  const doc = makeDoc();
  const noteOpts = {
    sourceUrl: "https://doi.org/10.5555/mock.0001",
    copy: () => Promise.resolve(),
  };
  const card = createCard(F1, doc, noteOpts, SP, C1);
  const shadow = card.shadowRoot!;

  const links = shadow.querySelectorAll("a");
  assert.equal(links.length, 1, "exactly one <a> element");
  assert.equal(links[0]!.getAttribute("data-ieh-open"), "", "it is [data-ieh-open]");
  assert.ok(
    (links[0]!.getAttribute("href") ?? "").startsWith("https://doi.org/10.5555/mock.0001"),
    "href starts with doi.org link",
  );
});

// ── A linked source is unchanged ──────────────────────────────────────────────

test("Linked source unchanged: createCard(E1, doc, undefined, EX, CX) has no [data-ieh-origin] and no [data-ieh-basis]", () => {
  const doc = makeDoc();
  const card = createCard(E1, doc, undefined, EX, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-origin]").length, 0, "no [data-ieh-origin]");
  assert.equal(shadow.querySelectorAll("[data-ieh-basis]").length, 0, "no [data-ieh-basis]");
});

test("Linked source unchanged: createCard(E1, doc, undefined, EX, CX) still has one [data-ieh-chain]", () => {
  const doc = makeDoc();
  const card = createCard(E1, doc, undefined, EX, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "one [data-ieh-chain]");
});

// ── The style ─────────────────────────────────────────────────────────────────

test("Style: card <style> contains .card-origin and .card-basis and no gradient", () => {
  const doc = makeDoc();
  const card = createCard(F1, doc, undefined, SP, C1);
  const shadow = card.shadowRoot!;

  const styleEl = shadow.querySelector("style");
  assert.ok(styleEl !== null, "style element exists");
  const styleText = styleEl!.textContent ?? "";

  assert.ok(styleText.includes(".card-origin"), ".card-origin rule present");
  assert.ok(styleText.includes(".card-basis"), ".card-basis rule present");
  assert.ok(!styleText.includes("gradient"), "no gradient");
});
