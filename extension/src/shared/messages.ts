import type { Annotation } from "./annotation";

export type CheckError = "network" | "http" | "invalid_response" | "timeout";
export type CheckResult =
  | { ok: true; annotation: Annotation }
  | { ok: false; error: CheckError };

export interface CheckSelectionMessage {
  type: "CHECK_SELECTION";
  post_text: string;
  source_url: string | null;
  /** Only when the reader picked the source from search results (D-038). Absent otherwise. */
  source_origin?: "search_pick";
}

export function isCheckSelectionMessage(value: unknown): value is CheckSelectionMessage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (v["type"] !== "CHECK_SELECTION") return false;
  if (typeof v["post_text"] !== "string") return false;
  if (typeof v["source_url"] !== "string" && v["source_url"] !== null) return false;
  if (v["source_origin"] !== undefined && v["source_origin"] !== "search_pick") return false;
  return true;
}

/** Sent by the service worker to the page while a check runs: the name of the stage that has started. */
export interface CheckStageMessage {
  type: "CHECK_STAGE";
  stage: string;
}

export function isCheckStageMessage(value: unknown): value is CheckStageMessage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return v["type"] === "CHECK_STAGE" && typeof v["stage"] === "string";
}

export interface CheckFromMenuMessage {
  type: "CHECK_FROM_MENU";
}

export function isCheckFromMenuMessage(value: unknown): value is CheckFromMenuMessage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return v["type"] === "CHECK_FROM_MENU";
}

export interface FindSourcesMessage {
  type: "FIND_SOURCES";
  post_text: string;
}

export function isFindSourcesMessage(value: unknown): value is FindSourcesMessage {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (v["type"] !== "FIND_SOURCES") return false;
  if (typeof v["post_text"] !== "string") return false;
  if (Object.keys(v).length !== 2) return false;
  return true;
}

export interface SourceCandidate {
  title: string;
  venue: string | null;
  year: number | null;
  type: string;
  doi: string;
  source_url: string;
  text: string;
  found_by: string;
}

export interface SourceSearchApi {
  name: string;
  status: string;
}

export interface SourceSearchResponse {
  query: string;
  candidates: SourceCandidate[];
  apis: SourceSearchApi[];
}

export type SourceSearchResult = { ok: true; response: SourceSearchResponse } | { ok: false };

export function isSourceSearchResponse(value: unknown): value is SourceSearchResponse {
  try {
    if (value === null || typeof value !== "object") return false;
    const v = value as Record<string, unknown>;
    if (typeof v["query"] !== "string") return false;
    if (!Array.isArray(v["candidates"])) return false;
    if (!Array.isArray(v["apis"])) return false;
    for (const c of v["candidates"] as unknown[]) {
      if (c === null || typeof c !== "object") return false;
      const cv = c as Record<string, unknown>;
      if (typeof cv["title"] !== "string") return false;
      if (typeof cv["type"] !== "string") return false;
      if (typeof cv["doi"] !== "string") return false;
      if (typeof cv["text"] !== "string") return false;
      if (typeof cv["found_by"] !== "string") return false;
      if (typeof cv["venue"] !== "string" && cv["venue"] !== null) return false;
      if (!Number.isInteger(cv["year"]) && cv["year"] !== null) return false;
      if (typeof cv["source_url"] !== "string") return false;
      if (!cv["source_url"].startsWith("https://doi.org/")) return false;
    }
    for (const a of v["apis"] as unknown[]) {
      if (a === null || typeof a !== "object") return false;
      const av = a as Record<string, unknown>;
      if (typeof av["name"] !== "string") return false;
      if (typeof av["status"] !== "string") return false;
    }
    return true;
  } catch {
    return false;
  }
}
