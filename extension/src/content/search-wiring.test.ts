import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import { initContentScript, searchOutcome } from "./content-script.js";
import { SEARCHING_TEXT, NO_SOURCES_TEXT, SEARCH_UNAVAILABLE_TEXT } from "./source-picker.js";
import { PROMPT_TEXT, CHOOSE_TEXT } from "./source-prompt.js";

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

// Criterion: Nothing found
test("nothing found: the paste prompt says no possible sources were found", async () => {
  const t = setup(true, true);
  pressCheck(t, "a1");
  await macrotask();

  // Resolve with zero candidates but one "ok" API — "none" outcome
  // MOCK
  t.searches[0].resolve({ ok: true, response: { query: "MOCK query", candidates: [], apis: [{ name: "openalex", status: "ok" }] } });
  await macrotask();

  const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
  assert.ok(pickerHost.hasAttribute("hidden"), "picker is hidden");

  const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt opens");
  const promptShadow = promptHost.shadowRoot!;
  const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
  assert.equal(textEl.textContent, NO_SOURCES_TEXT, "prompt text is NO_SOURCES_TEXT");
  assert.equal(textEl.textContent, "No possible sources found. Paste the link to the source:", "literal text matches Goal");
  const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
  assert.equal(field.value, "", "field is empty");

  // FIND_SOURCES is the only message sent
  assert.equal(t.sent.length, 1, "FIND_SOURCES is the only message");
  assert.equal((t.sent[0] as Record<string, unknown>)["type"], "FIND_SOURCES", "only message is FIND_SOURCES");
});

// Criterion: Search unavailable
test("search unavailable: the paste prompt says search is not available", async () => {
  const cases: Array<{ label: string; run: (t: SetupResult) => void }> = [
    {
      label: "ok: false",
      run: (t) => {
        // MOCK
        t.searches[0].resolve({ ok: false });
      },
    },
    {
      label: "timeout API, zero candidates",
      run: (t) => {
        // MOCK
        t.searches[0].resolve({ ok: true, response: { query: "", candidates: [], apis: [{ name: "openalex", status: "timeout" }] } });
      },
    },
    {
      label: "rejected FIND_SOURCES promise",
      run: (t) => {
        t.searches[0].reject(new Error("MOCK rejection"));
      },
    },
  ];

  for (const c of cases) {
    const t = setup(true, true);
    pressCheck(t, "a1");
    await macrotask();
    c.run(t);
    await macrotask();

    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    assert.ok(pickerHost.hasAttribute("hidden"), `${c.label}: picker is hidden`);

    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), `${c.label}: prompt opens`);
    const promptShadow = promptHost.shadowRoot!;
    const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
    assert.equal(textEl.textContent, SEARCH_UNAVAILABLE_TEXT, `${c.label}: text is SEARCH_UNAVAILABLE_TEXT`);
    assert.equal(textEl.textContent, "Search is not available right now. Paste the link to the source:", `${c.label}: literal text matches Goal`);
    const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
    assert.equal(field.value, "", `${c.label}: field is empty`);

    const findSourcesCount = t.sent.filter((m) => (m as Record<string, unknown>)["type"] === "FIND_SOURCES").length;
    assert.equal(findSourcesCount, 1, `${c.label}: exactly one FIND_SOURCES`);
    assert.equal(t.sent.length, 1, `${c.label}: FIND_SOURCES is the only message sent`);
  }

  // Also test throwOnSearch=true
  {
    const c = "send throws";
    const t = setup(true, true, true);
    pressCheck(t, "a1");
    await macrotask();

    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    assert.ok(pickerHost.hasAttribute("hidden"), `${c}: picker is hidden`);

    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(!promptHost.hasAttribute("hidden"), `${c}: prompt opens`);
    const promptShadow = promptHost.shadowRoot!;
    const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
    assert.equal(textEl.textContent, SEARCH_UNAVAILABLE_TEXT, `${c}: text is SEARCH_UNAVAILABLE_TEXT`);
    const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
    assert.equal(field.value, "", `${c}: field is empty`);
    // throwOnSearch: send pushes FIND_SOURCES then throws; FIND_SOURCES is the only message
    assert.equal(t.sent.length, 1, `${c}: FIND_SOURCES is the only message sent`);
    assert.equal((t.sent[0] as Record<string, unknown>)["type"], "FIND_SOURCES", `${c}: the one message is FIND_SOURCES`);
  }
});

// Criterion: A stale answer is dropped
test("a stale answer is dropped", async () => {
  // Sub-case 1: Check #a1, then #a3; answering first search with results leaves picker in searching state
  {
    const t = setup(true, true);
    pressCheck(t, "a1");
    await macrotask();
    pressCheck(t, "a3");
    await macrotask();

    // Answer the first (stale) search with results
    t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
    await macrotask();

    // Picker should still be open in searching state (no candidates)
    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    assert.ok(!pickerHost.hasAttribute("hidden"), "picker still open after stale answer");
    const pickerShadow = pickerHost.shadowRoot!;
    const candidates = pickerShadow.querySelectorAll("[data-part='candidate']");
    assert.equal(candidates.length, 0, "no candidate blocks after stale answer");

    // Now answer the second (current) search with results
    t.searches[1].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
    await macrotask();

    // Picker should show 3 candidates
    const candidatesAfter = pickerShadow.querySelectorAll("[data-part='candidate']");
    assert.equal(candidatesAfter.length, 3, "3 candidate blocks after current answer");
  }

  // Sub-case 2: Check #a1, then #a2 (has link); answering first search with results leaves picker and prompt hidden
  {
    const t = setup(true, true);
    pressCheck(t, "a1");
    await macrotask();
    pressCheck(t, "a2");
    await macrotask();

    // Answer the first (stale) search with results
    t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
    await macrotask();

    const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
    assert.ok(pickerHost.hasAttribute("hidden"), "picker hidden after stale answer (a2 had link)");

    const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
    assert.ok(promptHost.hasAttribute("hidden"), "prompt hidden after stale answer (a2 had link)");
  }
});

// Criterion: The heading does not stick
test("the heading does not stick: Paste a link instead after a heading shows today's text", async () => {
  const t = setup(true, true);

  // First Check on #a1 → nothing found → NO_SOURCES_TEXT
  pressCheck(t, "a1");
  await macrotask();
  // MOCK
  t.searches[0].resolve({ ok: true, response: { query: "MOCK query", candidates: [], apis: [{ name: "openalex", status: "ok" }] } });
  await macrotask();

  // Verify prompt opened with NO_SOURCES_TEXT
  const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt opens after nothing found");
  const promptShadowFirst = promptHost.shadowRoot!;
  const textElFirst = promptShadowFirst.querySelector('[data-part="text"]') as HTMLElement;
  assert.equal(textElFirst.textContent, NO_SOURCES_TEXT, "prompt text is NO_SOURCES_TEXT after nothing found");

  // Second Check on #a3 → opens picker in searching state
  pressCheck(t, "a3");
  await macrotask();

  const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
  assert.ok(!pickerHost.hasAttribute("hidden"), "picker is open in searching state");
  const pickerShadow = pickerHost.shadowRoot!;
  const statusEl = pickerShadow.querySelector('[data-part="status"]') as HTMLElement;
  assert.equal(statusEl.textContent, SEARCHING_TEXT, "picker shows SEARCHING_TEXT");

  // Click "Paste a link instead" → opens prompt with PROMPT_TEXT (not NO_SOURCES_TEXT)
  const pasteBtn = pickerShadow.querySelector('[data-part="paste"]') as HTMLButtonElement;
  pasteBtn.click();
  await macrotask();

  assert.ok(!promptHost.hasAttribute("hidden"), "prompt opens after Paste a link instead");
  const promptShadow = promptHost.shadowRoot!;
  const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
  assert.equal(textEl.textContent, PROMPT_TEXT, "prompt text is PROMPT_TEXT (not the previous heading)");
});

// Criterion: The pure function
test("searchOutcome: results, none and unavailable", () => {
  // "results": example contract with 3 candidates
  const resultsOutcome = searchOutcome({ ok: true, response: SOURCE_SEARCH_RESPONSE });
  assert.equal(resultsOutcome.kind, "results", "results kind");
  if (resultsOutcome.kind === "results") {
    assert.equal(resultsOutcome.query, SOURCE_SEARCH_RESPONSE.query, "query matches");
    assert.equal(resultsOutcome.candidates.length, 3, "3 candidates");
  }

  // "none": zero candidates, one "ok" API
  // MOCK
  const noneOutcome = searchOutcome({ ok: true, response: { query: "MOCK q", candidates: [], apis: [{ name: "openalex", status: "ok" }] } });
  assert.equal(noneOutcome.kind, "none", "none kind");

  // "unavailable": { ok: false }
  // MOCK
  assert.equal(searchOutcome({ ok: false }).kind, "unavailable", "unavailable for ok:false");
  // "unavailable": undefined
  assert.equal(searchOutcome(undefined).kind, "unavailable", "unavailable for undefined");
  // "unavailable": { ok: true, response: {} }
  // MOCK
  assert.equal(searchOutcome({ ok: true, response: {} }).kind, "unavailable", "unavailable for malformed response");
  // "unavailable": zero candidates, only timeout API
  // MOCK
  assert.equal(
    searchOutcome({ ok: true, response: { query: "", candidates: [], apis: [{ name: "openalex", status: "timeout" }] } }).kind,
    "unavailable",
    "unavailable for timeout-only API",
  );
});

// Criterion: Cancel while searching
test("cancel while searching: nothing more is sent, and a late answer shows nothing", async () => {
  const t = setup(true, true);
  pressCheck(t, "a1");
  await macrotask();

  assert.equal(t.sent.length, 1, "FIND_SOURCES sent");

  // Click cancel
  const pickerHost = t.doc.querySelector("[data-ieh-source-picker]") as HTMLElement;
  const pickerShadow = pickerHost.shadowRoot!;
  const cancelBtn = pickerShadow.querySelector('[data-part="cancel"]') as HTMLButtonElement;
  cancelBtn.click();
  await macrotask();

  // Picker is hidden
  assert.ok(pickerHost.hasAttribute("hidden"), "picker is hidden after cancel");
  // No new messages
  assert.equal(t.sent.length, 1, "no additional messages after cancel");

  // Late answer with results — picker and prompt should stay hidden
  t.searches[0].resolve({ ok: true, response: SOURCE_SEARCH_RESPONSE });
  await macrotask();

  assert.ok(pickerHost.hasAttribute("hidden"), "picker stays hidden after late answer");
  const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(promptHost.hasAttribute("hidden"), "prompt stays hidden after late answer");
});

// Criterion: "Other source…"
test("'Other source…' opens the prompt with CHOOSE_TEXT and does not search", async () => {
  const t = setup(true, true);
  pressCheck(t, "a1", true);  // choose=true → "Other source…"
  await macrotask();

  // No messages sent
  assert.equal(t.sent.length, 0, "no messages sent");

  // Prompt opens with CHOOSE_TEXT
  const promptHost = t.doc.querySelector("[data-ieh-source-prompt]") as HTMLElement;
  assert.ok(!promptHost.hasAttribute("hidden"), "prompt opens");
  const promptShadow = promptHost.shadowRoot!;
  const textEl = promptShadow.querySelector('[data-part="text"]') as HTMLElement;
  assert.equal(textEl.textContent, CHOOSE_TEXT, "prompt text is CHOOSE_TEXT");

  // Field is empty (no source link on #a1)
  const field = promptShadow.querySelector('[data-part="input"]') as HTMLInputElement;
  assert.equal(field.value, "", "field is empty");

  // No FIND_SOURCES message
  assert.equal(t.sent.some((m) => (m as Record<string, unknown>)["type"] === "FIND_SOURCES"), false, "no FIND_SOURCES");
});

// Criterion: The real start-up turns the search on
test("the real start-up turns the search on", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/content/content-script.ts"),
    "utf-8",
  );
  const lastIdx = src.lastIndexOf("initContentScript(");
  assert.ok(lastIdx >= 0, "initContentScript call not found");
  const afterCall = src.slice(lastIdx);
  const untilClose = afterCall.slice(0, afterCall.indexOf(");") + 2);
  const trueMatches = untilClose.match(/\btrue\b/g);
  assert.ok(trueMatches !== null && trueMatches.length === 2, `last initContentScript( ... ); contains true exactly twice, found: ${JSON.stringify(trueMatches)}`);
});
