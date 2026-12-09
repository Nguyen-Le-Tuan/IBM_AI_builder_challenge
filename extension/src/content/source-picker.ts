export const SEARCHING_TEXT = "No link in this post. Looking for the study\u2026";
export const PICK_LEGEND = "Possible sources \u2014 pick one";
export const PICK_HINT = "Pick one only if it is the study the post means.";
export const SEARCHED_FOR_PREFIX = "Searched for: ";
export const PICK_ERROR_TEXT = "Pick one of the studies first.";
/** Headings for the paste prompt. T91 uses them when a search finds nothing or fails. */
export const NO_SOURCES_TEXT = "No possible sources found. Paste the link to the source:";
export const SEARCH_UNAVAILABLE_TEXT = "Search is not available right now. Paste the link to the source:";
export const MAX_CANDIDATES = 5;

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
  openSearching(handlers: SourcePickerHandlers): void;
  showResults(query: string, candidates: PickerCandidate[]): void;
  close(): void;
  isOpen(): boolean;
}

export function createSourcePicker(doc: Document): SourcePicker {
  // ── host element ─────────────────────────────────────────────────────────
  const host = doc.createElement("div");
  host.setAttribute("data-ieh-source-picker", "");
  host.setAttribute("hidden", "");
  host.style.display = "none";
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
      max-width: 360px;
      max-height: 70vh;
      overflow-y: auto;
      color: #1F2328;
      font-size: 13px;
      line-height: 1.4;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
    }
    button {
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
    [data-part="meta"] {
      font-size: 12px;
      color: #57606A;
    }
    [data-part="error"] {
      color: #d1242f;
    }
  `;
  shadow.appendChild(styleEl);

  // ── panel ─────────────────────────────────────────────────────────────────
  const panel = doc.createElement("div");
  panel.setAttribute("data-part", "panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Possible sources");

  // The status element is created once and reused so screen readers announce changes
  const statusP = doc.createElement("p");
  statusP.setAttribute("data-part", "status");
  statusP.setAttribute("role", "status");
  panel.appendChild(statusP);

  shadow.appendChild(panel);

  doc.body.appendChild(host);

  // ── state ─────────────────────────────────────────────────────────────────
  let currentHandlers: SourcePickerHandlers | null = null;

  function isOpen(): boolean {
    return currentHandlers !== null;
  }

  function close(): void {
    if (!isOpen()) return;
    currentHandlers = null;
    host.setAttribute("hidden", "");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "none";
  }

  function finish(call: (handlers: SourcePickerHandlers) => void): void {
    if (!isOpen()) return;
    const handlers = currentHandlers!;
    close();
    call(handlers);
  }

  function openSearching(handlers: SourcePickerHandlers): void {
    currentHandlers = handlers;

    // Replace everything after the status element
    while (panel.children.length > 1) {
      panel.removeChild(panel.lastChild!);
    }

    statusP.textContent = SEARCHING_TEXT;

    const pasteBtn = doc.createElement("button");
    pasteBtn.setAttribute("data-part", "paste");
    pasteBtn.setAttribute("type", "button");
    pasteBtn.textContent = "Paste a link instead";
    pasteBtn.addEventListener("click", () => {
      finish((h) => { h.onPasteInstead(); });
    });

    const cancelBtn = doc.createElement("button");
    cancelBtn.setAttribute("data-part", "cancel");
    cancelBtn.setAttribute("type", "button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => {
      finish((h) => { h.onCancel(); });
    });

    panel.appendChild(pasteBtn);
    panel.appendChild(cancelBtn);

    host.removeAttribute("hidden");
    (host as HTMLElement & { style: CSSStyleDeclaration }).style.display = "";

    pasteBtn.focus();
  }

  // In this task, showResults does nothing. #181 gives it behaviour.
  function showResults(_query: string, _candidates: PickerCandidate[]): void {
    // intentionally empty — #181 implements this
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
