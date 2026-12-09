import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { initContentScript } from "./content-script.js";
import { SEARCHING_TEXT } from "./source-picker.js";
import { PROMPT_TEXT } from "./source-prompt.js";

// ---------------------------------------------------------------------------
// MOCK page markup
// ---------------------------------------------------------------------------
// MOCK
const MOCK_HTML = `
<main>
<article id="a1"><p>Coffee prevents Alzheimer's, new study shows.</p></article>
<article id="a2"><p>MOCK post with a link.</p><a href="https://news.example/story">news</a></article>
<article id="a3"><p>MOCK second post without a link.</p></article>
</main>
`;

// ---------------------------------------------------------------------------
// MOCK contract data
// ---------------------------------------------------------------------------
// MOCK
const SOURCE_SEARCH_RESPONSE = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/source_search_response.example.json"), "utf-8")
);
// MOCK
const CHECK_REQUEST_SEARCH_PICK = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/check_request_search_pick.example.json"), "utf-8")
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Wait one macrotask. */
function macrotask(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

/** Select the text of `#<id> p` and dispatch mouseup. */
function selectText(t: ReturnType<typeof setup>, id: string): void {
  const { window, doc } = t;
  const el = doc.querySelector(`#${id} p`)!;
  const range = doc.createRange();
  range.selectNodeContents(el);
  if (!(range as unknown as Record<string, unknown>)["getBoundingClientRect"]) {
    (range as unknown as Record<string, unknown>)["getBoundingClientRect"] = () =>
      ({ left: 10, bottom: 20, top: 10, right: 50, width: 40, height: 10 });
  }
  const sel = {
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
  };
  (doc as unknown as Record<string, unknown>)["getSelection"] = () => sel;
  const WinEvent = (window as unknown as { Event: typeof Event })["Event"];
  doc.dispatchEvent(new WinEvent("mouseup", { bubbles: true }) as unknown as Event);
}

interface SetupResult {
  window: Window;
  doc: Document;
  sent: unknown[];
  searches: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }>;
}

/** Build a fresh page and initContentScript with the given flags. */
function setup(askForSource: boolean, searchWhenNoLink?: boolean, throwOnSearch = false): SetupResult {
  const window = new Window({ url: "http://127.0.0.1:8100/index.html" });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = MOCK_HTML;

  const sent: unknown[] = [];
  const searches: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];

  const send = (message: unknown): Promise<unknown> => {
    const msg = message as Record<string, unknown>;
    sent.push(msg);
    if (msg["type"] === "FIND_SOURCES") {
      if (throwOnSearch) {
        throw new Error("MOCK search error");
      }
      return new Promise<unknown>((resolve, reject) => {
        searches.push({ resolve, reject });
      });
    }
    // CHECK_SELECTION: never settles
    return new Promise<unknown>(() => {});
  };

  if (searchWhenNoLink === undefined) {
    initContentScript(doc, send as never, null, askForSource);
  } else {
    initContentScript(doc, send as never, null, askForSource, searchWhenNoLink);
  }

  return { window, doc, sent, searches };
}

/** Click the Check button (or "Other source…") in the shadow root of [data-ieh-check]. */
function pressCheck(t: SetupResult, id: string, choose = false): void {
  selectText(t, id);
  const { window, doc } = t;
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  const shadow = host.shadowRoot!;
  const button = choose
    ? (shadow.querySelector('[data-part="choose"]') as HTMLButtonElement)
    : (shadow.querySelector("button") as HTMLButtonElement);
  button.click();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

// Criterion: Flag off
test("flag off: no picker when flag is off, correct fallback behaviour", async () => {
  // Case 1: initContentScript(doc, send, null, true) — no fifth arg, no picker, no link → opens prompt
  {
    const t = setup(true);
    assert.equal(t.doc.querySelector("[data-ieh-source-picker]"), null, "case1: no picker element");
    pressCheck(t, "a1");
    await macrotask();
    assert.equal(t.sent.length, 0, "case1: no messages sent (opens prompt)");
    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), "case1: prompt opens");
  }

  // Case 2: initContentScript(doc, send, null, false, true) — askForSource=false, so no picker, no link → sends CHECK_SELECTION
  {
    const t = setup(false, true);
    assert.equal(t.doc.querySelector("[data-ieh-source-picker]"), null, "case2: no picker element");
    pressCheck(t, "a1");
    await macrotask();
    assert.equal(t.sent.length, 1, "case2: one message sent");
    const msg = t.sent[0] as Record<string, unknown>;
    assert.equal(msg["type"], "CHECK_SELECTION", "case2: CHECK_SELECTION");
    assert.equal(msg["source_url"], null, "case2: source_url null");
    assert.equal(t.sent.some((m) => (m as Record<string, unknown>)["type"] === "FIND_SOURCES"), false, "case2: no FIND_SOURCES");
  }
});

// Criterion: Search, results and a pick
test("search: results and a pick", async () => {
  const t = setup(true, true);
  pressCheck(t, "a1");
  await macrotask();

  // Exactly one message, FIND_SOURCES with correct post_text
  assert.equal(t.sent.length, 1, "one message sent");
  assert.deepEqual(t.sent[0], {
    type: "FIND_SOURCES",
    post_text: "Coffee prevents Alzheimer's, new study shows.",
  });

  // Picker is open
  const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
  assert.ok(!pickerHost.hasAttribute("hidden"), "picker is open (no hidden)");

  // Status text shows SEARCHING_TEXT
  const pickerShadow = pickerHost.shadowRoot!;
  const statusEl = pickerShadow.querySelector('[data-part="status"]') as HTMLElement;
  assert.equal(statusEl.textContent, SEARCHING_TEXT, "status shows SEARCHING_TEXT");

  // Prompt stays hidden
  const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(promptHost.hasAttribute("hidden"), "prompt stays hidden");

  // Status host ([data-ieh-status]) is hidden
  const statusHost = t.doc.querySelector("[data-ieh-status]") as HTMLElement | null;
  if (statusHost) {
    assert.ok(statusHost.hasAttribute("hidden"), "status host is hidden");
  }

  // Resolve the FIND_SOURCES promise with the example response
  t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
  await macrotask();

  // Picker shows 3 candidate blocks
  const candidates = pickerShadow.querySelectorAll("[data-part='candidate']");
  assert.equal(candidates.length, 3, "3 candidate blocks");

  // FIND_SOURCES is still the only message
  assert.equal(t.sent.length, 1, "still only one message after results");

  // Check the first radio and click pick
  const firstRadio = pickerShadow.querySelector('input[type="radio"]') as HTMLInputElement;
  firstRadio.checked = true;
  const pickBtn = pickerShadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  pickBtn.click();
  await macrotask();

  // Last message deep-equals the check_request_search_pick contract
  const lastMsg = t.sent[t.sent.length - 1] as Record<string, unknown>;
  assert.deepEqual(lastMsg, {
    type: "CHECK_SELECTION",
    ...CHECK_REQUEST_SEARCH_PICK,
  });

  // Picker is hidden
  assert.ok(pickerHost.hasAttribute("hidden"), "picker is hidden after pick");

  // Status host is visible (sendCheck called showStatus)
  const statusHostAfter = t.doc.querySelector("[data-ieh-status]") as HTMLElement | null;
  if (statusHostAfter) {
    assert.ok(!statusHostAfter.hasAttribute("hidden"), "status host has no hidden after pick");
  }
});

// Criterion: A link found
test("a link found: sends CHECK_SELECTION immediately, no FIND_SOURCES, picker stays hidden", async () => {
  const t = setup(true, true);
  pressCheck(t, "a2");
  await macrotask();

  assert.equal(t.sent.length, 1, "one message");
  const msg = t.sent[0] as Record<string, unknown>;
  assert.equal(msg["type"], "CHECK_SELECTION", "CHECK_SELECTION");
  assert.equal(msg["source_url"], "https://news.example/story", "correct source_url");
  assert.equal(t.sent.some((m) => (m as Record<string, unknown>)["type"] === "FIND_SOURCES"), false, "no FIND_SOURCES");

  const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
  assert.ok(pickerHost.hasAttribute("hidden"), "picker stays hidden");
});

// Criterion: None of these / Paste instead (shared test)
test("none of these and paste instead: both open prompt with PROMPT_TEXT", async () => {
  // Case 1: None of these
  {
    const t = setup(true, true);
    pressCheck(t, "a1");
    await macrotask();
    t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
    await macrotask();

    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    const pickerShadow = pickerHost.shadowRoot!;
    const noneBtn = pickerShadow.querySelector('[data-part="none"]') as HTMLButtonElement;
    noneBtn.click();
    await macrotask();

    // Prompt opens with PROMPT_TEXT and empty field
    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), "case1 none: prompt opens");
    const promptShadow = promptHost.shadowRoot!;
    const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
    assert.equal(textEl.textContent, PROMPT_TEXT, "case1 none: prompt text is PROMPT_TEXT");
    const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
    assert.equal(field.value, "", "case1 none: field is empty");

    // Submit a URL
    field.value = "https://news.example/coffee-study";
    const submitBtn = promptShadow.querySelector('[data-part="submit"]') as HTMLButtonElement;
    submitBtn.click();
    await macrotask();

    // Last message is CHECK_SELECTION with no source_origin
    const lastMsg = t.sent[t.sent.length - 1] as Record<string, unknown>;
    assert.deepEqual(lastMsg, {
      type: "CHECK_SELECTION",
      post_text: "Coffee prevents Alzheimer's, new study shows.",
      source_url: "https://news.example/coffee-study",
    });
    assert.ok(!Object.prototype.hasOwnProperty.call(lastMsg, "source_origin"), "no source_origin key");
  }

  // Case 2: Paste instead while searching
  {
    const t = setup(true, true);
    pressCheck(t, "a1");
    await macrotask();

    // Click paste instead (search still pending)
    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    const pickerShadow = pickerHost.shadowRoot!;
    const pasteBtn = pickerShadow.querySelector('[data-part="paste"]') as HTMLButtonElement;
    pasteBtn.click();
    await macrotask();

    // Prompt opens with PROMPT_TEXT
    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), "case2 paste: prompt opens");
    const promptShadow = promptHost.shadowRoot!;
    const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
    assert.equal(textEl.textContent, PROMPT_TEXT, "case2 paste: prompt text is PROMPT_TEXT");

    // A search answer with results that arrives later changes nothing
    t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
    await macrotask();

    // Picker stays hidden
    assert.ok(pickerHost.hasAttribute("hidden"), "case2 paste: picker stays hidden after late answer");
    // Prompt stays open
    assert.ok(!promptHost.hasAttribute("hidden"), "case2 paste: prompt stays open");
  }
});

// Criterion: Nothing found or search failed: today's prompt
test("nothing found or search failed: today's paste prompt opens", async () => {
  const cases: Array<{ label: string; setup: (t: SetupResult) => void }> = [
    {
      label: "empty candidates",
      setup: (t) => {
        t.searches[0].resolve({ ok: true, response: { query: "MOCK query", candidates: [], apis: [{ name: "openalex", status: "ok" }] } });
      },
    },
    {
      label: "ok: false",
      setup: (t) => {
        t.searches[0].resolve({ ok: false });
      },
    },
    {
      label: "rejected FIND_SOURCES promise",
      setup: (t) => {
        t.searches[0].reject(new Error("MOCK rejection"));
      },
    },
    {
      label: "send throws for FIND_SOURCES",
      setup: (_t) => {
        // throwOnSearch=true means send throws synchronously; no search entry added
      },
    },
  ];

  for (const c of cases) {
    const isThrow = c.label === "send throws for FIND_SOURCES";
    const t = setup(true, true, isThrow);
    pressCheck(t, "a1");
    await macrotask();
    c.setup(t);
    await macrotask();

    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    assert.ok(pickerHost.hasAttribute("hidden"), `${c.label}: picker is hidden`);

    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), `${c.label}: prompt opens`);
    const promptShadow = promptHost.shadowRoot!;
    const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
    assert.equal(textEl.textContent, PROMPT_TEXT, `${c.label}: prompt text is PROMPT_TEXT`);
    const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
    assert.equal(field.value, "", `${c.label}: field is empty`);

    // FIND_SOURCES is the only message (or no messages if throw)
    const findSourcesCount = t.sent.filter((m) => (m as Record<string, unknown>)["type"] === "FIND_SOURCES").length;
    const checkCount = t.sent.filter((m) => (m as Record<string, unknown>)["type"] === "CHECK_SELECTION").length;
    assert.equal(checkCount, 0, `${c.label}: no CHECK_SELECTION before prompt submit`);
    if (!isThrow) {
      assert.equal(findSourcesCount, 1, `${c.label}: exactly one FIND_SOURCES`);
    }
  }
});

// Criterion: The real start-up keeps the search off
test("the real start-up keeps the search off", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/content/content-script.ts"),
    "utf-8",
  );
  const lastIdx = src.lastIndexOf("initContentScript(");
  assert.ok(lastIdx >= 0, "initContentScript call not found");
  const afterCall = src.slice(lastIdx);
  const untilClose = afterCall.slice(0, afterCall.indexOf(");") + 2);
  const trueMatches = untilClose.match(/\btrue\b/g);
  assert.ok(trueMatches !== null && trueMatches.length === 1, `last initContentScript( ... ); contains true exactly once, found: ${JSON.stringify(trueMatches)}`);
});
