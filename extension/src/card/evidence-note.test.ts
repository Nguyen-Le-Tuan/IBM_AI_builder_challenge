import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  canCopyNote,
  evidenceNote,
  copyWith,
  NOTE_BUTTON_TEXT,
  NOTE_COPIED_TEXT,
  NOTE_FAILED_TEXT,
  NOTE_FOOTER,
} from "./evidence-note.js";
import { createCard } from "./card.js";
import { createCardController } from "./hover-card.js";
import type { Finding } from "../shared/annotation.js";
import type { NoteOptions } from "./evidence-note.js";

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

function makeDoc(): { doc: Document; window: InstanceType<typeof Window> } {
  const window = new Window({ settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { doc, window };
}

// --- canCopyNote ---

test("canCopyNote: true for F with https URL", () => {
  assert.equal(canCopyNote(F, URL), true);
});

test("canCopyNote: true for F with http URL", () => {
  assert.equal(canCopyNote(F, "http://127.0.0.1:8200/coffee-news.html"), true);
});

test("canCopyNote: false for F with undefined sourceUrl", () => {
  assert.equal(canCopyNote(F, undefined), false);
});

test("canCopyNote: false for F with empty string sourceUrl", () => {
  assert.equal(canCopyNote(F, ""), false);
});

test("canCopyNote: false for F with whitespace-only sourceUrl", () => {
  assert.equal(canCopyNote(F, "   "), false);
});

test("canCopyNote: false for F with ftp:// URL", () => {
  assert.equal(canCopyNote(F, "ftp://files.example/a"), false);
});

test("canCopyNote: false for F with javascript: URL", () => {
  assert.equal(canCopyNote(F, "javascript:void(0)"), false);
});

test("canCopyNote: false when source_quote_verified is false", () => {
  const f: Finding = { ...F, source_quote_verified: false };
  assert.equal(canCopyNote(f, URL), false);
});

test("canCopyNote: false when source_quote is empty string", () => {
  const f: Finding = { ...F, source_quote: "" };
  assert.equal(canCopyNote(f, URL), false);
});

test("canCopyNote: false when source_quote is whitespace only", () => {
  const f: Finding = { ...F, source_quote: "   " };
  assert.equal(canCopyNote(f, URL), false);
});

// --- evidenceNote ---

test("evidenceNote: three lines joined by LF, correct content", () => {
  const note = evidenceNote(F, URL);
  const lines = note.split("\n");
  assert.equal(lines.length, 3, "should have exactly three lines");
  assert.equal(lines[0], `Post: "prevents"`);
  assert.equal(lines[1], `Source: "was associated with a lower incidence of" ${URL}`);
  assert.equal(lines[2], NOTE_FOOTER);
});

test("evidenceNote: does not end with a line feed", () => {
  const note = evidenceNote(F, URL);
  assert.equal(note.endsWith("\n"), false, "should not end with LF");
});

test("evidenceNote: contains no carriage return", () => {
  const note = evidenceNote(F, URL);
  assert.equal(note.includes("\r"), false, "should contain no CR");
});

test("evidenceNote: no post_quote (absent) → first line is Post: not stated in the post", () => {
  const f: Finding = { ...F };
  const withoutPostQuote = { ...f } as Record<string, unknown>;
  delete withoutPostQuote["post_quote"];
  const note = evidenceNote(withoutPostQuote as unknown as Finding, URL);
  const lines = note.split("\n");
  assert.equal(lines[0], "Post: not stated in the post");
});

test("evidenceNote: post_quote empty string → first line is Post: not stated in the post", () => {
  const f: Finding = { ...F, post_quote: "" };
  const note = evidenceNote(f, URL);
  const lines = note.split("\n");
  assert.equal(lines[0], "Post: not stated in the post");
});

test("evidenceNote: does not contain MOCK explanation text", () => {
  const note = evidenceNote(F, URL);
  assert.equal(note.includes("MOCK explanation text"), false, "should not contain explanation");
});

test("evidenceNote: does not contain MOCK context note", () => {
  const note = evidenceNote(F, URL);
  assert.equal(note.includes("MOCK context note"), false, "should not contain context_note");
});

// --- copyWith ---

test("copyWith: resolves when writeText records text and this, and resolves", async () => {
  let recordedText: string | undefined;
  let recordedThis: unknown;
  const clipboard = {
    writeText(text: string): Promise<void> {
      recordedText = text;
      recordedThis = this;
      return Promise.resolve();
    },
  };
  const copy = copyWith({ clipboard });
  await copy("hello world");
  assert.equal(recordedText, "hello world");
  assert.ok(recordedThis === clipboard, "this should be the clipboard object");
});

test("copyWith: rejects when nav is undefined", async () => {
  const copy = copyWith(undefined);
  await assert.rejects(() => copy("text"));
});

test("copyWith: rejects when nav is null", async () => {
  const copy = copyWith(null);
  await assert.rejects(() => copy("text"));
});

test("copyWith: rejects when nav is {}", async () => {
  const copy = copyWith({});
  await assert.rejects(() => copy("text"));
});

test("copyWith: rejects when nav.clipboard is {}", async () => {
  const copy = copyWith({ clipboard: {} });
  await assert.rejects(() => copy("text"));
});

test("copyWith: rejects when writeText rejects", async () => {
  const clipboard = {
    writeText(_text: string): Promise<void> {
      return Promise.reject(new Error("denied"));
    },
  };
  const copy = copyWith({ clipboard });
  await assert.rejects(() => copy("text"));
});

test("copyWith: rejects when writeText throws, and the call itself does not throw", async () => {
  const clipboard = {
    writeText(_text: string): Promise<void> {
      throw new Error("sync error");
    },
  };
  const copy = copyWith({ clipboard });
  // The call should not throw synchronously
  let promise: Promise<void>;
  assert.doesNotThrow(() => {
    promise = copy("text");
  });
  await assert.rejects(() => promise!);
});

// --- The button in createCard ---

test("createCard with note: exactly one [data-ieh-copy] element in shadow root", () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {};
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 1, "should have exactly one [data-ieh-copy]");
});

test("createCard with note: button tag is BUTTON", () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {};
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]")!;
  assert.equal(btn.tagName, "BUTTON");
});

test("createCard with note: button type is button", () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {};
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]") as HTMLButtonElement;
  assert.equal(btn.getAttribute("type"), "button");
});

test("createCard with note: button text is NOTE_BUTTON_TEXT", () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {};
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]")!;
  assert.equal(btn.textContent, NOTE_BUTTON_TEXT);
});

// --- Copied ---

test("Copied: button text becomes Copied after click resolves, copy called once with correct text", async () => {
  const { doc } = makeDoc();
  let callCount = 0;
  let calledWith: string | undefined;
  const copy = async (text: string) => {
    callCount++;
    calledWith = text;
  };
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]") as HTMLButtonElement;

  btn.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event("click") as unknown as Event);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  assert.equal(btn.textContent, NOTE_COPIED_TEXT);
  assert.equal(callCount, 1, "copy should be called exactly once");
  assert.equal(calledWith, evidenceNote(F, URL));
});

// --- Copy failed ---

test("Copy failed: button text becomes Copy failed when copy rejects", async () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {
    throw new Error("clipboard denied");
  };
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]") as HTMLButtonElement;

  btn.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event("click") as unknown as Event);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  assert.equal(btn.textContent, NOTE_FAILED_TEXT);
});

test("Copy failed: dispatchEvent of click does not throw when copy throws, text becomes Copy failed", async () => {
  const { doc } = makeDoc();
  const copy = (_text: string): Promise<void> => {
    throw new Error("sync throw");
  };
  const card = createCard(F, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  const btn = shadow.querySelector("[data-ieh-copy]") as HTMLButtonElement;

  assert.doesNotThrow(() => {
    btn.dispatchEvent(new (doc.defaultView as unknown as { Event: typeof Event }).Event("click") as unknown as Event);
  });

  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  assert.equal(btn.textContent, NOTE_FAILED_TEXT);
});

// --- No button ---

test("No button: createCard without note has no [data-ieh-copy] element", () => {
  const { doc } = makeDoc();
  const card = createCard(F, doc);
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(shadow.querySelectorAll("button").length, 0, "no button");
});

test("No button: source_quote_verified false with valid note options gives no button", () => {
  const { doc } = makeDoc();
  const f: Finding = { ...F, source_quote_verified: false };
  const copy = async (_text: string) => {};
  const card = createCard(f, doc, { sourceUrl: URL, copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(shadow.querySelectorAll("button").length, 0, "no button");
});

test("No button: note with empty sourceUrl gives no button", () => {
  const { doc } = makeDoc();
  const copy = async (_text: string) => {};
  const card = createCard(F, doc, { sourceUrl: "", copy });
  const shadow = card.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "no [data-ieh-copy]");
  assert.equal(shadow.querySelectorAll("button").length, 0, "no button");
});

// --- Through the controller ---

test("Through controller: show with sourceUrl gives one [data-ieh-copy], one [data-ieh-card]", () => {
  const { doc } = makeDoc();
  const ctrl = createCardController(doc);
  const anchor = { left: 100, top: 200, right: 400, bottom: 220 };
  const pointer = { x: 250, y: 210 };
  const el = ctrl.show(F, anchor, pointer, URL);
  const shadow = el.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 1, "should have one [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "should have one [data-ieh-card]");
});

test("Through controller: show without sourceUrl gives no [data-ieh-copy], one [data-ieh-card]", () => {
  const { doc } = makeDoc();
  const ctrl = createCardController(doc);
  const anchor = { left: 100, top: 200, right: 400, bottom: 220 };
  const pointer = { x: 250, y: 210 };
  const el = ctrl.show(F, anchor, pointer);
  const shadow = el.shadowRoot!;
  assert.equal(shadow.querySelectorAll("[data-ieh-copy]").length, 0, "should have no [data-ieh-copy]");
  assert.equal(doc.querySelectorAll("[data-ieh-card]").length, 1, "should have one [data-ieh-card]");
});

// --- Nothing stored or sent ---

test("evidence-note.ts contains none of the forbidden identifiers", () => {
  const src = readFileSync(resolve(process.cwd(), "src/card/evidence-note.ts"), "utf-8");
  const forbidden = ["localStorage", "sessionStorage", "indexedDB", "chrome.storage", "fetch(", "console."];
  for (const id of forbidden) {
    assert.equal(src.includes(id), false, `evidence-note.ts must not contain "${id}"`);
  }
});
