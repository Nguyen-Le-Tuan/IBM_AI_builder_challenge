import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  chainSteps,
  chainText,
  lastPathSegment,
  chainLine,
  type CardChain,
} from "./provenance-strip.js";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding, SourceDoc } from "../shared/annotation.js";

// MOCK data loaded from contracts/annotation.example.json
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

// EX = { sources, provenance } from the contract
// d1 = https://news.example/coffee-study (published 2026-11-08)
// d2 = https://journal.example/abs/123   (published 2026-10-29)
// edges: post→d1, d1→d2
const EX: CardChain = { sources: example.sources, provenance: example.provenance };

// MOCK fixture chain FX — both sources on 127.0.0.1
// d1 = http://127.0.0.1:8200/coffee-news.html (published 2026-11-08)
// d2 = http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee (published 2026-10-29)
// edges: post→d1 (post_link), d1→d2 (hyperlink)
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
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

// ── lastPathSegment ───────────────────────────────────────────────────────────

test("lastPathSegment: coffee-news.html", () => {
  assert.equal(lastPathSegment("http://127.0.0.1:8200/coffee-news.html"), "coffee-news.html");
});

test("lastPathSegment: coffee-abstract.html (strips query string)", () => {
  assert.equal(lastPathSegment("http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee"), "coffee-abstract.html");
});

test("lastPathSegment: 123 from path with trailing slash", () => {
  assert.equal(lastPathSegment("https://journal.example/abs/123/"), "123");
});

test("lastPathSegment: 'a' ignoring fragment", () => {
  assert.equal(lastPathSegment("https://news.example/a#part/b"), "a");
});

test("lastPathSegment: percent-encoded filename stays encoded", () => {
  assert.equal(lastPathSegment("https://news.example/caf%C3%A9.html"), "caf%C3%A9.html");
});

test("lastPathSegment: empty path gives ''", () => {
  assert.equal(lastPathSegment("https://news.example/"), "");
});

test("lastPathSegment: no path gives ''", () => {
  assert.equal(lastPathSegment("https://news.example"), "");
});

test("lastPathSegment: not a url gives ''", () => {
  assert.equal(lastPathSegment("not a url"), "");
});

// ── chainLine: one host (FX) ──────────────────────────────────────────────────

test("One host: chainLine(FX) shows path segments for both steps", () => {
  assert.equal(
    chainLine(FX),
    "Post \u2192 127.0.0.1/coffee-news.html (2026-11-08) \u2192 127.0.0.1/coffee-abstract.html (2026-10-29)",
  );
});

// ── chainText unchanged by this task ─────────────────────────────────────────

test("chainText unchanged: chainText(chainSteps(FX)) still uses host only", () => {
  assert.equal(
    chainText(chainSteps(FX)),
    "Post \u2192 127.0.0.1 (2026-11-08) \u2192 127.0.0.1 (2026-10-29)",
  );
});

// ── chainLine: different hosts (EX) ──────────────────────────────────────────

test("Different hosts: chainLine(EX) shows host only, no path segments", () => {
  assert.equal(
    chainLine(EX),
    "Post \u2192 news.example (2026-11-08) \u2192 journal.example (2026-10-29)",
  );
});

// ── No dates ──────────────────────────────────────────────────────────────────

test("No dates: both published_at empty, chainLine shows path segments without dates", () => {
  const fxNoDates: CardChain = {
    sources: [
      { doc_id: "d1", url: "http://127.0.0.1:8200/coffee-news.html", kind: "web_page", published_at: "" },
      { doc_id: "d2", url: "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee", kind: "web_page", published_at: "" },
    ],
    provenance: FX.provenance,
  };
  assert.equal(
    chainLine(fxNoDates),
    "Post \u2192 127.0.0.1/coffee-news.html \u2192 127.0.0.1/coffee-abstract.html",
  );
});

// ── No path segment ───────────────────────────────────────────────────────────

test("No path segment: d1 at root path falls back to host only", () => {
  const fxRootD1: CardChain = {
    sources: [
      { doc_id: "d1", url: "http://127.0.0.1:8200/", kind: "web_page", published_at: "2026-11-08" },
      { doc_id: "d2", url: "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee", kind: "web_page", published_at: "2026-10-29" },
    ],
    provenance: FX.provenance,
  };
  assert.equal(
    chainLine(fxRootD1),
    "Post \u2192 127.0.0.1 (2026-11-08) \u2192 127.0.0.1/coffee-abstract.html (2026-10-29)",
  );
});

// ── One step or none ──────────────────────────────────────────────────────────

test("One step (post→d1 only): chainLine shows single hop", () => {
  const fxOneStep: CardChain = {
    sources: FX.sources,
    provenance: [{ from: "post", to: "d1", basis: "post_link" }],
  };
  assert.equal(
    chainLine(fxOneStep),
    "Post \u2192 127.0.0.1 (2026-11-08)",
  );
});

test("No step (d1→d2 only, no post edge): chainLine gives ''", () => {
  const fxNoStart: CardChain = {
    sources: FX.sources,
    provenance: [{ from: "d1", to: "d2", basis: "hyperlink" }],
  };
  assert.equal(chainLine(fxNoStart), "");
});

// ── The source that chainSteps used ───────────────────────────────────────────

test("Third source for d2 ignored: chainLine uses the first source", () => {
  const fxExtraSource: CardChain = {
    sources: [
      ...FX.sources,
      { doc_id: "d2", url: "http://127.0.0.1:8200/other.html", kind: "web_page", published_at: "2026-01-01" },
    ],
    provenance: FX.provenance,
  };
  assert.equal(
    chainLine(fxExtraSource),
    chainLine(FX),
  );
});

// ── Input unchanged ───────────────────────────────────────────────────────────

test("Input unchanged: JSON.stringify(FX) same before and after chainLine(FX)", () => {
  const before = JSON.stringify(FX);
  chainLine(FX);
  const after = JSON.stringify(FX);
  assert.equal(before, after);
});

// ── In the card ───────────────────────────────────────────────────────────────

test("createCard(F, doc, undefined, FX): one [data-ieh-chain] with one-host line", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, FX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "exactly one [data-ieh-chain]");
  const chainEl = shadow.querySelector("[data-ieh-chain]");
  assert.equal(
    chainEl!.textContent,
    "Post \u2192 127.0.0.1/coffee-news.html (2026-11-08) \u2192 127.0.0.1/coffee-abstract.html (2026-10-29)",
  );
});

test("createCard(F, doc, undefined, EX): one [data-ieh-chain] with different-host line", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, EX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "exactly one [data-ieh-chain]");
  const chainEl = shadow.querySelector("[data-ieh-chain]");
  assert.equal(
    chainEl!.textContent,
    "Post \u2192 news.example (2026-11-08) \u2192 journal.example (2026-10-29)",
  );
});

// ── Through the controller ────────────────────────────────────────────────────

const ANCHOR = { left: 0, top: 100, right: 100, bottom: 120 };
const POINTER = { x: 50, y: 110 };

test("controller show(F, anchor, pointer, undefined, FX): one [data-ieh-chain] with one-host line", () => {
  const doc = makeDoc();
  doc.body.innerHTML = "";
  const ctrl = createCardController(doc);
  const card = ctrl.show(F, ANCHOR, POINTER, undefined, FX);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "one [data-ieh-chain]");
  const chainEl = shadow.querySelector("[data-ieh-chain]");
  assert.equal(
    chainEl!.textContent,
    "Post \u2192 127.0.0.1/coffee-news.html (2026-11-08) \u2192 127.0.0.1/coffee-abstract.html (2026-10-29)",
  );
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "one [data-ieh-card] in document");
});
