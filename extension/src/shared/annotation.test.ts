import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isAnnotation } from "./annotation.js";

// MOCK data loaded from contracts/annotation.example.json (fictional fixture)
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

test("isAnnotation returns true for the parsed example contract", () => {
  assert.equal(isAnnotation(example), true);
});

test("isAnnotation returns false for null", () => {
  assert.equal(isAnnotation(null), false);
});

test("isAnnotation returns false for empty object {}", () => {
  assert.equal(isAnnotation({}), false);
});

test("isAnnotation returns false when claims is replaced by a string", () => {
  const bad = { ...example, claims: "not-an-array" };
  assert.equal(isAnnotation(bad), false);
});

test("isAnnotation returns false when one claim has findings removed", () => {
  const badClaims = example.claims.map((c: Record<string, unknown>) => {
    const { findings: _removed, ...rest } = c;
    return rest;
  });
  const bad = { ...example, claims: badClaims };
  assert.equal(isAnnotation(bad), false);
});
