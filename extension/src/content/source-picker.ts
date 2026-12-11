import { ICONS, ROOT_CLASS, applyTheme, markTile, surfaceCss, svgElement } from "../shared/theme.js";
import type { Theme } from "../shared/theme.js";

export function foundText(count: number): string {
  if (count === 1) return "1 possible source found";
  return `${count} possible sources found`;
}

/**
 * The muted line under a study's title: venue · year, plus the kind when it is a preprint or a
 * conference abstract. Whether the study's text can be read is a chip of its own (textChip).
 */
export function candidateMeta(candidate: PickerCandidate): string {
  const parts: string[] = [];
  if (typeof candidate.venue === "string" && candidate.venue !== "") {
    parts.push(candidate.venue);
  }
  if (typeof candidate.year === "number") {
    parts.push(String(candidate.year));
  }
  if (candidate.type === "preprint") {
    parts.push("Preprint");
  } else if (candidate.type === "conference-abstract") {
    parts.push("Conference abstract");
  }
  return parts.join(" · ");
}

export const SEARCHING_TEXT = "No link in this post. Looking for the study…";
export const PICK_LEGEND = "Possible sources — pick one";
export const PICK_HINT = "Pick one only if it is the study the post means.";
export const SEARCHED_FOR_PREFIX = "Searched for: ";
export const PICK_ERROR_TEXT = "Pick one of the studies first.";
/** Headings for the paste prompt. T91 uses them when a search finds nothing or fails. */
export const NO_SOURCES_TEXT = "No possible sources found. Paste the link to the source:";
export const SEARCH_UNAVAILABLE_TEXT = "Search is not available right now. Paste the link to the source:";
export const MAX_CANDIDATES = 5;

/** Ink & Marker (U3, D-043). */
export const PANEL_TITLE = "Possible sources";
export const ABSTRACT_CHIP_TEXT = "Abstract available";
export const NO_TEXT_CHIP_TEXT = "No text available";
/** The tooltip of the info icon on the "No text available" chip. */
export const NO_TEXT_TOOLTIP = "No abstract was found for this study, so it cannot be compared with the post.";
/** The reason line of a study that cannot be picked. Always at full contrast. */
export const NO_TEXT_REASON = "No abstract to compare with, so this study cannot be picked.";
/** The honesty statement for picked studies (T84b). It must stay. */
export const ABSTRACT_FOOTNOTE = "Compared with the study's abstract only.";
export const PANEL_TOP = 72;
export const PANEL_RIGHT = 16;
export const PANEL_WIDTH = 380;
/** Below this window width the panel spans the width at the bottom. */
export const NARROW_WIDTH = 720;
export const SKELETON_ROWS = 3;

export interface PickerCandidate {
  title: string;
  venue: string | null;
  year: number | null;
  type: string;
  source_url: string;
  text: string;
}

export interface SourcePickerHandlers {
  onPick(candidate: PickerCandidate): void;
  onNone(): void;
  onPasteInstead(): void;
  onCancel(): void;
}

export interface SourcePicker {
  element: HTMLElement;
  /** Opens the panel in its searching state; *theme* is the page's theme where the selection sits. */
  openSearching(handlers: SourcePickerHandlers, theme?: Theme): void;
  showResults(query: string, candidates: PickerCandidate[]): void;
  close(): void;
  isOpen(): boolean;
}

/** A study whose text cannot be read cannot be compared, so it cannot be picked. */
export function canPick(candidate: PickerCandidate): boolean {
  return candidate.text !== "none";
}

/** The chip that says whether the study's text can be read, or null when nothing can be said. */
export function textChip(candidate: PickerCandidate): string | null {
  if (candidate.text === "abstract") return ABSTRACT_CHIP_TEXT;
  if (candidate.text === "none") return NO_TEXT_CHIP_TEXT;
  return null;
}

/**
 * The first MAX_CANDIDATES in the search's order, with the ones that cannot be picked moved last
 * (a stable sort). The radio at index i maps to element i of this array, so the DOM is never
 * reordered on its own.
 */
export function shownForPicking(candidates: PickerCandidate[]): PickerCandidate[] {
  const first = candidates.slice(0, MAX_CANDIDATES);
  return [...first.filter(canPick), ...first.filter((c) => !canPick(c))];
}

/** Where the panel sits for a window of *width*: docked top right, or across the bottom when narrow. */
export function panelPlacement(width: number): Record<string, string> {
  if (Number.isFinite(width) && width > 0 && width < NARROW_WIDTH) {
    return { top: "auto", right: `${PANEL_RIGHT}px`, bottom: `${PANEL_RIGHT}px`, left: `${PANEL_RIGHT}px`, width: "auto" };
  }
  return { top: `${PANEL_TOP}px`, right: `${PANEL_RIGHT}px`, bottom: "auto", left: "auto", width: `${PANEL_WIDTH}px` };
}

const PANEL_CSS = `
  :host([hidden]) { display: none !important; }
  ${surfaceCss()}
  [data-part="panel"] {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: calc(100vh - 96px);
    overflow-y: auto;
    padding: 16px;
    background: var(--ieh-surface);
    border: 1px solid var(--ieh-border);
    border-radius: 12px;
    box-shadow: var(--ieh-shadow);
    animation: ieh-rise 140ms ease-out;
  }
  :host([data-ieh-narrow]) [data-part="panel"] { max-height: 60vh; }
  [data-part="header"] { display: flex; align-items: center; gap: 8px; }
  [data-part="heading"] { flex: 1; margin: 0; font-size: 15px; font-weight: 600; color: var(--ieh-text); }
  [data-part="status"] { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--ieh-text); }
  [data-part="status"][data-state="searching"]::before {
    content: "";
    flex: none;
    width: 12px;
    height: 12px;
    border: 1.75px solid var(--ieh-text-muted);
    border-right-color: transparent;
    border-radius: 50%;
    animation: ieh-spin 0.9s linear infinite;
  }
  [data-part="query"] { margin: -4px 0 0; font-size: 12px; color: var(--ieh-text-muted); overflow-wrap: anywhere; }
  [data-part="hint"] { display: flex; gap: 6px; align-items: flex-start; margin: 0; font-size: 12px; color: var(--ieh-text-muted); }
  [data-part="hint"] svg { margin-top: 1px; }
  [data-part="scroller"] {
    display: flex; flex-direction: column; gap: 8px;
    flex: 1 1 auto; min-height: 72px; overflow-y: auto; margin: 0 -4px; padding: 4px;
  }
  [data-part="list"] { margin: 0; padding: 0; border: 0; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .ieh-sr-only {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  [data-part="candidate"] {
    position: relative;
    padding: 10px 12px;
    border: 1px solid var(--ieh-border);
    border-radius: 8px;
    background: var(--ieh-surface);
    cursor: pointer;
    transition: background-color 100ms ease-out, border-color 100ms ease-out;
  }
  [data-part="candidate"]:hover { background: var(--ieh-surface-2); }
  [data-part="candidate"]:has(input:checked) {
    border: 1.5px solid var(--ieh-ink);
    padding: 9.5px 11.5px;
    background: var(--ieh-ink-tint);
  }
  [data-part="candidate"]:has(input:focus-visible) { outline: 2px solid var(--ieh-ink); outline-offset: 2px; }
  [data-part="candidate"][data-disabled] { cursor: default; border-style: dashed; }
  [data-part="candidate"][data-disabled]:hover { background: var(--ieh-surface); }
  [data-part="candidate"] label { display: flex; gap: 8px; align-items: flex-start; cursor: inherit; }
  [data-part="candidate"] input[type="radio"] {
    position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none;
  }
  [data-part="title"] {
    flex: 1;
    font-size: 14px;
    font-weight: 600;
    color: var(--ieh-text);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  [data-part="picked-mark"] { display: none; flex: none; color: var(--ieh-ink); }
  [data-part="candidate"]:has(input:checked) [data-part="picked-mark"] { display: block; }
  [data-part="foot"] { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin-top: 6px; }
  [data-part="meta"] { margin: 0; font-size: 12px; color: var(--ieh-text-muted); font-variant-numeric: tabular-nums; }
  [data-part="chip"] {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 1px 8px; border-radius: 999px; font-size: 12px; line-height: 18px;
    background: var(--ieh-ink-tint); color: var(--ieh-ink);
  }
  [data-part="chip"][data-kind="none"] { background: var(--ieh-surface-2); color: var(--ieh-text-muted); }
  [data-part="view"] {
    margin-left: auto;
    display: inline-flex; align-items: center; gap: 2px;
    padding: 2px 6px; border-radius: 8px;
    font-size: 12px; font-weight: 600; color: var(--ieh-ink); text-decoration: none;
  }
  [data-part="view"]:hover { background: var(--ieh-surface-2); text-decoration: underline; }
  [data-part="reason"] { margin: 6px 0 0; font-size: 12px; color: var(--ieh-text); }
  [data-part="skeleton"] {
    flex: none; height: 58px; border-radius: 8px;
    border: 1px solid var(--ieh-border); background: var(--ieh-surface-2);
    animation: ieh-shimmer 1.2s ease-in-out infinite;
  }
  [data-part="footer"] {
    display: flex; flex-direction: column; gap: 8px;
    padding-top: 12px; border-top: 1px solid var(--ieh-border);
  }
  [data-part="actions"] { display: flex; flex-wrap: wrap; gap: 4px; }
  button {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    min-height: 32px; padding: 0 12px; margin: 0;
    border: 0; border-radius: 8px;
    font-family: inherit; font-size: 13px; line-height: 1.2; cursor: pointer;
    transition: background-color 100ms ease-out, transform 100ms ease-out;
  }
  [data-part="pick"] { background: var(--ieh-ink); color: var(--ieh-on-ink); font-weight: 600; width: 100%; }
  [data-part="pick"]:hover { background: var(--ieh-ink-hover); }
  [data-part="pick"]:active:not([aria-disabled="true"]) { background: var(--ieh-ink-pressed); transform: scale(0.98); }
  [data-part="pick"][aria-disabled="true"] { opacity: 0.5; cursor: not-allowed; }
  [data-part="pick"][aria-disabled="true"]:hover { background: var(--ieh-ink); }
  [data-part="none"], [data-part="paste"] { background: transparent; color: var(--ieh-text); font-weight: 500; }
  [data-part="none"]:hover, [data-part="paste"]:hover { background: var(--ieh-surface-2); }
  [data-part="cancel"] {
    width: 28px; min-height: 28px; height: 28px; padding: 0; flex: none;
    background: transparent; color: var(--ieh-text-muted);
  }
  [data-part="cancel"]:hover { background: var(--ieh-surface-2); color: var(--ieh-text); }
  [data-part="error"] { display: flex; gap: 6px; align-items: center; margin: 0; font-size: 12px; color: var(--ieh-danger); }
  [data-part="error"][hidden] { display: none; }
  [data-part="footnote"] { margin: 0; font-size: 12px; color: var(--ieh-text-muted); }
  [data-part="pick"][hidden] { display: none; }
  svg { display: block; flex: none; }
`;

export function createSourcePicker(doc: Document): SourcePicker {
  // ── host element ─────────────────────────────────────────────────────────
  const host = doc.createElement("div");
  host.setAttribute("data-ieh-source-picker", "");
  host.setAttribute("hidden", "");
  host.style.display = "none";
  host.style.position = "fixed";
  host.style.zIndex = "2147483647";

  function place(): void {
    let width = 0;
    try {
      width = doc.defaultView ? doc.defaultView.innerWidth : 0;
    } catch {
      width = 0;
    }
    const where = panelPlacement(width);
    host.style.top = where.top!;
    host.style.right = where.right!;
    host.style.bottom = where.bottom!;
    host.style.left = where.left!;
    host.style.width = where.width!;
    if (where.width === "auto") host.setAttribute("data-ieh-narrow", "");
    else host.removeAttribute("data-ieh-narrow");
  }
  place();

  const shadow = host.attachShadow({ mode: "open" });

  // ── style ─────────────────────────────────────────────────────────────────
  const styleEl = doc.createElement("style");
  styleEl.textContent = PANEL_CSS;
  shadow.appendChild(styleEl);

  // ── panel ─────────────────────────────────────────────────────────────────
  const panel = doc.createElement("div");
  panel.setAttribute("data-part", "panel");
  panel.className = ROOT_CLASS;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Possible sources");

  // Header: the brand mark, the title and the close button (it does what Cancel does).
  const header = doc.createElement("div");
  header.setAttribute("data-part", "header");
  header.appendChild(svgElement(doc, markTile(16)));
  const heading = doc.createElement("h2");
  heading.setAttribute("data-part", "heading");
  heading.textContent = PANEL_TITLE;
  header.appendChild(heading);
  const closeBtn = doc.createElement("button");
  closeBtn.setAttribute("data-part", "cancel");
  closeBtn.setAttribute("type", "button");
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.appendChild(svgElement(doc, ICONS.close(16)));
  closeBtn.addEventListener("click", () => {
    finish((h) => { h.onCancel(); });
  });
  header.appendChild(closeBtn);

  // The status element is created once and reused so screen readers announce changes
  const statusP = doc.createElement("p");
  statusP.setAttribute("data-part", "status");
  statusP.setAttribute("role", "status");

  panel.appendChild(header);
  panel.appendChild(statusP);
  shadow.appendChild(panel);

  doc.body.appendChild(host);

  // ── state ─────────────────────────────────────────────────────────────────
  let currentHandlers: SourcePickerHandlers | null = null;
  let shownCandidates: PickerCandidate[] | null = null;

  function isOpen(): boolean {
    return currentHandlers !== null;
  }

  function onResize(): void {
    if (isOpen()) place();
  }

  function close(): void {
    if (!isOpen()) return;
    currentHandlers = null;
    shownCandidates = null;
    host.setAttribute("hidden", "");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "none";
    try { doc.defaultView?.removeEventListener("resize", onResize); } catch { /* ignore */ }
  }

  function finish(call: (handlers: SourcePickerHandlers) => void): void {
    if (!isOpen()) return;
    const handlers = currentHandlers!;
    close();
    call(handlers);
  }

  function ghostButton(part: "paste" | "none", text: string, call: (h: SourcePickerHandlers) => void): HTMLButtonElement {
    const btn = doc.createElement("button");
    btn.setAttribute("data-part", part);
    btn.setAttribute("type", "button");
    btn.textContent = text;
    btn.addEventListener("click", () => {
      finish(call);
    });
    return btn;
  }

  /** Empties the panel and puts back the header and the status, the two parts every state has. */
  function resetPanel(): void {
    while (panel.firstChild) panel.removeChild(panel.firstChild);
    panel.appendChild(header);
    panel.appendChild(statusP);
  }

  function openSearching(handlers: SourcePickerHandlers, theme: Theme = "light"): void {
    currentHandlers = handlers;
    shownCandidates = null;
    applyTheme(host, theme);
    place();

    resetPanel();
    statusP.setAttribute("data-state", "searching");
    statusP.textContent = SEARCHING_TEXT;

    // Three skeleton rows while the search runs (the shimmer stops under reduced motion).
    const scroller = doc.createElement("div");
    scroller.setAttribute("data-part", "scroller");
    scroller.setAttribute("aria-hidden", "true");
    for (let i = 0; i < SKELETON_ROWS; i++) {
      const row = doc.createElement("div");
      row.setAttribute("data-part", "skeleton");
      scroller.appendChild(row);
    }
    panel.appendChild(scroller);

    const footer = doc.createElement("div");
    footer.setAttribute("data-part", "footer");
    const actions = doc.createElement("div");
    actions.setAttribute("data-part", "actions");
    const pasteBtn = ghostButton("paste", "Paste a link instead", (h) => { h.onPasteInstead(); });
    actions.appendChild(pasteBtn);
    footer.appendChild(actions);
    panel.appendChild(footer);

    host.removeAttribute("hidden");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "";
    try { doc.defaultView?.addEventListener("resize", onResize); } catch { /* ignore */ }

    pasteBtn.focus();
  }

  function showResults(query: string, candidates: PickerCandidate[]): void {
    if (!isOpen() || candidates.length === 0) return;

    const shown = shownForPicking(candidates);
    shownCandidates = shown;

    resetPanel();

    // 1. Status: what was found, then the muted line with the search words.
    statusP.removeAttribute("data-state");
    statusP.textContent = foundText(shown.length);
    if (query !== "") {
      const queryP = doc.createElement("p");
      queryP.setAttribute("data-part", "query");
      queryP.textContent = SEARCHED_FOR_PREFIX + query;
      panel.appendChild(queryP);
    }

    // 2. Hint
    const hintP = doc.createElement("p");
    hintP.setAttribute("data-part", "hint");
    hintP.appendChild(svgElement(doc, ICONS.info(14)));
    hintP.appendChild(doc.createTextNode(PICK_HINT));
    panel.appendChild(hintP);

    // 3. The list, which scrolls inside the panel.
    const scroller = doc.createElement("div");
    scroller.setAttribute("data-part", "scroller");
    const fieldset = doc.createElement("fieldset");
    fieldset.setAttribute("data-part", "list");

    const legend = doc.createElement("legend");
    legend.className = "ieh-sr-only";
    legend.textContent = PICK_LEGEND;
    fieldset.appendChild(legend);

    // Footer parts are made first so the rows can update the pick button.
    const errorP = doc.createElement("p");
    errorP.setAttribute("data-part", "error");
    errorP.setAttribute("role", "alert");
    errorP.setAttribute("hidden", "");

    const pickBtn = doc.createElement("button");
    pickBtn.setAttribute("data-part", "pick");
    pickBtn.setAttribute("type", "button");
    pickBtn.setAttribute("aria-disabled", "true");
    pickBtn.textContent = "Check against this study";

    function syncPickButton(): void {
      const any = Array.from(fieldset.querySelectorAll('input[type="radio"]')).some((r) => (r as HTMLInputElement).checked);
      pickBtn.setAttribute("aria-disabled", any ? "false" : "true");
      if (any) {
        errorP.setAttribute("hidden", "");
        errorP.textContent = "";
      }
    }

    for (let index = 0; index < shown.length; index++) {
      const candidate = shown[index]!;
      const pickable = canPick(candidate);
      const describedBy: string[] = [];
      const block = doc.createElement("div");
      block.setAttribute("data-part", "candidate");
      if (!pickable) block.setAttribute("data-disabled", "");

      // label > input[radio] + span[title] + picked mark
      const label = doc.createElement("label");
      const radio = doc.createElement("input");
      radio.setAttribute("type", "radio");
      radio.setAttribute("name", "ieh-source-pick");
      radio.checked = false;
      if (!pickable) radio.disabled = true;
      radio.addEventListener("change", syncPickButton);
      const titleSpan = doc.createElement("span");
      titleSpan.setAttribute("data-part", "title");
      titleSpan.textContent = candidate.title;
      const mark = doc.createElement("span");
      mark.setAttribute("data-part", "picked-mark");
      mark.appendChild(svgElement(doc, ICONS.check(16)));
      label.appendChild(radio);
      label.appendChild(titleSpan);
      label.appendChild(mark);
      block.appendChild(label);

      // The whole row is clickable: a click outside the label and the link checks its radio.
      block.addEventListener("click", (e: Event) => {
        if (!pickable) return;
        const target = e.target as Node | null;
        if (target !== null && (label.contains(target) || (view !== null && view.contains(target)))) return;
        if (!radio.checked) {
          radio.checked = true;
          syncPickButton();
        }
        radio.focus();
      });

      // The foot line: meta · chip · View ↗
      const foot = doc.createElement("div");
      foot.setAttribute("data-part", "foot");
      foot.id = `ieh-candidate-${index}-foot`;
      describedBy.push(foot.id);
      const meta = candidateMeta(candidate);
      if (meta !== "") {
        const metaP = doc.createElement("p");
        metaP.setAttribute("data-part", "meta");
        metaP.textContent = meta;
        foot.appendChild(metaP);
      }
      const chipText = textChip(candidate);
      if (chipText !== null) {
        const chip = doc.createElement("span");
        chip.setAttribute("data-part", "chip");
        chip.setAttribute("data-kind", candidate.text === "none" ? "none" : "abstract");
        chip.textContent = chipText;
        if (candidate.text === "none") {
          chip.setAttribute("title", NO_TEXT_TOOLTIP);
          chip.appendChild(svgElement(doc, ICONS.info(12)));
        }
        foot.appendChild(chip);
      }
      // a[view] — only when source_url starts with "https://doi.org/"; never changes the selection.
      let view: HTMLAnchorElement | null = null;
      if (candidate.source_url.startsWith("https://doi.org/")) {
        view = doc.createElement("a");
        view.setAttribute("data-part", "view");
        view.setAttribute("href", candidate.source_url);
        view.setAttribute("target", "_blank");
        view.setAttribute("rel", "noopener noreferrer");
        view.setAttribute("aria-label", `View \u201c${candidate.title}\u201d in a new tab`);
        view.appendChild(doc.createTextNode("View"));
        view.appendChild(svgElement(doc, ICONS.external(12)));
        foot.appendChild(view);
      }
      block.appendChild(foot);

      if (!pickable) {
        const reason = doc.createElement("p");
        reason.setAttribute("data-part", "reason");
        reason.id = `ieh-candidate-${index}-reason`;
        reason.textContent = NO_TEXT_REASON;
        block.appendChild(reason);
        describedBy.push(reason.id);
      }
      // A screen reader reads the meta line, the chip and the reason with the radio.
      radio.setAttribute("aria-describedby", describedBy.join(" "));

      fieldset.appendChild(block);
    }
    scroller.appendChild(fieldset);
    panel.appendChild(scroller);

    // 4. The footer: error, the primary pick, the two ghost buttons, the footnote.
    const footer = doc.createElement("div");
    footer.setAttribute("data-part", "footer");
    footer.appendChild(errorP);

    pickBtn.addEventListener("click", () => {
      if (!isOpen()) return;
      const radios = fieldset.querySelectorAll('input[type="radio"]');
      let checkedCandidate: PickerCandidate | null = null;
      for (let i = 0; i < radios.length; i++) {
        const r = radios[i] as HTMLInputElement;
        if (r.checked && !r.disabled) {
          checkedCandidate = shownCandidates![i]!;
          break;
        }
      }
      if (checkedCandidate === null) {
        errorP.textContent = "";
        errorP.appendChild(svgElement(doc, ICONS.alert(14)));
        errorP.appendChild(doc.createTextNode(PICK_ERROR_TEXT));
        errorP.removeAttribute("hidden");
        return;
      }
      const c = checkedCandidate;
      finish((h) => { h.onPick(c); });
    });
    footer.appendChild(pickBtn);
    // When no study can be picked, the pick button would only lead to an error: hide it.
    if (!shown.some(canPick)) pickBtn.setAttribute("hidden", "");

    const actions = doc.createElement("div");
    actions.setAttribute("data-part", "actions");
    actions.appendChild(ghostButton("none", "None of these", (h) => { h.onNone(); }));
    actions.appendChild(ghostButton("paste", "Paste a link instead", (h) => { h.onPasteInstead(); }));
    footer.appendChild(actions);

    const footnote = doc.createElement("p");
    footnote.setAttribute("data-part", "footnote");
    footnote.textContent = ABSTRACT_FOOTNOTE;
    footer.appendChild(footnote);

    panel.appendChild(footer);

    // Focus the first radio that can be picked, else the paste button.
    const firstRadio = fieldset.querySelector('input[type="radio"]:not([disabled])') as HTMLInputElement | null;
    if (firstRadio) firstRadio.focus();
    else (actions.lastChild as HTMLButtonElement).focus();
  }

  // Escape anywhere in the shadow root cancels
  shadow.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Escape") {
      finish((h) => { h.onCancel(); });
    }
  });

  // ── event isolation: stop propagation for 15 event types ─────────────────
  const ISOLATED_EVENTS = [
    "keydown", "keyup", "keypress",
    "mousedown", "mouseup", "click", "dblclick", "contextmenu",
    "pointerdown", "pointerup",
    "paste", "copy", "cut", "beforeinput", "input",
  ];
  for (const type of ISOLATED_EVENTS) {
    shadow.addEventListener(type, (e: Event) => {
      e.stopPropagation();
    });
  }

  return { element: host, openSearching, showResults, close, isOpen };
}
