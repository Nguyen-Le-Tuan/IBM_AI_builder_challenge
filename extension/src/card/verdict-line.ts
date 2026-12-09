import { type CardChain, hostOf, lastPathSegment, pickedFromSearch, PICKED_SOURCE_NAME } from "./provenance-strip.js";

export interface CardClaim { verdict: string; relative_to: string[]; }

export function sourceNames(ids: string[], chain: CardChain): string[] {
  const names: string[] = [];

  for (const id of ids) {
    const source = chain.sources.find((s) => s.doc_id === id);
    if (source === undefined) continue;

    if (pickedFromSearch(id, chain)) {
      if (!names.includes(PICKED_SOURCE_NAME)) {
        names.push(PICKED_SOURCE_NAME);
      }
      continue;
    }

    // Check whether another source (different doc_id) shares the same host
    const host = hostOf(source.url);
    const sharesHost = chain.sources.some(
      (s) => s.doc_id !== source.doc_id && hostOf(s.url) === host,
    );

    const segment = lastPathSegment(source.url);
    const name = sharesHost && segment !== "" ? host + "/" + segment : host;

    // Each name appears only once
    if (!names.includes(name)) {
      names.push(name);
    }
  }

  return names;
}

export function verdictLine(claim: CardClaim, chain: CardChain): string {
  const ids = Array.isArray((claim as { relative_to: unknown }).relative_to)
    ? (claim as CardClaim).relative_to
    : [];

  const names = sourceNames(ids, chain);
  if (names.length === 0) return "";

  const list = names.join(", ");

  switch (claim.verdict) {
    case "supported":        return "Claim supported by " + list;
    case "contradicted":     return "Claim contradicted by " + list;
    case "not_established":  return "Claim not established by " + list;
    case "conflicting":      return "Sources conflict on this claim: " + list;
    default:                 return "";
  }
}
