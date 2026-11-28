import { PRIORITY } from "./highlights.js";
import type { PaintedFinding } from "./highlights.js";
import type { AnchorRect, CardController, Point } from "../card/hover-card.js";
import type { Finding } from "../shared/annotation.js";

export type RectsOf = (range: Range) => AnchorRect[];
export const defaultRectsOf: RectsOf = (range) =>
  Array.from(range.getClientRects(), (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));

export function findingAt(painted: PaintedFinding[], point: Point, rectsOf: RectsOf): PaintedFinding | null {
  if (!isFinite(point.x) || !isFinite(point.y)) return null;
  const { x, y } = point;
  let best: PaintedFinding | null = null;
  let bestPriority = -1;
  for (const entry of painted) {
    const rects = rectsOf(entry.range);
    let under = false;
    for (const r of rects) {
      if (r.left <= x && x <= r.right && r.top <= y && y <= r.bottom) {
        under = true;
        break;
      }
    }
    if (!under) continue;
    const color = entry.finding.color;
    const priority = Object.prototype.hasOwnProperty.call(PRIORITY, color)
      ? (PRIORITY as Record<string, number>)[color]!
      : 0;
    if (best === null || priority > bestPriority) {
      best = entry;
      bestPriority = priority;
    }
  }
  return best;
}


export function findingsAt(painted: PaintedFinding[], point: Point, rectsOf: RectsOf): PaintedFinding[] {
  if (!isFinite(point.x) || !isFinite(point.y)) return [];
  const { x, y } = point;
  const hits: Array<{ entry: PaintedFinding; priority: number; index: number }> = [];
  for (let i = 0; i < painted.length; i++) {
    const entry = painted[i]!;
    const rects = rectsOf(entry.range);
    let under = false;
    for (const r of rects) {
      if (r.left <= x && x <= r.right && r.top <= y && y <= r.bottom) {
        under = true;
        break;
      }
    }
    if (!under) continue;
    const color = entry.finding.color;
    const priority = Object.prototype.hasOwnProperty.call(PRIORITY, color)
      ? (PRIORITY as Record<string, number>)[color]!
      : 0;
    hits.push({ entry, priority, index: i });
  }
  hits.sort((a, b) => b.priority - a.priority || a.index - b.index);
  return hits.map((h) => h.entry);
}


export function anchorOf(rects: AnchorRect[]): AnchorRect | null {
  if (rects.length === 0) return null;
  let left = rects[0]!.left;
  let top = rects[0]!.top;
  let right = rects[0]!.right;
  let bottom = rects[0]!.bottom;
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i]!;
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return { left, top, right, bottom };
}

export type CardRectOf = (card: HTMLElement) => AnchorRect;
export const defaultCardRectOf: CardRectOf = (card) => {
  const r = card.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

export interface HoverHandle { dispose(): void; }

export function initHover(
  doc: Document,
  painted: () => PaintedFinding[],
  controller: CardController,
  rectsOf: RectsOf = defaultRectsOf,
  cardRectOf: CardRectOf = defaultCardRectOf,
): HoverHandle {
  let shown: Finding | null = null;
  let shownAnchor: AnchorRect | null = null;

  function hide(): void {
    controller.hide();
    shown = null;
    shownAnchor = null;
  }

  function handleMouseMove(event: Event): void {
    try {
      const e = event as MouseEvent;
      const { clientX: x, clientY: y } = e;

      // Step 1: pointer is over the card — do nothing
      const cur = controller.current();
      if (cur !== null && e.target === cur) return;

      // Step 2: hit test
      const hits = findingsAt(painted(), { x, y }, rectsOf);
      const hit = hits.length > 0 ? hits[0]! : null;

      // Step 3: miss
      if (hit === null) {
        if (shown === null) return;
        // Check corridor
        const card = controller.current();
        if (card !== null && shownAnchor !== null) {
          const c = cardRectOf(card);
          if (c.right > c.left && c.bottom > c.top) {
            const corridorLeft = Math.min(shownAnchor.left, c.left);
            const corridorTop = Math.min(shownAnchor.top, c.top);
            const corridorRight = Math.max(shownAnchor.right, c.right);
            const corridorBottom = Math.max(shownAnchor.bottom, c.bottom);
            if (corridorLeft <= x && x <= corridorRight && corridorTop <= y && y <= corridorBottom) {
              return; // in corridor, do nothing
            }
          }
        }
        hide();
        return;
      }

      // Step 4: same finding already shown
      if (hit.finding === shown && controller.current() !== null) return;

      // Step 5: show
      const anchor = anchorOf(rectsOf(hit.range));
      if (anchor === null) { hide(); return; }
      controller.show(hit.finding, anchor, { x, y }, hit.sourceUrl, hit.chain, hit.claim, hits.slice(1).map((h) => h.finding));
      shown = hit.finding;
      shownAnchor = anchor;
    } catch {
      try { controller.hide(); } catch { /* ignore */ }
      shown = null;
      shownAnchor = null;
    }
  }

  function handleKeyDown(event: Event): void {
    try {
      const e = event as KeyboardEvent;
      if (e.key === "Escape" && shown !== null) hide();
    } catch {
      try { controller.hide(); } catch { /* ignore */ }
      shown = null;
      shownAnchor = null;
    }
  }

  function handleScroll(): void {
    try {
      if (shown !== null) hide();
    } catch {
      try { controller.hide(); } catch { /* ignore */ }
      shown = null;
      shownAnchor = null;
    }
  }

  doc.addEventListener("mousemove", handleMouseMove);
  doc.addEventListener("keydown", handleKeyDown);
  doc.addEventListener("scroll", handleScroll, true);

  return {
    dispose() {
      doc.removeEventListener("mousemove", handleMouseMove);
      doc.removeEventListener("keydown", handleKeyDown);
      doc.removeEventListener("scroll", handleScroll, true);
      if (shown !== null) {
        shown = null;
        shownAnchor = null;
        try { controller.hide(); } catch { /* ignore */ }
      }
    },
  };
}
