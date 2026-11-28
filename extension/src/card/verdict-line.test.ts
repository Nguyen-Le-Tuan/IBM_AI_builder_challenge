import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import { type CardChain } from "./provenance-strip.js";
import { type CardClaim, sourceNames, verdictLine } from "./verdict-line.js";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding, SourceDoc } from "../shared/annotation.js";

// MOCK data loaded from contracts/annotation.example.json
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

// EX = { sources, provenance } from the contract
// d1 = https://news.example/coffee-study
// d2 = https://journal.example/abs/123
const EX: CardChain = { sources: example.sources, provenance: example.provenance };

// CX = claims[0]: verdict "not_established", relative_to ["d2"]
const CX: CardClaim = { verdict: example.claims[0].verdict, relative_to: example.claims[0].relative_to };

// MOCK fixture chain FX — both sources on 127.0.0.1
const FX: CardChain = {
  sources: [
    { doc_id: "d1", url: "http://127.0.0.1:8200/coffee-news.html", kind: "web_page", published_at: "2026-11-08" },
    { doc_id: "d2", url: "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee", kind: "web_page", published_at: "2026-10-29" },
  ],
  provenance: [
    { from: "post", to: "d1", basis: "post_link" },
    { from: "d1", to: "d2", basis: "hyperlink" },
  ],
};

// MOCK finding F
const F: Finding = {
  type: "test",
  color: "changed",
  post_span: { start: 0, end: 1 },
  source_doc: "d1",
  source_quote: "MOCK source quote",
  source_quote_verified: true,
  post_quote: "MOCK post quote",
};

function claim(v: string, ids: string[]): CardClaim {
  return { verdict: v, relative_to: ids };
}

function makeDoc(): Document {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

// ── The contract example ──────────────────────────────────────────────────────

test("The contract example: verdictLine(CX, EX) is 'Claim not established by journal.example'", () => {
  assert.equal(verdictLine(CX, EX), "Claim not established by journal.example");
});

// ── Each verdict ──────────────────────────────────────────────────────────────

test("Each verdict: supported", () => {
  assert.equal(
    verdictLine(claim("supported", ["d1", "d2"]), EX),
    "Claim supported by news.example, journal.example",
  );
});

test("Each verdict: contradicted", () => {
  assert.equal(
    verdictLine(claim("contradicted", ["d1", "d2"]), EX),
    "Claim contradicted by news.example, journal.example",
  );
});

test("Each verdict: not_established with d1 and d2", () => {
  assert.equal(
    verdictLine(claim("not_established", ["d1", "d2"]), EX),
    "Claim not established by news.example, journal.example",
  );
});

test("Each verdict: conflicting", () => {
  assert.equal(
    verdictLine(claim("conflicting", ["d1", "d2"]), EX),
    "Sources conflict on this claim: news.example, journal.example",
  );
});

// ── Any other verdict ─────────────────────────────────────────────────────────

test("Any other verdict: 'unknown' gives ''", () => {
  assert.equal(verdictLine(claim("unknown", ["d2"]), EX), "");
});

test("Any other verdict: '' gives ''", () => {
  assert.equal(verdictLine(claim("", ["d2"]), EX), "");
});

test("Any other verdict: 'Supported' gives ''", () => {
  assert.equal(verdictLine(claim("Supported", ["d2"]), EX), "");
});

test("Any other verdict: 'not established' gives ''", () => {
  assert.equal(verdictLine(claim("not established", ["d2"]), EX), "");
});

// ── One host ──────────────────────────────────────────────────────────────────

test("One host: verdictLine(claim('not_established', ['d2']), FX) uses path segment", () => {
  assert.equal(
    verdictLine(claim("not_established", ["d2"]), FX),
    "Claim not established by 127.0.0.1/coffee-abstract.html",
  );
});

test("One host: verdictLine(claim('contradicted', ['d1', 'd2']), FX) uses path segment for both", () => {
  assert.equal(
    verdictLine(claim("contradicted", ["d1", "d2"]), FX),
    "Claim contradicted by 127.0.0.1/coffee-news.html, 127.0.0.1/coffee-abstract.html",
  );
});

// ── No path part ──────────────────────────────────────────────────────────────

test("No path part: d1 at root path falls back to host only", () => {
  const fxRootD1: CardChain = {
    sources: [
      { doc_id: "d1", url: "http://127.0.0.1:8200/", kind: "web_page", published_at: "2026-11-08" },
      { doc_id: "d2", url: "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee", kind: "web_page", published_at: "2026-10-29" },
    ],
    provenance: FX.provenance,
  };
  assert.equal(
    verdictLine(claim("not_established", ["d1", "d2"]), fxRootD1),
    "Claim not established by 127.0.0.1, 127.0.0.1/coffee-abstract.html",
  );
});

// ── Sources left out ──────────────────────────────────────────────────────────

test("Sources left out: id not in sources gives ''", () => {
  assert.equal(verdictLine(claim("not_established", ["d9"]), EX), "");
});

test("Sources left out: empty ids gives ''", () => {
  assert.equal(verdictLine(claim("not_established", []), EX), "");
});

test("Sources left out: d9 ignored, d2 found", () => {
  assert.equal(
    verdictLine(claim("not_established", ["d9", "d2"]), EX),
    "Claim not established by journal.example",
  );
});

test("Sources left out: empty sources array gives ''", () => {
  const emptySourcesChain: CardChain = { sources: [], provenance: EX.provenance };
  assert.equal(verdictLine(CX, emptySourcesChain), "");
});

// ── Each name once ────────────────────────────────────────────────────────────

test("Each name once: duplicate id gives one name", () => {
  assert.equal(
    verdictLine(claim("not_established", ["d2", "d2"]), EX),
    "Claim not established by journal.example",
  );
});

test("Each name once: d2 and d3 same url, sourceNames deduplicates", () => {
  const d3: SourceDoc = { doc_id: "d3", url: "https://journal.example/abs/123", kind: "paper_abstract", published_at: "" };
  const chainWithD3: CardChain = { sources: [...EX.sources, d3], provenance: EX.provenance };
  // d2 and d3 share the same host (journal.example) and same path → journal.example/123
  const names = sourceNames(["d2", "d3"], chainWithD3);
  assert.deepEqual(names, ["journal.example/123"]);
});

// ── The first source with the id ──────────────────────────────────────────────

test("First source with the id is used, duplicate doc_id ignored", () => {
  const extra: SourceDoc = { doc_id: "d2", url: "https://other.example/x", kind: "web_page", published_at: "" };
  const chainWithExtra: CardChain = { sources: [...EX.sources, extra], provenance: EX.provenance };
  const names = sourceNames(["d2"], chainWithExtra);
  assert.deepEqual(names, ["journal.example"]);
});

// ── No throw ──────────────────────────────────────────────────────────────────

test("No throw: relative_to is a string gives ''", () => {
  const bad = { verdict: "not_established", relative_to: "d2" } as unknown as CardClaim;
  assert.doesNotThrow(() => {
    const result = verdictLine(bad, EX);
    assert.equal(result, "");
  });
});

test("No throw: relative_to is null gives ''", () => {
  const bad = { verdict: "not_established", relative_to: null } as unknown as CardClaim;
  assert.doesNotThrow(() => {
    const result = verdictLine(bad, EX);
    assert.equal(result, "");
  });
});

test("No throw: relative_to is missing gives ''", () => {
  const bad = { verdict: "not_established" } as unknown as CardClaim;
  assert.doesNotThrow(() => {
    const result = verdictLine(bad, EX);
    assert.equal(result, "");
  });
});

// ── Input unchanged ───────────────────────────────────────────────────────────

test("Input unchanged: EX and CX not mutated by verdictLine", () => {
  const exBefore = JSON.stringify(EX);
  const cxBefore = JSON.stringify(CX);
  verdictLine(CX, EX);
  sourceNames(["d1", "d2"], EX);
  assert.equal(JSON.stringify(EX), exBefore);
  assert.equal(JSON.stringify(CX), cxBefore);
});

// ── In the card ───────────────────────────────────────────────────────────────

test("In the card: createCard(F, doc, undefined, EX, CX) has one [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-verdict]").length, 1, "exactly one [data-ieh-verdict]");

  const verdictEl = shadow.querySelector("[data-ieh-verdict]");
  assert.ok(verdictEl !== null, "verdict element exists");
  assert.equal(verdictEl!.tagName, "P", "tagName is P");
  assert.equal(verdictEl!.className, "card-verdict", "class is card-verdict");
  assert.equal(verdictEl!.textContent, "Claim not established by journal.example", "text content");

  const prevSib = verdictEl!.previousElementSibling;
  assert.ok(prevSib !== null, "has previousElementSibling");
  assert.ok(prevSib!.className === "card-quotes", "previousElementSibling is .card-quotes");

  const nextSib = verdictEl!.nextElementSibling;
  assert.ok(nextSib !== null, "has nextElementSibling");
  assert.ok(nextSib!.getAttribute("data-ieh-chain") === "", "nextElementSibling is [data-ieh-chain]");
});

// ── No line ───────────────────────────────────────────────────────────────────

test("No line: createCard without claim has no [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX);
  assert.equal(card.shadowRoot!.querySelectorAll("[data-ieh-verdict]").length, 0);
});

test("No line: createCard without chain has no [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, undefined, CX);
  assert.equal(card.shadowRoot!.querySelectorAll("[data-ieh-verdict]").length, 0);
});

test("No line: createCard with unknown verdict has no [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX, claim("unknown", ["d2"]));
  assert.equal(card.shadowRoot!.querySelectorAll("[data-ieh-verdict]").length, 0);
});

test("No line: createCard with unknown source id has no [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX, claim("not_established", ["d9"]));
  assert.equal(card.shadowRoot!.querySelectorAll("[data-ieh-verdict]").length, 0);
});

// ── Without a chain line ──────────────────────────────────────────────────────

test("Without a chain line: empty provenance still shows verdict, no chain", () => {
  const doc = makeDoc();
  const noProvChain: CardChain = { sources: EX.sources, provenance: [] };
  const card = createCard(F, doc, undefined, noProvChain, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-verdict]").length, 1, "one [data-ieh-verdict]");
  assert.equal(shadow.querySelector("[data-ieh-verdict]")!.textContent, "Claim not established by journal.example");
  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
});

// ── Through the controller ────────────────────────────────────────────────────

const ANCHOR = { left: 0, top: 100, right: 100, bottom: 120 };
const POINTER = { x: 50, y: 110 };

test("Controller: show with undefined sourceUrl + EX + CX gives one [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, undefined, EX, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-verdict]").length, 1, "one [data-ieh-verdict]");
  assert.equal(shadow.querySelector("[data-ieh-verdict]")!.textContent, "Claim not established by journal.example");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

test("Controller: show with sourceUrl + EX + CX gives one [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, "https://news.example/coffee-study", EX, CX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-verdict]").length, 1, "one [data-ieh-verdict]");
  assert.equal(shadow.querySelector("[data-ieh-verdict]")!.textContent, "Claim not established by journal.example");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

test("Controller: show without claim gives no [data-ieh-verdict]", () => {
  const doc = makeDoc();
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, undefined, EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-verdict]").length, 0, "no [data-ieh-verdict]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

// ── The style ─────────────────────────────────────────────────────────────────

test("The style: shadow root contains .card-verdict rule", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX, CX);
  const shadow = card.shadowRoot!;
  const styleEl = shadow.querySelector("style");
  assert.ok(styleEl !== null, "style element exists");
  const styleText = styleEl!.textContent ?? "";

  assert.ok(styleText.includes(".card-verdict {"), ".card-verdict rule exists");

  // Extract the rule block from .card-verdict { to the next }
  const ruleStart = styleText.indexOf(".card-verdict {");
  const ruleEnd = styleText.indexOf("}", ruleStart);
  const ruleBlock = styleText.slice(ruleStart, ruleEnd + 1);

  assert.ok(ruleBlock.includes("color: var(--card-text)"), "rule contains color: var(--card-text)");
  assert.ok(!ruleBlock.includes("gradient"), "no gradient");
  assert.ok(!ruleBlock.includes("shadow"), "no shadow");
  assert.ok(!ruleBlock.includes("animation"), "no animation");
  assert.ok(!ruleBlock.includes("transition"), "no transition");
  assert.ok(!ruleBlock.includes("background"), "no background");
});

// ── Nothing stored or sent ────────────────────────────────────────────────────

test("Nothing stored or sent: verdict-line.ts contains no forbidden APIs", () => {
  const srcPath = resolve(process.cwd(), "src/card/verdict-line.ts");
  const src = readFileSync(srcPath, "utf-8");

  const forbidden = ["localStorage", "sessionStorage", "indexedDB", "chrome.", "fetch(", "console."];
  for (const term of forbidden) {
    assert.ok(!src.includes(term), `verdict-line.ts must not contain '${term}'`);
  }
});
