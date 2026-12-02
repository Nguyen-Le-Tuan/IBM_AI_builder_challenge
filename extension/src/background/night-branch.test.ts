// Night branch 2026-12-01. Written by Claude (Anthropic), not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { runCheck } from "./relay.js";

const EX = JSON.parse(readFileSync(resolve(process.cwd(), "../contracts/annotation.example.json"), "utf-8")); // MOCK

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

test("relay: a running check reports each new stage once, then returns the result", async () => {
  const answers = [
    jsonResponse({ check_id: "chk_mock", status: "running" }, 202),
    jsonResponse({ check_id: "chk_mock", status: "running", stage: "fetching_source" }),
    jsonResponse({ check_id: "chk_mock", status: "running", stage: "fetching_source" }),
    jsonResponse({ check_id: "chk_mock", status: "running", stage: "comparing" }),
    jsonResponse({ ...EX, check_id: "chk_mock" }),
  ];
  const stages: string[] = [];
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK post", source_url: "https://news.example/story" },
    { fetch: (async () => answers.shift()!) as unknown as typeof fetch, baseUrl: "http://127.0.0.1:8000",
      sleep: async () => {}, pollIntervalMs: 1, maxPolls: 10, onStage: (s) => stages.push(s) });
  assert.equal(result.ok, true);
  assert.equal(stages.join(","), "fetching_source,comparing");
});

test("relay: a failed background check (502 on GET) is an http error", async () => {
  const answers = [
    jsonResponse({ check_id: "chk_mock", status: "running" }, 202),
    jsonResponse({ check_id: "chk_mock", status: "running", stage: "comparing" }),
    jsonResponse({ detail: "check failed" }, 502),
  ];
  const result = await runCheck(
    { type: "CHECK_SELECTION", post_text: "MOCK post", source_url: null },
    { fetch: (async () => answers.shift()!) as unknown as typeof fetch, baseUrl: "http://127.0.0.1:8000",
      sleep: async () => {}, pollIntervalMs: 1, maxPolls: 10, onStage: () => { throw new Error("MOCK"); } });
  assert.equal(result.ok, false);
  assert.equal((result as { error: string }).error, "http");
});
