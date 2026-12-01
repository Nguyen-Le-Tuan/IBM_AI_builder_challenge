import { placeCheckButton } from "./button-position.js";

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
  show(rect: { left: number; bottom: number }): void;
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
  style.textContent = `
    :host([hidden]) { display: none !important; }
    span {
      display: inline-block;
      background: #FFFFFF;
      border: 1px solid #8A9099;
      border-radius: 6px;
      color: #1F2328;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      padding: 3px 8px;
    }
  `;
  shadow.appendChild(style);

  const span = doc.createElement("span");
  span.setAttribute("role", "status");
  span.textContent = CHECKING_TEXT;
  shadow.appendChild(span);

  doc.body.appendChild(host);

  return {
    element: host,
    show(rect: { left: number; bottom: number }) {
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
