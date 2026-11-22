import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runCheck } from "./relay.js";
import { handleMessage } from "./service-worker.js";
import type { RelayDeps } from "./relay.js";
import type { CheckResult } from "../shared/messages.js";

// MOCK data loaded from contracts/annotation.example.json (fictional fixture)
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const mockAnnotation = JSON.parse(readFileSync(examplePath, "utf-8"));

/** Build a RelayDeps with a fake fetch and sleep that record their calls */
function makeDeps(
  fetchImpl: (...args: Parameters<typeof fetch>) => Promise<Response>
): RelayDeps & { sleepCalls: number[] } {
  const sleepCalls: number[] = [];
  return {
    fetch: fetchImpl as unknown as typeof fetch,
    baseUrl: "http://127.0.0.1:8000",
    sleep: (ms: number) => {
      sleepCalls.push(ms);
      return Promise.resolve();
    },
    pollIntervalMs: 50,
    maxPolls: 20,
    sleepCalls,
  };
}

/** Create a fake Response from a JSON body and status */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Create a fake Response with a non-JSON body */
function textResponse(body: string, status = 200): Response {
  return new Response(body, { status });
}

// ----- Acceptance criterion 1: POST shape -----
test("POST goes to /checks with correct method, Content-Type, and body keys", async () => {
  const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];

  const deps = makeDeps((input, init) => {
    calls.push({ input, init });
    return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "complete" }));
  });
  // Override with one that returns annotation on second call
  let callCount = 0;
  const deps2 = makeDeps((input, init) => {
    callCount++;
    calls.push({ input, init });
    if (callCount === 1) {
      return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
    }
    return Promise.resolve(jsonResponse(mockAnnotation));
  });

  // Simple single-call scenario: POST → 202, then GET → complete annotation
  const depsSimple = {
    ...makeDeps((input, init) => {
      calls.push({ input, init });
      if (calls.length === 1) {
        return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "complete" }));
      }
      return Promise.resolve(jsonResponse(mockAnnotation));
    }),
    fetch: undefined as unknown as typeof fetch,
  };

  // Build a deps where first call = POST result, second = GET result
  const capturedCalls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
  let n = 0;
  const depsCapture = makeDeps((input, init) => {
    capturedCalls.push({ input, init });
    n++;
    if (n === 1) return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "complete" }));
    return Promise.resolve(jsonResponse(mockAnnotation));
  });

  await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    depsCapture
  );

  assert.equal(capturedCalls.length >= 1, true);
  const postCall = capturedCalls[0];
  assert.equal(String(postCall.input), "http://127.0.0.1:8000/checks");
  assert.equal(postCall.init?.method, "POST");

  const headers = postCall.init?.headers as Record<string, string>;
  assert.equal(headers["Content-Type"], "application/json");

  const parsedBody = JSON.parse(postCall.init?.body as string);
  assert.deepEqual(Object.keys(parsedBody).sort(), ["post_text", "source_url"].sort());
  assert.equal(parsedBody.post_text, "MOCK text");
  assert.equal(parsedBody.source_url, null);
});

// ----- Acceptance criterion 2: POST 202 → GET complete → ok:true -----
test("POST 202 + GET 200 complete annotation → ok:true with annotation deep-equal to mock", async () => {
  let callIndex = 0;
  const capturedGetUrl: string[] = [];

  const deps = makeDeps((input, _init) => {
    callIndex++;
    if (callIndex === 1) {
      return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "complete" }, 202));
    }
    capturedGetUrl.push(String(input));
    return Promise.resolve(jsonResponse(mockAnnotation));
  });

  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.annotation, mockAnnotation);
  }
  assert.equal(capturedGetUrl[0], "http://127.0.0.1:8000/checks/chk_01");
});

// ----- Acceptance criterion 3: two GET requests when first returns "running" -----
test("first GET running, second GET complete → ok:true, two GET requests, one sleep", async () => {
  let callIndex = 0;

  const deps = makeDeps((input, _init) => {
    callIndex++;
    if (callIndex === 1) {
      // POST response
      return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
    }
    if (callIndex === 2) {
      // First GET: running
      return Promise.resolve(jsonResponse({ ...mockAnnotation, status: "running" }));
    }
    // Second GET: complete
    return Promise.resolve(jsonResponse(mockAnnotation));
  });

  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.equal(result.ok, true);
  // callIndex should be 3: 1 POST + 2 GETs
  assert.equal(callIndex, 3);
  // sleep called once
  assert.equal(deps.sleepCalls.length, 1);
  assert.equal(deps.sleepCalls[0], deps.pollIntervalMs);
});

// ----- Acceptance criterion 4: timeout after maxPolls -----
test("all GETs running with maxPolls=3 → timeout, 3 GETs, 2 sleeps", async () => {
  let callIndex = 0;

  const deps = {
    ...makeDeps((_input, _init) => {
      callIndex++;
      if (callIndex === 1) {
        return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
      }
      return Promise.resolve(jsonResponse({ ...mockAnnotation, status: "running" }));
    }),
    maxPolls: 3,
  };

  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.deepEqual(result, { ok: false, error: "timeout" });
  // 1 POST + 3 GETs
  assert.equal(callIndex, 4);
  // sleep called twice (not after last poll)
  assert.equal(deps.sleepCalls.length, 2);
});

// ----- Acceptance criterion 5: fetch rejects on POST → network -----
test("fetch rejects on POST → network error", async () => {
  const deps = makeDeps(() => Promise.reject(new Error("connection refused")));

  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.deepEqual(result, { ok: false, error: "network" });
});

// ----- Acceptance criterion 5: fetch rejects on GET → network -----
test("fetch rejects on GET → network error", async () => {
  let callIndex = 0;
  const deps = makeDeps(() => {
    callIndex++;
    if (callIndex === 1) return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
    return Promise.reject(new Error("connection refused"));
  });

  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  assert.deepEqual(result, { ok: false, error: "network" });
});

// ----- Acceptance criterion 6: HTTP errors -----
test("POST status 500 → http error", async () => {
  const deps = makeDeps(() => Promise.resolve(new Response("{}", { status: 500 })));
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "http" });
});

test("POST status 422 → http error", async () => {
  const deps = makeDeps(() => Promise.resolve(new Response("{}", { status: 422 })));
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "http" });
});

test("GET status 404 → http error", async () => {
  let callIndex = 0;
  const deps = makeDeps(() => {
    callIndex++;
    if (callIndex === 1) return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "http" });
});

// ----- Acceptance criterion 7: invalid_response cases -----
test("POST 202 with {} → invalid_response", async () => {
  const deps = makeDeps(() => Promise.resolve(jsonResponse({}, 202)));
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "invalid_response" });
});

test("POST 202 with non-JSON body → invalid_response", async () => {
  const deps = makeDeps(() => Promise.resolve(textResponse("not json", 202)));
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "invalid_response" });
});

test("GET complete with status=complete but no annotation fields → invalid_response", async () => {
  let callIndex = 0;
  const deps = makeDeps(() => {
    callIndex++;
    if (callIndex === 1) return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }));
    // has status=complete but missing annotation shape
    return Promise.resolve(jsonResponse({ status: "complete" }));
  });
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );
  assert.deepEqual(result, { ok: false, error: "invalid_response" });
});

// ----- Acceptance criterion 8: handleMessage with unknown type returns false -----
test("handleMessage with type OTHER returns false and does not call sendResponse or fetch", () => {
  const fetchCalls: unknown[] = [];
  let sendResponseCalled = false;

  const deps = makeDeps((input) => {
    fetchCalls.push(input);
    return Promise.resolve(jsonResponse({}));
  });

  const result = handleMessage(
    { type: "OTHER" },
    () => { sendResponseCalled = true; },
    deps
  );

  assert.equal(result, false);
  assert.equal(sendResponseCalled, false);
  assert.equal(fetchCalls.length, 0);
});

// ----- Acceptance criterion 9: handleMessage with valid message returns true, sendResponse called once -----
test("handleMessage valid message returns true synchronously; sendResponse called once with runCheck result", async () => {
  let callIndex = 0;
  const deps = makeDeps(() => {
    callIndex++;
    if (callIndex === 1) return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "complete" }, 202));
    return Promise.resolve(jsonResponse(mockAnnotation));
  });

  const responses: CheckResult[] = [];
  let resolveWhenDone!: () => void;
  const done = new Promise<void>((res) => { resolveWhenDone = res; });

  const returnValue = handleMessage(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    (result) => {
      responses.push(result);
      resolveWhenDone();
    },
    deps
  );

  // Must return true synchronously
  assert.equal(returnValue, true);
  // sendResponse not called yet (async)
  assert.equal(responses.length, 0);

  // Wait for sendResponse to be called (no real-time delay)
  await done;

  assert.equal(responses.length, 1);
  assert.equal(responses[0].ok, true);
  if (responses[0].ok) {
    assert.deepEqual(responses[0].annotation, mockAnnotation);
  }
});

// ----- Finding 2 regression: sleep rejection is contained -----
test("sleep rejection is contained — runCheck resolves to CheckResult, never rejects", async () => {
  let callIndex = 0;
  const deps = {
    ...makeDeps((_input, _init) => {
      callIndex++;
      if (callIndex === 1) {
        // POST: success, check_id returned
        return Promise.resolve(jsonResponse({ check_id: "chk_01", status: "queued" }, 202));
      }
      // GET: running so sleep will be awaited
      return Promise.resolve(jsonResponse({ ...mockAnnotation, status: "running" }));
    }),
    maxPolls: 2,
    // sleep that rejects
    sleep: (_ms: number) => Promise.reject(new Error("sleep failure")),
    sleepCalls: [] as number[],
  };

  // runCheck must not reject even when sleep rejects
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK text", source_url: null },
    deps
  );

  // Should resolve to a CheckResult (network error when sleep rejects)
  assert.equal(typeof result, "object");
  assert.equal("ok" in result, true);
  assert.equal(result.ok, false);
});

// ----- Acceptance criterion 11: no forbidden strings in relay.ts or service-worker.ts -----
test("relay.ts and service-worker.ts contain no forbidden strings", () => {
  const forbidden = [
    "chrome.storage",
    "localStorage",
    "indexedDB",
    "console.",
    "Authorization",
  ];

  for (const filename of ["relay.ts", "service-worker.ts"]) {
    const filePath = resolve(process.cwd(), `src/background/${filename}`);
    const content = readFileSync(filePath, "utf-8");
    for (const str of forbidden) {
      assert.equal(
        content.includes(str),
        false,
        `${filename} must not contain "${str}"`
      );
    }
  }
});
