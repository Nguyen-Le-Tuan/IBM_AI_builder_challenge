import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MENU_ID,
  MENU_TITLE,
  menuItem,
  registerMenu,
  handleMenuClick,
} from "./service-worker.js";
import type { MenuClick, MenuTab, SendToFrame } from "./service-worker.js";
import {
  isCheckFromMenuMessage,
  isCheckSelectionMessage,
} from "../shared/messages.js";
import type { CheckFromMenuMessage } from "../shared/messages.js";

// ----- Acceptance criterion: The item -----
test("MENU_ID and MENU_TITLE have the correct values", () => {
  assert.equal(MENU_ID, "ieh-check-selection");
  assert.equal(MENU_TITLE, "Check with Inline Evidence Highlights");
});

test("menuItem() deep-equals the expected object", () => {
  assert.deepEqual(menuItem(), {
    id: "ieh-check-selection",
    title: "Check with Inline Evidence Highlights",
    contexts: ["selection"],
  });
});

test("two calls of menuItem() return two different objects", () => {
  assert.notEqual(menuItem(), menuItem());
});

// ----- Acceptance criterion: registerMenu -----
test("registerMenu calls create exactly once with an item that deep-equals menuItem()", () => {
  const calls: { item: unknown; callback: () => void }[] = [];
  registerMenu(
    (item, done) => {
      calls.push({ item, callback: done });
    },
    () => undefined
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].item, menuItem());
});

test("registerMenu: readLastError not called before callback, called once after", () => {
  let readLastErrorCalls = 0;
  let capturedCallback!: () => void;

  registerMenu(
    (item, done) => {
      capturedCallback = done;
    },
    () => {
      readLastErrorCalls++;
      return undefined;
    }
  );

  assert.equal(readLastErrorCalls, 0, "readLastError should not be called before callback");
  capturedCallback();
  assert.equal(readLastErrorCalls, 1, "readLastError should be called exactly once after callback");
});

test("registerMenu does not throw when create throws", () => {
  assert.doesNotThrow(() => {
    registerMenu(
      () => {
        throw new Error("MOCK create error");
      },
      () => undefined
    );
  });
});

// ----- Acceptance criterion: One message to the top frame -----
test("handleMenuClick returns true and sends to tab 7, frameId 0 when frameId is 0", async () => {
  const info = { menuItemId: MENU_ID, frameId: 0, editable: false } as MenuClick;
  const tab: MenuTab = { id: 7 };
  const sentArgs: [number, CheckFromMenuMessage, number][] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(result, true);
  assert.equal(sentArgs.length, 1);
  assert.deepEqual(sentArgs[0], [7, { type: "CHECK_FROM_MENU" }, 0]);
});

test("handleMenuClick returns true and sends when frameId is undefined", async () => {
  const info = { menuItemId: MENU_ID, editable: false } as MenuClick;
  const tab: MenuTab = { id: 7 };
  const sentArgs: [number, CheckFromMenuMessage, number][] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(result, true);
  assert.equal(sentArgs.length, 1);
  assert.deepEqual(sentArgs[0], [7, { type: "CHECK_FROM_MENU" }, 0]);
});

test("handleMenuClick returns true and tab id 0 is accepted", async () => {
  const info = { menuItemId: MENU_ID, frameId: 0, editable: false } as MenuClick;
  const tab: MenuTab = { id: 0 };
  const sentArgs: [number, CheckFromMenuMessage, number][] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(result, true);
  assert.equal(sentArgs.length, 1);
  assert.equal(sentArgs[0][0], 0);
});

// ----- Acceptance criterion: No text -----
test("sent message deep-equals { type: CHECK_FROM_MENU } and contains no selectionText value", async () => {
  const info = { menuItemId: MENU_ID, frameId: 0, editable: false, selectionText: "MOCK selected text" } as MenuClick;
  const tab: MenuTab = { id: 7 };
  const sentArgs: [number, CheckFromMenuMessage, number][] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  handleMenuClick(info, tab, send);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(sentArgs.length, 1);
  assert.deepEqual(sentArgs[0][1], { type: "CHECK_FROM_MENU" });
  const serialized = JSON.stringify(sentArgs);
  assert.equal(serialized.includes("MOCK selected text"), false);
});

// ----- Acceptance criterion: Nothing sent -----
test("handleMenuClick returns false for menuItemId 'other'", () => {
  const info: MenuClick = { menuItemId: "other" };
  const tab: MenuTab = { id: 7 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false for numeric menuItemId 1", () => {
  const info: MenuClick = { menuItemId: 1 };
  const tab: MenuTab = { id: 7 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false for frameId 3", () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 3 };
  const tab: MenuTab = { id: 7 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false when tab is undefined", () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, undefined, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false when tab is {}", () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const tab: MenuTab = {};
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false when tab.id is -1", () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const tab: MenuTab = { id: -1 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

test("handleMenuClick returns false when tab.id is 1.5", () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const tab: MenuTab = { id: 1.5 };
  const sentArgs: unknown[] = [];
  const send: SendToFrame = (tabId, message, frameId) => {
    sentArgs.push([tabId, message, frameId]);
    return Promise.resolve();
  };

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, false);
  assert.equal(sentArgs.length, 0);
});

// ----- Acceptance criterion: A failed send is caught -----
test("handleMenuClick returns true when send returns a rejected promise, no unhandled rejection", async () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const tab: MenuTab = { id: 7 };
  const send: SendToFrame = () => Promise.reject(new Error("MOCK send failure"));

  let unhandledRejectionCalled = false;
  const unhandledHandler = () => { unhandledRejectionCalled = true; };
  process.on("unhandledRejection", unhandledHandler);

  const result = handleMenuClick(info, tab, send);
  assert.equal(result, true);

  await new Promise((resolve) => setTimeout(resolve, 0));

  process.removeListener("unhandledRejection", unhandledHandler);
  assert.equal(unhandledRejectionCalled, false, "unhandledRejection must not fire");
});

test("handleMenuClick returns true and does not throw when send throws", async () => {
  const info: MenuClick = { menuItemId: MENU_ID, frameId: 0 };
  const tab: MenuTab = { id: 7 };
  const send: SendToFrame = () => {
    throw new Error("MOCK send throw");
  };

  let unhandledRejectionCalled = false;
  const unhandledHandler = () => { unhandledRejectionCalled = true; };
  process.on("unhandledRejection", unhandledHandler);

  let result!: boolean;
  assert.doesNotThrow(() => {
    result = handleMenuClick(info, tab, send);
  });
  assert.equal(result, true);

  await new Promise((resolve) => setTimeout(resolve, 0));

  process.removeListener("unhandledRejection", unhandledHandler);
  assert.equal(unhandledRejectionCalled, false, "unhandledRejection must not fire");
});

// ----- Acceptance criterion: The message guard -----
test("isCheckFromMenuMessage is true for { type: 'CHECK_FROM_MENU' }", () => {
  assert.equal(isCheckFromMenuMessage({ type: "CHECK_FROM_MENU" }), true);
});

test("isCheckFromMenuMessage is false for null", () => {
  assert.equal(isCheckFromMenuMessage(null), false);
});

test("isCheckFromMenuMessage is false for undefined", () => {
  assert.equal(isCheckFromMenuMessage(undefined), false);
});

test("isCheckFromMenuMessage is false for the string 'CHECK_FROM_MENU'", () => {
  assert.equal(isCheckFromMenuMessage("CHECK_FROM_MENU"), false);
});

test("isCheckFromMenuMessage is false for 1", () => {
  assert.equal(isCheckFromMenuMessage(1), false);
});

test("isCheckFromMenuMessage is false for {}", () => {
  assert.equal(isCheckFromMenuMessage({}), false);
});

test("isCheckFromMenuMessage is false for { type: 'check_from_menu' } (wrong case)", () => {
  assert.equal(isCheckFromMenuMessage({ type: "check_from_menu" }), false);
});

test("isCheckFromMenuMessage is false for { type: 'CHECK_SELECTION', post_text: 'MOCK', source_url: null }", () => {
  assert.equal(
    isCheckFromMenuMessage({ type: "CHECK_SELECTION", post_text: "MOCK", source_url: null }),
    false
  );
});

test("isCheckSelectionMessage is false for { type: 'CHECK_FROM_MENU' }", () => {
  assert.equal(isCheckSelectionMessage({ type: "CHECK_FROM_MENU" }), false);
});

// ----- Acceptance criterion: The relay ignores it -----
test("handleMessage({ type: 'CHECK_FROM_MENU' }) returns false and does not call sendResponse or fetch", () => {
  // Import handleMessage lazily to avoid running browser block
  // (service-worker.ts guard: typeof chrome !== 'undefined')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { handleMessage } = require("./service-worker.js") as typeof import("./service-worker.js");
  const fetchCalls: unknown[] = [];
  let sendResponseCalled = false;

  const deps = {
    fetch: (...args: unknown[]) => {
      fetchCalls.push(args);
      return Promise.resolve(new Response("{}"));
    },
    baseUrl: "http://127.0.0.1:8000",
    sleep: () => Promise.resolve(),
    pollIntervalMs: 50,
    maxPolls: 3,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = handleMessage({ type: "CHECK_FROM_MENU" }, () => { sendResponseCalled = true; }, deps as any);

  assert.equal(result, false);
  assert.equal(sendResponseCalled, false);
  assert.equal(fetchCalls.length, 0);
});

// ----- Acceptance criterion: The worker never reads the selection -----
test("service-worker.ts does not contain selectionText and contains required strings", () => {
  const content = readFileSync(
    resolve(process.cwd(), "src/background/service-worker.ts"),
    "utf-8"
  );
  assert.equal(content.includes("selectionText"), false, "must not contain selectionText");
  assert.equal(
    content.includes("chrome.runtime.onInstalled.addListener("),
    true,
    "must contain chrome.runtime.onInstalled.addListener("
  );
  assert.equal(
    content.includes("chrome.contextMenus.onClicked.addListener("),
    true,
    "must contain chrome.contextMenus.onClicked.addListener("
  );
  assert.equal(
    content.includes("chrome.tabs.sendMessage(tabId, message, { frameId })"),
    true,
    "must contain chrome.tabs.sendMessage(tabId, message, { frameId })"
  );
});
