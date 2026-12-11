import { placeCheckButton } from "./button-position.js";
import { ROOT_CLASS, applyTheme, markGlyph, surfaceCss, svgElement } from "../shared/theme.js";
import type { Theme } from "../shared/theme.js";

export interface CheckButton {
  element: HTMLElement;
  /** Shows the toolbar below *rect*; *theme* is the page's theme where the selection sits (default light). */
  show(rect: { left: number; bottom: number }, theme?: Theme): void;
  hide(): void;
}

export const CHOOSE_SOURCE_TEXT = "Other source\u2026";

/**
 * The floating Check button. With `onChoose`, a second, smaller button lets the reader name the source
 * themselves: the link found near the selection is not always the source the post relies on.
 */
export function createCheckButton(doc: Document, onCheck: () => void, onChoose?: () => void): CheckButton {
  const host = doc.createElement("div");
  host.setAttribute("data-ieh-check", "");
  host.setAttribute("hidden", "");
  host.style.zIndex = "2147483647";
  host.style.position = "fixed";

  const shadow = host.attachShadow({ mode: "open" });

  const style = doc.createElement("style");
  // U2 (Ink & Marker): one compact pill holding the primary Check and the ghost "Other source…".
  style.textContent = `
    :host([hidden]) { display: none !important; }
    ${surfaceCss()}
    [data-part="bar"] {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      max-width: 260px;
      background: var(--ieh-surface);
      border: 1px solid var(--ieh-border);
      border-radius: 999px;
      box-shadow: var(--ieh-shadow);
      animation: ieh-rise 140ms ease-out;
      white-space: nowrap;
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 12px;
      margin: 0;
      border: 0;
      border-radius: 999px;
      font-family: inherit;
      font-size: 13px;
      line-height: 1;
      cursor: pointer;
      transition: background-color 100ms ease-out, transform 100ms ease-out;
    }
    button[data-part="check"] {
      background: var(--ieh-ink);
      color: var(--ieh-on-ink);
      font-weight: 600;
    }
    button[data-part="check"]:hover:not(:disabled) { background: var(--ieh-ink-hover); }
    button[data-part="check"]:active:not(:disabled) { background: var(--ieh-ink-pressed); transform: scale(0.98); }
    button[data-part="choose"] {
      background: transparent;
      color: var(--ieh-text);
      font-weight: 500;
    }
    button[data-part="choose"]:hover:not(:disabled) { background: var(--ieh-surface-2); }
    button[data-part="choose"]:active:not(:disabled) { transform: scale(0.98); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    [data-part="divider"] {
      width: 1px;
      height: 16px;
      background: var(--ieh-border);
      flex: none;
    }
    svg { flex: none; display: block; }
  `;
  shadow.appendChild(style);

  const bar = doc.createElement("div");
  bar.setAttribute("data-part", "bar");
  bar.className = ROOT_CLASS;
  shadow.appendChild(bar);

  const button = doc.createElement("button");
  button.type = "button";
  button.setAttribute("data-part", "check");
  // The 14 px brand mark: bars in on-ink, the piece over the amber marker in --ieh-mark-piece.
  try {
    button.appendChild(svgElement(doc, markGlyph(14, "var(--ieh-on-ink)", "var(--ieh-mark-piece)")));
  } catch {
    // Without the glyph the button still works.
  }
  button.appendChild(doc.createTextNode("Check"));
  button.setAttribute("aria-label", "Check this selection against its source");

  button.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });

  button.addEventListener("click", () => {
    onCheck();
  });

  bar.appendChild(button);

  if (typeof onChoose === "function") {
    const divider = doc.createElement("span");
    divider.setAttribute("data-part", "divider");
    divider.setAttribute("aria-hidden", "true");
    bar.appendChild(divider);

    const choose = doc.createElement("button");
    choose.type = "button";
    choose.setAttribute("data-part", "choose");
    choose.textContent = CHOOSE_SOURCE_TEXT;
    choose.setAttribute("aria-label", "Check this selection against a source link that you give");
    choose.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    choose.addEventListener("click", () => {
      onChoose();
    });
    bar.appendChild(choose);
  }

  doc.body.appendChild(host);

  return {
    element: host,
    show(rect: { left: number; bottom: number }, theme: Theme = "light") {
      applyTheme(host, theme);
      host.removeAttribute("hidden");
      host.style.display = "";

      let size = { width: 0, height: 0 };
      try {
        const br = host.getBoundingClientRect();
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
        // use zero viewport so placeCheckButton uses wanted position
      }

      const pos = placeCheckButton(rect, viewport, size);
      host.style.left = `${pos.left}px`;
      host.style.top = `${pos.top}px`;
    },
    hide() {
      host.setAttribute("hidden", "");
      host.style.display = "none";
    },
  };
}
