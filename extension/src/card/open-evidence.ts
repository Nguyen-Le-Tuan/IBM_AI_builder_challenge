import type { Finding } from "../shared/annotation.js";

export const OPEN_EVIDENCE_TEXT = "Open evidence";

export function canOpenEvidence(sourceUrl: string | undefined): boolean {
  if (typeof sourceUrl !== "string") return false;
  return sourceUrl.startsWith("http://") || sourceUrl.startsWith("https://");
}

export const FRAGMENT_RANGE_MIN_WORDS = 9;
export const FRAGMENT_EDGE_WORDS = 4;

function encodeFragmentPart(part: string): string {
  return encodeURIComponent(part).replace(/-/g, "%2D");
}

/**
 * The text fragment for a quote. A browser matches a plain fragment inside one block of the page only,
 * so a quote that crosses two paragraphs would not be highlighted. A long quote is therefore given as a
 * range, `text=first words,last words`, which may cross blocks.
 */
export function textFragment(quote: string): string {
  const trimmed = quote.trim();
  const words = trimmed.split(/\s+/);
  if (words.length >= FRAGMENT_RANGE_MIN_WORDS) {
    const first = words.slice(0, FRAGMENT_EDGE_WORDS).join(" ");
    const last = words.slice(-FRAGMENT_EDGE_WORDS).join(" ");
    return ":~:text=" + encodeFragmentPart(first) + "," + encodeFragmentPart(last);
  }
  return ":~:text=" + encodeFragmentPart(trimmed);
}

export function evidenceLink(finding: Finding, sourceUrl: string): string {
  if (
    finding.source_quote_verified === true &&
    typeof finding.source_quote === "string" &&
    finding.source_quote.trim() !== ""
  ) {
    try {
      const fragment = textFragment(finding.source_quote);
      const sep = sourceUrl.includes("#") ? "" : "#";
      return sourceUrl + sep + fragment;
    } catch {
      return sourceUrl;
    }
  }
  return sourceUrl;
}
