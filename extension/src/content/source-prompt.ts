import { ICONS, ROOT_CLASS, applyTheme, surfaceCss, svgElement } from "../shared/theme.js";
import type { Theme } from "../shared/theme.js";
import { NO_SOURCES_TEXT, SEARCH_UNAVAILABLE_TEXT, panelPlacement } from "./source-picker.js";

export const MAX_SOURCE_URL_LENGTH = 2048;
export const PROMPT_TEXT =
  "No source link was found near your selection. Paste the link to the source:";
/** Shown when the reader asks to choose the source: the link that was found, if any, is filled in. */
export const CHOOSE_TEXT =
  "Check against this source. Paste another link if it is not the one you mean:";
export const PROMPT_ERROR_TEXT =
  "Enter a full link that starts with http:// or https://";

export function parsePastedUrl(value: string): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length === 0 || v.length > MAX_SOURCE_URL_LENGTH) return null;
  if (/\s/.test(v)) return null;
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return null;
  }
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname) return null;
  if (url.username !== "" || url.password !== "") return null;
  if (url.href.length > MAX_SOURCE_URL_LENGTH) return null;
  return url.href;
}

export interface SourcePromptHandlers {
  onSubmit(url: string): void;
  onCancel(): void;
}

export interface SourcePromptOptions {
  /** The line above the field. Default: PROMPT_TEXT. */
  text?: string;
  /** What the field holds at first. Default: nothing. */
  value?: string;
  /** The page's theme where the selection sits. Default: light. */
  theme?: Theme;
}

export interface SourcePrompt {
  element: HTMLElement;
  open(handlers: SourcePromptHandlers, options?: SourcePromptOptions): void;
  close(): void;
  isOpen(): boolean;
}

export function createSourcePrompt(doc: Document): SourcePrompt {
  // ── host element ─────────────────────────────────────────────────────────
  const host = doc.createElement("div");
  host.setAttribute("data-ieh-source-prompt", "");
  host.setAttribute("hidden", "");
  host.style.position = "fixed";
  host.style.zIndex = "2147483647";

  // U3 (Ink & Marker): the same place as the source panel, docked top right or across the bottom.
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
  }
  place();

  const shadow = host.attachShadow({ mode: "open" });

  // ── style ─────────────────────────────────────────────────────────────────
  const styleEl = doc.createElement("style");
  styleEl.textContent = `
    :host([hidden]) { display: none !important; }
    ${surfaceCss()}
    [data-part="panel"] {
      display: grid;
      grid-template-columns: max-content max-content 1fr;
      gap: 8px;
      align-items: center;
      padding: 16px;
      background: var(--ieh-surface);
      border: 1px solid var(--ieh-border);
      border-radius: 12px;
      box-shadow: var(--ieh-shadow);
      animation: ieh-rise 140ms ease-out;
    }
    [data-part="text"], [data-part="input"], [data-part="error"] { grid-column: 1 / -1; }
    [data-part="text"] {
      display: flex; gap: 8px; align-items: flex-start;
      margin: 0; font-size: 14px; font-weight: 600; color: var(--ieh-text);
    }
    [data-part="text"] svg { margin-top: 2px; color: var(--ieh-text-muted); }
    [data-part="text"][data-tone="alert"] svg { color: var(--ieh-danger); }
    [data-part="input"] {
      display: block;
      width: 100%;
      height: 36px;
      margin: 4px 0 0;
      padding: 0 10px;
      border: 1px solid var(--ieh-border);
      border-radius: 8px;
      background: var(--ieh-surface);
      color: var(--ieh-text);
      font-family: inherit;
      font-size: 13px;
    }
    [data-part="input"]::placeholder { color: var(--ieh-text-muted); }
    [data-part="input"]:focus-visible { outline: 2px solid var(--ieh-ink); outline-offset: 2px; border-color: var(--ieh-ink); }
    [data-part="error"] { display: flex; gap: 6px; align-items: center; margin: 0; font-size: 12px; color: var(--ieh-danger); }
    [data-part="error"][hidden] { display: none; }
    [data-part="submit"], [data-part="cancel"] {
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 32px; padding: 0 14px; margin: 4px 0 0;
      border: 0; border-radius: 8px;
      font-family: inherit; font-size: 13px; cursor: pointer;
      transition: background-color 100ms ease-out, transform 100ms ease-out;
    }
    [data-part="submit"] { background: var(--ieh-ink); color: var(--ieh-on-ink); font-weight: 600; }
    [data-part="submit"]:hover { background: var(--ieh-ink-hover); }
    [data-part="submit"]:active { background: var(--ieh-ink-pressed); transform: scale(0.98); }
    [data-part="cancel"] { background: transparent; color: var(--ieh-text); font-weight: 500; }
    [data-part="cancel"]:hover { background: var(--ieh-surface-2); }
    svg { display: block; flex: none; }
  `;
  shadow.appendChild(styleEl);

  // ── panel ─────────────────────────────────────────────────────────────────
  const panel = doc.createElement("div");
  panel.setAttribute("data-part", "panel");
  panel.className = ROOT_CLASS;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Source link");

  const textP = doc.createElement("p");
  textP.setAttribute("data-part", "text");
  textP.textContent = PROMPT_TEXT;

  const field = doc.createElement("input");
  field.setAttribute("data-part", "input");
  field.setAttribute("type", "text");
  field.setAttribute("inputmode", "url");
  field.setAttribute("autocomplete", "off");
  field.setAttribute("spellcheck", "false");
  field.setAttribute("placeholder", "https://");
  field.setAttribute("aria-label", "Link to the source");

  const errorP = doc.createElement("p");
  errorP.setAttribute("data-part", "error");
  errorP.setAttribute("role", "alert");
  errorP.setAttribute("hidden", "");

  const submitBtn = doc.createElement("button");
  submitBtn.setAttribute("data-part", "submit");
  submitBtn.setAttribute("type", "button");
  submitBtn.textContent = "Check";

  const cancelBtn = doc.createElement("button");
  cancelBtn.setAttribute("data-part", "cancel");
  cancelBtn.setAttribute("type", "button");
  cancelBtn.textContent = "Cancel";

  panel.appendChild(textP);
  panel.appendChild(field);
  panel.appendChild(errorP);
  panel.appendChild(submitBtn);
  panel.appendChild(cancelBtn);
  shadow.appendChild(panel);

  doc.body.appendChild(host);

  // ── state ─────────────────────────────────────────────────────────────────
  let currentHandlers: SourcePromptHandlers | null = null;

  function isOpen(): boolean {
    return currentHandlers !== null;
  }

  function hideError(): void {
    errorP.setAttribute("hidden", "");
    errorP.textContent = "";
  }

  /** The line above the field, with an alert icon when the search found nothing or failed. */
  function setText(text: string): void {
    const alert = text === NO_SOURCES_TEXT || text === SEARCH_UNAVAILABLE_TEXT;
    textP.textContent = "";
    if (alert) textP.setAttribute("data-tone", "alert");
    else textP.removeAttribute("data-tone");
    textP.appendChild(svgElement(doc, alert ? ICONS.alert(16) : ICONS.link(16)));
    textP.appendChild(doc.createTextNode(text));
  }

  function open(handlers: SourcePromptHandlers, options?: SourcePromptOptions): void {
    currentHandlers = handlers;
    applyTheme(host, options?.theme === "dark" ? "dark" : "light");
    place();
    try { doc.defaultView?.addEventListener("resize", place); } catch { /* ignore */ }
    setText(typeof options?.text === "string" ? options.text : PROMPT_TEXT);
    (field as HTMLInputElement).value = typeof options?.value === "string" ? options.value : "";
    hideError();
    host.removeAttribute("hidden");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "";
    (field as HTMLInputElement).focus();
  }

  function close(): void {
    if (!isOpen()) return;
    currentHandlers = null;
    try { doc.defaultView?.removeEventListener("resize", place); } catch { /* ignore */ }
    host.setAttribute("hidden", "");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "none";
    (field as HTMLInputElement).value = "";
    hideError();
  }

  function doSubmit(): void {
    if (!isOpen()) return;
    const url = parsePastedUrl((field as HTMLInputElement).value);
    if (url === null) {
      errorP.textContent = "";
      errorP.appendChild(svgElement(doc, ICONS.alert(14)));
      errorP.appendChild(doc.createTextNode(PROMPT_ERROR_TEXT));
      errorP.removeAttribute("hidden");
      return;
    }
    const handlers = currentHandlers!;
    close();
    handlers.onSubmit(url);
  }

  function doCancel(): void {
    if (!isOpen()) return;
    const handlers = currentHandlers!;
    close();
    handlers.onCancel();
  }

  // Submit button click
  submitBtn.addEventListener("click", () => {
    doSubmit();
  });

  // Cancel button click
  cancelBtn.addEventListener("click", () => {
    doCancel();
  });

  // Enter on the field submits
  field.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Enter") {
      doSubmit();
    }
  });

  // Escape anywhere in the shadow root cancels (handles field, submit button, etc.)
  shadow.addEventListener("keydown", (e: Event) => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Escape") {
      doCancel();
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

  return { element: host, open, close, isOpen };
}
