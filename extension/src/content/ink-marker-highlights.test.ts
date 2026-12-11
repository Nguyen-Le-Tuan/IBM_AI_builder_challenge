// Ink & Marker U4: highlights on dark pages (D-043, night 2026-12-11).
// Written by Claude Code, not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";

import {
  DARK_TINTS,
  HIGHLIGHT_COLORS,
  LIGHT_TINTS,
  ensureHighlightStyles,
  highlightStyleText,
  paintAnnotation,
  type HighlightDeps,
  type HighlightLike,
} from "./highlights.js";
import type { Annotation } from "../shared/annotation.js";
import { composite, contrastRatio, parseColor } from "../shared/theme.js";

const mockAnnotation = JSON.parse(
  readFileSync(resolve(process.cwd(), "../contracts/annotation.example.json"), "utf-8"),
) as Annotation; // MOCK

const TODAY_LIGHT = [
  "::highlight(ieh-matches) { background-color: #D5F2E1; color: inherit; }",
  "::highlight(ieh-changed) { background-color: #FCEBC0; color: inherit; }",
  "::highlight(ieh-contradicts) { background-color: #FAD7CF; color: inherit; }",
  "::highlight(ieh-time_mismatch) { background-color: #E6E0F8; color: inherit; }",
  "::highlight(ieh-not_found) { background-color: #E5E9EE; color: inherit; }",
].join("\n");

function deps(doc: Document): HighlightDeps {
  return {
    doc,
    registry: { set() {}, delete() { return true; } },
    createHighlight(): HighlightLike { return { priority: 0 }; },
  };
}

function page(bg: string) {
  const window = new Window({ url: "http://127.0.0.1:8300/post.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = `<div style="background-color: ${bg}"><p>Coffee prevents Alzheimer's, a new study shows.</p></div>`;
  const root = doc.createRange();
  root.selectNodeContents(doc.body.querySelector("p")!);
  return { doc, root };
}

test("U4: light pages keep today's rules exactly", () => {
  assert.equal(highlightStyleText("light"), TODAY_LIGHT);
  const window = new Window();
  const doc = window.document as unknown as Document;
  assert.equal(ensureHighlightStyles(doc).textContent, TODAY_LIGHT);
});

test("U4: the dark tints of the design table, each keeping the page's text colour", () => {
  assert.deepEqual(DARK_TINTS, {
    matches: "rgba(52,168,103,0.38)",
    changed: "rgba(242,185,59,0.40)",
    contradicts: "rgba(229,94,72,0.42)",
    time_mismatch: "rgba(156,136,212,0.42)",
    not_found: "rgba(160,170,184,0.32)",
  });
  const dark = highlightStyleText("dark");
  for (const c of HIGHLIGHT_COLORS) {
    assert.ok(dark.includes(`::highlight(ieh-${c}) { background-color: ${DARK_TINTS[c]}; color: inherit; }`), c);
  }
});

test("U4: a paint on a dark page rewrites the one style element with the dark tints", () => {
  const { doc, root } = page("rgb(0, 0, 0)");
  const before = ensureHighlightStyles(doc);
  paintAnnotation(root, mockAnnotation, deps(doc));
  const all = doc.head.querySelectorAll("style[data-ieh-highlights]");
  assert.equal(all.length, 1);
  assert.equal(all[0], before, "the same element");
  assert.equal(before.textContent, highlightStyleText("dark"));
});

test("U4: a later paint on a light part of the page goes back to the light rules", () => {
  const { doc, root } = page("#000000");
  paintAnnotation(root, mockAnnotation, deps(doc));
  const card = doc.createElement("div");
  card.style.backgroundColor = "#FFFFFF";
  card.innerHTML = "<p>Coffee prevents Alzheimer's, a new study shows.</p>";
  doc.body.appendChild(card);
  const r2 = doc.createRange();
  r2.selectNodeContents(card.querySelector("p")!);
  paintAnnotation(r2, mockAnnotation, deps(doc));
  assert.equal(doc.head.querySelector("style[data-ieh-highlights]")!.textContent, TODAY_LIGHT);
});

test("U4: the page's text keeps at least 4.5:1 on every dark tint, on X-like and Reddit-like dark backgrounds", () => {
  // MOCK colours of dark themes: black, dim blue, Reddit's dark, an older dark grey
  const backgrounds = ["#000000", "#15202B", "#0B1416", "#1A1A1B"];
  const texts = ["#E7E9EA", "#D7DADC", "#F7F9F9"];
  for (const bg of backgrounds) {
    for (const c of HIGHLIGHT_COLORS) {
      const under = parseColor(bg)!;
      const tinted = composite(parseColor(DARK_TINTS[c])!, under);
      for (const t of texts) {
        const r = contrastRatio(parseColor(t)!, tinted);
        assert.ok(r >= 4.5, `${c} on ${bg} with text ${t}: ${r.toFixed(2)}:1`);
      }
    }
  }
});

test("U4: light tints are unchanged", () => {
  assert.deepEqual(LIGHT_TINTS, {
    matches: "#D5F2E1", changed: "#FCEBC0", contradicts: "#FAD7CF", time_mismatch: "#E6E0F8", not_found: "#E5E9EE",
  });
});

test("U4: highlights.ts never puts ::highlight rules into a shadow root", () => {
  const src = readFileSync(resolve(process.cwd(), "src/content/highlights.ts"), "utf-8");
  assert.ok(!src.includes("attachShadow"));
  assert.ok(src.includes("doc.head.appendChild(style)"));
});
