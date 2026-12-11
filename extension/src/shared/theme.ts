// "Ink & Marker" design tokens, page-theme detection and inline icons, shared by every surface.
// Night branch 2026-12-11 (D-043). Written by Claude Code, not by IBM Bob.
//
// Color carries meaning only in the highlights. Everything around them is neutral ink.
// Nothing here loads a remote asset: fonts are the system stack and icons are inline SVG.

export type Theme = "light" | "dark";

export const TOKEN_NAMES = [
  "ink",
  "ink-hover",
  "ink-pressed",
  "on-ink",
  "ink-tint",
  "surface",
  "surface-2",
  "border",
  "text",
  "text-muted",
  "danger",
  "marker",
  "shadow",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];

export const TOKENS: Record<Theme, Record<TokenName, string>> = {
  light: {
    ink: "#1B2559",
    "ink-hover": "#26337A",
    "ink-pressed": "#141C45",
    "on-ink": "#FFFFFF",
    "ink-tint": "#EEF1FB",
    surface: "#FFFFFF",
    "surface-2": "#F6F7F9",
    border: "#D0D5DD",
    text: "#1F2328",
    "text-muted": "#57606A",
    danger: "#B42318",
    marker: "#F2B93B",
    shadow: "0 6px 24px rgba(16,24,40,.18), 0 1px 3px rgba(16,24,40,.10)",
  },
  dark: {
    ink: "#AFC0FF",
    "ink-hover": "#C3D0FF",
    "ink-pressed": "#9AAEF7",
    "on-ink": "#0F1533",
    "ink-tint": "rgba(175,192,255,0.14)",
    surface: "#1C1F26",
    "surface-2": "#262A33",
    border: "#3A404C",
    text: "#E6E8EB",
    "text-muted": "#A3ABB8",
    danger: "#FF8A80",
    marker: "#F2B93B",
    shadow: "0 8px 28px rgba(0,0,0,.55)",
  },
};

export const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** The attribute on a surface's host element that picks the dark tokens. */
export const THEME_ATTR = "data-ieh-theme";

/**
 * The colour of the piece of the middle bar that lies over the amber marker in the Check button's glyph:
 * the button's ink in light, and on-ink in dark, where ink and the amber have the same luminance.
 */
export const MARK_PIECE: Record<Theme, string> = { light: "#1B2559", dark: "#0F1533" };

function declarations(theme: Theme): string {
  return TOKEN_NAMES.map((name) => `--ieh-${name}: ${TOKENS[theme][name]};`).join(" ") + ` --ieh-mark-piece: ${MARK_PIECE[theme]};`;
}

/** The class of each surface's root element inside its shadow root: it carries the type (see surfaceCss). */
export const ROOT_CLASS = "ieh-root";

/**
 * CSS for a shadow root: the tokens as custom properties on :host (light by default, dark when the
 * host carries data-ieh-theme="dark"), the type, the focus ring and the entry motion.
 *
 * The type sits on the surface's root element (class ROOT_CLASS), not on :host: a page rule that matches
 * the host, such as a reset "div { font: inherit }", beats :host rules, but cannot reach inside.
 */
export function surfaceCss(): string {
  return `
    :host { ${declarations("light")} }
    :host([${THEME_ATTR}="dark"]) { ${declarations("dark")} }
    .${ROOT_CLASS} {
      font-family: ${FONT_STACK};
      font-size: 13px;
      font-weight: 400;
      font-style: normal;
      line-height: 1.4;
      letter-spacing: normal;
      word-spacing: normal;
      text-transform: none;
      text-indent: 0;
      text-align: left;
      text-shadow: none;
      color: var(--ieh-text);
      color-scheme: light;
    }
    :host([${THEME_ATTR}="dark"]) .${ROOT_CLASS} { color-scheme: dark; }
    * { box-sizing: border-box; }
    :focus { outline: none; }
    :focus-visible { outline: 2px solid var(--ieh-ink); outline-offset: 2px; }
    @keyframes ieh-rise { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    @keyframes ieh-spin { to { transform: rotate(360deg); } }
    @keyframes ieh-shimmer { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
    .ieh-spin { animation: ieh-spin 0.9s linear infinite; }
    @media (prefers-reduced-motion: reduce) {
      :host, *, *::before, *::after { animation: none !important; transition: none !important; }
    }
  `;
}

// ── colour arithmetic ────────────────────────────────────────────────────────

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Parses #rgb, #rrggbb, rgb(), rgba() and the space syntax with "/ alpha". Returns null otherwise. */
export function parseColor(value: string): Rgba | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) {
    const h = m[1]!;
    return { r: parseInt(h[0]! + h[0]!, 16), g: parseInt(h[1]! + h[1]!, 16), b: parseInt(h[2]! + h[2]!, 16), a: 1 };
  }
  m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) {
    const h = m[1]!;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(v);
  if (m) {
    let a = 1;
    if (m[4] !== undefined) {
      a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    }
    const r = parseFloat(m[1]!);
    const g = parseFloat(m[2]!);
    const b = parseFloat(m[3]!);
    if ([r, g, b, a].some((n) => !Number.isFinite(n))) return null;
    return { r, g, b, a };
  }
  return null;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance of an opaque colour, 0 (black) to 1 (white). */
export function relativeLuminance(c: { r: number; g: number; b: number }): number {
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** Paints a translucent colour over an opaque one. */
export function composite(top: Rgba, under: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  return {
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
  };
}

/** WCAG contrast ratio of two opaque colours, 1 to 21. */
export function contrastRatio(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A relative luminance below this means a dark page. */
export const DARK_LUMINANCE = 0.4;

let canvasCtx: CanvasRenderingContext2D | null | undefined;

/**
 * Any CSS colour Chrome accepts (oklch(), lab(), color(srgb …), named colours…), read back as sRGB through
 * a 1×1 canvas. Returns null when there is no canvas or the value is not a colour.
 */
function colorViaCanvas(doc: Document, value: string): Rgba | null {
  try {
    if (canvasCtx === undefined) {
      const canvas = doc.createElement("canvas") as HTMLCanvasElement;
      canvas.width = 1;
      canvas.height = 1;
      canvasCtx = typeof canvas.getContext === "function" ? (canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null) : null;
    }
    const ctx = canvasCtx;
    if (ctx === null || ctx === undefined) return null;
    const SENTINEL = "#010203";
    ctx.fillStyle = SENTINEL;
    ctx.fillStyle = value;
    if (String(ctx.fillStyle).toLowerCase() === SENTINEL) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return { r: d[0]!, g: d[1]!, b: d[2]!, a: d[3]! / 255 };
  } catch {
    return null;
  }
}

function backgroundOf(el: Element, win: Window | null | undefined, doc: Document): Rgba | null {
  if (win == null || typeof win.getComputedStyle !== "function") return null;
  try {
    const value = win.getComputedStyle(el).backgroundColor;
    return parseColor(value) ?? colorViaCanvas(doc, value);
  } catch {
    return null;
  }
}

/**
 * The next element up from *node* in the flattened tree: its assigned slot when it is slotted, its parent
 * element, or the host of the shadow root it sits in. Pages built from web components (Reddit) put the
 * text in shadow trees and slots, where parentElement alone stops short.
 */
function upFrom(node: Node): Element | null {
  const slot = (node as Element & { assignedSlot?: HTMLSlotElement | null }).assignedSlot;
  if (slot) return slot;
  if (node.parentElement) return node.parentElement;
  const parent = node.parentNode;
  if (parent && parent.nodeType === 11 && (parent as ShadowRoot).host) return (parent as ShadowRoot).host;
  return null;
}

/**
 * Parses a `color-scheme` value as Chrome does: "normal", or "light" and/or "dark" with an optional "only".
 * Returns null for a value Chrome would reject (a comma, "normal" with other words, an unknown keyword).
 */
function parseScheme(value: string): "light" | "dark" | "both" | null {
  const words = value.trim().toLowerCase().split(/\s+/).filter((w) => w !== "");
  if (words.length === 0) return null;
  if (words.length === 1 && words[0] === "normal") return "light";
  if (words.some((w) => w !== "light" && w !== "dark" && w !== "only")) return null;
  const dark = words.includes("dark");
  const light = words.includes("light");
  if (dark && light) return "both";
  if (dark) return "dark";
  if (light) return "light";
  return null;
}

/**
 * Which colour schemes the page declares, from the root's computed `color-scheme` or, when that is
 * "normal" (or not given), from the first valid <meta name="color-scheme">: "dark" (dark only),
 * "both" (light and dark: the system chooses), or "light" (nothing about dark, so the browser paints
 * the canvas white).
 */
export function declaredScheme(doc: Document): "light" | "dark" | "both" {
  let rootValue = "";
  try {
    const win = doc.defaultView;
    if (win != null && typeof win.getComputedStyle === "function" && doc.documentElement) {
      rootValue = String(win.getComputedStyle(doc.documentElement).colorScheme ?? "").trim().toLowerCase();
    }
  } catch {
    rootValue = "";
  }
  if (rootValue !== "" && rootValue !== "normal") return parseScheme(rootValue) ?? "light";
  try {
    for (const meta of Array.from(doc.querySelectorAll("meta[name]"))) {
      if ((meta.getAttribute("name") ?? "").trim().toLowerCase() !== "color-scheme") continue;
      const parsed = parseScheme(meta.getAttribute("content") ?? "");
      if (parsed !== null) return parsed;
    }
  } catch {
    // no meta
  }
  return "light";
}

/**
 * The page's theme where *node* sits: the first ancestor whose background is more than half opaque,
 * then body, then html. Chosen by the page, not by the operating system, because X and Reddit have
 * their own dark modes. When no background is set anywhere, the browser paints the canvas white unless
 * the page declares a dark colour scheme, so the page's declared colour scheme decides next, and
 * prefers-color-scheme only when the page declares both. Never throws; the default is light.
 */
export function pageTheme(node: Node | null, doc: Document): Theme {
  try {
    const win = doc.defaultView;
    const seen = new Set<Element>();
    let el: Element | null = null;
    if (node != null) {
      if (node.nodeType === 1) el = node as Element;
      else if (node.nodeType === 11 && (node as ShadowRoot).host) el = (node as ShadowRoot).host;
      else el = upFrom(node);
    }
    const chain: Element[] = [];
    let guard = 0;
    while (el !== null && guard < 10000) {
      chain.push(el);
      el = upFrom(el);
      guard += 1;
    }
    if (doc.body) chain.push(doc.body);
    if (doc.documentElement) chain.push(doc.documentElement);
    for (const candidate of chain) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      const bg = backgroundOf(candidate, win, doc);
      if (bg !== null && bg.a > 0.5) {
        return relativeLuminance(bg) < DARK_LUMINANCE ? "dark" : "light";
      }
    }
    // No background anywhere: the canvas shows. It is dark only when the page asks for it.
    const scheme = declaredScheme(doc);
    if (scheme === "dark") return "dark";
    if (scheme === "both" && win != null && typeof win.matchMedia === "function" &&
        win.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // fall through to light
  }
  return "light";
}

/** Sets or clears the dark attribute on a surface's host. */
export function applyTheme(host: HTMLElement, theme: Theme): void {
  if (theme === "dark") host.setAttribute(THEME_ATTR, "dark");
  else host.removeAttribute(THEME_ATTR);
}

// ── icons ────────────────────────────────────────────────────────────────────

const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"';

function svg(size: number, body: string, viewBox = "0 0 16 16", extra = ""): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewBox}" aria-hidden="true" focusable="false"${extra}>${body}</svg>`;
}

/**
 * The brand mark without its tile, drawn on its own 14 px grid (small sizes are redrawn, not scaled):
 * three 2 px text bars with the amber marker behind the right part of the middle one. Bars take
 * *barColor*; the piece of the middle bar over the marker takes *inkColor*. Every edge is on a whole pixel.
 */
export function markGlyph(size: number, barColor: string, inkColor: string): string {
  // Fills go through style="" so that a CSS custom property such as var(--ieh-ink) works.
  const bar = `style="fill:${barColor}"`;
  const ink = `style="fill:${inkColor}"`;
  return svg(
    size,
    `<rect x="2" y="3" width="10" height="2" rx="1" ${bar}/>` +
      `<rect x="5" y="5" width="6" height="4" style="fill:#F2B93B"/>` +
      `<rect x="2" y="6" width="3" height="2" rx="1" ${bar}/>` +
      `<rect x="5" y="6" width="6" height="2" ${ink}/>` +
      `<rect x="11" y="6" width="1" height="2" ${bar}/>` +
      `<rect x="2" y="9" width="7" height="2" rx="1" ${bar}/>`,
    "0 0 14 14",
  );
}

/** The full brand mark: the ink tile with the glyph, as drawn for 16 px. */
export function markTile(size: number): string {
  return svg(
    size,
    `<rect x="0" y="0" width="16" height="16" rx="3.5" fill="#1B2559"/>` +
      `<rect x="3" y="4" width="10" height="2" rx="1" fill="#FFFFFF"/>` +
      `<rect x="6" y="6" width="6" height="4" fill="#F2B93B"/>` +
      `<rect x="3" y="7" width="3" height="2" rx="1" fill="#FFFFFF"/>` +
      `<rect x="6" y="7" width="6" height="2" fill="#1B2559"/>` +
      `<rect x="12" y="7" width="1" height="2" fill="#FFFFFF"/>` +
      `<rect x="3" y="10" width="7" height="2" rx="1" fill="#FFFFFF"/>`,
  );
}

export const ICONS = {
  search: (size = 16) => svg(size, `<circle cx="7" cy="7" r="4.5" ${STROKE}/><path d="M10.5 10.5 14 14" ${STROKE}/>`),
  link: (size = 16) =>
    svg(size, `<path d="M6.5 9.5l3-3" ${STROKE}/><path d="M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1" ${STROKE}/><path d="M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1" ${STROKE}/>`),
  external: (size = 16) =>
    svg(size, `<path d="M9 3h4v4" ${STROKE}/><path d="M13 3 7.5 8.5" ${STROKE}/><path d="M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5" ${STROKE}/>`),
  check: (size = 16) => svg(size, `<path d="M3.5 8.5l3 3 6-7" ${STROKE}/>`),
  close: (size = 16) => svg(size, `<path d="M4 4l8 8M12 4l-8 8" ${STROKE}/>`),
  info: (size = 16) => svg(size, `<circle cx="8" cy="8" r="6" ${STROKE}/><path d="M8 7.25V11" ${STROKE}/><path d="M8 5h.01" ${STROKE}/>`),
  alert: (size = 16) =>
    svg(size, `<path d="M8 2.5 14 13H2z" ${STROKE}/><path d="M8 6.5v3" ${STROKE}/><path d="M8 11.25h.01" ${STROKE}/>`),
  spinner: (size = 16) =>
    svg(size, `<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="1.75"/><path d="M13.5 8A5.5 5.5 0 0 0 8 2.5" ${STROKE}/>`, "0 0 16 16", ' class="ieh-spin"'),
};

/**
 * Parses one of the icon strings above into an SVG element of *doc*. Only for the constant markup of
 * this module: never pass page text or data from the network.
 */
export function svgElement(doc: Document, markup: string): Element {
  const Parser = doc.defaultView?.DOMParser ?? (typeof DOMParser !== "undefined" ? DOMParser : undefined);
  if (Parser === undefined) throw new Error("no DOMParser");
  const parsed = new Parser().parseFromString(markup, "image/svg+xml");
  return doc.importNode(parsed.documentElement, true);
}
