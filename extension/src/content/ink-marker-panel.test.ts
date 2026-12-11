// Ink & Marker U3: the source panel and the paste prompt (D-043, night 2026-12-11).
// Written by Claude Code, not by IBM Bob. All data is MOCK.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

import {
  ABSTRACT_FOOTNOTE,
  NO_SOURCES_TEXT,
  NO_TEXT_CHIP_TEXT,
  NO_TEXT_REASON,
  NO_TEXT_TOOLTIP,
  PANEL_TITLE,
  canPick,
  createSourcePicker,
  panelPlacement,
  shownForPicking,
  textChip,
} from "./source-picker.js";
import type { PickerCandidate, SourcePickerHandlers } from "./source-picker.js";
import { createSourcePrompt, PROMPT_TEXT, PROMPT_ERROR_TEXT } from "./source-prompt.js";
import { THEME_ATTR, TOKENS, contrastRatio, parseColor } from "../shared/theme.js";

function makeWindow(width?: number) {
  const window = new Window({
    url: "http://127.0.0.1:8300/post.html",
    width,
    settings: { disableErrorCapturing: true },
  } as ConstructorParameters<typeof Window>[0]);
  const doc = window.document as unknown as Document;
  return { window, doc };
}

function cand(title: string, text: string, url = `https://doi.org/10.5555/${title}`): PickerCandidate {
  return { title, venue: "Journal Example", year: 2026, type: "article", source_url: url, text };
}

// MOCK: a study with no text sits between two with abstracts
const MIXED = [cand("mock.a", "abstract"), cand("mock.none", "none"), cand("mock.b", "abstract")];

function handlers() {
  const picked: PickerCandidate[] = [];
  const calls: string[] = [];
  const h: SourcePickerHandlers = {
    onPick: (c) => { picked.push(c); },
    onNone: () => { calls.push("none"); },
    onPasteInstead: () => { calls.push("paste"); },
    onCancel: () => { calls.push("cancel"); },
  };
  return { h, picked, calls };
}

function openWith(candidates: PickerCandidate[], theme?: "light" | "dark") {
  const { window, doc } = makeWindow();
  const picker = createSourcePicker(doc);
  const hs = handlers();
  picker.openSearching(hs.h, theme);
  picker.showResults("MOCK query", candidates);
  return { window, doc, picker, shadow: picker.element.shadowRoot!, ...hs };
}

function change(window: Window, el: Element) {
  el.dispatchEvent(new (window as unknown as { Event: typeof Event }).Event("change", { bubbles: true }) as unknown as Event);
}

test("U3: a study with no text cannot be picked", () => {
  assert.equal(canPick(cand("x", "none")), false);
  assert.equal(canPick(cand("x", "abstract")), true);
  assert.equal(textChip(cand("x", "abstract")), "Abstract available");
  assert.equal(textChip(cand("x", "none")), NO_TEXT_CHIP_TEXT);
  assert.equal(textChip(cand("x", "open_access")), null);
});

test("U3: no-text studies go last in the array itself, after the first five are taken", () => {
  const shown = shownForPicking(MIXED);
  assert.deepEqual(shown.map((c) => c.title), ["mock.a", "mock.b", "mock.none"]);
  const seven = [cand("n1", "none"), ...[1, 2, 3, 4, 5, 6].map((i) => cand(`a${i}`, "abstract"))];
  assert.deepEqual(shownForPicking(seven).map((c) => c.title), ["a1", "a2", "a3", "a4", "n1"]);
});

test("U3: the radio at index i picks shown[i], so a pick after the sort is the right study", () => {
  const { shadow, picked } = openWith(MIXED);
  const titles = Array.from(shadow.querySelectorAll('[data-part="title"]')).map((t) => t.textContent);
  assert.deepEqual(titles, ["mock.a", "mock.b", "mock.none"]);
  const radios = shadow.querySelectorAll('input[type="radio"]');
  (radios[1] as HTMLInputElement).checked = true;
  (shadow.querySelector('[data-part="pick"]') as HTMLButtonElement).click();
  assert.equal(picked.length, 1);
  assert.equal(picked[0], MIXED[2], "mock.b, not the no-text study that was second in the search");
});

test("U3: a no-text row has a disabled radio, a reason line and a chip with a tooltip", () => {
  const { shadow } = openWith(MIXED);
  const rows = shadow.querySelectorAll('[data-part="candidate"]');
  const last = rows[2] as HTMLElement;
  assert.ok(last.hasAttribute("data-disabled"));
  assert.equal((last.querySelector('input[type="radio"]') as HTMLInputElement).disabled, true);
  assert.equal(last.querySelector('[data-part="reason"]')!.textContent, NO_TEXT_REASON);
  const chip = last.querySelector('[data-part="chip"]')!;
  assert.equal(chip.textContent, NO_TEXT_CHIP_TEXT);
  assert.equal(chip.getAttribute("title"), NO_TEXT_TOOLTIP);
  for (const i of [0, 1]) {
    assert.equal((rows[i] as HTMLElement).querySelector('[data-part="reason"]'), null);
    assert.equal(((rows[i] as HTMLElement).querySelector('input[type="radio"]') as HTMLInputElement).disabled, false);
  }
});

test("U3: the reason line is never dimmed: full text colour, at least 4.5:1 in both themes", () => {
  const { shadow } = openWith(MIXED);
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/\[data-part="reason"\] \{[^}]*color: var\(--ieh-text\);/.test(css));
  assert.ok(!/\[data-part="reason"\] \{[^}]*opacity/.test(css));
  assert.ok(!/\[data-disabled\][^{]*\{[^}]*opacity/.test(css), "a disabled row is not dimmed with opacity");
  for (const theme of ["light", "dark"] as const) {
    const r = contrastRatio(parseColor(TOKENS[theme].text)!, parseColor(TOKENS[theme].surface)!);
    assert.ok(r >= 4.5);
  }
});

test("U3: the pick button looks disabled until a study is picked; the error stays as a fallback", () => {
  const { window, shadow, picked } = openWith(MIXED);
  const pick = shadow.querySelector('[data-part="pick"]') as HTMLButtonElement;
  assert.equal(pick.getAttribute("aria-disabled"), "true");
  pick.click();
  const error = shadow.querySelector('[data-part="error"]')!;
  assert.equal(error.hasAttribute("hidden"), false);
  assert.equal(picked.length, 0);
  const radio = shadow.querySelector('input[type="radio"]') as HTMLInputElement;
  radio.checked = true;
  change(window, radio);
  assert.equal(pick.getAttribute("aria-disabled"), "false");
  assert.equal(error.hasAttribute("hidden"), true, "the error goes away once a study is picked");
});

test("U3: a click on the row checks its radio; a click on View does not", () => {
  const { shadow } = openWith(MIXED);
  const rows = shadow.querySelectorAll('[data-part="candidate"]');
  const view = (rows[0] as HTMLElement).querySelector('[data-part="view"]') as HTMLAnchorElement;
  view.addEventListener("click", (e) => e.preventDefault());
  view.click();
  const radios = Array.from(shadow.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
  assert.ok(radios.every((r) => !r.checked), "View never changes the selection");
  ((rows[1] as HTMLElement).querySelector('[data-part="foot"]') as HTMLElement).click();
  assert.equal(radios[1]!.checked, true);
  ((rows[2] as HTMLElement).querySelector('[data-part="foot"]') as HTMLElement).click();
  assert.equal(radios[2]!.checked, false, "a no-text row cannot be checked by a row click");
  assert.equal(view.getAttribute("target"), "_blank");
  assert.equal(view.getAttribute("rel"), "noopener noreferrer");
});

test("U3: the header has the brand mark, the title and a 28 px close that cancels", () => {
  const { shadow, picker, calls } = openWith(MIXED);
  const header = shadow.querySelector('[data-part="header"]')!;
  assert.equal(header.querySelector("svg")!.getAttribute("aria-hidden"), "true");
  assert.equal(header.querySelector('[data-part="heading"]')!.textContent, PANEL_TITLE);
  const close = header.querySelector('[data-part="cancel"]') as HTMLButtonElement;
  assert.equal(close.getAttribute("aria-label"), "Close");
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/\[data-part="cancel"\] \{[^}]*width: 28px;[^}]*height: 28px;/.test(css));
  close.click();
  assert.deepEqual(calls, ["cancel"]);
  assert.equal(picker.isOpen(), false);
});

test("U3: the footnote says the comparison uses the abstract only", () => {
  const { shadow } = openWith(MIXED);
  assert.equal(shadow.querySelector('[data-part="footnote"]')!.textContent, ABSTRACT_FOOTNOTE);
  assert.equal(ABSTRACT_FOOTNOTE, "Compared with the study's abstract only.");
});

test("U3: when every study lacks text, focus goes to Paste a link instead and the pick button is hidden", () => {
  const { shadow } = openWith([cand("n1", "none"), cand("n2", "none")]);
  assert.equal(shadow.activeElement, shadow.querySelector('[data-part="paste"]'));
  assert.ok(shadow.querySelector('[data-part="pick"]')!.hasAttribute("hidden"));
});

test("U3: each radio is described by its foot line and, when it cannot be picked, its reason", () => {
  const { shadow } = openWith(MIXED);
  const radios = Array.from(shadow.querySelectorAll('input[type="radio"]'));
  for (const r of radios) {
    for (const id of (r.getAttribute("aria-describedby") ?? "").split(" ")) {
      assert.ok(shadow.getElementById(id), `described-by target ${id} exists`);
    }
  }
  assert.ok(radios[2]!.getAttribute("aria-describedby")!.includes("reason"));
  assert.equal(shadow.querySelector('[data-part="pick"]')!.hasAttribute("hidden"), false);
});

test("U3: each View link names its study", () => {
  const { shadow } = openWith(MIXED);
  const views = Array.from(shadow.querySelectorAll('[data-part="view"]'));
  assert.equal(views[0]!.getAttribute("aria-label"), "View \u201cmock.a\u201d in a new tab");
});

test("U3: a short window lets the whole panel scroll, so the footer stays reachable", () => {
  const { shadow } = openWith(MIXED);
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/\[data-part="panel"\] \{[^}]*max-height: calc\(100vh - 96px\);[^}]*overflow-y: auto;/.test(css));
});

test("U3: the legend stays, visually hidden, for assistive tech", () => {
  const { shadow } = openWith(MIXED);
  const legend = shadow.querySelector('[data-part="list"] legend')!;
  assert.equal(legend.className, "ieh-sr-only");
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/\.ieh-sr-only \{[^}]*clip: rect\(0 0 0 0\);/.test(css));
});

test("U3: the radios are hidden visually, not from assistive tech", () => {
  const { shadow } = openWith(MIXED);
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/input\[type="radio"\] \{[^}]*opacity: 0;/.test(css));
  assert.ok(!/input\[type="radio"\] \{[^}]*display: none/.test(css));
  assert.ok(!/input\[type="radio"\] \{[^}]*visibility: hidden/.test(css));
});

test("U3: placement — docked top right at 380 px; across the bottom below 720 px", () => {
  assert.deepEqual(panelPlacement(1280), { top: "72px", right: "16px", bottom: "auto", left: "auto", width: "380px" });
  assert.deepEqual(panelPlacement(600), { top: "auto", right: "16px", bottom: "16px", left: "16px", width: "auto" });
  const { doc } = makeWindow(600);
  const picker = createSourcePicker(doc);
  picker.openSearching(handlers().h);
  assert.equal(picker.element.style.bottom, "16px");
  assert.equal(picker.element.style.left, "16px");
  assert.ok(picker.element.hasAttribute("data-ieh-narrow"));
});

test("U3: the panel and the prompt take the theme they are given", () => {
  const { picker } = openWith(MIXED, "dark");
  assert.equal(picker.element.getAttribute(THEME_ATTR), "dark");
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  prompt.open({ onSubmit: () => {}, onCancel: () => {} }, { theme: "dark" });
  assert.equal(prompt.element.getAttribute(THEME_ATTR), "dark");
  prompt.close();
  prompt.open({ onSubmit: () => {}, onCancel: () => {} });
  assert.equal(prompt.element.hasAttribute(THEME_ATTR), false);
});

test("U3: the prompt shows an alert icon for 'no sources' and keeps its five children", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  prompt.open({ onSubmit: () => {}, onCancel: () => {} }, { text: NO_SOURCES_TEXT });
  const shadow = prompt.element.shadowRoot!;
  const text = shadow.querySelector('[data-part="text"]')!;
  assert.equal(text.textContent, NO_SOURCES_TEXT);
  assert.equal(text.getAttribute("data-tone"), "alert");
  assert.ok(text.querySelector("svg"));
  const panel = shadow.querySelector('[data-part="panel"]')!;
  assert.deepEqual(Array.from(panel.children).map((c) => c.getAttribute("data-part")), ["text", "input", "error", "submit", "cancel"]);
  prompt.close();
  prompt.open({ onSubmit: () => {}, onCancel: () => {} });
  assert.equal(text.textContent, PROMPT_TEXT);
  assert.equal(text.hasAttribute("data-tone"), false);
});

test("U3: an invalid link shows danger text with the alert icon", () => {
  const { doc } = makeWindow();
  const prompt = createSourcePrompt(doc);
  prompt.open({ onSubmit: () => {}, onCancel: () => {} });
  const shadow = prompt.element.shadowRoot!;
  (shadow.querySelector('[data-part="input"]') as HTMLInputElement).value = "not a link";
  (shadow.querySelector('[data-part="submit"]') as HTMLButtonElement).click();
  const error = shadow.querySelector('[data-part="error"]')!;
  assert.equal(error.textContent, PROMPT_ERROR_TEXT);
  assert.ok(error.querySelector("svg"));
  const css = shadow.querySelector("style")!.textContent ?? "";
  assert.ok(/\[data-part="error"\] \{[^}]*color: var\(--ieh-danger\);/.test(css));
});
