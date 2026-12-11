import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isFindSourcesMessage,
  isCheckSelectionMessage,
  isSourceSearchResponse,
} from "../shared/messages.js";
import { runSourceSearch, SOURCE_SEARCH_TIMEOUT_MS } from "./relay.js";
import { handleFindSourcesMessage, handleMessage } from "./service-worker.js";
import type { SourceSearchDeps } from "./relay.js";
import type { RelayDeps } from "./relay.js";

// MOCK data loaded from contracts
const mockRequest = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/source_search_request.example.json"), "utf-8")
); // MOCK
const mockResponse = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/source_search_response.example.json"), "utf-8")
); // MOCK
const mockCheckSearchPick = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/check_request_search_pick.example.json"), "utf-8")
); // MOCK

/** Never-resolving sleep — used so fetch result wins the race */
function neverSleep(): Promise<void> {
  return new Promise<void>(() => {});
}

function makeSearchDeps(
  fetchImpl: (...args: Parameters<typeof fetch>) => Promise<Response>,
  sleepImpl?: (ms: number) => Promise<void>
): SourceSearchDeps {
  return {
    fetch: fetchImpl as unknown as typeof fetch,
    baseUrl: "http://127.0.0.1:8000",
    sleep: sleepImpl ?? neverSleep,
    timeoutMs: 20000,
  };
}

function makeRelayDeps(
  fetchImpl: (...args: Parameters<typeof fetch>) => Promise<Response>
): RelayDeps {
  return {
    fetch: fetchImpl as unknown as typeof fetch,
    baseUrl: "http://127.0.0.1:8000",
    sleep: () => Promise.resolve(),
    pollIntervalMs: 50,
    maxPolls: 1,
  };
}

// ---- Guard: isFindSourcesMessage (table-driven) ----
test("isFindSourcesMessage: valid and invalid inputs", () => {
  const cases: [unknown, boolean][] = [
    [{ type: "FIND_SOURCES", post_text: "MOCK text" }, true],
    [null, false],
    ["FIND_SOURCES", false],
    [{ type: "FIND_SOURCES" }, false],
    [{ type: "FIND_SOURCES", post_text: 1 }, false],
    [{ type: "FIND_SOURCES", post_text: "MOCK", source_url: null }, false],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null }, false],
  ];
  for (const [value, expected] of cases) {
    assert.equal(
      isFindSourcesMessage(value),
      expected,
      `isFindSourcesMessage(${JSON.stringify(value)}) should be ${expected}`
    );
  }
});

// ---- Guard: isCheckSelectionMessage (table-driven) ----
test("isCheckSelectionMessage: valid and invalid inputs", () => {
  const cases: [unknown, boolean][] = [
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null }, true],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: "https://example.com", source_origin: "search_pick" }, true],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null, source_origin: "reader" }, false],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null, source_origin: "" }, false],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null, source_origin: null }, false],
    [{ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null, source_origin: 1 }, false],
    [{ type: "FIND_SOURCES", post_text: "MOCK" }, false],
  ];
  for (const [value, expected] of cases) {
    assert.equal(
      isCheckSelectionMessage(value),
      expected,
      `isCheckSelectionMessage(${JSON.stringify(value)}) should be ${expected}`
    );
  }
});

// ---- Guard: isSourceSearchResponse (table-driven) ----
test("isSourceSearchResponse: valid and invalid inputs", () => {
  // Build a bad candidate where source_url does not start with https://doi.org/
  const badUrlCandidate = { ...mockResponse.candidates[0], source_url: "http://example.com/x" };
  const responseWithBadUrl = { ...mockResponse, candidates: [badUrlCandidate, ...mockResponse.candidates.slice(1)] };

  // Build a bad candidate where year is a string
  const badYearCandidate = { ...mockResponse.candidates[0], year: "2026" };
  const responseWithBadYear = { ...mockResponse, candidates: [badYearCandidate, ...mockResponse.candidates.slice(1)] };

  const cases: [unknown, boolean][] = [
    [mockResponse, true],
    [{}, false],
    [null, false],
    [responseWithBadUrl, false],
    [responseWithBadYear, false],
  ];
  for (const [value, expected] of cases) {
    assert.equal(
      isSourceSearchResponse(value),
      expected,
      `isSourceSearchResponse(${JSON.stringify(value)}) should be ${expected}`
    );
  }
});

// ---- The request shape and success path ----
test("runSourceSearch: request shape and 200 success", async () => {
  const capturedCalls: { input: RequestInfo | URL; init?: RequestInit }[] = [];

  const deps = makeSearchDeps((input, init) => {
    capturedCalls.push({ input, init });
    return Promise.resolve(new Response(JSON.stringify(mockResponse), { status: 200 }));
  });

  const result = await runSourceSearch(
    { type: "FIND_SOURCES", post_text: mockRequest.post_text },
    deps
  );

  // Verify the result
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.response, mockResponse);
  }

  // Verify the request shape
  assert.equal(capturedCalls.length, 1);
  const call = capturedCalls[0];
  assert.equal(String(call.input), "http://127.0.0.1:8000/sources/search");
  assert.equal(call.init?.method, "POST");
  const headers = call.init?.headers as Record<string, string>;
  assert.equal(headers["Content-Type"], "application/json");
  assert.ok(call.init?.signal instanceof AbortSignal, "signal should be an AbortSignal");

  // Body equals JSON.stringify({ post_text }) and parses to request example
  const bodyStr = call.init?.body as string;
  assert.equal(bodyStr, JSON.stringify({ post_text: mockRequest.post_text }));
  assert.deepEqual(JSON.parse(bodyStr), mockRequest);
});

// ---- Failures (table-driven) ----
test("runSourceSearch: failure cases all give { ok: false }", async () => {
  const cases: [string, () => Promise<Response>][] = [
    ["fetch rejects", () => Promise.reject(new Error("network error"))],
    ["status 500", () => Promise.resolve(new Response("{}", { status: 500 }))],
    ["status 422", () => Promise.resolve(new Response("{}", { status: 422 }))],
    ["200 with 'not json' body", () => Promise.resolve(new Response("not json", { status: 200 }))],
    ["200 with {} body", () => Promise.resolve(new Response("{}", { status: 200 }))],
  ];
  for (const [label, fetchImpl] of cases) {
    const deps = makeSearchDeps(fetchImpl);
    const result = await runSourceSearch({ type: "FIND_SOURCES", post_text: "MOCK" }, deps);
    assert.deepEqual(result, { ok: false }, `case "${label}" should give { ok: false }`);
  }
});

// ---- Timeout ----
test("runSourceSearch: timeout — sleep wins, signal aborted, result { ok: false }", async () => {
  const sleepCalls: number[] = [];
  let capturedSignal: AbortSignal | undefined;

  // A fetch that never settles
  const deps = makeSearchDeps(
    (_input, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>(() => {}); // never resolves
    },
    (ms: number) => {
      sleepCalls.push(ms);
      return Promise.resolve(); // resolves immediately (wins race)
    }
  );
  deps.timeoutMs = 20000;

  const result = await runSourceSearch({ type: "FIND_SOURCES", post_text: "MOCK" }, deps);

  assert.deepEqual(result, { ok: false });
  assert.equal(sleepCalls.length, 1);
  assert.equal(sleepCalls[0], deps.timeoutMs);
  assert.ok(capturedSignal !== undefined, "signal should have been passed to fetch");
  assert.equal(capturedSignal!.aborted, true, "signal should be aborted after timeout");
  assert.equal(SOURCE_SEARCH_TIMEOUT_MS, 20000);
});

// ---- Today's check body (no source_origin) ----
test("runCheck: no source_origin sends exact body { post_text, source_url }", async () => {
  const capturedBodies: string[] = [];
  const mockAnnotation = { status: "complete", verdict: "supported", claim: "MOCK", evidence: [], label: "MOCK" };
  const deps = makeRelayDeps((input, init) => {
    if (String(input).endsWith("/checks") && init?.method === "POST") {
      capturedBodies.push(init.body as string);
      return Promise.resolve(new Response(JSON.stringify({ check_id: "chk_01", status: "complete" }), { status: 200 }));
    }
    return Promise.resolve(new Response(JSON.stringify(mockAnnotation), { status: 200 }));
  });

  const { runCheck } = await import("./relay.js");
  await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.equal(capturedBodies.length, 1);
  assert.equal(capturedBodies[0], JSON.stringify({ post_text: "MOCK text", source_url: null }));
});

// ---- A picked source (source_origin = "search_pick") ----
test("runCheck: source_origin=search_pick sends body matching check_request_search_pick.example.json", async () => {
  const capturedBodies: string[] = [];
  const mockAnnotation = { status: "complete", verdict: "supported", claim: "MOCK", evidence: [], label: "MOCK" };
  const deps = makeRelayDeps((input, init) => {
    if (String(input).endsWith("/checks") && init?.method === "POST") {
      capturedBodies.push(init.body as string);
      return Promise.resolve(new Response(JSON.stringify({ check_id: "chk_01", status: "complete" }), { status: 200 }));
    }
    return Promise.resolve(new Response(JSON.stringify(mockAnnotation), { status: 200 }));
  });

  const { runCheck } = await import("./relay.js");
  await runCheck(
    {
      type: "CHECK_SELECTION",
      post_text: mockCheckSearchPick.post_text,
      source_url: mockCheckSearchPick.source_url,
      source_origin: mockCheckSearchPick.source_origin,
    },
    deps
  );

  assert.equal(capturedBodies.length, 1);
  const parsed = JSON.parse(capturedBodies[0]);
  assert.deepEqual(parsed, mockCheckSearchPick);
  // Keys in correct order
  assert.deepEqual(Object.keys(parsed), ["post_text", "source_url", "source_origin"]);
});

// ---- handleFindSourcesMessage (table-driven for false cases + one success + throwing sendResponse) ----
test("handleFindSourcesMessage: handler behaviour", async () => {
  // --- valid message: returns true, sendResponse called once with the result ---
  {
    const responses: unknown[] = [];
    let resolveWhenDone!: () => void;
    const done = new Promise<void>((res) => { resolveWhenDone = res; });

    const deps = makeSearchDeps(() =>
      Promise.resolve(new Response(JSON.stringify(mockResponse), { status: 200 }))
    );

    const returnValue = handleFindSourcesMessage(
      { type: "FIND_SOURCES", post_text: "MOCK text" },
      (result) => {
        responses.push(result);
        resolveWhenDone();
      },
      deps
    );

    assert.equal(returnValue, true);
    assert.equal(responses.length, 0); // not called yet

    await done;
    assert.equal(responses.length, 1);
    assert.deepEqual(responses[0], { ok: true, response: mockResponse });
  }

  // --- false cases: { type: "OTHER" } and CHECK_SELECTION ---
  const falseCases: [string, unknown][] = [
    ["{ type: 'OTHER' }", { type: "OTHER" }],
    ["CHECK_SELECTION", { type: "CHECK_SELECTION", post_text: "MOCK", source_url: null }],
  ];
  for (const [label, msg] of falseCases) {
    const fetchCalls: unknown[] = [];
    let sendResponseCalled = false;

    const deps = makeSearchDeps((input) => {
      fetchCalls.push(input);
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    const result = handleFindSourcesMessage(
      msg,
      () => { sendResponseCalled = true; },
      deps
    );

    assert.equal(result, false, `${label} should return false`);
    assert.equal(sendResponseCalled, false, `${label} should not call sendResponse`);
    assert.equal(fetchCalls.length, 0, `${label} should not call fetch`);
  }

  // --- handleMessage with FIND_SOURCES returns false, no fetch ---
  {
    const fetchCalls: unknown[] = [];
    let sendResponseCalled = false;

    const deps = makeRelayDeps((input) => {
      fetchCalls.push(input);
      return Promise.resolve(new Response("{}", { status: 200 }));
    });

    const result = handleMessage(
      { type: "FIND_SOURCES", post_text: "MOCK" },
      () => { sendResponseCalled = true; },
      deps
    );

    assert.equal(result, false);
    assert.equal(sendResponseCalled, false);
    assert.equal(fetchCalls.length, 0);
  }

  // --- sendResponse that throws causes no unhandled rejection ---
  {
    let resolveWhenDone!: () => void;
    const done = new Promise<void>((res) => { resolveWhenDone = res; });

    const deps = makeSearchDeps(() =>
      Promise.resolve(new Response(JSON.stringify(mockResponse), { status: 200 }))
    );

    handleFindSourcesMessage(
      { type: "FIND_SOURCES", post_text: "MOCK text" },
      () => {
        resolveWhenDone();
        throw new Error("sendResponse exploded");
      },
      deps
    );

    await done;
  }
});

// ---- The listener ----
test("service-worker.ts contains handleFindSourcesMessage(message, sendResponse, and SOURCE_SEARCH_TIMEOUT_MS", () => {
  const content = readFileSync(
    resolve(process.cwd(), "src/background/service-worker.ts"),
    "utf-8"
  );
  assert.ok(
    content.includes("handleFindSourcesMessage(message, sendResponse,"),
    "service-worker.ts must contain handleFindSourcesMessage(message, sendResponse,"
  );
  assert.ok(
    content.includes("SOURCE_SEARCH_TIMEOUT_MS"),
    "service-worker.ts must contain SOURCE_SEARCH_TIMEOUT_MS"
  );
});
