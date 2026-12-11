import type { Annotation } from "../shared/annotation.js";
import { sourceNames } from "../card/verdict-line.js";
import { pickedFromSearch } from "../card/provenance-strip.js";
import { placeCheckButton } from "./button-position.js";

/** Shown when a check did not finish: the backend or the model provider failed, or it took too long. */
export const FAILED_MESSAGE = "Check failed \u2014 try again";

/** Shown when every source is an abstract and no claim has a finding. */
export const ABSTRACT_ONLY_MESSAGE = "No differences found in the study's abstract \u2014 the full paper was not read";

/**
 * Shown when the reader picked a study from search results and no statement was found in the selection
 * that a study could support or contradict, so the study was not compared (D-043).
 * The link path keeps "No checkable claim found in the selection".
 */
export const PICK_NO_CLAIM_MESSAGE = "No statement found that a study could support or contradict \u2014 not judged";

export function resultMessage(annotation: Annotation): string | null {
  if (annotation.sources.length === 0) {
    return "Source unavailable \u2014 not judged";
  }
  if (annotation.claims.length === 0) {
    const chain = { sources: annotation.sources, provenance: annotation.provenance };
    if (annotation.sources.some((s) => pickedFromSearch(s.doc_id, chain))) {
      return PICK_NO_CLAIM_MESSAGE;
    }
    return "No checkable claim found in the selection";
  }
  const allEmpty = annotation.claims.every((c) => c.findings.length === 0);
  if (allEmpty) {
    const allAbstracts = annotation.sources.every((s) => s.kind === "paper_abstract");
    if (allAbstracts) {
      return ABSTRACT_ONLY_MESSAGE;
    }
    const ids = annotation.sources.map((s) => s.doc_id);
    const chain = { sources: annotation.sources, provenance: annotation.provenance };
    const names = sourceNames(ids, chain).filter((n) => typeof n === "string" && n !== "");
    const list = names.length > 0 ? names.join(", ") : "the source";
    return "No differences found against " + list;
  }
  return null;
}

export interface ResultLine {
  show(rect: { left: number; bottom: number }, message: string): void;
  hide(): void;
  isShown(): boolean;
}

export function createResultLine(doc: Document): ResultLine {
  let host: HTMLElement | null = null;
  let span: HTMLElement | null = null;
  let shown = false;

  function ensureHost(): { host: HTMLElement; span: HTMLElement } {
    if (host !== null && span !== null) {
      return { host, span };
    }

    const h = doc.createElement("div");
    h.setAttribute("data-ieh-result", "");
    h.setAttribute("hidden", "");
    h.style.zIndex = "2147483647";
    h.style.position = "fixed";

    const shadow = h.attachShadow({ mode: "open" });

    const style = doc.createElement("style");
    style.textContent = `
      :host([hidden]) { display: none !important; }
      span {
        display: inline-block;
        border-radius: 6px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        font-size: 13px;
        padding: 3px 8px;
        border: 1px solid;
      }
      span.slate {
        background: #EEF0F2;
        border-color: #B8BEC6;
        color: #2B3138;
      }
      span.mint {
        background: #E3F5EC;
        border-color: #6FBF97;
        color: #10391F;
      }
      span.plain {
        background: #FFFFFF;
        border-color: #8A9099;
        color: #1F2328;
      }
      span.failed {
        background: #FDF1EE;
        border-color: #E0A79B;
        color: #5A1F14;
      }
    `;
    shadow.appendChild(style);

    const s = doc.createElement("span");
    s.setAttribute("role", "status");
    shadow.appendChild(s);

    doc.body.appendChild(h);

    host = h;
    span = s;
    return { host: h, span: s };
  }

  return {
    show(rect: { left: number; bottom: number }, message: string) {
      const { host: h, span: s } = ensureHost();

      // Determine icon and look
      let icon: string;
      let look: string;
      if (message.startsWith("Source unavailable")) {
        icon = "\u2205"; // ∅
        look = "slate";
      } else if (message.startsWith("No differences found")) {
        icon = "\u2713"; // ✓
        look = "mint";
      } else if (message.startsWith("Check failed")) {
        icon = "!";
        look = "failed";
      } else {
        icon = "\u00B7"; // ·
        look = "plain";
      }

      s.className = look;
      s.textContent = icon + " " + message;

      h.removeAttribute("hidden");
      h.style.display = "";

      let size = { width: 0, height: 0 };
      try {
        const br = h.getBoundingClientRect();
        size = { width: br.width, height: br.height };
      } catch {
        // use fallback size
      }

      let viewport = { width: 0, height: 0 };
      try {
        const de = doc.documentElement;
        const dv = doc.defaultView;
        const cw = de.clientWidth;
        const iw = dv ? dv.innerWidth : 0;
        const ch = de.clientHeight;
        const ih = dv ? dv.innerHeight : 0;
        const usableW: number[] = [];
        if (Number.isFinite(cw) && cw > 0) usableW.push(cw);
        if (Number.isFinite(iw) && iw > 0) usableW.push(iw);
        const usableH: number[] = [];
        if (Number.isFinite(ch) && ch > 0) usableH.push(ch);
        if (Number.isFinite(ih) && ih > 0) usableH.push(ih);
        viewport = {
          width: usableW.length > 0 ? Math.min(...usableW) : 0,
          height: usableH.length > 0 ? Math.min(...usableH) : 0,
        };
      } catch {
        // use zero viewport
      }

      const pos = placeCheckButton(rect, viewport, size);
      h.style.left = `${pos.left}px`;
      h.style.top = `${pos.top}px`;

      shown = true;
    },

    hide() {
      if (host === null) return;
      host.setAttribute("hidden", "");
      host.style.display = "none";
      shown = false;
    },

    isShown() {
      return shown;
    },
  };
}
