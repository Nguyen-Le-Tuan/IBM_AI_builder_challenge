import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  LOST_AT_POST,
  LOST_AT_ARTICLE,
  LOST_AT_POST_TEXT,
  LOST_AT_ARTICLE_TEXT,
  MAX_CHAIN_STEPS,
  hostOf,
  chainSteps,
  chainText,
  lostHopText,
  type CardChain,
} from "./provenance-strip.js";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding, SourceDoc, ProvenanceEdge } from "../shared/annotation.js";

// MOCK data loaded from contracts/annotation.example.json
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

// EX = { sources, provenance } from the contract
// d1 = https://news.example/coffee-study (published 2026-11-08)
// d2 = https://journal.example/abs/123   (published 2026-10-29)
// edges: post→d1, d1→d2
const EX: CardChain = { sources: example.sources, provenance: example.provenance };

// MOCK finding F — color "changed", verified, no lost_at_hop
const F: Finding = {
  type: "test",
  color: "changed",
  post_span: { start: 0, end: 1 },
  source_doc: "d1",
  source_quote: "MOCK source quote",
  source_quote_verified: true,
  post_quote: "MOCK post quote",
};

function makeDoc(): Document {
  const window = new Window();
  return window.document as unknown as Document;
}

// ── hostOf ────────────────────────────────────────────────────────────────────

test("hostOf: https://news.example/coffee-study → news.example", () => {
  assert.equal(hostOf("https://news.example/coffee-study"), "news.example");
});

test("hostOf: http://127.0.0.1:8200/coffee-news.html → 127.0.0.1", () => {
  assert.equal(hostOf("http://127.0.0.1:8200/coffee-news.html"), "127.0.0.1");
});

test("hostOf: 'not a url' → 'not a url' unchanged", () => {
  assert.equal(hostOf("not a url"), "not a url");
});

// ── chainSteps / chainText on EX ──────────────────────────────────────────────

test("chainText(chainSteps(EX)) is the full two-hop chain", () => {
  const steps = chainSteps(EX);
  assert.deepEqual(steps.map((s) => s.doc_id), ["d1", "d2"]);
  assert.equal(
    chainText(steps),
    "Post \u2192 news.example (2026-11-08) \u2192 journal.example (2026-10-29)",
  );
});

// ── Shorter chains ─────────────────────────────────────────────────────────────

test("only edge post→d1: text is Post → news.example (2026-11-08)", () => {
  const chain: CardChain = {
    sources: EX.sources,
    provenance: [{ from: "post", to: "d1", basis: "post_link" }],
  };
  assert.equal(
    chainText(chainSteps(chain)),
    "Post \u2192 news.example (2026-11-08)",
  );
});

test("both published_at empty: no dates in chain text", () => {
  const sources: SourceDoc[] = [
    { doc_id: "d1", url: "https://news.example/coffee-study", kind: "news_article", published_at: "" },
    { doc_id: "d2", url: "https://journal.example/abs/123", kind: "paper_abstract", published_at: "" },
  ];
  const chain: CardChain = { sources, provenance: EX.provenance };
  assert.equal(
    chainText(chainSteps(chain)),
    "Post \u2192 news.example \u2192 journal.example",
  );
});

test("no edge from post: steps are [] and chainText is ''", () => {
  const chain: CardChain = {
    sources: EX.sources,
    provenance: [{ from: "d1", to: "d2", basis: "hyperlink" }],
  };
  const steps = chainSteps(chain);
  assert.equal(steps.length, 0);
  assert.equal(chainText(steps), "");
});

// ── Only observed and known steps ─────────────────────────────────────────────

test("edge post→d9 (no source) skipped, then post→d1 and d1→d2: steps are [d1, d2]", () => {
  const chain: CardChain = {
    sources: EX.sources,
    provenance: [
      { from: "post", to: "d9", basis: "unknown" },
      { from: "post", to: "d1", basis: "post_link" },
      { from: "d1", to: "d2", basis: "hyperlink" },
    ],
  };
  assert.deepEqual(chainSteps(chain).map((s) => s.doc_id), ["d1", "d2"]);
});

test("edges post→d1, post→d2, d1→d2: first matching edge wins, steps are [d1, d2]", () => {
  const chain: CardChain = {
    sources: EX.sources,
    provenance: [
      { from: "post", to: "d1", basis: "post_link" },
      { from: "post", to: "d2", basis: "other" },
      { from: "d1", to: "d2", basis: "hyperlink" },
    ],
  };
  assert.deepEqual(chainSteps(chain).map((s) => s.doc_id), ["d1", "d2"]);
});

test("self-loop d1→d1 is skipped, still reaches d2: steps are [d1, d2]", () => {
  const chain: CardChain = {
    sources: EX.sources,
    provenance: [
      { from: "post", to: "d1", basis: "post_link" },
      { from: "d1", to: "d1", basis: "loop" },
      { from: "d1", to: "d2", basis: "hyperlink" },
    ],
  };
  assert.deepEqual(chainSteps(chain).map((s) => s.doc_id), ["d1", "d2"]);
});

test("three-hop chain is capped at MAX_CHAIN_STEPS (2)", () => {
  const sources: SourceDoc[] = [
    { doc_id: "d1", url: "https://news.example/coffee-study", kind: "news_article", published_at: "2026-11-08" },
    { doc_id: "d2", url: "https://journal.example/abs/123", kind: "paper_abstract", published_at: "2026-10-29" },
    { doc_id: "d3", url: "https://extra.example/d3", kind: "other", published_at: "2026-10-01" },
  ];
  const chain: CardChain = {
    sources,
    provenance: [
      { from: "post", to: "d1", basis: "post_link" },
      { from: "d1", to: "d2", basis: "hyperlink" },
      { from: "d2", to: "d3", basis: "hyperlink" },
    ],
  };
  const steps = chainSteps(chain);
  assert.equal(steps.length, MAX_CHAIN_STEPS);
  assert.deepEqual(steps.map((s) => s.doc_id), ["d1", "d2"]);
});

test("chainSteps leaves EX unchanged (JSON.stringify before and after)", () => {
  const before = JSON.stringify(EX);
  chainSteps(EX);
  const after = JSON.stringify(EX);
  assert.equal(before, after);
});

// ── lostHopText ───────────────────────────────────────────────────────────────

test("lostHopText: LOST_AT_POST → LOST_AT_POST_TEXT", () => {
  const f: Finding = { ...F, lost_at_hop: LOST_AT_POST };
  assert.equal(lostHopText(f), LOST_AT_POST_TEXT);
});

test("lostHopText: LOST_AT_ARTICLE → LOST_AT_ARTICLE_TEXT", () => {
  const f: Finding = { ...F, lost_at_hop: LOST_AT_ARTICLE };
  assert.equal(lostHopText(f), LOST_AT_ARTICLE_TEXT);
});

test("lostHopText: no lost_at_hop → null", () => {
  assert.equal(lostHopText(F), null);
});

test("lostHopText: ASCII arrow 'd1->post' → null", () => {
  const f: Finding = { ...F, lost_at_hop: "d1->post" };
  assert.equal(lostHopText(f), null);
});

test("lostHopText: 'post→d1' → null", () => {
  const f: Finding = { ...F, lost_at_hop: "post\u2192d1" };
  assert.equal(lostHopText(f), null);
});

// ── The strip in the card ─────────────────────────────────────────────────────

test("createCard(F, doc, undefined, EX): one [data-ieh-chain], no [data-ieh-lost-hop], body starts card-quotes, card-chain", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "exactly one [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 0, "no [data-ieh-lost-hop]");

  const chainEl = shadow.querySelector("[data-ieh-chain]");
  assert.equal(
    chainEl!.textContent,
    "Post \u2192 news.example (2026-11-08) \u2192 journal.example (2026-10-29)",
  );

  const body = shadow.querySelector(".card-body");
  const children = body!.children;
  assert.equal(children[0]!.className, "card-quotes", "first child is card-quotes");
  assert.equal(children[1]!.className, "card-chain", "second child is card-chain");
});

// ── The lost hop in the card ──────────────────────────────────────────────────

test("createCard(F2, doc, undefined, EX): card-quotes, card-chain, card-lost-hop, card-note order", () => {
  const doc = makeDoc();
  const F2: Finding = { ...F, lost_at_hop: LOST_AT_ARTICLE, explanation: "MOCK explanation" };
  const card = createCard(F2, doc, undefined, EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 1, "exactly one [data-ieh-lost-hop]");
  assert.equal(shadow.querySelector("[data-ieh-lost-hop]")!.textContent, LOST_AT_ARTICLE_TEXT);

  const body = shadow.querySelector(".card-body");
  const children = body!.children;
  assert.equal(children[0]!.className, "card-quotes",   "first child is card-quotes");
  assert.equal(children[1]!.className, "card-chain",    "second child is card-chain");
  assert.equal(children[2]!.className, "card-lost-hop", "third child is card-lost-hop");
  assert.equal(children[3]!.className, "card-note",     "fourth child is card-note");
});

test("createCard(F2, doc) without chain: card-quotes then card-lost-hop (no card-chain)", () => {
  const doc = makeDoc();
  const F2: Finding = { ...F, lost_at_hop: LOST_AT_ARTICLE, explanation: "MOCK explanation" };
  const card = createCard(F2, doc);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 1, "one [data-ieh-lost-hop]");

  const body = shadow.querySelector(".card-body");
  const children = body!.children;
  assert.equal(children[0]!.className, "card-quotes",   "first child is card-quotes");
  assert.equal(children[1]!.className, "card-lost-hop", "second child is card-lost-hop");
});

// ── Order with the copy button ────────────────────────────────────────────────

test("with note + EX: body children are card-quotes, card-chain, then card-note, then card-actions last", () => {
  const doc = makeDoc();
  // F has explanation undefined, context_note undefined — so card-note won't appear from that
  // Need a finding with explanation to get card-note, plus verified+sourceUrl for card-actions
  const FNote: Finding = {
    ...F,
    explanation: "MOCK note text",
  };
  const copyFn = (_text: string): Promise<void> => Promise.resolve();
  const note = { sourceUrl: "https://news.example/coffee-study", copy: copyFn };
  const card = createCard(FNote, doc, note, EX);
  const shadow = card.shadowRoot!;

  const body = shadow.querySelector(".card-body");
  const children = body!.children;
  const classNames = Array.from(children).map((c) => (c as Element).className);

  assert.equal(classNames[0], "card-quotes", "first: card-quotes");
  assert.equal(classNames[1], "card-chain",   "second: card-chain");
  // card-note is somewhere between chain and actions
  const actionsIdx = classNames.indexOf("card-actions");
  assert.ok(actionsIdx === classNames.length - 1, "card-actions is last");
  assert.ok(actionsIdx > 1, "card-actions comes after card-chain");
});

// ── No strip ─────────────────────────────────────────────────────────────────

test("createCard(F, doc) has no [data-ieh-chain] and no [data-ieh-lost-hop]", () => {
  const doc = makeDoc();
  const card = createCard(F, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 0, "no [data-ieh-lost-hop]");
});

test("createCard(F, doc, undefined, { sources: [], provenance: [] }) has no strip elements", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, { sources: [], provenance: [] });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-lost-hop]").length, 0, "no [data-ieh-lost-hop]");
});

// ── Through the controller ─────────────────────────────────────────────────────

const ANCHOR = { left: 0, top: 100, right: 100, bottom: 120 };
const POINTER = { x: 50, y: 110 };

test("controller show(F, anchor, pointer, undefined, EX): one [data-ieh-chain], no [data-ieh-copy]", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "";
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, undefined, EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "one [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

test("controller show(F, anchor, pointer) no chain, no copy", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "";
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 0, "no [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

test("controller show(F, anchor, pointer, sourceUrl, EX): one [data-ieh-chain] and one [data-ieh-copy]", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "";
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, "https://news.example/coffee-study", EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "one [data-ieh-chain]");
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 1, "one [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});

// ── Nothing stored or sent ────────────────────────────────────────────────────

test("provenance-strip.ts contains none of the forbidden identifiers", () => {
  const src = readFileSync(resolve(process.cwd(), "src/card/provenance-strip.ts"), "utf-8");
  const forbidden = ["localStorage", "sessionStorage", "indexedDB", "chrome.storage", "fetch(", "console."];
  for (const word of forbidden) {
    assert.equal(src.includes(word), false, `provenance-strip.ts must not contain "${word}"`);
  }
});
