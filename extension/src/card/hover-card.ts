import type { Finding } from "../shared/annotation.js";
import { createCard } from "./card.js";
import { copyWith } from "./evidence-note.js";
import type { CardChain } from "./provenance-strip.js";
import type { CardClaim } from "./verdict-line.js";

export const CARD_GAP = 8;               // px between the phrase and the card
export const CARD_MARGIN = 8;            // px kept free at each window edge
export const FALLBACK_CARD_WIDTH = 360;  // used when a measured size is not usable
export const FALLBACK_CARD_HEIGHT = 160;
export const MIN_CAPPED_HEIGHT = 120;    // px: with less room than this, the card is not capped

export interface Point { x: number; y: number; }
export interface AnchorRect { left: number; top: number; right: number; bottom: number; }
export interface Size { width: number; height: number; }
export interface CardPlacement { left: number; top: number; side: "below" | "above"; maxHeight?: number; }

function usable(v: number): boolean {
  return isFinite(v) && v > 0;
}

export function placeCard(
  anchor: AnchorRect,
  pointer: Point,
  card: Size,
  viewport: Size,
): CardPlacement {
  // Step 1: resolve card dimensions
  const w = usable(card.width) ? card.width : FALLBACK_CARD_WIDTH;
  const h = usable(card.height) ? card.height : FALLBACK_CARD_HEIGHT;

  // Step 2: candidate tops
  const belowTop = anchor.bottom + CARD_GAP;
  const aboveTop = anchor.top - CARD_GAP - h;

  // Step 3: no usable viewport height → always below
  let side: "below" | "above";
  let top: number;

  if (!usable(viewport.height)) {
    side = "below";
    top = belowTop;
  } else {
    // Step 4: fits below / above
    const fitsBelow = belowTop + h <= viewport.height - CARD_MARGIN;
    const fitsAbove = aboveTop >= CARD_MARGIN;

    if (fitsBelow) {
      side = "below";
      top = belowTop;
    } else if (fitsAbove) {
      side = "above";
      top = aboveTop;
    } else {
      // fits neither — pick the larger space; below wins on a tie
      const spaceBelow = viewport.height - CARD_MARGIN - belowTop;
      const spaceAbove = anchor.top - CARD_GAP - CARD_MARGIN;
      if (spaceBelow >= spaceAbove) {
        side = "below";
        top = belowTop;
      } else {
        side = "above";
        top = aboveTop;
      }
      const room = side === "below" ? spaceBelow : spaceAbove;
      if (room >= MIN_CAPPED_HEIGHT) {
        if (side === "above") {
          top = anchor.top - CARD_GAP - room; // = CARD_MARGIN
        }
        // Step 6 will attach maxHeight; handled after the if/else block
        const left2 = (() => {
          const px = isFinite(pointer.x) ? pointer.x : anchor.left;
          let l = px - w / 2;
          if (usable(viewport.width)) {
            l = Math.min(l, viewport.width - CARD_MARGIN - w);
            l = Math.max(l, CARD_MARGIN);
          }
          return l;
        })();
        return { left: left2, top, side, maxHeight: room };
      }
    }
  }

  // Step 5: horizontal
  const px = isFinite(pointer.x) ? pointer.x : anchor.left;
  let left = px - w / 2;
  if (usable(viewport.width)) {
    left = Math.min(left, viewport.width - CARD_MARGIN - w);
    left = Math.max(left, CARD_MARGIN);
  }

  // Step 6
  return { left, top, side };
}

export interface CardController {
  show(finding: Finding, anchor: AnchorRect, pointer: Point, sourceUrl?: string, chain?: CardChain, claim?: CardClaim, others?: Finding[]): HTMLElement;
  hide(): void;
  current(): HTMLElement | null;
}

export function createCardController(doc: Document): CardController {
  let _current: HTMLElement | null = null;

  function hide(): void {
    if (_current !== null) {
      _current.remove();
      _current = null;
    }
  }

  function show(finding: Finding, anchor: AnchorRect, pointer: Point, sourceUrl?: string, chain?: CardChain, claim?: CardClaim, others?: Finding[]): HTMLElement {
    hide();

    const el = typeof sourceUrl === "string"
      ? createCard(finding, doc, { sourceUrl, copy: copyWith(doc.defaultView?.navigator) }, chain, claim, others)
      : createCard(finding, doc, undefined, chain, claim, others);
    el.style.position = "fixed";
    el.style.zIndex = "2147483647";
    el.style.margin = "0";

    const container = doc.body ?? doc.documentElement;
    container.appendChild(el);

    // Measure
    const rect = el.getBoundingClientRect();
    const cardSize: Size = { width: rect.width, height: rect.height };

    // Window size: smaller usable value of clientWidth vs innerWidth
    const dv = doc.defaultView as (Window & typeof globalThis) | null | undefined;
    const cw = doc.documentElement.clientWidth;
    const iw = dv?.innerWidth ?? NaN;
    let vpWidth: number;
    if (usable(cw) && usable(iw)) {
      vpWidth = Math.min(cw, iw);
    } else if (usable(cw)) {
      vpWidth = cw;
    } else if (usable(iw)) {
      vpWidth = iw;
    } else {
      vpWidth = 0;
    }

    const ch = doc.documentElement.clientHeight;
    const ih = dv?.innerHeight ?? NaN;
    let vpHeight: number;
    if (usable(ch) && usable(ih)) {
      vpHeight = Math.min(ch, ih);
    } else if (usable(ch)) {
      vpHeight = ch;
    } else if (usable(ih)) {
      vpHeight = ih;
    } else {
      vpHeight = 0;
    }

    const viewport: Size = { width: vpWidth, height: vpHeight };
    const placement = placeCard(anchor, pointer, cardSize, viewport);

    el.style.left = placement.left + "px";
    el.style.top = placement.top + "px";
    el.setAttribute("data-ieh-side", placement.side);
    if (placement.maxHeight !== undefined) {
      el.style.boxSizing = "border-box";
      el.style.maxHeight = placement.maxHeight + "px";
      el.setAttribute("data-ieh-capped", "");
    }

    _current = el;
    return el;
  }

  function current(): HTMLElement | null {
    return _current;
  }

  return { show, hide, current };
}
