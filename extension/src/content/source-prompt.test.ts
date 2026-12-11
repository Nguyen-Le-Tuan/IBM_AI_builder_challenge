import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  parsePastedUrl,
  createSourcePrompt,
  MAX_SOURCE_URL_LENGTH,
  PROMPT_TEXT,
  PROMPT_ERROR_TEXT,
} from "./source-prompt.js";

// ── helpers ───────────────────────────────────────────────────────────────────

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function getField(prompt: ReturnType<typeof createSourcePrompt>) {
  return prompt.element.shadowRoot!.querySelector(
    '[data-part="input"]'
  ) as HTMLInputElement;
}

function getError(prompt: ReturnType<typeof createSourcePrompt>) {
  return prompt.element.shadowRoot!.querySelector(
    '[data-part="error"]'
  ) as HTMLElement;
}

function getSubmit(prompt: ReturnType<typeof createSourcePrompt>) {
  return prompt.element.shadowRoot!.querySelector(
    '[data-part="submit"]'
  ) as HTMLButtonElement;
}

function getCancel(prompt: ReturnType<typeof createSourcePrompt>) {
  return prompt.element.shadowRoot!.querySelector(
    '[data-part="cancel"]'
  ) as HTMLButtonElement;
}

function makeHandlers() {
  const submitted: string[] = [];
  let cancelled = 0;
  const handlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelled += 1; },
  };
  return { handlers, submitted, get cancelled() { return cancelled; } };
}

// ── parsePastedUrl: Accepted ──────────────────────────────────────────────────

test("parsePastedUrl: accepts https://news.example/coffee-study", () => {
  // MOCK
  assert.equal(parsePastedUrl("https://news.example/coffee-study"), "https://news.example/coffee-study");
});

test("parsePastedUrl: trims whitespace from https://news.example/coffee-study", () => {
  // MOCK
  assert.equal(parsePastedUrl("  https://news.example/coffee-study \n"), "https://news.example/coffee-study");
});

test("parsePastedUrl: normalises protocol and hostname case", () => {
  // MOCK
  assert.equal(
    parsePastedUrl("HTTPS://News.Example/Coffee?x=1#part"),
    "https://news.example/Coffee?x=1#part"
  );
});

test("parsePastedUrl: appends trailing slash when no path", () => {
  // MOCK
  assert.equal(parsePastedUrl("https://news.example"), "https://news.example/");
});

test("parsePastedUrl: accepts http://127.0.0.1:8200/coffee-news.html", () => {
  // MOCK
  assert.equal(
    parsePastedUrl("http://127.0.0.1:8200/coffee-news.html"),
    "http://127.0.0.1:8200/coffee-news.html"
  );
});

test("parsePastedUrl: accepts 2048-character URL", () => {
  // MOCK - exactly 2048 chars
  const url = "https://news.example/" + "a".repeat(2027);
  assert.equal(url.length, 2048);
  assert.equal(parsePastedUrl(url), url);
});

test("parsePastedUrl: accepts URL with underscores, @, query and fragment", () => {
  // MOCK
  assert.equal(
    parsePastedUrl("https://news.example/a_b/@c?utm_source=x"),
    "https://news.example/a_b/@c?utm_source=x"
  );
});

// ── parsePastedUrl: Refused ───────────────────────────────────────────────────

test("parsePastedUrl: refuses empty string", () => {
  assert.equal(parsePastedUrl(""), null);
});

test("parsePastedUrl: refuses whitespace-only string", () => {
  assert.equal(parsePastedUrl("   "), null);
});

test("parsePastedUrl: refuses URL without protocol", () => {
  // MOCK
  assert.equal(parsePastedUrl("news.example/coffee-study"), null);
});

test("parsePastedUrl: refuses protocol-relative URL", () => {
  // MOCK
  assert.equal(parsePastedUrl("//news.example/a"), null);
});

test("parsePastedUrl: refuses ftp protocol", () => {
  // MOCK
  assert.equal(parsePastedUrl("ftp://files.example/x"), null);
});

test("parsePastedUrl: refuses javascript: protocol", () => {
  assert.equal(parsePastedUrl("javascript:alert(1)"), null);
});

test("parsePastedUrl: refuses mailto: protocol", () => {
  // MOCK
  assert.equal(parsePastedUrl("mailto:a@b.example"), null);
});

test("parsePastedUrl: refuses https:// with no host", () => {
  assert.equal(parsePastedUrl("https://"), null);
});

test("parsePastedUrl: refuses URL with space in path", () => {
  // MOCK
  assert.equal(parsePastedUrl("https://news.example/a b"), null);
});

test("parsePastedUrl: refuses a sentence containing a URL", () => {
  // MOCK
  assert.equal(parsePastedUrl("see https://news.example/a"), null);
});

test("parsePastedUrl: refuses URL with credentials", () => {
  // MOCK
  assert.equal(parsePastedUrl("https://user:secret@news.example/a"), null);
});

test("parsePastedUrl: refuses 2049-character URL", () => {
  // MOCK - exactly 2049 chars
  const url = "https://news.example/" + "a".repeat(2028);
  assert.equal(url.length, 2049);
  assert.equal(parsePastedUrl(url), null);
});

test("parsePastedUrl: refuses URL with control character", () => {
  // MOCK
  assert.equal(
    parsePastedUrl("https://news.example/a" + String.fromCharCode(1) + "b"),
    null
  );
});

test("parsePastedUrl: refuses URL whose normalised form exceeds 2048 chars", () => {
  // MOCK - percent-encoded form of 700 × 'é' (U+00E9) is 700×6 = 4200 chars (each é → %C3%A9), normalised form is 4221
  const url = "https://news.example/" + "é".repeat(700);
  assert.equal(parsePastedUrl(url), null);
});

// ── parsePastedUrl: Never throws ─────────────────────────────────────────────

test("parsePastedUrl: returns null for null input, never throws", () => {
  assert.equal(parsePastedUrl(null as unknown as string), null);
});

test("parsePastedUrl: returns null for numeric input, never throws", () => {
  assert.equal(parsePastedUrl(123 as unknown as string), null);
});

// ── createSourcePrompt: Built closed ─────────────────────────────────────────

test("createSourcePrompt: built closed - structure", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);

  // doc.body contains exactly one [data-ieh-source-prompt]
  const all = doc.body.querySelectorAll("[data-ieh-source-prompt]");
  assert.equal(all.length, 1);

  // has hidden attribute
  assert.ok(prompt.element.hasAttribute("hidden"));

  // isOpen() is false
  assert.equal(prompt.isOpen(), false);

  // style properties
  assert.equal(prompt.element.style.position, "fixed");
  // D-043 (U3): the prompt sits where the source panel sits, docked top right, 380 px wide.
  assert.equal(prompt.element.style.top, "72px");
  assert.equal(prompt.element.style.right, "16px");
  assert.equal(prompt.element.style.width, "380px");

  // shadow root has exactly one [data-part="panel"]
  const panels = prompt.element.shadowRoot!.querySelectorAll('[data-part="panel"]');
  assert.equal(panels.length, 1);

  // the panel's five children in order
  const panel = panels[0];
  const children = panel.children;
  assert.equal(children.length, 5);
  assert.equal(children[0].getAttribute("data-part"), "text");
  assert.equal(children[1].getAttribute("data-part"), "input");
  assert.equal(children[2].getAttribute("data-part"), "error");
  assert.equal(children[3].getAttribute("data-part"), "submit");
  assert.equal(children[4].getAttribute("data-part"), "cancel");
});

// ── createSourcePrompt: Copy ──────────────────────────────────────────────────

test("createSourcePrompt: copy - text content and aria attributes", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);

  const textPart = prompt.element.shadowRoot!.querySelector('[data-part="text"]')!;
  assert.equal(textPart.textContent, PROMPT_TEXT);

  const submitBtn = getSubmit(prompt);
  assert.equal(submitBtn.textContent, "Check");

  const cancelBtn = getCancel(prompt);
  assert.equal(cancelBtn.textContent, "Cancel");

  const field = getField(prompt);
  assert.equal(field.getAttribute("aria-label"), "Link to the source");

  const panel = prompt.element.shadowRoot!.querySelector('[data-part="panel"]')!;
  assert.equal(panel.getAttribute("role"), "dialog");
  assert.equal(panel.getAttribute("aria-label"), "Source link");
});

// ── createSourcePrompt: Open ──────────────────────────────────────────────────

test("createSourcePrompt: open - host has no hidden, isOpen true, field empty, error hidden, field focused", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const { handlers } = makeHandlers();

  prompt.open(handlers);

  assert.ok(!prompt.element.hasAttribute("hidden"), "host should not have hidden attribute");
  assert.equal(prompt.isOpen(), true);

  const field = getField(prompt);
  assert.equal(field.value, "");

  const error = getError(prompt);
  assert.ok(error.hasAttribute("hidden"), "error should be hidden");

  // activeElement is the field
  assert.equal(prompt.element.shadowRoot!.activeElement, field);
});

// ── createSourcePrompt: Submit a link ────────────────────────────────────────

test("createSourcePrompt: submit a link - calls onSubmit with normalised URL, closes", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const submitted: string[] = [];
  let cancelledCount = 0;
  const trackHandlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelledCount += 1; },
  };

  prompt.open(trackHandlers);
  const field = getField(prompt);
  // MOCK
  field.value = "  https://news.example/coffee-study ";
  getSubmit(prompt).click();

  assert.equal(submitted.length, 1);
  assert.equal(submitted[0], "https://news.example/coffee-study");
  assert.equal(cancelledCount, 0);
  assert.equal(prompt.isOpen(), false);
  assert.ok(prompt.element.hasAttribute("hidden"));
  assert.equal(field.value, "");
});

// ── createSourcePrompt: Enter submits ────────────────────────────────────────

test("createSourcePrompt: Enter key on field submits", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const { handlers, submitted } = makeHandlers();

  prompt.open(handlers);
  const field = getField(prompt);
  // MOCK
  field.value = "https://news.example/coffee-study";
  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }) as unknown as Event
  );

  assert.equal(submitted.length, 1);
  assert.equal(submitted[0], "https://news.example/coffee-study");
});

// ── createSourcePrompt: Refused value keeps panel open ───────────────────────

test("createSourcePrompt: refused value - panel stays open, error shown, then success", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const h = makeHandlers();
  const { handlers, submitted } = h;

  prompt.open(handlers);
  const field = getField(prompt);
  const error = getError(prompt);
  const submit = getSubmit(prompt);

  // MOCK - refused value
  field.value = "news.example/coffee-study";
  submit.click();

  assert.equal(submitted.length, 0);
  assert.equal(h.cancelled, 0, "onCancel must not be called after a refused submission");
  assert.equal(prompt.isOpen(), true);
  assert.ok(!error.hasAttribute("hidden"), "error should not be hidden");
  assert.equal(error.textContent, PROMPT_ERROR_TEXT);

  // MOCK - valid value
  field.value = "https://news.example/coffee-study";
  submit.click();

  assert.equal(submitted.length, 1);
  assert.equal(h.cancelled, 0, "onCancel must not be called after a successful submission");
  assert.ok(error.hasAttribute("hidden"), "error should be hidden after success");
  assert.equal(error.textContent, "");
});

// ── createSourcePrompt: Cancel ────────────────────────────────────────────────

test("createSourcePrompt: cancel button calls onCancel and closes panel", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const submitted: string[] = [];
  let cancelled = 0;
  const handlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelled += 1; },
  };

  prompt.open(handlers);
  getCancel(prompt).click();

  assert.equal(cancelled, 1);
  assert.equal(submitted.length, 0);
  assert.equal(prompt.isOpen(), false);
});

test("createSourcePrompt: Escape on field cancels", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const submitted: string[] = [];
  let cancelled = 0;
  const handlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelled += 1; },
  };

  prompt.open(handlers);
  const field = getField(prompt);
  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );

  assert.equal(cancelled, 1);
  assert.equal(submitted.length, 0);
  assert.equal(prompt.isOpen(), false);
});

test("createSourcePrompt: Escape on submit button cancels", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const submitted: string[] = [];
  let cancelled = 0;
  const handlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelled += 1; },
  };

  prompt.open(handlers);
  const submitBtn = getSubmit(prompt);
  submitBtn.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );

  assert.equal(cancelled, 1);
  assert.equal(submitted.length, 0);
  assert.equal(prompt.isOpen(), false);
});

// ── createSourcePrompt: Closed means inert ────────────────────────────────────

test("createSourcePrompt: closed panel - all interactions are inert", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const submitted: string[] = [];
  let cancelled = 0;
  const handlers = {
    onSubmit: (u: string) => { submitted.push(u); },
    onCancel: () => { cancelled += 1; },
  };

  // Panel was never opened
  const field = getField(prompt);
  // MOCK
  field.value = "https://news.example/coffee-study";
  getSubmit(prompt).click();
  assert.equal(submitted.length, 0);
  assert.equal(cancelled, 0);

  getCancel(prompt).click();
  assert.equal(cancelled, 0);

  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(submitted.length, 0);

  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(cancelled, 0);

  // Now open and close, then verify inert again
  prompt.open(handlers);
  prompt.close();

  field.value = "https://news.example/coffee-study";
  getSubmit(prompt).click();
  assert.equal(submitted.length, 0);

  getCancel(prompt).click();
  assert.equal(cancelled, 0);

  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(submitted.length, 0);

  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );
  assert.equal(cancelled, 0);
});

// ── createSourcePrompt: New handlers replace old ones ────────────────────────

test("createSourcePrompt: open twice - second handlers used for submit", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);

  const submitted1: string[] = [];
  let cancelled1 = 0;
  const submitted2: string[] = [];
  let cancelled2 = 0;
  const h1 = {
    onSubmit: (u: string) => { submitted1.push(u); },
    onCancel: () => { cancelled1 += 1; },
  };
  const h2 = {
    onSubmit: (u: string) => { submitted2.push(u); },
    onCancel: () => { cancelled2 += 1; },
  };

  prompt.open(h1);
  prompt.open(h2);

  const field = getField(prompt);
  // MOCK
  field.value = "https://news.example/coffee-study";
  getSubmit(prompt).click();

  assert.equal(submitted1.length, 0, "h1.onSubmit must not be called");
  assert.equal(cancelled1, 0, "h1.onCancel must not be called");
  assert.equal(submitted2.length, 1, "h2.onSubmit must be called once");
  assert.equal(cancelled2, 0, "h2.onCancel must not be called");
});

test("createSourcePrompt: open, close, open again - second handlers used for cancel", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);

  const submitted1: string[] = [];
  let cancelled1 = 0;
  const submitted2: string[] = [];
  let cancelled2 = 0;
  const h1 = {
    onSubmit: (u: string) => { submitted1.push(u); },
    onCancel: () => { cancelled1 += 1; },
  };
  const h2 = {
    onSubmit: (u: string) => { submitted2.push(u); },
    onCancel: () => { cancelled2 += 1; },
  };

  prompt.open(h1);
  prompt.close();
  prompt.open(h2);
  getCancel(prompt).click();

  assert.equal(cancelled1, 0, "h1.onCancel must not be called");
  assert.equal(submitted1.length, 0, "h1.onSubmit must not be called");
  assert.equal(cancelled2, 1, "h2.onCancel must be called once");
  assert.equal(submitted2.length, 0, "h2.onSubmit must not be called");
});

// ── createSourcePrompt: open starts clean ─────────────────────────────────────

test("createSourcePrompt: open starts clean after refused value", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const { handlers } = makeHandlers();

  prompt.open(handlers);
  const field = getField(prompt);
  const error = getError(prompt);

  // Produce a visible error
  // MOCK
  field.value = "news.example/coffee-study";
  getSubmit(prompt).click();
  assert.ok(!error.hasAttribute("hidden"));

  // Close and reopen
  prompt.close();
  prompt.open(handlers);

  assert.equal(field.value, "");
  assert.ok(error.hasAttribute("hidden"), "error should be hidden after re-open");
  assert.equal(error.textContent, "");
});

// ── createSourcePrompt: The page does not see events ─────────────────────────

test("createSourcePrompt: events do not propagate to doc", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  const { handlers } = makeHandlers();
  prompt.open(handlers);

  const ISOLATED_EVENTS = [
    "keydown", "keyup", "keypress",
    "mousedown", "mouseup", "click", "dblclick", "contextmenu",
    "pointerdown", "pointerup",
    "paste", "copy", "cut", "beforeinput", "input",
  ];

  const field = getField(prompt);
  const reached: string[] = [];

  for (const type of ISOLATED_EVENTS) {
    (doc as unknown as EventTarget).addEventListener(type, () => { reached.push(type); });
  }
  (doc as unknown as EventTarget).addEventListener("ieh-test", () => { reached.push("ieh-test"); });

  for (const type of ISOLATED_EVENTS) {
    field.dispatchEvent(
      new window.Event(type, { bubbles: true, composed: true }) as unknown as Event
    );
  }

  // Control: ieh-test should reach doc
  field.dispatchEvent(
    new window.Event("ieh-test", { bubbles: true, composed: true }) as unknown as Event
  );

  // None of the 15 isolated events should have reached doc
  for (const type of ISOLATED_EVENTS) {
    assert.ok(!reached.includes(type), `event ${type} should not reach doc`);
  }
  // Control event should have reached doc
  assert.ok(reached.includes("ieh-test"), "ieh-test control event should reach doc");
});

// ── createSourcePrompt: Look ──────────────────────────────────────────────────

test("createSourcePrompt: style contains :host([hidden]) and no gradient or url(", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);

  const styleEl = prompt.element.shadowRoot!.querySelector("style")!;
  const css = styleEl.textContent ?? "";

  assert.ok(css.includes(":host([hidden])"), "style should contain :host([hidden])");
  assert.ok(!css.includes("gradient"), "style should not contain gradient");
  assert.ok(!css.includes("url("), "style should not contain url(");
});

// ── Regression: Escape calls onCancel exactly once even if handler reopens ───

test("createSourcePrompt: Escape on field calls onCancel exactly once when handler reopens prompt", () => {
  const { window, doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  let cancelCount = 0;

  // Handler that immediately reopens the prompt (simulates a caller that presents the prompt again)
  const reopeningHandlers = {
    onSubmit: () => {},
    onCancel: () => {
      cancelCount += 1;
      // Reopen with a no-op handler so a second Escape won't count
      prompt.open({ onSubmit: () => {}, onCancel: () => {} });
    },
  };

  prompt.open(reopeningHandlers);
  const field = getField(prompt);
  field.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }) as unknown as Event
  );

  // onCancel must have been called exactly once — not twice
  assert.equal(cancelCount, 1, "onCancel should be called exactly once");
  // The handler reopened the prompt, so it should still be open
  assert.equal(prompt.isOpen(), true, "prompt should be open (reopened by handler)");
});

// ── source-prompt.ts file content checks ─────────────────────────────────────

test("source-prompt.ts: does not contain forbidden strings", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/content/source-prompt.ts"),
    "utf-8"
  );

  const forbidden = [
    "fetch(",
    "XMLHttpRequest",
    "innerHTML",
    "chrome.",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "console.",
  ];

  for (const pattern of forbidden) {
    assert.ok(
      !src.includes(pattern),
      `source-prompt.ts must not contain "${pattern}"`
    );
  }
});
