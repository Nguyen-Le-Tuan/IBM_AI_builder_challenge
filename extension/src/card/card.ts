import type { Finding } from "../shared/annotation";

export interface CardLabel {
  label: string;
  icon: string;
}

export function labelFor(color: string): CardLabel {
  if (color === "changed") {
    return { label: "Changed from source", icon: "≠" };
  }
  return { label: "Unrecognised label", icon: "?" };
}

const STYLES = `
:host {
  display: block;
  max-width: 360px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 14px;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
}
.card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--card-border);
  background: var(--card-bg);
  color: var(--card-text);
  border-radius: 8px 8px 0 0;
}
.card-icon {
  font-size: 16px;
}
.card-label {
  font-weight: 600;
}
.card-body {
  background: #fff;
  border: 1px solid var(--card-border);
  border-top: none;
  border-radius: 0 0 8px 8px;
  padding: 10px 12px;
}
.card-quotes {
  display: flex;
  gap: 10px;
}
.card-post,
.card-source {
  flex: 1;
  min-width: 0;
}
.card-post h2,
.card-source h2 {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 0 0 4px 0;
  color: #555;
}
blockquote {
  margin: 0;
  padding: 6px 8px;
  border-left: 3px solid var(--card-border);
  font-style: italic;
  word-break: break-word;
  color: var(--card-text);
  background: none;
}
.card-missing {
  margin: 0;
  padding: 6px 8px;
  color: #888;
  font-style: italic;
}
.card-note {
  margin: 10px 0 0 0;
  font-size: 13px;
  color: #555;
  border-top: 1px solid #e0e0e0;
  padding-top: 8px;
}
/* changed */
.theme-changed {
  --card-bg: #FFF4D6;
  --card-border: #E0B84C;
  --card-text: #3D2F00;
}
/* unrecognised */
.theme-unrecognised {
  --card-bg: #EEF0F2;
  --card-border: #B8BEC6;
  --card-text: #2B3138;
}
`;

export function createCard(finding: Finding, doc: Document): HTMLElement {
  const { label, icon } = labelFor(finding.color);
  const themeClass = finding.color === "changed" ? "theme-changed" : "theme-unrecognised";

  const host = doc.createElement("div");
  host.setAttribute("data-ieh-card", "");

  const shadow = host.attachShadow({ mode: "open" });

  // <style>
  const style = doc.createElement("style");
  style.textContent = STYLES;
  shadow.appendChild(style);

  // wrapper with theme class applied to header
  const header = doc.createElement("header");
  header.className = `card-header ${themeClass}`;

  const iconSpan = doc.createElement("span");
  iconSpan.className = "card-icon";
  iconSpan.setAttribute("aria-hidden", "true");
  iconSpan.textContent = icon;
  header.appendChild(iconSpan);

  const labelSpan = doc.createElement("span");
  labelSpan.className = "card-label";
  labelSpan.textContent = label;
  header.appendChild(labelSpan);

  shadow.appendChild(header);

  // body
  const body = doc.createElement("div");
  body.className = `card-body ${themeClass}`;

  // quotes
  const quotesDiv = doc.createElement("div");
  quotesDiv.className = "card-quotes";

  // left: post
  const postSection = doc.createElement("section");
  postSection.className = "card-post";

  const postHeading = doc.createElement("h2");
  postHeading.textContent = "Post";
  postSection.appendChild(postHeading);

  if (finding.post_quote !== undefined && finding.post_quote !== null) {
    const postBq = doc.createElement("blockquote");
    postBq.textContent = finding.post_quote;
    postSection.appendChild(postBq);
  } else {
    const missing = doc.createElement("p");
    missing.className = "card-missing";
    missing.textContent = "Not stated in the post";
    postSection.appendChild(missing);
  }

  quotesDiv.appendChild(postSection);

  // right: source
  const sourceSection = doc.createElement("section");
  sourceSection.className = "card-source";

  const sourceHeading = doc.createElement("h2");
  sourceHeading.textContent = "Source";
  sourceSection.appendChild(sourceHeading);

  const sourceBq = doc.createElement("blockquote");
  sourceBq.textContent = finding.source_quote;
  sourceSection.appendChild(sourceBq);

  quotesDiv.appendChild(sourceSection);

  body.appendChild(quotesDiv);

  // note
  const noteText = finding.explanation ?? finding.context_note;
  if (noteText !== undefined && noteText !== null) {
    const note = doc.createElement("p");
    note.className = "card-note";
    note.textContent = noteText;
    body.appendChild(note);
  }

  shadow.appendChild(body);

  return host;
}
