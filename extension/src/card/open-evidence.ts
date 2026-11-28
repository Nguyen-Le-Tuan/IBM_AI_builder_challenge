import type { Finding } from "../shared/annotation.js";

export const OPEN_EVIDENCE_TEXT = "Open evidence";

export function canOpenEvidence(sourceUrl: string | undefined): boolean {
  if (typeof sourceUrl !== "string") return false;
  return sourceUrl.startsWith("http://") || sourceUrl.startsWith("https://");
}

export function textFragment(quote: string): string {
  const encoded = encodeURIComponent(quote.trim()).replace(/-/g, "%2D");
  return ":~:text=" + encoded;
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
