import { isCheckSelectionMessage, isFindSourcesMessage } from "../shared/messages.js";
import type { CheckResult, CheckFromMenuMessage, SourceSearchResult } from "../shared/messages.js";
import {
  runCheck,
  runSourceSearch,
  BACKEND_BASE_URL,
  DEFAULT_POLL_INTERVAL_MS,
  CHECK_MAX_POLLS,
  SOURCE_SEARCH_TIMEOUT_MS,
} from "./relay.js";
import type { RelayDeps, SourceSearchDeps } from "./relay.js";

export const MENU_ID = "ieh-check-selection";
export const MENU_TITLE = "Check with Inline Evidence Highlights";

export interface MenuItem { id: string; title: string; contexts: ["selection"]; }
export interface MenuClick { menuItemId: number | string; frameId?: number; }
export interface MenuTab { id?: number; }
export type CreateMenuItem = (item: MenuItem, done: () => void) => void;
export type SendToFrame = (tabId: number, message: CheckFromMenuMessage, frameId: number) => Promise<unknown>;

export function menuItem(): MenuItem {
  return { id: MENU_ID, title: MENU_TITLE, contexts: ["selection"] };
}

export function registerMenu(create: CreateMenuItem, readLastError: () => unknown): void {
  try {
    create(menuItem(), () => {
      readLastError();
    });
  } catch {
    // ignore
  }
}

export function handleMenuClick(info: MenuClick, tab: MenuTab | undefined, send: SendToFrame): boolean {
  if (info.menuItemId !== MENU_ID) {
    return false;
  }
  if (info.frameId !== undefined && info.frameId !== 0) {
    return false;
  }
  const id = tab?.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id < 0) {
    return false;
  }
  try {
    send(id, { type: "CHECK_FROM_MENU" }, 0).catch(() => {
      // caught: failed sends are not unhandled rejections
    });
  } catch {
    // ignore throws from send
  }
  return true;
}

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

export function handleFindSourcesMessage(
  message: unknown,
  sendResponse: (result: SourceSearchResult) => void,
  deps: SourceSearchDeps
): boolean {
  if (!isFindSourcesMessage(message)) {
    return false;
  }
  runSourceSearch(message, deps).then((result) => {
    try {
      sendResponse(result);
    } catch {
      // a throw from sendResponse must not become an unhandled rejection
    }
  });
  return true;
}

if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) =>
    handleMessage(message, sendResponse, {
      fetch: (input, init) => fetch(input, init),
      baseUrl: BACKEND_BASE_URL,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
      maxPolls: CHECK_MAX_POLLS,
      onStage: (stage) => {
        const tabId = sender.tab?.id;
        if (typeof tabId !== "number") return;
        chrome.tabs
          .sendMessage(tabId, { type: "CHECK_STAGE", stage }, { frameId: sender.frameId ?? 0 })
          .catch(() => {
            // the page may be gone; the check itself goes on
          });
      },
    }) || handleFindSourcesMessage(message, sendResponse, {
      fetch: (input, init) => fetch(input, init),
      baseUrl: BACKEND_BASE_URL,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      timeoutMs: SOURCE_SEARCH_TIMEOUT_MS,
    })
  );
  chrome.runtime.onInstalled.addListener(() => {
    registerMenu(
      (item, done) => {
        chrome.contextMenus.create(item, done);
      },
      () => chrome.runtime.lastError
    );
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    handleMenuClick(info, tab, (tabId, message, frameId) =>
      chrome.tabs.sendMessage(tabId, message, { frameId })
    );
  });
}
