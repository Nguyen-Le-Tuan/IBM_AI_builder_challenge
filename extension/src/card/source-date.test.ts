import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { displayDate } from "./source-date.js";
import { chainSteps, chainText, chainLine, type CardChain } from "./provenance-strip.js";
import { createCard } from "./card.js";
import type { Finding } from "../shared/annotation.js";

function makeDoc(): Document {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

// MOCK: two fictional sources; d1 carries a full date and time, as some pages write it.
const DT: CardChain = {
  sources: [
    { doc_id: "d1", url: "https://news.example/coffee-study", kind: "web_page", published_at: "2026-12-04T09:21:00+0100" },
    { doc_id: "d2", url: "https://journal.example/abs/123", kind: "web_page", published_at: "2026-10-29" },
  ],
  provenance: [
    { from: "post", to: "d1", basis: "post_link" },
    { from: "d1", to: "d2", basis: "hyperlink" },
  ],
};

// MOCK finding, as in provenance-strip-host.test.ts
const F: Finding = {
  type: "test",
  color: "changed",
  post_span: { start: 0, end: 1 },
  source_doc: "d1",
  source_quote: "MOCK source quote",
  source_quote_verified: true,
  post_quote: "MOCK post quote",
};

// ── displayDate: a date and time ──────────────────────────────────────────────

test("A date and time: displayDate(\"2026-12-04T09:21:00+0100\") is \"2026-12-04\"", () => {
  assert.equal(displayDate("2026-12-04T09:21:00+0100"), "2026-12-04");
});

// ── displayDate: no timezone conversion ──────────────────────────────────────

test("No timezone conversion: displayDate(\"2026-12-04T23:30:00-0800\") is \"2026-12-04\"", () => {
  assert.equal(displayDate("2026-12-04T23:30:00-0800"), "2026-12-04");
});

// ── displayDate: other date forms ────────────────────────────────────────────

test("Other date forms: displayDate(\"2026-12-04T09:21:00Z\") is \"2026-12-04\"", () => {
  assert.equal(displayDate("2026-12-04T09:21:00Z"), "2026-12-04");
});

test("Other date forms: displayDate(\"2026-12-04\") is \"2026-12-04\"", () => {
  assert.equal(displayDate("2026-12-04"), "2026-12-04");
});

// ── displayDate: unchanged values ────────────────────────────────────────────

test("Unchanged values: displayDate(\"\") is \"\"", () => {
  assert.equal(displayDate(""), "");
});

test("Unchanged values: displayDate(\"Dec 4, 2026\") is \"Dec 4, 2026\"", () => {
  assert.equal(displayDate("Dec 4, 2026"), "Dec 4, 2026");
});

test("Unchanged values: displayDate(\"2026-12\") is \"2026-12\"", () => {
  assert.equal(displayDate("2026-12"), "2026-12");
});

test("Unchanged values: displayDate(\"20261204\") is \"20261204\"", () => {
  assert.equal(displayDate("20261204"), "20261204");
});

test("Unchanged values: displayDate(\"04-12-2026\") is \"04-12-2026\"", () => {
  assert.equal(displayDate("04-12-2026"), "04-12-2026");
});

test("Unchanged values: displayDate(\"unknown\") is \"unknown\"", () => {
  assert.equal(displayDate("unknown"), "unknown");
});

// ── The strip text ────────────────────────────────────────────────────────────

test("The strip text: chainLine(DT) is the expected chain", () => {
  assert.equal(
    chainLine(DT),
    "Post \u2192 news.example (2026-12-04) \u2192 journal.example (2026-10-29)",
  );
});

test("The strip text: chainText(chainSteps(DT)) is the same chain", () => {
  assert.equal(
    chainText(chainSteps(DT)),
    "Post \u2192 news.example (2026-12-04) \u2192 journal.example (2026-10-29)",
  );
});

// ── In the card ───────────────────────────────────────────────────────────────

test("In the card: createCard(F, doc, undefined, DT) one [data-ieh-chain] without T09:21", () => {
  const doc = makeDoc();
  const card = createCard(F, doc, undefined, DT);
  const shadow = card.shadowRoot!;

  assert.equal(shadow.querySelectorAll("[data-ieh-chain]").length, 1, "exactly one [data-ieh-chain]");
  const chainEl = shadow.querySelector("[data-ieh-chain]");
  assert.equal(
    chainEl!.textContent,
    "Post \u2192 news.example (2026-12-04) \u2192 journal.example (2026-10-29)",
  );
  assert.ok(!chainEl!.textContent!.includes("T09:21"), "text must not contain T09:21");
});

// ── The data is not changed ───────────────────────────────────────────────────

test("The data is not changed: chainSteps(DT)[0].published_at is still the full datetime", () => {
  const steps = chainSteps(DT);
  assert.equal(steps[0]!.published_at, "2026-12-04T09:21:00+0100");
});

// ── Not a date ────────────────────────────────────────────────────────────────

test("Not a date: chainLine with d1 published_at='unknown' contains 'news.example (unknown)'", () => {
  const dtUnknown: CardChain = {
    sources: [
      { doc_id: "d1", url: "https://news.example/coffee-study", kind: "web_page", published_at: "unknown" },
      { doc_id: "d2", url: "https://journal.example/abs/123", kind: "web_page", published_at: "2026-10-29" },
    ],
    provenance: DT.provenance,
  };
  assert.ok(chainLine(dtUnknown).includes("news.example (unknown)"));
});
