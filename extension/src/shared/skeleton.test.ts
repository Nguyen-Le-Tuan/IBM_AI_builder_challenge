import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const cwd = process.cwd(); // working directory is extension/

test("scripts.test in package.json equals the required string", () => {
  const pkg = JSON.parse(readFileSync(resolve(cwd, "package.json"), "utf-8"));
  assert.equal(
    pkg.scripts.test,
    "tsc --noEmit && node scripts/build.mjs && node scripts/test.mjs"
  );
});

test("build produces dist/manifest.json, dist/service-worker.js and dist/content-script.js", () => {
  const distFiles = [
    "dist/manifest.json",
    "dist/service-worker.js",
    "dist/content-script.js",
  ];
  for (const f of distFiles) {
    assert.ok(existsSync(resolve(cwd, f)), `Missing build output: ${f}`);
  }
});

test("manifest.json has manifest_version 3 and no permissions or host_permissions", () => {
  const manifest = JSON.parse(readFileSync(resolve(cwd, "manifest.json"), "utf-8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal("permissions" in manifest, false, "manifest must not have permissions");
  assert.equal(
    "host_permissions" in manifest,
    false,
    "manifest must not have host_permissions"
  );
});

test("package.json has exactly the five required dev dependencies and no dependencies key", () => {
  const pkg = JSON.parse(readFileSync(resolve(cwd, "package.json"), "utf-8"));

  const required = new Set([
    "@types/chrome",
    "@types/node",
    "esbuild",
    "happy-dom",
    "typescript",
  ]);

  const actual = new Set(Object.keys(pkg.devDependencies ?? {}));

  for (const name of required) {
    assert.ok(actual.has(name), `Missing devDependency: ${name}`);
  }
  assert.equal(actual.size, required.size, "Extra devDependencies found");
  assert.equal("dependencies" in pkg, false, "package.json must not have a dependencies key");
});
