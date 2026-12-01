export const MAX_SOURCE_LINK_CLIMB = 6;
/** Attributes in which some pages keep a post's outbound address on a container element. */
export const LINK_ATTRIBUTES = ["content-href", "data-href", "data-url"];

/**
 * Returns the absolute address of the first qualifying cross-origin http(s)
 * link found near `range`, or `null` when none is found.
 *
 * Rules (D-018):
 *   - Start from the common ancestor of the range (or its parent if it is a
 *     text node). Climb up at most MAX_SOURCE_LINK_CLIMB elements.
 *   - Stop before searching any element whose localName is body/html/main or
 *     whose role attribute is main/feed.
 *   - After searching an element that is an <article> (or role=article), stop.
 *   - A qualifying link is an <a href> whose resolved URL has protocol
 *     http:/https: and an origin that differs from the page origin.
 *   - Return the href property of the first qualifying URL in document order.
 *
 * No DOM globals (Node / Element / HTMLAnchorElement) — the tests run in Node.
 * Recognise elements by nodeType === 1 and links by localName === "a".
 *
 * Never throws: any exception returns null.
 */
export function findSourceUrl(
  range: Pick<Range, "commonAncestorContainer"> | null,
  pageUrl: string
): string | null {
  try {
    // Parse page origin first; bail out if pageUrl is not a valid URL.
    let pageOrigin: string;
    try {
      pageOrigin = new URL(pageUrl).origin;
    } catch {
      return null;
    }

    if (range === null) return null;

    // Obtain the starting element.
    let container: Node | null;
    try {
      container = range.commonAncestorContainer;
    } catch {
      return null;
    }
    if (container === null || container === undefined) return null;

    // If it is a text node (or any non-element), move to its parent element.
    // nodeType === 1 means Element.
    let el: Node | null = container.nodeType === 1 ? container : container.parentNode ?? null;

    // Ensure the resolved node is actually an element.
    while (el !== null && el.nodeType !== 1) {
      el = el.parentNode ?? null;
    }
    if (el === null) return null;

    for (let searched = 0; searched < MAX_SOURCE_LINK_CLIMB; searched++) {
      if (el === null) return null;
      if (el.nodeType !== 1) return null;

      const elem = el as Element;
      const localName = elem.localName;
      const role = elem.getAttribute("role") ?? "";

      // Stop before searching page-level containers.
      if (
        localName === "body" ||
        localName === "html" ||
        localName === "main" ||
        role === "main" ||
        role === "feed"
      ) {
        return null;
      }

      // Search this element.
      const result = searchElement(elem, pageOrigin, pageUrl);
      if (result !== null) return result;

      // Stop after an article (post boundary).
      if (localName === "article" || role === "article") return null;

      el = elem.parentElement ?? shadowHostOf(elem);
    }

    return null;
  } catch {
    return null;
  }
}

/** The host element of the shadow tree that `elem` is the top of, or null. */
function shadowHostOf(elem: Element): Element | null {
  try {
    const root = (elem as unknown as { getRootNode?: () => unknown }).getRootNode?.() as
      { host?: unknown } | undefined;
    const host = root?.host as (Element | undefined);
    return host !== undefined && host !== null && host.nodeType === 1 ? host : null;
  } catch {
    return null;
  }
}

function qualifying(value: string | null | undefined, pageOrigin: string, pageUrl: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  let parsed: URL;
  try {
    parsed = new URL(value, pageUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.origin === pageOrigin) return null;
  return parsed.href;
}

/**
 * Search one element for the first qualifying cross-origin http(s) <a href>.
 * Candidates: the element itself (if it is <a href>), then all a[href] inside
 * it, in document order.
 */
function searchElement(
  elem: Element,
  pageOrigin: string,
  pageUrl: string
): string | null {
  // Collect candidates in document order: element itself first, then descendants.
  const candidates: Element[] = [];

  if (elem.localName === "a" && elem.hasAttribute("href")) {
    candidates.push(elem);
  }

  // querySelectorAll returns elements in document order.
  const inner = elem.querySelectorAll("a[href]");
  for (let i = 0; i < inner.length; i++) {
    candidates.push(inner[i]);
  }

  for (const candidate of candidates) {
    const href = candidate.getAttribute("href");
    if (href === null || href === undefined) continue;
    let parsed: URL;
    try {
      parsed = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    if (parsed.origin === pageOrigin) continue;
    return parsed.href;
  }

  // No link inside: some pages keep the post's outbound address in an attribute of the container.
  for (const name of LINK_ATTRIBUTES) {
    const found = qualifying(elem.getAttribute(name), pageOrigin, pageUrl);
    if (found !== null) return found;
  }

  return null;
}
