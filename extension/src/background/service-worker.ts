import { isCheckSelectionMessage } from "../shared/messages.js";
import type { CheckResult } from "../shared/messages.js";
import {
  runCheck,
  BACKEND_BASE_URL,
  DEFAULT_POLL_INTERVAL_MS,
  DEFAULT_MAX_POLLS,
} from "./relay.js";
import type { RelayDeps } from "./relay.js";

export function handleMessage(
  message: unknown,
  sendResponse: (result: CheckResult) => void,
  deps: RelayDeps
): boolean {
  if (!isCheckSelectionMessage(message)) {
    return false;
  }

  runCheck(message, deps).then((result) => {
    sendResponse(result);
  });

  return true;
}

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) =>
    handleMessage(message, sendResponse, {
      fetch: (input, init) => fetch(input, init),
      baseUrl: BACKEND_BASE_URL,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
      maxPolls: DEFAULT_MAX_POLLS,
    })
  );
}
