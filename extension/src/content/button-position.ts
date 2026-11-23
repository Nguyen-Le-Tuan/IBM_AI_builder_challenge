export const BUTTON_GAP = 6;
export const VIEWPORT_MARGIN = 8;
export const FALLBACK_BUTTON_WIDTH = 64;
export const FALLBACK_BUTTON_HEIGHT = 28;

export interface Size {
  width: number;
  height: number;
}

function usable(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function placeCheckButton(
  rect: { left: number; bottom: number },
  viewport: Size,
  button: Size
): { left: number; top: number } {
  let left = rect.left;
  let top = rect.bottom + BUTTON_GAP;

  const width = usable(button.width) ? button.width : FALLBACK_BUTTON_WIDTH;
  const height = usable(button.height) ? button.height : FALLBACK_BUTTON_HEIGHT;

  if (usable(viewport.width)) {
    left = Math.min(left, viewport.width - width - VIEWPORT_MARGIN);
    left = Math.max(left, VIEWPORT_MARGIN);
  }

  if (usable(viewport.height)) {
    top = Math.min(top, viewport.height - height - VIEWPORT_MARGIN);
    top = Math.max(top, VIEWPORT_MARGIN);
  }

  return { left, top };
}
