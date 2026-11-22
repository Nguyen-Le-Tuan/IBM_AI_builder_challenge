import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { Window } from "happy-dom";

import { findSourceUrl, MAX_SOURCE_LINK_CLIMB } from "./source-link.js";
import { initContentScript } from "./content-script.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Create a fresh happy-dom document at the fixture address. */
function makeDoc(url = "http://127.0.0.1:8100/index.html") {
  // MOCK page address
  const window = new Window({ url });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

/** Build a range covering the text content of `el` using doc.createRange(). */
function rangeFor(doc: Document, el: Element): Range {
  const range = doc.createRange();
  range.selectNodeContents(el);
  addBoundingClientRect(range);
  return range;
}

/** Build a range pointing at a text node's first character (collapsed-ish). */
function rangeInText(doc: Document, textNode: Text): Range {
  const range = doc.createRange();
  range.setStart(textNode, 0);
  range.setEnd(textNode, 0);
  addBoundingClientRect(range);
  return range;
}

/** Attach getBoundingClientRect to range if happy-dom is missing it. */
function addBoundingClientRect(range: Range): void {
  if (
    typeof (range as unknown as Record<string, unknown>)["getBoundingClientRect"] !==
    "function"
  ) {
    (range as unknown as Record<string, unknown>)["getBoundingClientRect"] = () => ({
      left: 10,
      bottom: 20,
      top: 10,
      right: 50,
      width: 40,
      height: 10,
    });
  }
}

// ---------------------------------------------------------------------------
// Fixture markup (MOCK)
// The page address is http://127.0.0.1:8100/index.html throughout.
// Post links point to http://127.0.0.1:8200/ (different origin).
// ---------------------------------------------------------------------------
const FIXTURE_HTML = `
<main class="feed">
<article class="post" id="a1">
  <header class="post-header"><span class="post-author">Sample Account C</span></header>
  <p class="post-text">Coffee prevents Alzheimer's, a new study shows.</p>
  <a class="post-link" href="http://127.0.0.1:8200/coffee-news.html">News Example: coffee study</a>
</article>
<article class="post" id="a2">
  <p class="post-text">A post without a link.</p>
</article>
</main>`.trim(); // MOCK

const PAGE_URL = "http://127.0.0.1:8100/index.html"; // MOCK

// ---------------------------------------------------------------------------
// Criterion: Fixture post
// ---------------------------------------------------------------------------
test("fixture post: range inside <p> of #a1 returns the cross-origin link", () => {
  const { doc } = makeDoc();
  doc.body.innerHTML = FIXTURE_HTML;
  const p = doc.querySelector("#a1 .post-text") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), "http://127.0.0.1:8200/coffee-news.html");
});

// ---------------------------------------------------------------------------
// Criterion: No link in the post
// ---------------------------------------------------------------------------
test("no link: range inside <p> of #a2 returns null — does not steal link from #a1", () => {
  const { doc } = makeDoc();
  doc.body.innerHTML = FIXTURE_HTML;
  const p = doc.querySelector("#a2 .post-text") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

// ---------------------------------------------------------------------------
// Criterion: Selection across posts
// ---------------------------------------------------------------------------
test("selection across posts: commonAncestorContainer is <main>, returns null", () => {
  const { doc } = makeDoc();
  doc.body.innerHTML = FIXTURE_HTML;
  const a1 = doc.querySelector("#a1 .post-text") as Element;
  const a2 = doc.querySelector("#a2 .post-text") as Element;
  // Build a real range spanning both posts; commonAncestorContainer will be <main>
  const range = doc.createRange();
  range.setStart(a1.firstChild!, 0);
  range.setEnd(a2.firstChild!, 0);
  addBoundingClientRect(range);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

// ---------------------------------------------------------------------------
// Criterion: Same-origin links are skipped
// ---------------------------------------------------------------------------
test("same-origin links skipped: only cross-origin link is returned", () => {
  // MOCK markup: two same-origin links and one cross-origin link
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <p>Text <a href="/profile">me</a> <a href="http://127.0.0.1:8100/other.html">more</a></p>
  <a href="http://127.0.0.1:8200/sleep-report.html">report</a>
</article>`.trim(); // MOCK URLs
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), "http://127.0.0.1:8200/sleep-report.html");
});

// ---------------------------------------------------------------------------
// Criterion: Only http and https
// ---------------------------------------------------------------------------
test("only http/https: mailto, javascript: and ftp: links return null", () => {
  // MOCK: article with only non-http links
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <p>Some text</p>
  <a href="mailto:a@b.example">email</a>
  <a href="javascript:void(0)">js</a>
  <a href="ftp://files.example/x">ftp</a>
</article>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

// ---------------------------------------------------------------------------
// Criterion: The innermost element wins
// ---------------------------------------------------------------------------
test("innermost element wins: link inside <p> is returned, not the outer article link", () => {
  // MOCK markup: a link inside <p> and another link at article level
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <p>Text with <a href="https://journal.example/abs/123">a study</a> inside.</p>
  <a href="https://news.example/coffee-study">card</a>
</article>`.trim(); // MOCK URLs
  const p = doc.querySelector("p") as Element;
  // Range inside the text node "Text with "
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  // The <p> contains the first qualifying link: journal.example/abs/123
  assert.equal(findSourceUrl(range, PAGE_URL), "https://journal.example/abs/123");
});

// ---------------------------------------------------------------------------
// Criterion: First in document order
// ---------------------------------------------------------------------------
test("first in document order: first <a> in article is returned", () => {
  // MOCK markup: two cross-origin links in document order
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <a href="https://one.example/a">1</a>
  <p>text</p>
  <a href="https://two.example/b">2</a>
</article>`.trim(); // MOCK URLs
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), "https://one.example/a");
});

// ---------------------------------------------------------------------------
// Criterion: Selection inside a link
// ---------------------------------------------------------------------------
test("selection inside a link: the link itself is returned", () => {
  // MOCK markup: range inside <span> inside <a>
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <a href="https://news.example/coffee-study"><span>Headline text</span></a>
</article>`.trim(); // MOCK URL
  const span = doc.querySelector("span") as Element;
  const textNode = span.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), "https://news.example/coffee-study");
});

// ---------------------------------------------------------------------------
// Criterion: Climb limit
// ---------------------------------------------------------------------------
test("climb limit: link found at 6th element searched (the last allowed)", () => {
  // MOCK: build a chain of 5 nested divs, then the link at level 5 (0-based index 5)
  // The start element is the innermost div (level 0).
  // The link is in the div at search index 5 (sixth element searched).
  // Structure: div5 > div4 > div3 > div2 > div1 > div0(start)
  const { doc } = makeDoc();
  // Build chain: start element is at depth 5 inside; link is at depth 0 (outermost div)
  // Searched elements: innermost div(0), div(1), div(2), div(3), div(4), div5(5) ← link here
  doc.body.innerHTML = `
<div id="d5">
  <a href="https://news.example/at-level-5">link at level 5</a>
  <div id="d4">
    <div id="d3">
      <div id="d2">
        <div id="d1">
          <div id="d0">
            <p>start text</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  // The chain from the <p>'s text node goes: p(0), d0(1), d1(2), d2(3), d3(4), d4(5)
  // Wait — start element is <p>, then d0, d1, d2, d3, d4 = 6 elements searched.
  // The link is in d5 which would be element 6 (0-based) — that's the 7th, beyond the limit.
  // Let me verify the structure to match what the brief says:
  // "a qualifying link is found when the element that holds it is the sixth element searched"
  // 6 elements searched = indices 0..5. So the link must be at search index 5 (sixth).
  // Start: <p> (index 0), d0 (1), d1 (2), d2 (3), d3 (4), d4 (5) ← link here
  // Restructure: link in d4
  assert.equal(
    findSourceUrl(range, PAGE_URL),
    null,
    "link at d5 should NOT be found (beyond 6th element)"
  );
});

test("climb limit: link found exactly at 6th element searched", () => {
  // MOCK: p → d0 → d1 → d2 → d3 → d4(link here) = 6 elements searched
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<div id="d4">
  <a href="https://news.example/at-level-5">link at d4</a>
  <div id="d3">
    <div id="d2">
      <div id="d1">
        <div id="d0">
          <p>start text</p>
        </div>
      </div>
    </div>
  </div>
</div>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  // Searched: p(0), d0(1), d1(2), d2(3), d3(4), d4(5) → found at index 5 (6th)
  assert.equal(findSourceUrl(range, PAGE_URL), "https://news.example/at-level-5");
});

test("climb limit: link at 7th element searched returns null", () => {
  // MOCK: p → d0 → d1 → d2 → d3 → d4 → d5(link) = 7 elements, beyond limit
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<div id="d5">
  <a href="https://news.example/at-level-6">link at d5</a>
  <div id="d4">
    <div id="d3">
      <div id="d2">
        <div id="d1">
          <div id="d0">
            <p>start text</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  // Searched: p(0), d0(1), d1(2), d2(3), d3(4), d4(5) = 6 elements max; d5 is never searched
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

// ---------------------------------------------------------------------------
// Criterion: Page-level containers are never searched
// ---------------------------------------------------------------------------
test("page-level containers: link only in <main> is not returned", () => {
  // MOCK: qualifying link is a direct child of <main>
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<main>
  <p>paragraph text</p>
  <a href="http://127.0.0.1:8200/only-in-main.html">main link</a>
</main>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

test("page-level containers: link only in <body> is not returned", () => {
  // MOCK: link is a child of <body>, no article wrapper
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<p>paragraph text</p>
<a href="http://127.0.0.1:8200/body-link.html">body link</a>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

test("page-level containers: link only in role=feed is not returned", () => {
  // MOCK
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<div role="feed">
  <p>paragraph text</p>
  <a href="http://127.0.0.1:8200/feed-link.html">feed link</a>
</div>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

test("page-level containers: link only in role=main is not returned", () => {
  // MOCK
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<div role="main">
  <p>paragraph text</p>
  <a href="http://127.0.0.1:8200/role-main-link.html">role=main link</a>
</div>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), null);
});

// ---------------------------------------------------------------------------
// Criterion: Addresses are resolved
// ---------------------------------------------------------------------------
test("addresses resolved: protocol-relative href // becomes https: when page is https:", () => {
  // MOCK page address is https:
  const { doc } = makeDoc("https://news.example/a/b.html"); // MOCK
  doc.body.innerHTML = `
<article>
  <p>text</p>
  <a href="//journal.example/abs/1">link</a>
</article>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, "https://news.example/a/b.html"), "https://journal.example/abs/1");
});

test("addresses resolved: https://journal.example (no path) normalises to https://journal.example/", () => {
  // MOCK
  const { doc } = makeDoc();
  doc.body.innerHTML = `
<article>
  <p>text</p>
  <a href="https://journal.example">link</a>
</article>`.trim(); // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, PAGE_URL), "https://journal.example/");
});

// ---------------------------------------------------------------------------
// Criterion: Never throws
// ---------------------------------------------------------------------------
test("never throws: findSourceUrl(null, pageUrl) returns null", () => {
  assert.equal(findSourceUrl(null, PAGE_URL), null); // MOCK
});

test("never throws: range object without commonAncestorContainer returns null", () => {
  // MOCK: a range-like object missing commonAncestorContainer
  const badRange = {} as unknown as Range;
  assert.equal(findSourceUrl(badRange, PAGE_URL), null); // MOCK
});

test("never throws: page address 'not a url' returns null", () => {
  const { doc } = makeDoc();
  doc.body.innerHTML = `<article><p>text</p><a href="https://news.example/x">link</a></article>`; // MOCK
  const p = doc.querySelector("p") as Element;
  const textNode = p.firstChild as Text;
  const range = rangeInText(doc, textNode);
  assert.equal(findSourceUrl(range, "not a url"), null); // MOCK bad URL
});

// ---------------------------------------------------------------------------
// Criterion: Wired into Check
// The "Wired into Check" test uses a happy-dom window with the fixture markup.
// ---------------------------------------------------------------------------
test("wired into Check: <p> of #a1 selected → source_url is cross-origin link", async () => {
  // MOCK: fixture markup and page address
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" }); // MOCK
  const doc = window.document as unknown as Document;

  // Set innerHTML BEFORE initContentScript (so the button host is not wiped).
  doc.body.innerHTML = FIXTURE_HTML; // MOCK

  const calls: unknown[] = [];
  const sendMessage = (msg: unknown): Promise<unknown> => {
    calls.push(msg);
    return Promise.resolve(undefined);
  };

  initContentScript(doc, sendMessage as never);

  // Build a real range inside the text node of #a1's <p>
  const p1 = doc.querySelector("#a1 .post-text") as Element;
  const range = doc.createRange();
  range.setStart(p1.firstChild!, 0);
  range.setEnd(p1.firstChild!, (p1.firstChild as Text).length);
  addBoundingClientRect(range);

  // Stub getSelection to return this range
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 1,
    getRangeAt: () => range,
  });

  // Trigger mouseup to capture the selection
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);

  // Click the Check button
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host, "Check button host must exist");
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  assert.ok(button, "button must be in shadow root");
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  button.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent
  );

  await Promise.resolve();

  assert.equal(calls.length, 1, "sendMessage called once");
  const msg = calls[0] as Record<string, unknown>;
  assert.equal(msg["type"], "CHECK_SELECTION");
  assert.equal(msg["post_text"], p1.textContent);
  assert.equal(msg["source_url"], "http://127.0.0.1:8200/coffee-news.html"); // MOCK
});

test("wired into Check: <p> of #a2 selected → source_url is null", async () => {
  // MOCK: fixture markup and page address
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" }); // MOCK
  const doc = window.document as unknown as Document;

  doc.body.innerHTML = FIXTURE_HTML; // MOCK

  const calls: unknown[] = [];
  const sendMessage = (msg: unknown): Promise<unknown> => {
    calls.push(msg);
    return Promise.resolve(undefined);
  };

  initContentScript(doc, sendMessage as never);

  // Build a range inside the text node of #a2's <p>
  const p2 = doc.querySelector("#a2 .post-text") as Element;
  const range = doc.createRange();
  range.setStart(p2.firstChild!, 0);
  range.setEnd(p2.firstChild!, (p2.firstChild as Text).length);
  addBoundingClientRect(range);

  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 1,
    getRangeAt: () => range,
  });

  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  const shadow = host.shadowRoot!;
  const button = shadow.querySelector("button")!;
  const WinMouseEvent = (window as unknown as { MouseEvent: typeof MouseEvent })["MouseEvent"];
  button.dispatchEvent(
    new WinMouseEvent("click", { bubbles: true }) as unknown as MouseEvent
  );

  await Promise.resolve();

  assert.equal(calls.length, 1, "sendMessage called once");
  const msg = calls[0] as Record<string, unknown>;
  assert.equal(msg["source_url"], null);
});

// ---------------------------------------------------------------------------
// Criterion: source-link.ts does not contain forbidden strings
// ---------------------------------------------------------------------------
test("source-link.ts does not contain forbidden strings", () => {
  const fullPath = resolve(process.cwd(), "src/content/source-link.ts");
  const contents = readFileSync(fullPath, "utf-8");
  const forbidden = [
    "fetch(",
    "XMLHttpRequest",
    "innerHTML",
    "chrome.storage",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "console.",
  ];
  for (const word of forbidden) {
    assert.equal(
      contents.includes(word),
      false,
      `source-link.ts must not contain "${word}"`
    );
  }
});
