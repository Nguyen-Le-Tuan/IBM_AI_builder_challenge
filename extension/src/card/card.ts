import type { Finding } from "../shared/annotation";
import { type CardClaim, verdictLine } from "./verdict-line.js";
import {
  type NoteOptions,
  canCopyNote,
  evidenceNote,
  NOTE_BUTTON_TEXT,
  NOTE_COPIED_TEXT,
  NOTE_FAILED_TEXT,
} from "./evidence-note.js";
import {
  type CardChain,
  chainSteps,
  chainLine,
  lostHopText,
  originLine,
  basisLine,
} from "./provenance-strip.js";
import { OPEN_EVIDENCE_TEXT, canOpenEvidence, evidenceLink } from "./open-evidence.js";

export interface CardLabel {
  label: string;
  icon: string;
}

export function labelFor(color: string): CardLabel {
  switch (color) {
    case "matches":       return { label: "Matches source",      icon: "✓" };
    case "changed":       return { label: "Changed from source", icon: "≠" };
    case "contradicts":   return { label: "Contradicts source",  icon: "✕" };
    case "time_mismatch": return { label: "Time mismatch",       icon: "⏱" };
    case "not_found":     return { label: "Not found in source", icon: "∅" };
    default:              return { label: "Unrecognised label",  icon: "?" };
  }
}

const STYLES = `
/* matches */
:host(.theme-matches) {
  --card-bg: #E3F5EC;
  --card-border: #6FBF97;
  --card-text: #10391F;
}
/* changed */
:host(.theme-changed) {
  --card-bg: #FFF4D6;
  --card-border: #E0B84C;
  --card-text: #3D2F00;
}
/* contradicts */
:host(.theme-contradicts) {
  --card-bg: #FDE3DE;
  --card-border: #E08672;
  --card-text: #4A160B;
}
/* time_mismatch */
:host(.theme-time-mismatch) {
  --card-bg: #ECE6FA;
  --card-border: #9C88D4;
  --card-text: #2A1D52;
}
/* not_found */
:host(.theme-not-found) {
  --card-bg: #EEF0F2;
  --card-border: #B8BEC6;
  --card-text: #2B3138;
}
/* unrecognised */
:host(.theme-unrecognised) {
  --card-bg: #EEF0F2;
  --card-border: #B8BEC6;
  --card-text: #2B3138;
}
:host {
  display: block;
  max-width: 360px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 14px;
  border: 1px solid var(--card-border);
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
}
.card-icon {
  font-size: 16px;
}
.card-label {
  font-weight: 600;
}
.card-body {
  background: #fff;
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
  border-left: 1px solid var(--card-border);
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
.card-unverified-note {
  margin: 4px 0 0 0;
  font-size: 12px;
  color: #555;
}
.card-note {
  margin: 10px 0 0 0;
  font-size: 13px;
  color: #555;
  border-top: 1px solid #e0e0e0;
  padding-top: 8px;
}
.card-verdict {
  margin: 8px 0 0 0;
  font-size: 13px;
  color: var(--card-text);
  word-break: break-word;
}
.card-chain {
  margin: 8px 0 0 0;
  font-size: 12px;
  color: #555;
  word-break: break-word;
}
.card-origin {
  margin: 8px 0 0 0;
  font-size: 12px;
  color: #555;
  word-break: break-word;
}
.card-basis {
  margin: 4px 0 0 0;
  font-size: 12px;
  color: #555;
  word-break: break-word;
}
.card-lost-hop {
  margin: 4px 0 0 0;
  font-size: 12px;
  color: var(--card-text);
}
.card-also {
  margin: 10px 0 0 0;
  border-top: 1px solid #e0e0e0;
  padding-top: 8px;
}
.card-also h2 {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 0 0 4px 0;
  color: #555;
}
.card-also-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.card-also-item {
  margin: 4px 0 0 0;
  font-size: 13px;
  color: var(--card-text);
  word-break: break-word;
}
.card-also-icon {
  margin-right: 4px;
}
.card-also-label {
  font-weight: 600;
}
.card-also-note {
  margin-left: 6px;
  color: #555;
}
.card-also-lost-hop {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--card-text);
}
.card-actions {
  margin: 10px 0 0 0;
}
.card-copy {
  font: inherit;
  font-size: 13px;
  padding: 4px 10px;
  border: 1px solid var(--card-border);
  border-radius: 4px;
  background: #FFFFFF;
  color: var(--card-text);
  cursor: pointer;
}
.card-open {
  display: inline-block;
  margin-right: 8px;
  font: inherit;
  font-size: 13px;
  padding: 4px 10px;
  border: 1px solid var(--card-border);
  border-radius: 4px;
  background: #FFFFFF;
  color: var(--card-text);
  text-decoration: none;
  cursor: pointer;
}
:host([data-ieh-capped]) {
  display: flex;
  flex-direction: column;
}
:host([data-ieh-capped]) .card-header {
  flex: none;
}
:host([data-ieh-capped]) .card-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
:host([data-ieh-capped]) .card-actions {
  position: sticky;
  bottom: 0;
  padding-top: 8px;
  background: #FFFFFF;
}
`;

export function createCard(finding: Finding, doc: Document, note?: NoteOptions, chain?: CardChain, claim?: CardClaim, others?: Finding[]): HTMLElement {
  const { label, icon } = labelFor(finding.color);
  const themeClass = (() => {
    switch (finding.color) {
      case "matches":       return "theme-matches";
      case "changed":       return "theme-changed";
      case "contradicts":   return "theme-contradicts";
      case "time_mismatch": return "theme-time-mismatch";
      case "not_found":     return "theme-not-found";
      default:              return "theme-unrecognised";
    }
  })();

  const host = doc.createElement("div");
  host.setAttribute("data-ieh-card", "");
  host.className = themeClass;

  const shadow = host.attachShadow({ mode: "open" });

  // <style>
  const style = doc.createElement("style");
  style.textContent = STYLES;
  shadow.appendChild(style);

  // header
  const header = doc.createElement("header");
  header.className = "card-header";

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
  body.className = "card-body";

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

  const isVerified = finding.source_quote_verified === true;

  if (finding.source_quote === "") {
    const missingP = doc.createElement("p");
    missingP.className = "card-missing";
    missingP.textContent = "No quote from the source";
    sourceSection.appendChild(missingP);
    if (!isVerified) {
      const unverifiedNote = doc.createElement("p");
      unverifiedNote.className = "card-unverified-note";
      unverifiedNote.textContent = "This quote was not found word for word in the source.";
      sourceSection.appendChild(unverifiedNote);
    }
  } else {
    const sourceBq = doc.createElement("blockquote");
    sourceBq.textContent = finding.source_quote;
    if (!isVerified) {
      sourceBq.className = "card-unverified";
    }
    sourceSection.appendChild(sourceBq);
    if (!isVerified) {
      const unverifiedNote = doc.createElement("p");
      unverifiedNote.className = "card-unverified-note";
      unverifiedNote.textContent = "This quote was not found word for word in the source.";
      sourceSection.appendChild(unverifiedNote);
    }
  }

  quotesDiv.appendChild(sourceSection);

  body.appendChild(quotesDiv);

  // verdict line
  if (claim !== undefined && chain !== undefined) {
    const text = verdictLine(claim, chain);
    if (text !== "") {
      const verdictP = doc.createElement("p");
      verdictP.className = "card-verdict";
      verdictP.setAttribute("data-ieh-verdict", "");
      verdictP.textContent = text;
      body.appendChild(verdictP);
    }
  }

  // provenance chain strip
  if (chain !== undefined) {
    const steps = chainSteps(chain);
    if (steps.length > 0) {
      const chainP = doc.createElement("p");
      chainP.className = "card-chain";
      chainP.setAttribute("data-ieh-chain", "");
      chainP.textContent = chainLine(chain);
      body.appendChild(chainP);
    }
  }

  // origin and basis lines (search-pick source)
  if (chain !== undefined) {
    const oText = originLine(finding, chain);
    if (oText !== null) {
      const originP = doc.createElement("p");
      originP.className = "card-origin";
      originP.setAttribute("data-ieh-origin", "");
      originP.textContent = oText;
      body.appendChild(originP);
    }
    const bText = basisLine(finding, chain);
    if (bText !== null) {
      const basisP = doc.createElement("p");
      basisP.className = "card-basis";
      basisP.setAttribute("data-ieh-basis", "");
      basisP.textContent = bText;
      body.appendChild(basisP);
    }
  }

  // lost-hop sentence
  const hopText = lostHopText(finding);
  if (hopText !== null) {
    const hopP = doc.createElement("p");
    hopP.className = "card-lost-hop";
    hopP.setAttribute("data-ieh-lost-hop", "");
    hopP.textContent = hopText;
    body.appendChild(hopP);
  }

  // note
  const noteText = finding.explanation ?? finding.context_note;
  if (noteText !== undefined && noteText !== null) {
    const note = doc.createElement("p");
    note.className = "card-note";
    note.textContent = noteText;
    body.appendChild(note);
  }

  // also-flagged section
  if (Array.isArray(others)) {
    const otherItems = others.filter((item): item is Finding => item !== null && item !== undefined && typeof item === "object" && item !== finding);
    if (otherItems.length > 0) {
      const alsoSection = doc.createElement("section");
      alsoSection.className = "card-also";
      alsoSection.setAttribute("data-ieh-also", "");

      const alsoH2 = doc.createElement("h2");
      alsoH2.textContent = "Also flagged here";
      alsoSection.appendChild(alsoH2);

      const alsoList = doc.createElement("ul");
      alsoList.className = "card-also-list";

      for (const item of otherItems) {
        const li = doc.createElement("li");
        li.className = "card-also-item";
        li.setAttribute("data-ieh-also-item", "");

        const iconSpan = doc.createElement("span");
        iconSpan.className = "card-also-icon";
        iconSpan.setAttribute("aria-hidden", "true");
        iconSpan.textContent = labelFor(item.color).icon;
        li.appendChild(iconSpan);

        const labelSpan = doc.createElement("span");
        labelSpan.className = "card-also-label";
        labelSpan.textContent = labelFor(item.color).label;
        li.appendChild(labelSpan);

        const itemNoteText = item.explanation ?? item.context_note;
        if (typeof itemNoteText === "string" && itemNoteText !== "") {
          const noteSpan = doc.createElement("span");
          noteSpan.className = "card-also-note";
          noteSpan.textContent = itemNoteText;
          li.appendChild(noteSpan);
        }

        const itemHopText = lostHopText(item);
        if (itemHopText !== null) {
          const hopSpan = doc.createElement("span");
          hopSpan.className = "card-also-lost-hop";
          hopSpan.setAttribute("data-ieh-also-lost-hop", "");
          hopSpan.textContent = itemHopText;
          li.appendChild(hopSpan);
        }

        alsoList.appendChild(li);
      }

      alsoSection.appendChild(alsoList);
      body.appendChild(alsoSection);
    }
  }

  shadow.appendChild(body);

  // actions row: open evidence link and (when verified) copy button
  if (note !== undefined && canOpenEvidence(note.sourceUrl)) {
    const actionsDiv = doc.createElement("div");
    actionsDiv.className = "card-actions";

    const link = doc.createElement("a");
    link.className = "card-open";
    link.setAttribute("data-ieh-open", "");
    link.setAttribute("href", evidenceLink(finding, note.sourceUrl));
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    link.textContent = OPEN_EVIDENCE_TEXT;
    actionsDiv.appendChild(link);

    if (canCopyNote(finding, note.sourceUrl)) {
      const btn = doc.createElement("button");
      btn.setAttribute("type", "button");
      btn.className = "card-copy";
      btn.setAttribute("data-ieh-copy", "");
      btn.textContent = NOTE_BUTTON_TEXT;

      btn.addEventListener("click", () => {
        let noteText: string;
        try {
          noteText = evidenceNote(finding, note.sourceUrl);
          note.copy(noteText).then(
            () => { btn.textContent = NOTE_COPIED_TEXT; },
            () => { btn.textContent = NOTE_FAILED_TEXT; },
          );
        } catch {
          btn.textContent = NOTE_FAILED_TEXT;
        }
      });

      actionsDiv.appendChild(btn);
    }

    body.appendChild(actionsDiv);
  }

  return host;
}
