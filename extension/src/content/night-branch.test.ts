// Night branch 2026-12-01. Written by Claude (Anthropic), not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

import { findSourceUrl } from "./source-link.js";

const PAGE = "https://forum.example/r/topic/";

function rangeIn(html: string, selector: string) {
  const window = new Window({ url: PAGE, settings: { disableErrorCapturing: true } });
  const doc = window.document;
  doc.body.innerHTML = html;
  const node = doc.querySelector(selector)!;
  return { commonAncestorContainer: node.firstChild as unknown as Node };
}

test("findSourceUrl: a container attribute holds the outbound address", () => {
  const r = rangeIn(`<main><div class="post" content-href="https://journal.example/study">
    <h3 id="t">MOCK post title</h3><a href="/r/topic/comments/1">comments</a></div></main>`, "#t");
  assert.equal(findSourceUrl(r as never, PAGE), "https://journal.example/study");
});

test("findSourceUrl: a link inside the container still wins over an attribute", () => {
  const r = rangeIn(`<main><div class="post" data-url="https://other.example/x">
    <h3 id="t">MOCK post title</h3><a href="https://news.example/story">story</a></div></main>`, "#t");
  assert.equal(findSourceUrl(r as never, PAGE), "https://news.example/story");
});

test("findSourceUrl: an attribute on the page's own origin does not count", () => {
  const r = rangeIn(`<main><div class="post" content-href="https://forum.example/r/topic/comments/1">
    <h3 id="t">MOCK post title</h3></div></main>`, "#t");
  assert.equal(findSourceUrl(r as never, PAGE), null);
});

test("findSourceUrl: climbs from inside a shadow tree to its host", () => {
  const window = new Window({ url: PAGE, settings: { disableErrorCapturing: true } });
  const doc = window.document;
  doc.body.innerHTML = `<main><div id="host" content-href="https://journal.example/study"></div></main>`;
  const host = doc.querySelector("#host")!;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<p id="t">MOCK post title</p>`;
  const node = shadow.querySelector("#t")!;
  const r = { commonAncestorContainer: node.firstChild as unknown as Node };
  assert.equal(findSourceUrl(r as never, PAGE), "https://journal.example/study");
});

// ---- stage text of the "Checking…" status
import { createCheckStatus, stageText } from "./check-status.js";
import { handleMenuMessage } from "./content-script.js";
import { isCheckStageMessage } from "../shared/messages.js";

test("stageText: known stages get their own words, unknown ones the plain text", () => {
  assert.equal(stageText("fetching_source"), "Checking\u2026 reading the source");
  assert.equal(stageText("comparing"), "Checking\u2026 comparing with the source");
  assert.equal(stageText("queued"), "Checking\u2026");
  assert.equal(stageText("toString"), "Checking\u2026");
});

test("check status: setStage changes the text, show resets it", () => {
  const window = new Window({ url: PAGE, settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  const status = createCheckStatus(doc);
  const span = status.element.shadowRoot!.querySelector("[role=status]")!;
  status.show({ left: 10, bottom: 10 });
  assert.equal(span.textContent, "Checking\u2026");
  status.setStage("finding_claims");
  assert.equal(span.textContent, "Checking\u2026 finding the claims");
  status.show({ left: 10, bottom: 10 });
  assert.equal(span.textContent, "Checking\u2026");
});

test("a CHECK_STAGE message reaches the controller's stage()", () => {
  const seen: string[] = [];
  const handled = handleMenuMessage({ type: "CHECK_STAGE", stage: "comparing" },
    { check() { throw new Error("must not be called"); }, stage(name: string) { seen.push(name); } });
  assert.equal(handled, true);
  assert.equal(seen.join(","), "comparing");
  assert.equal(isCheckStageMessage({ type: "CHECK_STAGE" }), false);
});
