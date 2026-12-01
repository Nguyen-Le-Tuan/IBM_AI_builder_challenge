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
  host.style.right = "16px";
  host.style.bottom = "16px";
  host.style.zIndex = "2147483647";

  const shadow = host.attachShadow({ mode: "open" });

  // ── style ─────────────────────────────────────────────────────────────────
  const styleEl = doc.createElement("style");
  styleEl.textContent = `
    :host([hidden]) { display: none !important; }
    [data-part="panel"] {
      background: #FFFFFF;
      border: 1px solid #8A9099;
      border-radius: 6px;
      padding: 12px;
      max-width: 320px;
      color: #1F2328;
      font-size: 13px;
      line-height: 1.4;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
    }
    [data-part="input"] {
      display: block;
      width: 100%;
      margin: 6px 0;
      padding: 4px 6px;
      border: 1px solid #8A9099;
      border-radius: 4px;
      font-size: 13px;
      box-sizing: border-box;
    }
    [data-part="error"] {
      color: #d1242f;
      font-size: 12px;
      margin: 4px 0;
    }
    [data-part="submit"], [data-part="cancel"] {
      background: #FFFFFF;
      border: 1px solid #8A9099;
      border-radius: 6px;
      color: #1F2328;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      cursor: pointer;
      padding: 3px 8px;
      margin-right: 4px;
    }
  `;
  shadow.appendChild(styleEl);

  // ── panel ─────────────────────────────────────────────────────────────────
  const panel = doc.createElement("div");
  panel.setAttribute("data-part", "panel");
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

  function open(handlers: SourcePromptHandlers, options?: SourcePromptOptions): void {
    currentHandlers = handlers;
    textP.textContent = typeof options?.text === "string" ? options.text : PROMPT_TEXT;
    (field as HTMLInputElement).value = typeof options?.value === "string" ? options.value : "";
    hideError();
    host.removeAttribute("hidden");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "";
    (field as HTMLInputElement).focus();
  }

  function close(): void {
    if (!isOpen()) return;
    currentHandlers = null;
    host.setAttribute("hidden", "");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "none";
    (field as HTMLInputElement).value = "";
    hideError();
  }

  function doSubmit(): void {
    if (!isOpen()) return;
    const url = parsePastedUrl((field as HTMLInputElement).value);
    if (url === null) {
      errorP.textContent = PROMPT_ERROR_TEXT;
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
