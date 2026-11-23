import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Annotation, PostRef } from "./annotation.js";
import { isAnnotation } from "./annotation.js";

// MOCK data loaded from contracts/annotation.example.json (fictional fixture)
const examplePath = resolve(process.cwd(), "../contracts/annotation.example.json");
const example = JSON.parse(readFileSync(examplePath, "utf-8"));

// Criterion: a post with neither post_id nor created_at is a valid PostRef
test("PostRef accepts platform only (no post_id, no created_at)", () => {
  // MOCK
  const webPost: PostRef = { platform: "web" };
  assert.equal(webPost.platform, "web");
  assert.equal(webPost.post_id, undefined);
  assert.equal(webPost.created_at, undefined);
});

// Criterion: each optional field alone is allowed
test("PostRef accepts platform plus post_id only", () => {
  // MOCK
  const a: PostRef = { platform: "web", post_id: "p1" };
  assert.equal(a.platform, "web");
  assert.equal(a.post_id, "p1");
  assert.equal(a.created_at, undefined);
});

test("PostRef accepts platform plus created_at only", () => {
  // MOCK
  const b: PostRef = { platform: "web", created_at: "2026-11-01T00:00:00Z" };
  assert.equal(b.platform, "web");
  assert.equal(b.post_id, undefined);
  assert.equal(b.created_at, "2026-11-01T00:00:00Z");
});

// Criterion: platform is still required
test("PostRef without platform is rejected by the type checker", () => {
  // MOCK
  // @ts-expect-error platform is required
  const noPlatform: PostRef = { post_id: "p1" };
  void noPlatform;
});

// Criterion: wrong type for post_id is still refused
test("PostRef with numeric post_id is rejected by the type checker", () => {
  // MOCK
  // @ts-expect-error post_id is a string
  const badId: PostRef = { platform: "web", post_id: 7 };
  void badId;
});

// Criterion: an annotation for a web page (PostRef with platform "web" only)
test("Annotation with post: { platform: 'web' } is accepted and isAnnotation returns true", () => {
  // MOCK
  const webAnnotation: Annotation = { ...(example as Annotation), post: { platform: "web" } };
  assert.equal(webAnnotation.post.platform, "web");
  assert.equal(webAnnotation.post.post_id, undefined);
  assert.equal(webAnnotation.post.created_at, undefined);
  assert.equal(isAnnotation(webAnnotation), true);
});

// Criterion: the example is unchanged — platform is "fixture" and isAnnotation returns true
test("isAnnotation returns true for the example contract and post.platform is 'fixture'", () => {
  // MOCK
  assert.equal(isAnnotation(example), true);
  assert.equal(example.post.platform, "fixture");
});
