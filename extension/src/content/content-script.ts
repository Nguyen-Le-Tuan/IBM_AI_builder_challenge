import { initHover } from "./hover.js";
import { createCardController } from "../card/hover-card.js";
import { isAnnotation } from "../shared/annotation.js";
import type { Annotation } from "../shared/annotation.js";
import { CheckSelectionMessage, isCheckFromMenuMessage, isCheckStageMessage } from "../shared/messages.js";
import { createCheckButton } from "./check-button.js";
import { createCheckStatus } from "./check-status.js";
import { createResultLine, resultMessage, FAILED_MESSAGE } from "./result-line.js";
import { clearHighlights, paintAnnotation } from "./highlights.js";
import type { HighlightDeps, HighlightLike, PaintedFinding } from "./highlights.js";
import { textFromRange } from "./selection.js";
import { findSourceUrl } from "./source-link.js";
import { createSourcePrompt, CHOOSE_TEXT } from "./source-prompt.js";
import type { SourcePrompt } from "./source-prompt.js";

export type SendMessage = (message: CheckSelectionMessage) => Promise<unknown>;

export interface ContentController {
  kept(): { range: Range; text: string } | null;
  painted(): PaintedFinding[];
  check(): void;
  /** The running check has reached this stage (reported by the backend through the service worker). */
  stage(name: string): void;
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

export function handleMenuMessage(
  message: unknown,
  controller: Pick<ContentController, "check"> & Partial<Pick<ContentController, "stage">>,
): boolean {
  if (isCheckStageMessage(message)) {
    try {
      controller.stage?.(message.stage);
    } catch {
      // ignore
    }
    return true;
  }
  if (isCheckFromMenuMessage(message)) {
    try {
      controller.check();
    } catch {
      // ignore a failure of check()
    }
    return true;
  }
  return false;
}

export function initContentScript(
  doc: Document,
  sendMessage: SendMessage,
  highlightDeps: HighlightDeps | null = null,
  askForSource: boolean = false
): ContentController {
  // The second button ("Other source…") exists only where the reader can be asked for a link.
  const checkButton = askForSource
    ? createCheckButton(doc, () => handleCheck(false), () => handleCheck(true))
    : createCheckButton(doc, () => handleCheck(false));
  const checkStatus = createCheckStatus(doc);
  const resultLine = createResultLine(doc);
  let keptRange: Range | null = null;
  let keptText: string | null = null;

  // Counter to track the latest press; only the latest press may paint.
  let pressCounter = 0;

  // List of the last successful paint.
  let paintedList: PaintedFinding[] = [];

  // Prompt is created once when askForSource is true.
  const prompt: SourcePrompt | null = askForSource ? createSourcePrompt(doc) : null;

  // Show the "Checking…" state below the range that is checked.
  function showStatus(root: Range): void {
    let rect = { left: 0, bottom: 0 };
    try {
      const r = root.getBoundingClientRect();
      rect = { left: r.left, bottom: r.bottom };
    } catch {
      // keep the zero rectangle
    }
    checkStatus.show(rect);
  }

  // End the state, unless a later press has started since this one.
  function endStatus(pressId: number): void {
    if (pressId === pressCounter) checkStatus.hide();
  }

  // The range and the text of the result line that is shown, so that it can follow the page on scroll.
  let resultRoot: Range | null = null;
  let resultText: string | null = null;

  function placeResult(): void {
    if (resultRoot === null || resultText === null) return;
    let rect = { left: 0, bottom: 0 };
    try {
      const r = resultRoot.getBoundingClientRect();
      rect = { left: r.left, bottom: r.bottom };
    } catch {
      // keep the zero rectangle
    }
    resultLine.show(rect, resultText);
  }

  function showResult(root: Range, message: string): void {
    try {
      resultRoot = root;
      resultText = message;
      placeResult();
    } catch {
      // ignore a failure of the result line
    }
  }

  function hideResult(): void {
    resultRoot = null;
    resultText = null;
    try { resultLine.hide(); } catch { /* ignore */ }
  }

  function handleScroll(): void {
    try {
      if (resultLine.isShown()) placeResult();
    } catch {
      // ignore
    }
  }

  function sendCheck(root: Range, text: string, sourceUrl: string | null, pressId: number): void {
    const message: CheckSelectionMessage = {
      type: "CHECK_SELECTION",
      post_text: text,
      source_url: sourceUrl,
    };
    showStatus(root);
    try {
      const result = sendMessage(message);
      if (result && typeof result.then === "function") {
        result.then(
          (response: unknown) => {
            endStatus(pressId);
            try {
              if (pressId !== pressCounter) return;
              const annotation = annotationFromResponse(response);
              if (annotation === null) {
                // The check did not finish: say so, instead of leaving the reader with nothing.
                showResult(root, FAILED_MESSAGE);
                return;
              }
              if (highlightDeps === null) return;
              if (root.toString() !== text) return;
              paintedList = paintAnnotation(root, annotation, highlightDeps);
              try {
                if (paintedList.length > 0) {
                  const sel = doc.getSelection();
                  if (sel !== null && sel.rangeCount > 0) {
                    const r = sel.getRangeAt(0);
                    if (
                      r.startContainer === root.startContainer &&
                      r.startOffset === root.startOffset &&
                      r.endContainer === root.endContainer &&
                      r.endOffset === root.endOffset
                    ) {
                      sel.removeAllRanges();
                    }
                  }
                }
              } catch {
                // ignore a failure of the selection-removal step
              }
              try {
                const msg = resultMessage(annotation);
                if (msg !== null && paintedList.length === 0) {
                  showResult(root, msg);
                }
              } catch {
                // ignore a failure of the result line
              }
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
            endStatus(pressId);
            if (pressId === pressCounter) showResult(root, FAILED_MESSAGE);
          }
        );
      } else {
        endStatus(pressId);
      }
    } catch {
      endStatus(pressId);
    }
  }

  function handleCheck(choose: boolean = false) {
    // 1. If there is no kept text, return.
    if (keptText === null) return;

    // 2. If a prompt exists and is open, close it.
    if (prompt !== null && prompt.isOpen()) {
      prompt.close();
    }

    // 3. Capture the kept range and text, and compute the source link.
    const root = keptRange!;
    const text = keptText;
    let sourceUrl: string | null = null;
    try {
      sourceUrl = findSourceUrl(root, doc.location.href);
    } catch {
      sourceUrl = null;
    }

    // 4. Number the press.
    pressCounter += 1;
    const thisPressId = pressCounter;

    // 5. Clear the previous highlights.
    if (highlightDeps !== null) {
      clearHighlights(highlightDeps.registry);
      paintedList = [];
    }

    // 6. Hide the Check button and the state of an earlier check.
    checkButton.hide();
    checkStatus.hide();
    hideResult();

    // 7. If a link was found and the reader did not ask to choose, or there is no prompt, send at once.
    if ((sourceUrl !== null && !choose) || prompt === null) {
      sendCheck(root, text, sourceUrl, thisPressId);
    } else {
      // Open the prompt; capture root, text and pressId for the callbacks.
      try {
        prompt.open({
          onSubmit: (url: string) => {
            sendCheck(root, text, url, thisPressId);
          },
          onCancel: () => {
            // nothing
          },
        }, choose ? { text: CHOOSE_TEXT, value: sourceUrl ?? "" } : undefined);
      } catch {
        // If prompt.open throws, nothing is sent and no exception leaves handleCheck.
      }
    }
  }

  function handleSelectionEvent(event: Event) {
    // Ignore events originating from the check button host itself
    if (event.target === checkButton.element) return;

    hideResult();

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
  doc.addEventListener("scroll", handleScroll, true);

  return {
    kept() {
      if (keptRange === null || keptText === null) return null;
      return { range: keptRange, text: keptText };
    },
    painted() {
      return paintedList;
    },
    check() {
      try {
        handleCheck();
      } catch {
        // ignore a failure of handleCheck()
      }
    },
    stage(name: string) {
      try {
        checkStatus.setStage(name);
      } catch {
        // ignore
      }
    },
  };
}

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  const controller = initContentScript(
    document,
    (m) => chrome.runtime.sendMessage(m),
    browserHighlightDeps(document, globalThis as unknown as HighlightScope),
    true
  );
  initHover(document, () => controller.painted(), createCardController(document));
  chrome.runtime.onMessage.addListener((message) => {
    handleMenuMessage(message, controller);
  });
}
