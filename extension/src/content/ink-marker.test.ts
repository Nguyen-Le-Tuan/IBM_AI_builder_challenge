// Ink & Marker UI (D-043, night 2026-12-11). Written by Claude Code, not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

import { createCheckButton, CHOOSE_SOURCE_TEXT } from "./check-button.js";
import { createCheckStatus } from "./check-status.js";
import { initContentScript } from "./content-script.js";
import { THEME_ATTR } from "../shared/theme.js";

function makeWindow() {
  const window = new Window({ url: "http://127.0.0.1:8300/post.html", settings: { disableErrorCapturing: true } });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function styleOf(host: HTMLElement): string {
  return host.shadowRoot!.querySelector("style")!.textContent ?? "";
}

// ── U2: the selection toolbar ───────────────────────────────────────────────

test("U2: one pill holds Check first, a divider, then Other source…", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {}, () => {});
  const shadow = btn.element.shadowRoot!;
  const bar = shadow.querySelector('[data-part="bar"]')!;
  assert.ok(bar, "has the pill");
  const kids = Array.from(bar.children).map((el) => el.getAttribute("data-part"));
  assert.deepEqual(kids, ["check", "divider", "choose"]);
  assert.equal(shadow.querySelector("button"), bar.children[0], "Check stays the first button");
  assert.equal(shadow.querySelector('[data-part="divider"]')!.getAttribute("aria-hidden"), "true");
  assert.equal(shadow.querySelector('[data-part="choose"]')!.textContent, CHOOSE_SOURCE_TEXT);
});

test("U2: Check's text is exactly 'Check' and its 14 px mark is hidden from assistive tech", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const check = btn.element.shadowRoot!.querySelector("button")!;
  assert.equal(check.textContent, "Check");
  const svg = check.querySelector("svg")!;
  assert.ok(svg, "has the mark");
  assert.equal(svg.getAttribute("aria-hidden"), "true");
  assert.equal(svg.getAttribute("width"), "14");
  assert.equal(svg.getAttribute("viewBox"), "0 0 14 14", "drawn on its own 14 px grid");
  assert.equal(svg.querySelector("title"), null);
  assert.ok(svg.innerHTML.includes("#F2B93B"), "amber marker");
  assert.equal(check.firstChild, svg, "mark on the left");
});

test("U2: without onChoose there is no divider and no second button", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  const shadow = btn.element.shadowRoot!;
  assert.equal(shadow.querySelectorAll("button").length, 1);
  assert.equal(shadow.querySelector('[data-part="divider"]'), null);
});

test("U2: the toolbar's style follows the spec", () => {
  const { doc } = makeWindow();
  const css = styleOf(createCheckButton(doc, () => {}, () => {}).element);
  assert.ok(/\[data-part="bar"\] \{[^}]*border-radius: 999px;[^}]*\}/.test(css), "pill");
  assert.ok(/\[data-part="bar"\] \{[^}]*padding: 3px;[^}]*\}/.test(css));
  assert.ok(/\[data-part="bar"\] \{[^}]*gap: 2px;[^}]*\}/.test(css));
  assert.ok(/\[data-part="bar"\] \{[^}]*max-width: 260px;[^}]*\}/.test(css));
  assert.ok(/\[data-part="bar"\] \{[^}]*box-shadow: var\(--ieh-shadow\);[^}]*\}/.test(css));
  assert.ok(/button \{[^}]*height: 28px;[^}]*padding: 0 12px;[^}]*\}/.test(css));
  assert.ok(/button\[data-part="check"\] \{[^}]*background: var\(--ieh-ink\);[^}]*color: var\(--ieh-on-ink\);[^}]*font-weight: 600;/.test(css));
  assert.ok(css.includes('button[data-part="check"]:hover:not(:disabled) { background: var(--ieh-ink-hover); }'));
  assert.ok(css.includes('button[data-part="check"]:active:not(:disabled) { background: var(--ieh-ink-pressed); transform: scale(0.98); }'));
  assert.ok(/button\[data-part="choose"\] \{[^}]*background: transparent;[^}]*font-weight: 500;/.test(css));
  assert.ok(css.includes('button[data-part="choose"]:hover:not(:disabled) { background: var(--ieh-surface-2); }'));
  assert.ok(css.includes("button:disabled { opacity: 0.5; cursor: not-allowed; }"));
  assert.ok(!css.includes("gradient") && !css.includes("url("));
});

test("U2: mousedown on Other source… keeps the selection (preventDefault)", () => {
  const { window, doc } = makeWindow();
  const btn = createCheckButton(doc, () => {}, () => {});
  const choose = btn.element.shadowRoot!.querySelector('[data-part="choose"]')!;
  const ev = new (window as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent("mousedown", { bubbles: true, cancelable: true });
  choose.dispatchEvent(ev as unknown as Event);
  assert.equal(ev.defaultPrevented, true);
});

test("U2: show(rect, 'dark') sets the dark theme; show(rect) clears it", () => {
  const { doc } = makeWindow();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 10, bottom: 10 }, "dark");
  assert.equal(btn.element.getAttribute(THEME_ATTR), "dark");
  btn.show({ left: 10, bottom: 10 });
  assert.equal(btn.element.hasAttribute(THEME_ATTR), false);
});

test("U2: the Checking… status takes the theme it is given", () => {
  const { doc } = makeWindow();
  const cs = createCheckStatus(doc);
  cs.show({ left: 0, bottom: 0 }, "dark");
  assert.equal(cs.element.getAttribute(THEME_ATTR), "dark");
  const css = styleOf(cs.element);
  assert.ok(/span \{[^}]*border-radius: 999px;[^}]*color: var\(--ieh-text-muted\);/.test(css));
});

function selectIn(window: Window, doc: Document, el: Element) {
  const range = doc.createRange();
  range.selectNodeContents(el.firstChild!);
  const sel = doc.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  doc.dispatchEvent(new (window as unknown as { Event: typeof Event }).Event("mouseup", { bubbles: true }) as unknown as Event);
}

test("U2: a selection on a dark page opens the toolbar in the dark theme", () => {
  const { window, doc } = makeWindow();
  doc.body.innerHTML = `<div style="background-color: rgb(0, 0, 0)"><p id="t">MOCK text on a dark page</p></div>`;
  initContentScript(doc, async () => ({}), null, true, true);
  selectIn(window, doc, doc.getElementById("t")!);
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.equal(host.hasAttribute("hidden"), false);
  assert.equal(host.getAttribute(THEME_ATTR), "dark");
});

test("U2: a selection on a light card inside a dark page opens the toolbar in the light theme", () => {
  const { window, doc } = makeWindow();
  doc.body.style.backgroundColor = "#000000";
  doc.body.innerHTML = `<div style="background-color: #FFFFFF"><p id="t">MOCK text on a light card</p></div>`;
  initContentScript(doc, async () => ({}), null, true, true);
  selectIn(window, doc, doc.getElementById("t")!);
  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.equal(host.hasAttribute("hidden"), false);
  assert.equal(host.hasAttribute(THEME_ATTR), false);
});
