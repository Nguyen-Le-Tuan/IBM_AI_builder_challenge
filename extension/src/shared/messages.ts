import type { Annotation } from "./annotation";

export type CheckError = "network" | "http" | "invalid_response" | "timeout";
export type CheckResult =
  | { ok: true; annotation: Annotation }
  | { ok: false; error: CheckError };

export interface CheckSelectionMessage {
  type: "CHECK_SELECTION";
  post_text: string;
  source_url: string | null;
}

export function isCheckSelectionMessage(value: unknown): value is CheckSelectionMessage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (v["type"] !== "CHECK_SELECTION") return false;
  if (typeof v["post_text"] !== "string") return false;
  if (typeof v["source_url"] !== "string" && v["source_url"] !== null) return false;
  return true;
}

export interface CheckFromMenuMessage {
  type: "CHECK_FROM_MENU";
}

export function isCheckFromMenuMessage(value: unknown): value is CheckFromMenuMessage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return v["type"] === "CHECK_FROM_MENU";
}
