import type { Finding, SourceDoc, ProvenanceEdge } from "../shared/annotation.js";
import { displayDate } from "./source-date.js";

export const LOST_AT_POST = "d1\u2192post";       // U+2192 arrow
export const LOST_AT_ARTICLE = "d2\u2192d1";
export const LOST_AT_POST_TEXT = "Not in the post; the article has it.";
export const LOST_AT_ARTICLE_TEXT = "In the study; not found word for word in the article.";
export const CHAIN_START = "Post";
export const CHAIN_ARROW = " \u2192 ";
export const MAX_CHAIN_STEPS = 2;

export interface CardChain { sources: SourceDoc[]; provenance: ProvenanceEdge[]; }
export interface ChainStep { doc_id: string; host: string; published_at: string; }

export function hostOf(url: string): string {
  try {
    const h = new URL(url).hostname;
    return h !== "" ? h : url;
  } catch {
    return url;
  }
}

export function chainSteps(chain: CardChain): ChainStep[] {
  const steps: ChainStep[] = [];
  const seen = new Set<string>(["post"]);
  let current = "post";

  for (let i = 0; i < MAX_CHAIN_STEPS; i++) {
    let found = false;
    for (const edge of chain.provenance) {
      if (edge.from === current && !seen.has(edge.to)) {
        const source = chain.sources.find((s) => s.doc_id === edge.to);
        if (source !== undefined) {
          seen.add(edge.to);
          steps.push({ doc_id: edge.to, host: hostOf(source.url), published_at: source.published_at });
          current = edge.to;
          found = true;
          break;
        }
      }
    }
    if (!found) break;
  }

  return steps;
}

export function chainText(steps: ChainStep[]): string {
  if (steps.length === 0) return "";
  let text = CHAIN_START;
  for (const step of steps) {
    text += CHAIN_ARROW + step.host;
    if (step.published_at !== "") {
      text += " (" + displayDate(step.published_at) + ")";
    }
  }
  return text;
}

export function lastPathSegment(url: string): string {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/").filter((p) => p !== "");
    return parts.length > 0 ? parts[parts.length - 1]! : "";
  } catch {
    return "";
  }
}

export function chainLine(chain: CardChain): string {
  const steps = chainSteps(chain);
  if (steps.length === 0) return "";

  const labels = steps.map((step) => {
    const source = chain.sources.find((s) => s.doc_id === step.doc_id);
    const address = source !== undefined ? source.url : "";
    const segment = lastPathSegment(address);
    const sharesHost = steps.some((other) => other !== step && other.host === step.host);
    if (sharesHost && segment !== "") {
      return step.host + "/" + segment;
    }
    return step.host;
  });

  let text = CHAIN_START;
  for (let i = 0; i < steps.length; i++) {
    text += CHAIN_ARROW + labels[i]!;
    if (steps[i]!.published_at !== "") {
      text += " (" + displayDate(steps[i]!.published_at) + ")";
    }
  }
  return text;
}

export function lostHopText(finding: Finding): string | null {
  if (finding.lost_at_hop === LOST_AT_POST) return LOST_AT_POST_TEXT;
  if (finding.lost_at_hop === LOST_AT_ARTICLE) return LOST_AT_ARTICLE_TEXT;
  return null;
}

export const READER_PICK_TEXT = "Source chosen by you from search results \u2014 the post did not link it.";
export const ABSTRACT_ONLY_TEXT = "Compared with the study's abstract only, not the full paper.";
export const PICKED_SOURCE_NAME = "the study you picked";

export function pickedFromSearch(docId: string, chain: CardChain): boolean {
  if (!Array.isArray(chain.provenance)) return false;
  for (const edge of chain.provenance) {
    if (edge === null || typeof edge !== "object") continue;
    if (
      (edge as ProvenanceEdge).from === "reader" &&
      (edge as ProvenanceEdge).to === docId &&
      (edge as ProvenanceEdge).basis === "search_pick"
    ) {
      return true;
    }
  }
  return false;
}

export function originLine(finding: Finding, chain: CardChain): string | null {
  if (pickedFromSearch(finding.source_doc, chain)) return READER_PICK_TEXT;
  return null;
}

export function basisLine(finding: Finding, chain: CardChain): string | null {
  if (!pickedFromSearch(finding.source_doc, chain)) return null;
  const source = chain.sources.find((s) => s.doc_id === finding.source_doc);
  if (source !== undefined && source.kind === "paper_abstract") return ABSTRACT_ONLY_TEXT;
  return null;
}
