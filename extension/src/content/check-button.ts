export interface CheckButton {
  element: HTMLElement;
  show(rect: { left: number; bottom: number }): void;
  hide(): void;
}

export function createCheckButton(doc: Document, onCheck: () => void): CheckButton {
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
  doc.body.appendChild(host);

  return {
    element: host,
    show(rect: { left: number; bottom: number }) {
      host.removeAttribute("hidden");
      host.style.display = "";
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.bottom + 6}px`;
    },
    hide() {
      host.setAttribute("hidden", "");
      host.style.display = "none";
    },
  };
}
