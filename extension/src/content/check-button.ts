import { placeCheckButton } from "./button-position.js";

export interface CheckButton {
  element: HTMLElement;
  show(rect: { left: number; bottom: number }): void;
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
  style.textContent = `
    :host([hidden]) { display: none !important; }
    button {
      background: #FFFFFF;
      border: 1px solid #8A9099;
      border-radius: 6px;
      color: #1F2328;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      cursor: pointer;
      padding: 3px 8px;
    }
    button[data-part="choose"] {
      margin-left: 4px;
      color: #57606A;
      border-color: #C4C9D0;
    }
  `;
  shadow.appendChild(style);

  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = "Check";
  button.setAttribute("aria-label", "Check this selection against its source");

  button.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });

  button.addEventListener("click", () => {
    onCheck();
  });

  shadow.appendChild(button);

  if (typeof onChoose === "function") {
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
    shadow.appendChild(choose);
  }

  doc.body.appendChild(host);

  return {
    element: host,
    show(rect: { left: number; bottom: number }) {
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
