import { isAnnotation } from "../shared/annotation.js";
import type { Annotation } from "../shared/annotation.js";
import { CheckSelectionMessage } from "../shared/messages.js";
import { createCheckButton } from "./check-button.js";
import { clearHighlights, paintAnnotation } from "./highlights.js";
import type { HighlightDeps, HighlightLike, PaintedFinding } from "./highlights.js";
import { textFromRange } from "./selection.js";
import { findSourceUrl } from "./source-link.js";

export type SendMessage = (message: CheckSelectionMessage) => Promise<unknown>;

export interface ContentController {
  kept(): { range: Range; text: string } | null;
  painted(): PaintedFinding[];
}

export interface HighlightScope {
  CSS?: { highlights?: HighlightDeps["registry"] };
  Highlight?: new (...ranges: Range[]) => HighlightLike;
}

/**
 * Returns `response.annotation` when `response` is a non-null object,
 * `response.ok === true` (strict boolean) and `isAnnotation(response.annotation)` is true.
 * Returns `null` in every other case.
 */
export function annotationFromResponse(response: unknown): Annotation | null {
  if (response === null || typeof response !== "object") return null;
  const r = response as Record<string, unknown>;
  if (r["ok"] !== true) return null;
  if (!isAnnotation(r["annotation"])) return null;
  return r["annotation"] as Annotation;
}

/**
 * Returns `null` when `scope.CSS`, `scope.CSS.highlights` or `scope.Highlight` is missing.
 * Otherwise returns a `HighlightDeps` object for the CSS Custom Highlight API.
 */
export function browserHighlightDeps(doc: Document, scope: HighlightScope): HighlightDeps | null {
  if (!scope.CSS) return null;
  if (!scope.CSS.highlights) return null;
  if (!scope.Highlight) return null;
  const HighlightCtor = scope.Highlight;
  return {
    doc,
    registry: scope.CSS.highlights,
    createHighlight(ranges: Range[]): HighlightLike {
      return new HighlightCtor(...ranges);
    },
  };
}

export function initContentScript(
  doc: Document,
  sendMessage: SendMessage,
  highlightDeps: HighlightDeps | null = null
): ContentController {
  const checkButton = createCheckButton(doc, handleCheck);
  let keptRange: Range | null = null;
  let keptText: string | null = null;

  // Counter to track the latest press; only the latest press may paint.
  let pressCounter = 0;

  // List of the last successful paint.
  let paintedList: PaintedFinding[] = [];

  function handleCheck() {
    if (keptText === null) return;

    // 1. Capture at the press.
    const root = keptRange!;
    const text = keptText;
    let sourceUrl: string | null = null;
    try {
      sourceUrl = findSourceUrl(root, doc.location.href);
    } catch {
      sourceUrl = null;
    }

    // 2. Number the press.
    pressCounter += 1;
    const thisPressId = pressCounter;

    // 3. Clear the previous result at once.
    if (highlightDeps !== null) {
      clearHighlights(highlightDeps.registry);
      paintedList = [];
    }

    const message: CheckSelectionMessage = {
      type: "CHECK_SELECTION",
      post_text: text,
      source_url: sourceUrl,
    };
    // 4. Send the message; hide button as today.
    checkButton.hide();
    try {
      const result = sendMessage(message);
      if (result && typeof result.then === "function") {
        result.then(
          (response: unknown) => {
            // 5 & 6. All conditions and painting are inside try/catch so no
            // exception can escape as an unhandled rejection.
            try {
              if (highlightDeps === null) return;
              if (thisPressId !== pressCounter) return;
              const annotation = annotationFromResponse(response);
              if (annotation === null) return;
              if (root.toString() !== text) return;
              paintedList = paintAnnotation(root, annotation, highlightDeps);
            } catch {
              try {
                if (highlightDeps !== null) clearHighlights(highlightDeps.registry);
              } catch {
                // ignore a failure of clearHighlights
              }
              paintedList = [];
            }
          },
          () => {
            // rejected — swallow silently
          }
        );
      }
    } catch {
      // synchronous throw — swallow silently
    }
  }

  function handleSelectionEvent(event: Event) {
    // Ignore events originating from the check button host itself
    if (event.target === checkButton.element) return;

    const sel = doc.getSelection();
    if (!sel || sel.rangeCount === 0) {
      keptRange = null;
      keptText = null;
      checkButton.hide();
      return;
    }
    const range = sel.getRangeAt(0);
    const text = textFromRange(range);
    if (text !== null) {
      keptRange = range.cloneRange();
      keptText = text;
      const rect = range.getBoundingClientRect();
      checkButton.show({ left: rect.left, bottom: rect.bottom });
    } else {
      keptRange = null;
      keptText = null;
      checkButton.hide();
    }
  }

  function handleSelectionChange() {
    const sel = doc.getSelection();
    if (!sel || sel.rangeCount === 0 || (sel.rangeCount > 0 && sel.getRangeAt(0).collapsed)) {
      checkButton.hide();
    }
  }

  doc.addEventListener("mouseup", handleSelectionEvent);
  doc.addEventListener("keyup", handleSelectionEvent);
  doc.addEventListener("selectionchange", handleSelectionChange);

  return {
    kept() {
      if (keptRange === null || keptText === null) return null;
      return { range: keptRange, text: keptText };
    },
    painted() {
      return paintedList;
    },
  };
}

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  initContentScript(
    document,
    (m) => chrome.runtime.sendMessage(m),
    browserHighlightDeps(document, globalThis as unknown as HighlightScope)
  );
}
