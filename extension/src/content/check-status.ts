import { placeCheckButton } from "./button-position.js";
import { ROOT_CLASS, applyTheme, surfaceCss } from "../shared/theme.js";
import type { Theme } from "../shared/theme.js";

export const CHECKING_TEXT = "Checking\u2026";
/** What the status says for each stage the backend reports. An unknown stage keeps the plain text. */
export const STAGE_TEXT: Record<string, string> = {
  fetching_source: "Checking\u2026 reading the source",
  following_source: "Checking\u2026 looking for the study it cites",
  finding_claims: "Checking\u2026 finding the claims",
  comparing: "Checking\u2026 comparing with the source",
};

export function stageText(stage: string): string {
  return Object.prototype.hasOwnProperty.call(STAGE_TEXT, stage) ? STAGE_TEXT[stage]! : CHECKING_TEXT;
}

export interface CheckStatus {
  element: HTMLElement;
  /** Shows the status below *rect*; *theme* is the page's theme where the checked text sits. */
  show(rect: { left: number; bottom: number }, theme?: Theme): void;
  hide(): void;
  /** Say which stage the running check is in. Has no effect on whether the status is shown. */
  setStage(stage: string): void;
}

export function createCheckStatus(doc: Document): CheckStatus {
  const host = doc.createElement("div");
  host.setAttribute("data-ieh-status", "");
  host.setAttribute("hidden", "");
  host.style.zIndex = "2147483647";
  host.style.position = "fixed";

  const shadow = host.attachShadow({ mode: "open" });

  const style = doc.createElement("style");
  // U2: the same pill as the toolbar, in muted text, with a spinner on the left. The spinner is the
  // span's ::before, so the shadow root keeps exactly its style and its status element.
  style.textContent = `
    :host([hidden]) { display: none !important; }
    ${surfaceCss()}
    span {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 36px;
      padding: 0 14px 0 12px;
      background: var(--ieh-surface);
      border: 1px solid var(--ieh-border);
      border-radius: 999px;
      box-shadow: var(--ieh-shadow);
      color: var(--ieh-text-muted);
      font-size: 13px;
      white-space: nowrap;
      animation: ieh-rise 140ms ease-out;
    }
    span::before {
      content: "";
      flex: none;
      width: 12px;
      height: 12px;
      border: 1.75px solid currentColor;
      border-right-color: transparent;
      border-radius: 50%;
      animation: ieh-spin 0.9s linear infinite;
    }
  `;
  shadow.appendChild(style);

  const span = doc.createElement("span");
  span.setAttribute("role", "status");
  span.className = ROOT_CLASS;
  span.textContent = CHECKING_TEXT;
  shadow.appendChild(span);

  doc.body.appendChild(host);

  return {
    element: host,
    show(rect: { left: number; bottom: number }, theme: Theme = "light") {
      applyTheme(host, theme);
      span.textContent = CHECKING_TEXT;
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
    setStage(stage: string) {
      span.textContent = stageText(stage);
    },
  };
}
