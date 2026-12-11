import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { resultMessage, createResultLine, ABSTRACT_ONLY_MESSAGE, PICK_NO_CLAIM_MESSAGE } from "./result-line.js";
import type { Annotation } from "../shared/annotation.js";

// ---------------------------------------------------------------------------
// MOCK data from contracts
// ---------------------------------------------------------------------------
const pickPath = resolve(process.cwd(), "../contracts/annotation_search_pick.example.json");
const PICK = JSON.parse(readFileSync(pickPath, "utf-8")); // MOCK

const exPath = resolve(process.cwd(), "../contracts/annotation.example.json");
const EX = JSON.parse(readFileSync(exPath, "utf-8")); // MOCK

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/feed.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function makeAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    check_id: "chk_mock",
    status: "complete",
    post: { platform: "mock" },
    sources: [],
    provenance: [],
    claims: [],
    trace: { prompt_version: "0" },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Criterion: A picked abstract
// The search-pick example, with every claim's findings set to [], gives ABSTRACT_ONLY_MESSAGE.
// ---------------------------------------------------------------------------

test("resultMessage: search-pick abstract, findings cleared → ABSTRACT_ONLY_MESSAGE", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  for (const claim of ann.claims) {
    claim.findings = [];
  }
  assert.equal(resultMessage(ann), ABSTRACT_ONLY_MESSAGE);
});

// ---------------------------------------------------------------------------
// Criterion: Two abstracts
// Two MOCK sources, both paper_abstract and on different hosts, one claim no finding.
// ---------------------------------------------------------------------------

test("resultMessage: two paper_abstract sources on different hosts, one claim no findings → ABSTRACT_ONLY_MESSAGE", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [
      { doc_id: "d1", url: "https://doi.org/10.5555/mock.0001", kind: "paper_abstract", published_at: "2026-10-01" },
      { doc_id: "d2", url: "https://pubmed.example/abs/999", kind: "paper_abstract", published_at: "2026-10-02" },
    ],
    provenance: [],
    claims: [{
      claim_id: "c1", post_quote: "test", span: { start: 0, end: 4 },
      verdict: "not_established", relative_to: ["d1", "d2"], findings: [],
    }],
  });
  assert.equal(resultMessage(ann), ABSTRACT_ONLY_MESSAGE);
});

// ---------------------------------------------------------------------------
// Criterion: Mixed sources keep today's text
// annotation.example.json (d1=news_article, d2=paper_abstract), every claim's findings set to [].
// ---------------------------------------------------------------------------

test("resultMessage: mixed sources (news_article + paper_abstract), findings cleared → 'No differences found against news.example, journal.example'", () => {
  const ann: Annotation = structuredClone(EX); // MOCK
  for (const claim of ann.claims) {
    claim.findings = [];
  }
  const msg = resultMessage(ann);
  assert.equal(msg, "No differences found against news.example, journal.example");
});

// ---------------------------------------------------------------------------
// Criterion: A web page keeps today's text
// One MOCK source kind: "web_page", one claim no finding.
// ---------------------------------------------------------------------------

test("resultMessage: one web_page source, one claim no findings → 'No differences found against news.example'", () => {
  const ann = makeAnnotation({ // MOCK
    sources: [{ doc_id: "d1", url: "https://news.example/coffee-study", kind: "web_page", published_at: "2026-11-08" }],
    provenance: [],
    claims: [{
      claim_id: "c1", post_quote: "test", span: { start: 0, end: 4 },
      verdict: "not_established", relative_to: ["d1"], findings: [],
    }],
  });
  assert.equal(resultMessage(ann), "No differences found against news.example");
});

// ---------------------------------------------------------------------------
// Criterion: The other rules are unchanged for an abstract
// ---------------------------------------------------------------------------

test("resultMessage: search-pick example unchanged (has findings) → null", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  // has findings — do not clear them
  assert.equal(resultMessage(ann), null);
});

// D-043: after a pick with 0 claims, the line says in plain words what happened.
test("resultMessage: search-pick example, claims: [] → PICK_NO_CLAIM_MESSAGE", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  ann.claims = [];
  assert.equal(resultMessage(ann), PICK_NO_CLAIM_MESSAGE);
  assert.equal(PICK_NO_CLAIM_MESSAGE, "No statement found that a study could support or contradict \u2014 not judged");
});

test("resultMessage: link-path example, claims: [] → still 'No checkable claim found in the selection'", () => {
  const ann: Annotation = structuredClone(EX); // MOCK
  ann.claims = [];
  assert.ok(ann.provenance.every((e: { basis: string }) => e.basis !== "search_pick"));
  assert.equal(resultMessage(ann), "No checkable claim found in the selection");
});

test("resultMessage: search-pick example, claims: [] and sources: [] → source unavailable wins", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  ann.claims = [];
  ann.sources = [];
  assert.equal(resultMessage(ann), "Source unavailable \u2014 not judged");
});

test("resultMessage: search-pick example, sources: [] → 'Source unavailable \u2014 not judged'", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  ann.sources = [];
  assert.equal(resultMessage(ann), "Source unavailable \u2014 not judged");
});

// ---------------------------------------------------------------------------
// Criterion: The look
// createResultLine(doc).show(..., ABSTRACT_ONLY_MESSAGE) → span text is "✓ " + ABSTRACT_ONLY_MESSAGE, class mint
// ---------------------------------------------------------------------------

test("createResultLine: show(ABSTRACT_ONLY_MESSAGE) → span class=mint, text='✓ ' + ABSTRACT_ONLY_MESSAGE", () => {
  const { doc } = makeWindow();
  const rl = createResultLine(doc);
  rl.show({ left: 0, bottom: 0 }, ABSTRACT_ONLY_MESSAGE);

  const host = doc.querySelector("[data-ieh-result]") as HTMLElement;
  assert.ok(host !== null, "[data-ieh-result] must exist after show");

  const span = host.shadowRoot!.querySelector('[role="status"]')!;
  assert.ok(span !== null, "span[role=status] must exist");
  assert.equal(span.textContent, "\u2713 " + ABSTRACT_ONLY_MESSAGE, "text is ✓ + space + ABSTRACT_ONLY_MESSAGE");
  assert.equal(span.className, "mint", "class is mint");
});

// ---------------------------------------------------------------------------
// Criterion: The exact string
// ---------------------------------------------------------------------------

test("ABSTRACT_ONLY_MESSAGE equals the specified literal", () => {
  assert.equal(
    ABSTRACT_ONLY_MESSAGE,
    "No differences found in the study's abstract \u2014 the full paper was not read",
  );
});

test("resultMessage: a post edge with basis search_pick is not a pick (the card's rule) → link-path message", () => {
  const ann: Annotation = structuredClone(PICK); // MOCK
  ann.claims = [];
  ann.provenance = [{ from: "post", to: "d1", basis: "search_pick" }];
  assert.equal(resultMessage(ann), "No checkable claim found in the selection");
});

test("createResultLine: show(PICK_NO_CLAIM_MESSAGE) → span class=plain, text='\u00B7 ' + PICK_NO_CLAIM_MESSAGE", () => {
  const { doc } = makeWindow();
  const rl = createResultLine(doc);
  rl.show({ left: 10, bottom: 20 }, PICK_NO_CLAIM_MESSAGE);
  const host = doc.querySelector("[data-ieh-result]") as HTMLElement;
  const span = host.shadowRoot!.querySelector('[role="status"]')!;
  assert.equal(span.textContent, "\u00B7 " + PICK_NO_CLAIM_MESSAGE);
  assert.equal(span.className, "plain");
});
