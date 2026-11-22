import { isAnnotation } from "../shared/annotation.js";
import type { CheckSelectionMessage, CheckResult } from "../shared/messages.js";

export const BACKEND_BASE_URL = "http://127.0.0.1:8000";
export const DEFAULT_POLL_INTERVAL_MS = 500;
export const DEFAULT_MAX_POLLS = 20;

export interface RelayDeps {
  fetch: typeof fetch;
  baseUrl: string;
  sleep: (ms: number) => Promise<void>;
  pollIntervalMs: number;
  maxPolls: number;
}

export async function runCheck(
  message: CheckSelectionMessage,
  deps: RelayDeps
): Promise<CheckResult> {
  // POST /checks
  let postResponse: Response;
  try {
    postResponse = await deps.fetch(deps.baseUrl + "/checks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post_text: message.post_text, source_url: message.source_url }),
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
