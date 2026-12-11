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

test("manifest.json has manifest_version 3, exactly the contextMenus permission, and host_permissions for the backend", () => {
  const manifest = JSON.parse(readFileSync(resolve(cwd, "manifest.json"), "utf-8"));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["contextMenus"]);
  assert.deepEqual(manifest.host_permissions, ["http://127.0.0.1:8000/*"]);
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

// Ink & Marker U1 (D-043): the icon. Written by Claude Code, not by IBM Bob.
test("manifest.json: icons at 16, 32, 48 and 128, and an action with its icon and title", () => {
  const manifest = JSON.parse(readFileSync(resolve(cwd, "manifest.json"), "utf-8"));
  assert.deepEqual(manifest.icons, { "16": "icons/icon16.png", "32": "icons/icon32.png", "48": "icons/icon48.png", "128": "icons/icon128.png" });
  assert.deepEqual(manifest.action.default_icon, { "16": "icons/icon16.png", "32": "icons/icon32.png" });
  assert.equal(manifest.action.default_title, "Inline Evidence Highlights: select text on a post, then press Check");
  assert.equal(manifest.action.default_popup, undefined, "no popup");
});

test("build: every icon file the manifest names exists in dist, as a PNG of its size", () => {
  const manifest = JSON.parse(readFileSync(resolve(cwd, "dist/manifest.json"), "utf-8"));
  const named = new Map<string, number>();
  for (const [size, path] of Object.entries(manifest.icons as Record<string, string>)) named.set(path, Number(size));
  for (const [size, path] of Object.entries(manifest.action.default_icon as Record<string, string>)) named.set(path, Number(size));
  for (const [path, size] of named) {
    const file = resolve(cwd, "dist", path);
    assert.ok(existsSync(file), `missing in dist: ${path}`);
    const buf = readFileSync(file);
    assert.equal(buf.subarray(1, 4).toString("ascii"), "PNG", `${path} is a PNG`);
    assert.equal(buf.readUInt32BE(16), size, `${path} width`);
    assert.equal(buf.readUInt32BE(20), size, `${path} height`);
  }
});

test("icons: the master SVG has the tile, three bars and the amber marker, with no text, gradient or remote asset", () => {
  const svg = readFileSync(resolve(cwd, "icons/icon.svg"), "utf-8");
  assert.ok(svg.includes('viewBox="0 0 128 128"'));
  assert.ok(svg.includes('<rect x="16" y="16" width="96" height="96" rx="22" fill="#1B2559"/>'));
  assert.ok(svg.includes('<rect x="34" y="40" width="60" height="10" rx="5" fill="#FFFFFF"/>'), "bar 1");
  assert.ok(svg.includes('<rect x="34" y="78" width="40" height="10" rx="5" fill="#FFFFFF"/>'), "bar 3");
  assert.ok(svg.includes('<rect x="60" y="54" width="36" height="20" rx="4" fill="#F2B93B"/>'), "the marker behind bar 2");
  assert.ok(svg.includes('<rect x="60" y="59" width="34" height="10" rx="5" fill="#1B2559"/>'), "bar 2 over the marker in ink");
  assert.ok(!/<text|gradient|filter|url\(|https?:\/\/(?!www\.w3\.org)/.test(svg));
  const small = readFileSync(resolve(cwd, "icons/icon16.svg"), "utf-8");
  assert.ok(small.includes('<rect x="0" y="0" width="16" height="16" rx="3.5" fill="#1B2559"/>'));
});
