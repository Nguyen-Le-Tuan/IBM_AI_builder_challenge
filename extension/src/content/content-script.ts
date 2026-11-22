import { CheckSelectionMessage } from "../shared/messages.js";
import { createCheckButton } from "./check-button.js";
import { textFromRange } from "./selection.js";

export type SendMessage = (message: CheckSelectionMessage) => Promise<unknown>;

export interface ContentController {
  kept(): { range: Range; text: string } | null;
}

export function initContentScript(
  doc: Document,
  sendMessage: SendMessage
): ContentController {
  const checkButton = createCheckButton(doc, handleCheck);
  let keptRange: Range | null = null;
  let keptText: string | null = null;

  function handleCheck() {
    if (keptText === null) return;
    const message: CheckSelectionMessage = {
      type: "CHECK_SELECTION",
      post_text: keptText,
      source_url: null,
    };
    // hide before sending so click side-effect is complete regardless of outcome
    checkButton.hide();
    try {
      const result = sendMessage(message);
      if (result && typeof result.then === "function") {
        result.then(undefined, () => {
          // rejected — swallow silently
        });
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
  };
}

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  initContentScript(document, (m) => chrome.runtime.sendMessage(m));
}
