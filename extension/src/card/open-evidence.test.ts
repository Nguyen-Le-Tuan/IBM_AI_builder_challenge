import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  OPEN_EVIDENCE_TEXT,
  canOpenEvidence,
  textFragment,
  evidenceLink,
} from "./open-evidence.js";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding } from "../shared/annotation.js";

// MOCK finding per acceptance criteria
const F: Finding = {
  type: "causality_strengthened",
  color: "changed",
  post_span: { start: 0, end: 8 },
  source_doc: "doc1",
  source_quote: "was associated with a lower incidence of",
  source_quote_verified: true,
  post_quote: "prevents",
  explanation: "MOCK explanation text",
  context_note: "MOCK context note",
};

const URL = "https://news.example/coffee-study";
const copy = async (_text: string) => {};
const LINK = "https://news.example/coffee-study#:~:text=was%20associated%20with%20a%20lower%20incidence%20of";

function makeDoc(): { doc: Document; window: InstanceType<typeof Window> } {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { doc, window };
}

// --- OPEN_EVIDENCE_TEXT ---

test("OPEN_EVIDENCE_TEXT is 'Open evidence'", () => {
  assert.equal(OPEN_EVIDENCE_TEXT, "Open evidence");
});

// --- canOpenEvidence ---

test("canOpenEvidence: true for https URL", () => {
  assert.equal(canOpenEvidence("https://news.example/coffee-study"), true);
});

test("canOpenEvidence: true for http URL", () => {
  assert.equal(canOpenEvidence("http://127.0.0.1:8200/coffee-news.html"), true);
});

test("canOpenEvidence: false for undefined", () => {
  assert.equal(canOpenEvidence(undefined), false);
});

test("canOpenEvidence: false for empty string", () => {
  assert.equal(canOpenEvidence(""), false);
});

test("canOpenEvidence: false for whitespace-only string", () => {
  assert.equal(canOpenEvidence("   "), false);
});

test("canOpenEvidence: false for string with leading space before https", () => {
  assert.equal(canOpenEvidence(" https://news.example/coffee-study"), false);
});

test("canOpenEvidence: false for ftp:// URL", () => {
  assert.equal(canOpenEvidence("ftp://news.example/file"), false);
});

test("canOpenEvidence: false for javascript: URL", () => {
  assert.equal(canOpenEvidence("javascript:void(0)"), false);
});

// --- textFragment ---

test("textFragment: basic quote without special chars", () => {
  assert.equal(
    textFragment("was associated with a lower incidence of"),
    ":~:text=was%20associated%20with%20a%20lower%20incidence%20of",
  );
});

test("textFragment: quote with hyphens encodes hyphens as %2D", () => {
  assert.equal(
    textFragment("a long-term, low-dose study"),
    ":~:text=a%20long%2Dterm%2C%20low%2Ddose%20study",
  );
});

test("textFragment: quote with ampersand encodes & as %26", () => {
  assert.equal(
    textFragment("mice & rats"),
    ":~:text=mice%20%26%20rats",
  );
});

test("textFragment: trims surrounding whitespace", () => {
  assert.equal(
    textFragment("  in aged mice  "),
    ":~:text=in%20aged%20mice",
  );
});

test("textFragment: accented chars and parentheses", () => {
  assert.equal(
    textFragment("café (n=12)"),
    ":~:text=caf%C3%A9%20(n%3D12)",
  );
});

// --- evidenceLink with verified quote ---

test("evidenceLink: F with URL gives LINK", () => {
  assert.equal(evidenceLink(F, URL), LINK);
});

test("evidenceLink: URL with existing fragment appends fragment without extra #", () => {
  assert.equal(
    evidenceLink(F, URL + "#methods"),
    "https://news.example/coffee-study#methods:~:text=was%20associated%20with%20a%20lower%20incidence%20of",
  );
});

test("evidenceLink: URL with trailing # appends fragment directly", () => {
  assert.equal(
    evidenceLink(F, URL + "#"),
    LINK,
  );
});

test("evidenceLink: URL with query string but no fragment adds #", () => {
  assert.equal(
    evidenceLink(F, "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee"),
    "http://127.0.0.1:8200/coffee-abstract.html?doi=10.5555/mock.coffee#:~:text=was%20associated%20with%20a%20lower%20incidence%20of",
  );
});

// --- evidenceLink with no fragment (returns URL unchanged) ---

test("evidenceLink: unverified quote returns sourceUrl unchanged", () => {
  assert.equal(evidenceLink({ ...F, source_quote_verified: false }, URL), URL);
});

test("evidenceLink: empty source_quote returns sourceUrl unchanged", () => {
  assert.equal(evidenceLink({ ...F, source_quote: "" }, URL), URL);
});

test("evidenceLink: whitespace-only source_quote returns sourceUrl unchanged", () => {
  assert.equal(evidenceLink({ ...F, source_quote: "   " }, URL), URL);
});

test("evidenceLink: lone surrogate in quote does not throw and returns sourceUrl unchanged", () => {
  const result = evidenceLink({ ...F, source_quote: "in aged " + String.fromCharCode(0xd800) }, URL);
  assert.equal(result, URL);
});

// --- Only address and quote (D-006) ---

test("evidenceLink: result contains neither post_quote nor MOCK text", () => {
  const result = evidenceLink(F, URL);
  assert.equal(result.includes("prevents"), false, "must not contain post_quote");
  assert.equal(result.includes("MOCK"), false, "must not contain MOCK text");
});

test("evidenceLink: does not mutate the finding", () => {
  const before = JSON.stringify(F);
  evidenceLink(F, URL);
  assert.equal(JSON.stringify(F), before);
});

// --- In the card, verified quote ---

test("createCard verified: exactly one [data-ieh-open] and one .card-actions in shadow root", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 1, "exactly one [data-ieh-open]");
  assert.equal(shadow.querySelectorAll(".card-actions").length, 1, "exactly one .card-actions");
});

test("createCard verified: link tagName is A", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.tagName, "A");
});

test("createCard verified: link href is LINK", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("href"), LINK);
});

test("createCard verified: link target is _blank", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("target"), "_blank");
});

test("createCard verified: link rel is noopener noreferrer", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("rel"), "noopener noreferrer");
});

test("createCard verified: link text is Open evidence", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.textContent, "Open evidence");
});

test("createCard verified: .card-actions has exactly two children, link first then copy button", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const actionsDiv = shadow.querySelector(".card-actions")!;
  assert.equal(actionsDiv.children.length, 2, "exactly two children");
  const firstChild = actionsDiv.children[0];
  const secondChild = actionsDiv.children[1];
  assert.ok(firstChild.hasAttribute("data-ieh-open"), "first child is the link");
  assert.ok(secondChild.hasAttribute("data-ieh-copy"), "second child is the copy button");
});

test("createCard verified: .card-actions is last child of .card-body", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const body = shadow.querySelector(".card-body")!;
  const lastChild = body.lastElementChild!;
  assert.ok(lastChild.classList.contains("card-actions"), "last child of .card-body is .card-actions");
});

// --- Unverified quote ---

test("createCard unverified: exactly one [data-ieh-open] in shadow root", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote_verified: false }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 1, "exactly one [data-ieh-open]");
});

test("createCard unverified: link href is URL (not LINK)", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote_verified: false }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("href"), URL);
});

test("createCard unverified: no [data-ieh-copy] element and no button element", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote_verified: false }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(shadow.querySelectorAll("button").length, 0, "no button");
});

test("createCard unverified: .card-actions has exactly one child, the link", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote_verified: false }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const actionsDiv = shadow.querySelector(".card-actions")!;
  assert.equal(actionsDiv.children.length, 1, "exactly one child");
  assert.ok(actionsDiv.children[0].hasAttribute("data-ieh-open"), "only child is the link");
});

// --- Empty quote ---

test("createCard empty quote: exactly one [data-ieh-open] in shadow root", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote: "" }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 1, "exactly one [data-ieh-open]");
});

test("createCard empty quote: link href is URL", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote: "" }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("href"), URL);
});

test("createCard empty quote: no [data-ieh-copy] element", () => {
  const { doc } = makeDoc();
  const card = createCard({ ...F, source_quote: "" }, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
});

// --- No link ---

test("No link: createCard without note has no [data-ieh-open], no a, no .card-actions", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 0, "no [data-ieh-open]");
  assert.equal(shadow.querySelectorAll("a").length, 0, "no a element");
  assert.equal(shadow.querySelectorAll(".card-actions").length, 0, "no .card-actions");
});

test("No link: createCard with empty sourceUrl has no [data-ieh-open], no a, no .card-actions", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: "", copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 0, "no [data-ieh-open]");
  assert.equal(shadow.querySelectorAll("a").length, 0, "no a element");
  assert.equal(shadow.querySelectorAll(".card-actions").length, 0, "no .card-actions");
});

test("No link: createCard with ftp:// sourceUrl has no [data-ieh-open], no a, no .card-actions", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: "ftp://news.example/file", copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 0, "no [data-ieh-open]");
  assert.equal(shadow.querySelectorAll("a").length, 0, "no a element");
  assert.equal(shadow.querySelectorAll(".card-actions").length, 0, "no .card-actions");
});

// --- Through the controller ---

test("Through controller: show with URL gives one [data-ieh-open] with LINK, one [data-ieh-copy], one [data-ieh-card]", () => {
  const { doc } = makeDoc();
  const ctrl = createCardController(doc);
  const anchor = { left: 100, top: 200, right: 400, bottom: 220 };
  const pointer = { x: 250, y: 210 };
  const el = ctrl.show(F, anchor, pointer, URL);
  const shadow = el.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 1, "exactly one [data-ieh-open]");
  const link = shadow.querySelector("[data-ieh-open]")!;
  assert.equal(link.getAttribute("href"), LINK);
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 1, "exactly one [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "exactly one [data-ieh-card]");
});

test("Through controller: show without URL gives no [data-ieh-open], one [data-ieh-card]", () => {
  const { doc } = makeDoc();
  const ctrl = createCardController(doc);
  const anchor = { left: 100, top: 200, right: 400, bottom: 220 };
  const pointer = { x: 250, y: 210 };
  const el = ctrl.show(F, anchor, pointer);
  const shadow = el.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-open]").length, 0, "no [data-ieh-open]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "exactly one [data-ieh-card]");
});

// --- The style ---

test("The style: shadow root style element contains .card-open rule", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const styleEl = shadow.querySelector("style")!;
  const styleText = styleEl.textContent ?? "";
  assert.ok(styleText.includes(".card-open {"), "style contains .card-open {");
});

test("The style: .card-open block contains required properties and no forbidden ones", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const styleEl = shadow.querySelector("style")!;
  const styleText = styleEl.textContent ?? "";
  const start = styleText.indexOf(".card-open {");
  const end = styleText.indexOf("}", start);
  assert.ok(start !== -1, ".card-open { must be present");
  assert.ok(end !== -1, "} closing .card-open must be present");
  const block = styleText.slice(start, end + 1);
  assert.ok(block.includes("border: 1px solid var(--card-border)"), "must contain border rule");
  assert.ok(block.includes("color: var(--card-text)"), "must contain color rule");
  assert.ok(block.includes("text-decoration: none"), "must contain text-decoration: none");
  assert.equal(block.includes("gradient"), false, "must not contain gradient");
  assert.equal(block.includes("shadow"), false, "must not contain shadow");
  assert.equal(block.includes("animation"), false, "must not contain animation");
  assert.equal(block.includes("transition"), false, "must not contain transition");
});

// --- Nothing stored, sent or opened by code ---

test("open-evidence.ts contains none of the forbidden identifiers", () => {
  const src = readFileSync(resolve(process.cwd(), "src/card/open-evidence.ts"), "utf-8");
  const forbidden = ["localStorage", "sessionStorage", "indexedDB", "chrome.", "fetch(", "console.", "window.open"];
  for (const id of forbidden) {
    assert.equal(src.includes(id), false, `open-evidence.ts must not contain "${id}"`);
  }
});

test("card.ts contains neither chrome. nor window.open", () => {
  const src = readFileSync(resolve(process.cwd(), "src/card/card.ts"), "utf-8");
  assert.equal(src.includes("chrome."), false, "card.ts must not contain chrome.");
  assert.equal(src.includes("window.open"), false, "card.ts must not contain window.open");
});
