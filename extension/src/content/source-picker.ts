export function foundText(count: number): string {
  if (count === 1) return "1 possible source found";
  return `${count} possible sources found`;
}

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
  if (candidate.text === "abstract") {
    parts.push("Abstract only");
  } else if (candidate.text === "none") {
    parts.push("No text available");
  }
  return parts.join(" \u00b7 ");
}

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
  let shownCandidates: PickerCandidate[] | null = null;

  function isOpen(): boolean {
    return currentHandlers !== null;
  }

  function close(): void {
    if (!isOpen()) return;
    currentHandlers = null;
    shownCandidates = null;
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
    shownCandidates = null;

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

  function showResults(query: string, candidates: PickerCandidate[]): void {
    if (!isOpen() || candidates.length === 0) return;

    const shown = candidates.slice(0, MAX_CANDIDATES);
    shownCandidates = shown;

    // Replace everything after the status element
    while (panel.children.length > 1) {
      panel.removeChild(panel.lastChild!);
    }

    // 1. Status
    statusP.textContent = foundText(shown.length);

    // 2. Fieldset with legend + candidate blocks
    const fieldset = doc.createElement("fieldset");
    fieldset.setAttribute("data-part", "list");

    const legend = doc.createElement("legend");
    legend.textContent = PICK_LEGEND;
    fieldset.appendChild(legend);

    for (const candidate of shown) {
      const block = doc.createElement("div");
      block.setAttribute("data-part", "candidate");

      // label > input[radio] + span[title]
      const label = doc.createElement("label");
      const radio = doc.createElement("input");
      radio.setAttribute("type", "radio");
      radio.setAttribute("name", "ieh-source-pick");
      radio.checked = false;
      const titleSpan = doc.createElement("span");
      titleSpan.setAttribute("data-part", "title");
      titleSpan.textContent = candidate.title;
      label.appendChild(radio);
      label.appendChild(titleSpan);
      block.appendChild(label);

      // p[meta] — only when candidateMeta is non-empty
      const meta = candidateMeta(candidate);
      if (meta !== "") {
        const metaP = doc.createElement("p");
        metaP.setAttribute("data-part", "meta");
        metaP.textContent = meta;
        block.appendChild(metaP);
      }

      // a[view] — only when source_url starts with "https://doi.org/"
      if (candidate.source_url.startsWith("https://doi.org/")) {
        const viewLink = doc.createElement("a");
        viewLink.setAttribute("data-part", "view");
        viewLink.setAttribute("href", candidate.source_url);
        viewLink.setAttribute("target", "_blank");
        viewLink.setAttribute("rel", "noopener noreferrer");
        viewLink.textContent = "View";
        block.appendChild(viewLink);
      }

      fieldset.appendChild(block);
    }
    panel.appendChild(fieldset);

    // 3. Hint
    const hintP = doc.createElement("p");
    hintP.setAttribute("data-part", "hint");
    hintP.textContent = PICK_HINT;
    panel.appendChild(hintP);

    // 4. Query line — only when query is non-empty
    if (query !== "") {
      const queryP = doc.createElement("p");
      queryP.setAttribute("data-part", "query");
      queryP.textContent = SEARCHED_FOR_PREFIX + query;
      panel.appendChild(queryP);
    }

    // 5. Error paragraph (hidden)
    const errorP = doc.createElement("p");
    errorP.setAttribute("data-part", "error");
    errorP.setAttribute("role", "alert");
    errorP.setAttribute("hidden", "");
    panel.appendChild(errorP);

    // 6. Pick button
    const pickBtn = doc.createElement("button");
    pickBtn.setAttribute("data-part", "pick");
    pickBtn.setAttribute("type", "button");
    pickBtn.textContent = "Check against this study";
    pickBtn.addEventListener("click", () => {
      if (!isOpen()) return;
      const radios = fieldset.querySelectorAll('input[type="radio"]');
      let checkedCandidate: PickerCandidate | null = null;
      for (let i = 0; i < radios.length; i++) {
        if ((radios[i] as HTMLInputElement).checked) {
          checkedCandidate = shownCandidates![i];
          break;
        }
      }
      if (checkedCandidate === null) {
        errorP.textContent = PICK_ERROR_TEXT;
        errorP.removeAttribute("hidden");
        return;
      }
      const c = checkedCandidate;
      finish((h) => { h.onPick(c); });
    });
    panel.appendChild(pickBtn);

    // 7. None of these button
    const noneBtn = doc.createElement("button");
    noneBtn.setAttribute("data-part", "none");
    noneBtn.setAttribute("type", "button");
    noneBtn.textContent = "None of these";
    noneBtn.addEventListener("click", () => {
      finish((h) => { h.onNone(); });
    });
    panel.appendChild(noneBtn);

    // 8. Cancel button
    const cancelBtn = doc.createElement("button");
    cancelBtn.setAttribute("data-part", "cancel");
    cancelBtn.setAttribute("type", "button");
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => {
      finish((h) => { h.onCancel(); });
    });
    panel.appendChild(cancelBtn);

    // Focus the first radio button
    const firstRadio = fieldset.querySelector('input[type="radio"]') as HTMLInputElement | null;
    if (firstRadio) firstRadio.focus();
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
