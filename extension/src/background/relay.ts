import { isAnnotation } from "../shared/annotation.js";
import { isSourceSearchResponse } from "../shared/messages.js";
import type { CheckSelectionMessage, CheckResult, FindSourcesMessage, SourceSearchResult } from "../shared/messages.js";

export const BACKEND_BASE_URL = "http://127.0.0.1:8000";
export const DEFAULT_POLL_INTERVAL_MS = 500;
export const DEFAULT_MAX_POLLS = 20;
/** The service worker's own limit: four minutes of polling, for a slow (for example local) model. */
export const CHECK_MAX_POLLS = 480;

export interface RelayDeps {
  fetch: typeof fetch;
  baseUrl: string;
  sleep: (ms: number) => Promise<void>;
  pollIntervalMs: number;
  maxPolls: number;
  /** Called with the backend's stage name each time it changes while the check runs. */
  onStage?: (stage: string) => void;
}

export async function runCheck(
  message: CheckSelectionMessage,
  deps: RelayDeps
): Promise<CheckResult> {
  // POST /checks
  let postResponse: Response;
  try {
    const payload: Record<string, unknown> = { post_text: message.post_text, source_url: message.source_url };
    if (message.source_origin === "search_pick") payload["source_origin"] = "search_pick";
    postResponse = await deps.fetch(deps.baseUrl + "/checks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, error: "network" };
  }

  if (!postResponse.ok) {
    return { ok: false, error: "http" };
  }

  let postBody: unknown;
  try {
    postBody = await postResponse.json();
  } catch {
    return { ok: false, error: "invalid_response" };
  }

  if (
    postBody === null ||
    typeof postBody !== "object" ||
    typeof (postBody as Record<string, unknown>)["check_id"] !== "string"
  ) {
    return { ok: false, error: "invalid_response" };
  }

  const check_id = (postBody as Record<string, unknown>)["check_id"] as string;

  // GET /checks/{id} — poll up to maxPolls times
  let lastStage: string | null = null;
  for (let poll = 0; poll < deps.maxPolls; poll++) {
    let getResponse: Response;
    try {
      getResponse = await deps.fetch(
        deps.baseUrl + "/checks/" + encodeURIComponent(check_id)
      );
    } catch {
      return { ok: false, error: "network" };
    }

    if (!getResponse.ok) {
      return { ok: false, error: "http" };
    }

    let getBody: unknown;
    try {
      getBody = await getResponse.json();
    } catch {
      return { ok: false, error: "invalid_response" };
    }

    if (
      getBody === null ||
      typeof getBody !== "object" ||
      typeof (getBody as Record<string, unknown>)["status"] !== "string"
    ) {
      return { ok: false, error: "invalid_response" };
    }

    const status = (getBody as Record<string, unknown>)["status"] as string;

    if (status === "complete") {
      if (isAnnotation(getBody)) {
        return { ok: true, annotation: getBody };
      }
      return { ok: false, error: "invalid_response" };
    }

    // Not finished yet — pass a new stage name on
    const stage = (getBody as Record<string, unknown>)["stage"];
    if (typeof stage === "string" && stage !== lastStage) {
      lastStage = stage;
      try {
        deps.onStage?.(stage);
      } catch {
        // a failure to report the stage never fails the check
      }
    }

    // Not finished yet — sleep before next poll, but not after the last one
    if (poll < deps.maxPolls - 1) {
      try {
        await deps.sleep(deps.pollIntervalMs);
      } catch {
        return { ok: false, error: "network" };
      }
    }
  }

  return { ok: false, error: "timeout" };
}

export const SOURCE_SEARCH_TIMEOUT_MS = 20000;

export interface SourceSearchDeps {
  fetch: typeof fetch;
  baseUrl: string;
  /** Resolves after `ms` milliseconds. Used only for the client timeout. */
  sleep: (ms: number) => Promise<void>;
  timeoutMs: number;
}

export async function runSourceSearch(
  message: FindSourcesMessage,
  deps: SourceSearchDeps
): Promise<SourceSearchResult> {
  const controller = new AbortController();
  const fetchAndParse = async (): Promise<SourceSearchResult> => {
    let response: Response;
    try {
      response = await deps.fetch(deps.baseUrl + "/sources/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ post_text: message.post_text }),
        signal: controller.signal,
      });
    } catch {
      return { ok: false };
    }
    if (!response.ok) {
      return { ok: false };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { ok: false };
    }
    if (!isSourceSearchResponse(body)) {
      return { ok: false };
    }
    return { ok: true, response: body };
  };

  const timeoutPromise = (async (): Promise<SourceSearchResult> => {
    try {
      await deps.sleep(deps.timeoutMs);
    } catch {
      return { ok: false };
    }
    controller.abort();
    return { ok: false };
  })();

  return Promise.race([fetchAndParse(), timeoutPromise]);
}
