// Night branch 2026-12-11 (D-043). Written by Claude Code, not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

import {
  TOKENS,
  TOKEN_NAMES,
  ICONS,
  THEME_ATTR,
  applyTheme,
  composite,
  contrastRatio,
  markGlyph,
  markTile,
  pageTheme,
  declaredScheme,
  parseColor,
  relativeLuminance,
  surfaceCss,
} from "./theme.js";
import type { Theme } from "./theme.js";
import { MARK_PIECE, ROOT_CLASS } from "./theme.js";

function opaque(value: string, under?: string) {
  const c = parseColor(value);
  assert.ok(c, value);
  if (c.a >= 1) return c;
  const u = parseColor(under ?? "#000000");
  assert.ok(u);
  return composite(c, u);
}

/** Contrast of token *fg* on token *bg*; a translucent token is painted over the theme's surface first. */
function ratio(theme: Theme, fg: keyof (typeof TOKENS)["light"], bg: keyof (typeof TOKENS)["light"]): number {
  const t = TOKENS[theme];
  const back = opaque(t[bg], t.surface);
  const fore = opaque(t[fg], t.surface);
  return contrastRatio(fore, back);
}

test("tokens: the values of the design table", () => {
  assert.equal(TOKENS.light.ink, "#1B2559");
  assert.equal(TOKENS.dark.ink, "#AFC0FF");
  assert.equal(TOKENS.light.surface, "#FFFFFF");
  assert.equal(TOKENS.dark.surface, "#1C1F26");
  assert.equal(TOKENS.light.danger, "#B42318");
  assert.equal(TOKENS.dark["ink-tint"], "rgba(175,192,255,0.14)");
  assert.equal(TOKENS.light.marker, "#F2B93B");
  for (const theme of ["light", "dark"] as const) {
    for (const name of TOKEN_NAMES) assert.ok(TOKENS[theme][name], `${theme} ${name}`);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`contrast (${theme}): text at least 4.5:1 on every surface it sits on`, () => {
    const pairs: Array<[keyof (typeof TOKENS)["light"], keyof (typeof TOKENS)["light"]]> = [
      ["text", "surface"],
      ["text", "surface-2"],
      ["text-muted", "surface"],
      ["text-muted", "surface-2"],
      ["on-ink", "ink"],
      ["on-ink", "ink-hover"],
      ["on-ink", "ink-pressed"],
      ["danger", "surface"],
      ["ink", "ink-tint"],
      ["text", "ink-tint"],
      ["text-muted", "ink-tint"],
      ["danger", "surface-2"],
      ["danger", "ink-tint"],
      ["ink", "surface"],
      ["ink", "surface-2"],
      ["text", "surface"],
    ];
    for (const [fg, bg] of pairs) {
      const r = ratio(theme, fg, bg);
      assert.ok(r >= 4.5, `${theme}: ${fg} on ${bg} is ${r.toFixed(2)}:1`);
    }
  });

  test(`contrast (${theme}): focus ring and selected border at least 3:1`, () => {
    for (const bg of ["surface", "surface-2", "ink-tint"] as const) {
      const r = ratio(theme, "ink", bg);
      assert.ok(r >= 3, `${theme}: ink on ${bg} is ${r.toFixed(2)}:1`);
    }
  });
}

test("parseColor: hex, rgb, rgba, space syntax, transparent, garbage", () => {
  assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("#15202B"), { r: 21, g: 32, b: 43, a: 1 });
  assert.deepEqual(parseColor("rgb(0, 0, 0)"), { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseColor("rgba(10, 20, 30, 0.4)"), { r: 10, g: 20, b: 30, a: 0.4 });
  assert.deepEqual(parseColor("rgb(10 20 30 / 50%)"), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(parseColor("transparent"), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(parseColor("blue"), null);
  assert.equal(parseColor(""), null);
});

test("relativeLuminance: black 0, white 1", () => {
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0);
  assert.ok(Math.abs(relativeLuminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
});

function page(html: string) {
  const window = new Window({ url: "http://127.0.0.1:8300/page.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = html;
  return doc;
}

test("pageTheme: a dark ancestor makes it dark", () => {
  const doc = page(`<div style="background-color: #15202B"><p><span id="t">MOCK text</span></p></div>`);
  assert.equal(pageTheme(doc.getElementById("t")!.firstChild, doc), "dark");
});

test("pageTheme: a light ancestor makes it light, even inside a dark page", () => {
  const doc = page(`<div style="background-color: rgb(0, 0, 0)"><div style="background-color: #FFFFFF"><span id="t">MOCK</span></div></div>`);
  assert.equal(pageTheme(doc.getElementById("t"), doc), "light");
});

test("pageTheme: transparent and half-transparent ancestors are skipped, then body decides", () => {
  const doc = page(`<div style="background-color: rgba(255,255,255,0.3)"><span id="t">MOCK</span></div>`);
  doc.body.style.backgroundColor = "rgb(11, 20, 22)";
  assert.equal(pageTheme(doc.getElementById("t"), doc), "dark");
});

test("pageTheme: html decides when body is transparent", () => {
  const doc = page(`<span id="t">MOCK</span>`);
  doc.documentElement.style.backgroundColor = "#0B1416";
  assert.equal(pageTheme(doc.getElementById("t"), doc), "dark");
});

test("pageTheme: no background anywhere and no dark preference gives light", () => {
  const doc = page(`<span id="t">MOCK</span>`);
  assert.equal(pageTheme(doc.getElementById("t"), doc), "light");
  assert.equal(pageTheme(null, doc), "light");
});

test("pageTheme: never throws on a broken document", () => {
  assert.equal(pageTheme(null, {} as Document), "light");
});

test("applyTheme: sets and clears the dark attribute", () => {
  const doc = page("");
  const host = doc.createElement("div");
  applyTheme(host, "dark");
  assert.equal(host.getAttribute(THEME_ATTR), "dark");
  applyTheme(host, "light");
  assert.equal(host.hasAttribute(THEME_ATTR), false);
});

test("surfaceCss: tokens for both themes, focus ring, reduced motion, no remote asset", () => {
  const css = surfaceCss();
  assert.ok(css.includes("--ieh-ink: #1B2559;"));
  assert.ok(css.includes(`:host([${THEME_ATTR}="dark"])`));
  assert.ok(css.includes("--ieh-ink: #AFC0FF;"));
  assert.ok(/:focus-visible\s*\{\s*outline: 2px solid var\(--ieh-ink\); outline-offset: 2px;/.test(css));
  assert.ok(css.includes("prefers-reduced-motion: reduce"));
  assert.ok(!/url\(|@import|https?:/.test(css));
});

test("icons: inline, hidden from assistive tech, no title, stroke 1.75 with round caps", () => {
  for (const [name, make] of Object.entries(ICONS)) {
    const s = make(16);
    assert.ok(s.startsWith("<svg"), name);
    assert.ok(s.includes('aria-hidden="true"'), name);
    assert.ok(!s.includes("<title"), name);
    assert.ok(s.includes('stroke-width="1.75"'), name);
    assert.ok(s.includes('stroke-linecap="round"'), name);
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(s), name);
  }
  for (const s of [markGlyph(14, "#FFFFFF", "#1B2559"), markTile(16)]) {
    assert.ok(s.includes('aria-hidden="true"'));
    assert.ok(s.includes("#F2B93B"));
    assert.ok(!s.includes("<title"));
  }
});

test("parseColor: Chrome's computed transparent forms have alpha 0", () => {
  assert.equal(parseColor("rgba(0, 0, 0, 0)")!.a, 0);
  assert.equal(parseColor("rgb(0 0 0 / 0)")!.a, 0);
});

test("pageTheme: the walk crosses a shadow root to its host", () => {
  const doc = page(`<div id="wrap" style="background-color: #000000"><div id="host"></div></div>`);
  const host = doc.getElementById("host")!;
  const root = host.attachShadow({ mode: "open" });
  const p = doc.createElement("p");
  p.textContent = "MOCK text in a shadow tree";
  root.appendChild(p);
  assert.equal(pageTheme(p.firstChild, doc), "dark");
  assert.equal(pageTheme(root as unknown as Node, doc), "dark");
});

// Changed on purpose (after the hand-over, seen in Brave): a page with no background on a dark-mode
// system is painted white by the browser, so the system's preference alone no longer makes it dark.
test("pageTheme: no background and no declared colour scheme gives light, even on a dark-preferring system", () => {
  const doc = page(`<span id="t">MOCK</span>`);
  const win = doc.defaultView as unknown as { matchMedia: (q: string) => { matches: boolean } };
  win.matchMedia = (q: string) => ({ matches: q.includes("dark") });
  assert.equal(pageTheme(doc.getElementById("t"), doc), "light");
});

test("pageTheme: a page that declares both colour schemes follows the system when it has no background", () => {
  for (const how of ["css", "meta"] as const) {
    const doc = page(`<span id="t">MOCK</span>`);
    if (how === "css") doc.documentElement.style.setProperty("color-scheme", "light dark");
    else {
      const meta = doc.createElement("meta");
      meta.setAttribute("name", "color-scheme");
      meta.setAttribute("content", "light dark");
      doc.head.appendChild(meta);
    }
    const win = doc.defaultView as unknown as { matchMedia: (q: string) => { matches: boolean } };
    win.matchMedia = (q: string) => ({ matches: q.includes("dark") });
    assert.equal(pageTheme(doc.getElementById("t"), doc), "dark", how);
    win.matchMedia = () => ({ matches: false });
    assert.equal(pageTheme(doc.getElementById("t"), doc), "light", how);
  }
});

test("pageTheme: a page that declares only dark is dark when it has no background", () => {
  const doc = page(`<span id="t">MOCK</span>`);
  const meta = doc.createElement("meta");
  meta.setAttribute("name", "color-scheme");
  meta.setAttribute("content", "dark");
  doc.head.appendChild(meta);
  assert.equal(pageTheme(doc.getElementById("t"), doc), "dark");
});

test("pageTheme: a background still wins over a declared colour scheme", () => {
  const doc = page(`<div style="background-color: #FFFFFF"><span id="t">MOCK</span></div>`);
  const meta = doc.createElement("meta");
  meta.setAttribute("name", "color-scheme");
  meta.setAttribute("content", "dark");
  doc.head.appendChild(meta);
  assert.equal(pageTheme(doc.getElementById("t"), doc), "light");
});

test("declaredScheme: light, dark, both, and words it ignores", () => {
  const mk = (content: string | null) => {
    const doc = page("");
    if (content !== null) {
      const meta = doc.createElement("meta");
      meta.setAttribute("name", "color-scheme");
      meta.setAttribute("content", content);
      doc.head.appendChild(meta);
    }
    return declaredScheme(doc);
  };
  assert.equal(mk(null), "light");
  assert.equal(mk("normal"), "light");
  assert.equal(mk("only light"), "light");
  assert.equal(mk("dark"), "dark");
  assert.equal(mk("only dark"), "dark");
  assert.equal(mk("light dark"), "both");
  assert.equal(mk("dark light"), "both");
  assert.equal(mk("DARK"), "dark");
  assert.equal(mk("light, dark"), "light", "a comma is invalid; Chrome ignores the value");
  assert.equal(mk("normal dark"), "light", "normal with other words is invalid");
  assert.equal(declaredScheme({} as Document), "light");
});

test("declaredScheme: Chrome's computed 'normal' on the root defers to the meta tag; a root value wins over it", () => {
  const withMeta = (rootValue: string) => {
    const doc = page("");
    doc.documentElement.style.setProperty("color-scheme", rootValue);
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "Color-Scheme");
    meta.setAttribute("content", "dark");
    doc.head.appendChild(meta);
    return declaredScheme(doc);
  };
  assert.equal(withMeta("normal"), "dark");
  assert.equal(withMeta("only light"), "light");
});

test("surfaceCss: the type sits on the root class, with color-scheme per theme", () => {
  const css = surfaceCss();
  assert.ok(new RegExp(`\\.${ROOT_CLASS} \\{[^}]*font-size: 13px;[^}]*line-height: 1\\.4;[^}]*color-scheme: light;`).test(css));
  assert.ok(css.includes(`.${ROOT_CLASS} { color-scheme: dark; }`));
  assert.ok(!/:host \{[^}]*font-family/.test(css), "no type on :host, which page rules can override");
});

test("the Check glyph's piece over the marker stays visible on amber in both themes", () => {
  const amber = parseColor("#F2B93B")!;
  for (const theme of ["light", "dark"] as const) {
    const piece = parseColor(MARK_PIECE[theme])!;
    assert.ok(contrastRatio(piece, amber) >= 3, `${theme}: ${contrastRatio(piece, amber).toFixed(2)}:1`);
  }
});
