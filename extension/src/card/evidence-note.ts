import type { Finding } from "../shared/annotation.js";

export const NOTE_BUTTON_TEXT = "Copy evidence note";
export const NOTE_COPIED_TEXT = "Copied";
export const NOTE_FAILED_TEXT = "Copy failed";
export const NOTE_FOOTER = "Checked with Inline Evidence Highlights. Not medical advice.";

export type CopyText = (text: string) => Promise<void>;

export interface NoteOptions {
  sourceUrl: string;
  copy: CopyText;
}

export function canCopyNote(finding: Finding, sourceUrl: string | undefined): boolean {
  if (finding.source_quote_verified !== true) return false;
  if (typeof finding.source_quote !== "string" || finding.source_quote.trim() === "") return false;
  if (typeof sourceUrl !== "string" || sourceUrl.trim() === "") return false;
  if (!sourceUrl.startsWith("http://") && !sourceUrl.startsWith("https://")) return false;
  return true;
}

export function evidenceNote(finding: Finding, sourceUrl: string): string {
  const postLine =
    typeof finding.post_quote === "string" && finding.post_quote !== ""
      ? `Post: "${finding.post_quote}"`
      : "Post: not stated in the post";
  const sourceLine = `Source: "${finding.source_quote}" ${sourceUrl}`;
  return postLine + "\n" + sourceLine + "\n" + NOTE_FOOTER;
}

export function copyWith(
  nav: { clipboard?: { writeText?: unknown } } | null | undefined,
): CopyText {
  return function (text: string): Promise<void> {
    try {
      const clipboard = nav?.clipboard;
      const writeText = clipboard?.writeText;
      if (typeof writeText !== "function") {
        return Promise.reject(new Error("clipboard.writeText not available"));
      }
      return Promise.resolve(
        (writeText as (text: string) => Promise<void>).call(clipboard, text),
      ).then(() => undefined);
    } catch (err) {
      return Promise.reject(err);
    }
  };
}
