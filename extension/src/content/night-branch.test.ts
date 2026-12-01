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
