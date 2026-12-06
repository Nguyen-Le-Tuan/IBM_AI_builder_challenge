// Night branch 2026-12-01. Written by Claude (Anthropic), not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { createCard } from "./card.js";
import { textFragment, evidenceLink } from "./open-evidence.js";
import type { Finding } from "../shared/annotation.js";

const EX = JSON.parse(readFileSync(resolve(process.cwd(), "../contracts/annotation.example.json"), "utf-8")); // MOCK
const BASE: Finding = EX.claims[0].findings[0];

function makeDoc(): Document {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  return window.document as unknown as Document;
}

test("textFragment: a short quote stays one piece", () => {
  assert.equal(textFragment("was associated with a lower incidence of"),
    ":~:text=was%20associated%20with%20a%20lower%20incidence%20of");
});

test("textFragment: a quote of nine words or more becomes a range of its first and last four words", () => {
  const quote = "Daily coffee intake was associated with a lower incidence of pathology in aged mice. " +
    "This was an observational study, and no causal effect was tested."; // MOCK
  assert.equal(textFragment(quote),
    ":~:text=Daily%20coffee%20intake%20was,causal%20effect%20was%20tested.");
});

test("textFragment: commas and hyphens inside a part are encoded", () => {
  const quote = "In a long-term, low-dose study of 4,000 adults the risk was lower"; // MOCK, 12 words
  const f = textFragment(quote);
  assert.equal(f, ":~:text=In%20a%20long%2Dterm%2C%20low%2Ddose,the%20risk%20was%20lower");
  assert.equal(f.split(",").length, 2, "exactly one separating comma");
});

test("evidenceLink: a long verified quote gives a range fragment", () => {
  const finding: Finding = { ...BASE, source_quote_verified: true,
    source_quote: "one two three four five six seven eight nine ten" }; // MOCK
  assert.equal(evidenceLink(finding, "https://journal.example/study"),
    "https://journal.example/study#:~:text=one%20two%20three%20four,seven%20eight%20nine%20ten");
});

test("Also flagged here: a listed finding with a lost hop shows its sentence", () => {
  const doc = makeDoc();
  const main: Finding = { ...BASE };
  const lostAtPost: Finding = { ...BASE, explanation: "MOCK note one", lost_at_hop: "d1\u2192post" };
  const lostAtArticle: Finding = { ...BASE, explanation: "MOCK note two", lost_at_hop: "d2\u2192d1" };
  const plain: Finding = { ...BASE, explanation: "MOCK note three" };
  delete (plain as { lost_at_hop?: string }).lost_at_hop;
  const el = createCard(main, doc, undefined, undefined, undefined, [lostAtPost, lostAtArticle, plain]);
  const items = el.shadowRoot!.querySelectorAll("[data-ieh-also-item]");
  assert.equal(items.length, 3);
  assert.equal(items[0]!.querySelector("[data-ieh-also-lost-hop]")!.textContent, "Not in the post; the article has it.");
  assert.equal(items[1]!.querySelector("[data-ieh-also-lost-hop]")!.textContent,
    "In the study; not found word for word in the article.");
  assert.ok(items[2]!.querySelector("[data-ieh-also-lost-hop]") === null);
});
