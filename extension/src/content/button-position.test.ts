import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Window } from "happy-dom";
import {
  placeCheckButton,
  BUTTON_GAP,
  FALLBACK_BUTTON_WIDTH,
  FALLBACK_BUTTON_HEIGHT,
  VIEWPORT_MARGIN,
} from "./button-position.js";
import { createCheckButton } from "./check-button.js";
import { initContentScript } from "./content-script.js";

// Silence unused import lint
void BUTTON_GAP;
void VIEWPORT_MARGIN;

// ── helpers ───────────────────────────────────────────────────────────────────

function makeWindow800x600() {
  const window = new Window({ width: 800, height: 600 });
  const doc = window.document as unknown as Document;
  return { window, doc };
}

// ── placeCheckButton ──────────────────────────────────────────────────────────

test("placeCheckButton: room on every side", () => {
  const result = placeCheckButton(
    { left: 40, bottom: 100 },
    { width: 800, height: 600 },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 40, top: 106 });
});

test("placeCheckButton: bottom edge — selection near bottom", () => {
  const vp = { width: 800, height: 600 };
  const btn = { width: 60, height: 24 };
  const r1 = placeCheckButton({ left: 40, bottom: 590 }, vp, btn);
  assert.equal(r1.top, 568, "near-bottom case");
  const r2 = placeCheckButton({ left: 40, bottom: 2000 }, vp, btn);
  assert.equal(r2.top, 568, "far-below case");
});

test("placeCheckButton: right edge", () => {
  const result = placeCheckButton(
    { left: 790, bottom: 100 },
    { width: 800, height: 600 },
    { width: 60, height: 24 }
  );
  assert.equal(result.left, 732);
});

test("placeCheckButton: left and top edges", () => {
  const result = placeCheckButton(
    { left: -50, bottom: -300 },
    { width: 800, height: 600 },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 8, top: 8 });
});

test("placeCheckButton: exactly at the limit", () => {
  const result = placeCheckButton(
    { left: 732, bottom: 562 },
    { width: 800, height: 600 },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 732, top: 568 });
});

test("placeCheckButton: window smaller than button", () => {
  const result = placeCheckButton(
    { left: 40, bottom: 100 },
    { width: 50, height: 20 },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 8, top: 8 });
});

test("placeCheckButton: unknown window size — both dimensions not usable", () => {
  const result = placeCheckButton(
    { left: 5000, bottom: 5000 },
    { width: 0, height: NaN },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 5000, top: 5006 });
});

test("placeCheckButton: unknown window size — only height not usable", () => {
  const result = placeCheckButton(
    { left: 790, bottom: 5000 },
    { width: 800, height: 0 },
    { width: 60, height: 24 }
  );
  assert.deepEqual(result, { left: 732, top: 5006 });
});

test("placeCheckButton: fallback size with button {0, 0}", () => {
  const result = placeCheckButton(
    { left: 790, bottom: 590 },
    { width: 800, height: 600 },
    { width: 0, height: 0 }
  );
  // fallback: 64 x 28
  // left: min(790, 800-64-8=728)=728, max(728,8)=728
  // top: 596, min(596, 600-28-8=564)=564, max(564,8)=564
  assert.deepEqual(result, { left: 728, top: 564 });
});

test("placeCheckButton: fallback size with button {NaN, -1}", () => {
  const result = placeCheckButton(
    { left: 790, bottom: 590 },
    { width: 800, height: 600 },
    { width: NaN, height: -1 }
  );
  assert.deepEqual(result, { left: 728, top: 564 });
});

// ── createCheckButton – position behaviour ────────────────────────────────────

test("createCheckButton: unchanged where there is room", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 40, bottom: 100 });
  assert.equal(btn.element.style.left, "40px");
  assert.equal(btn.element.style.top, "106px");
});

test("createCheckButton: kept inside window — right/bottom edge", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 790, bottom: 590 });
  assert.equal(btn.element.style.left, "728px");
  assert.equal(btn.element.style.top, "564px");
});

test("createCheckButton: kept inside window — left/top edge", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: -50, bottom: -300 });
  assert.equal(btn.element.style.left, "8px");
  assert.equal(btn.element.style.top, "8px");
});

test("createCheckButton: measured size is used", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  (btn.element as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect =
    () => ({ width: 100, height: 40, left: 0, top: 0, right: 100, bottom: 40 });
  btn.show({ left: 790, bottom: 590 });
  // left: min(790, 800-100-8=692)=692; top: 596->min(596,600-40-8=552)=552
  assert.equal(btn.element.style.left, "692px");
  assert.equal(btn.element.style.top, "552px");
});

test("createCheckButton: measuring error is survived", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  (btn.element as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect =
    () => { throw new Error("layout error"); };
  assert.doesNotThrow(() => btn.show({ left: 790, bottom: 590 }));
  // falls back to 64×28
  assert.equal(btn.element.style.left, "728px");
  assert.equal(btn.element.style.top, "564px");
});

test("createCheckButton: smaller window size wins — clientWidth/Height smaller", () => {
  const { doc } = makeWindow800x600();
  Object.defineProperty(doc.documentElement, "clientWidth", { value: 700, configurable: true });
  Object.defineProperty(doc.documentElement, "clientHeight", { value: 500, configurable: true });
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 790, bottom: 590 });
  // viewport: min(700,800)=700, min(500,600)=500; fallback 64×28
  // left: min(790, 700-64-8=628)=628; top: 596->min(596,500-28-8=464)=464
  assert.equal(btn.element.style.left, "628px");
  assert.equal(btn.element.style.top, "464px");
});

test("createCheckButton: smaller window size wins — clientWidth/Height larger", () => {
  const { doc } = makeWindow800x600();
  Object.defineProperty(doc.documentElement, "clientWidth", { value: 5000, configurable: true });
  Object.defineProperty(doc.documentElement, "clientHeight", { value: 5000, configurable: true });
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 790, bottom: 590 });
  // viewport: min(5000,800)=800, min(5000,600)=600; fallback 64×28
  assert.equal(btn.element.style.left, "728px");
  assert.equal(btn.element.style.top, "564px");
});

test("createCheckButton: still shown and hidden as before", () => {
  const { doc } = makeWindow800x600();
  const btn = createCheckButton(doc, () => {});
  btn.show({ left: 40, bottom: 100 });
  assert.equal(btn.element.hasAttribute("hidden"), false, "no hidden after show");
  btn.hide();
  assert.ok(btn.element.hasAttribute("hidden"), "has hidden after hide");
});

// ── initContentScript – through the content script ───────────────────────────

test("initContentScript: through content script positions button correctly", () => {
  const { window, doc } = makeWindow800x600();

  const range = {
    collapsed: false,
    toString() { return "MOCK selected text"; },
    cloneRange() {
      return {
        collapsed: false,
        toString() { return "MOCK selected text"; },
        getBoundingClientRect() {
          return { left: 790, bottom: 590, top: 580, right: 830, width: 40, height: 10 };
        },
      };
    },
    getBoundingClientRect() {
      return { left: 790, bottom: 590, top: 580, right: 830, width: 40, height: 10 };
    },
  };

  (doc as unknown as Record<string, unknown>)["getSelection"] = () => ({
    rangeCount: 1,
    getRangeAt(_i: number) { return range; },
  });

  const sendMessage = (_msg: unknown): Promise<unknown> => Promise.resolve(undefined);

  initContentScript(doc, sendMessage);

  doc.dispatchEvent(
    new (window as unknown as { Event: typeof Event })["Event"]("mouseup") as unknown as Event
  );

  const host = doc.querySelector("[data-ieh-check]") as HTMLElement;
  assert.ok(host, "host element in page");
  assert.equal(host.hasAttribute("hidden"), false, "button shown after mouseup");
  assert.equal(host.style.left, "728px", "left is 728px");
  assert.equal(host.style.top, "564px", "top is 564px");
});

// ── button-position.ts must not contain forbidden strings ─────────────────────

test("button-position.ts does not contain document, window, chrome. or console.", () => {
  const fullPath = resolve(process.cwd(), "src/content/button-position.ts");
  const contents = readFileSync(fullPath, "utf-8");
  const forbidden = ["document", "window", "chrome.", "console."];
  for (const str of forbidden) {
    assert.equal(
      contents.includes(str),
      false,
      `button-position.ts must not contain "${str}"`
    );
  }
});
