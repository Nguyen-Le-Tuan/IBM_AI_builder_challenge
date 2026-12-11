"""Render the SourceMark logo, the README hero banner and the video frames with Pillow (flat colours).

Usage:  python3 tools/assets/render_assets.py
Outputs: assets/logo.svg, assets/logo-1024.png, assets/discord-icon-512.png,
         assets/hero-banner.png (2560x820), assets/video-title.png and assets/video-end.png (1920x1080)

The logo is the extension's icon (extension/icons/icon.svg, a 128 px master, Ink & Marker, D-043),
scaled exactly so that its 96-unit tile fills the image. draw_logo() and logo_svg() copy its shapes;
keep them in sync with that file. The example post in the banner is fictional (MOCK).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets"
FONT_DIR = Path("/usr/share/fonts/truetype/noto")
REGULAR, BOLD = FONT_DIR / "NotoSans-Regular.ttf", FONT_DIR / "NotoSans-Bold.ttf"

INK, MUTED, BG, LINE, TAG, LINK = "#1F2937", "#6B7280", "#F4F6F8", "#E5E7EB", "#4B5563", "#3B5BDB"
# Ink & Marker tokens (prompts/agent_workflow/claude_overnight_v1.md, Part 3)
NAVY, MARKER, WHITE = "#1B2559", "#F2B93B", "#FFFFFF"   # ink (light), marker, on-ink
DARK_TEXT, DARK_MUTED, DARK_INK = "#E6E8EB", "#A3ABB8", "#AFC0FF"
# (fill, border, text) per label colour
MINT = ("#D5F2E1", "#8FD1A9", "#1F6B45")
AMBER = ("#FCEBC0", "#E8C468", "#8A5A00")
CORAL = ("#FAD7CF", "#EE9A8C", "#9B3B2E")
LAV = ("#E6E0F8", "#B9AEE9", "#5B4A9E")
SLATE = ("#E5E9EE", "#B7C0CB", "#475569")

NAME = "SourceMark"
SUBTITLE = "See exactly where a post drifts from its source, with the evidence one hover away."
VIDEO_TAGLINE = "See what the source really says, before you share."
TEAM = ("Tuan Nguyen", "Truyen Anh Thach", "Lok Sang Cheung", "Brian Chin")
EVENT = "IBM AI Builders Challenge \u00b7 North America 2026"

# The icon's shapes in its own 128-unit view box, in paint order: (x, y, w, h, radius, fill).
# The tile is x 16..112; the hairline border is drawn separately.
TILE = (16, 16, 96, 96, 22)
ICON_SHAPES = (
    (34, 40, 60, 10, 5, WHITE),    # bar 1
    (60, 54, 36, 20, 4, MARKER),   # the marker, behind the right part of bar 2
    (34, 59, 31, 10, 5, WHITE),    # bar 2, left part
    (60, 59, 34, 10, 5, NAVY),     # bar 2 over the marker, drawn in ink
    (60, 59, 10, 10, 0, NAVY),     # squares the left end of that part
    (34, 78, 40, 10, 5, WHITE),    # bar 3
)


def draw_logo(size, ss=4):
    """The icon's tile, scaled so that it fills a size x size RGBA image (transparent corners)."""
    big = size * ss
    k = big / TILE[2]

    def box(x, y, w, h):
        return [(x - 16) * k, (y - 16) * k, (x - 16 + w) * k, (y - 16 + h) * k]

    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box(*TILE[:4]), TILE[4] * k, fill=NAVY)
    hair = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(hair).rounded_rectangle(box(*TILE[:4]), TILE[4] * k, outline=(255, 255, 255, 31),
                                           width=max(1, round(1 * k)))
    img = Image.alpha_composite(img, hair)
    d = ImageDraw.Draw(img)
    for x, y, w, h, r, fill in ICON_SHAPES:
        d.rounded_rectangle(box(x, y, w, h), r * k, fill=fill)
    return img.resize((size, size), Image.LANCZOS)


def logo_svg():
    """assets/logo.svg: the icon's tile alone, in a view box that crops the 16 units around it."""
    rows = [f'  <rect x="{TILE[0]}" y="{TILE[1]}" width="{TILE[2]}" height="{TILE[3]}" rx="{TILE[4]}" fill="{NAVY}"/>',
            '  <rect x="16.5" y="16.5" width="95" height="95" rx="21.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.12"/>']
    for x, y, w, h, r, fill in ICON_SHAPES:
        rx = f' rx="{r}"' if r else ""
        rows.append(f'  <rect x="{x}" y="{y}" width="{w}" height="{h}"{rx} fill="{fill}"/>')
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="16 16 96 96">\n'
            '  <!-- SourceMark logo: the extension icon\'s tile (extension/icons/icon.svg), Ink & Marker. -->\n'
            + "\n".join(rows) + "\n</svg>\n")


class Canvas:
    """Draws in 1x design units onto an R-times supersampled image."""

    def __init__(self, w, h, r):
        self.r = r
        self.img = Image.new("RGB", (w * r, h * r), BG)
        self.d = ImageDraw.Draw(self.img)
        self._fonts = {}

    def font(self, size, bold=False):
        key = (size, bold)
        if key not in self._fonts:
            self._fonts[key] = ImageFont.truetype(str(BOLD if bold else REGULAR), round(size * self.r))
        return self._fonts[key]

    def width(self, s, size, bold=False):
        return self.font(size, bold).getlength(s) / self.r

    def text(self, x, baseline, s, size, fill, bold=False, anchor="ls"):
        self.d.text((x * self.r, baseline * self.r), s, font=self.font(size, bold), fill=fill, anchor=anchor)

    def rrect(self, x, y, w, h, rad, fill=None, outline=None, stroke=0):
        r = self.r
        self.d.rounded_rectangle([x * r, y * r, (x + w) * r, (y + h) * r], rad * r, fill=fill,
                                 outline=outline, width=round(stroke * r) if outline else 0)

    def shadow(self, x, y, w, h, rad, dy, blur, alpha):
        r = self.r
        layer = Image.new("L", self.img.size, 0)
        ImageDraw.Draw(layer).rounded_rectangle([x * r, (y + dy) * r, (x + w) * r, (y + h + dy) * r], rad * r, fill=alpha)
        layer = layer.filter(ImageFilter.GaussianBlur(blur * r))
        self.img.paste(Image.new("RGB", self.img.size, "#111827"), (0, 0), layer)
        self.d = ImageDraw.Draw(self.img)

    def chip(self, x, y, label, pal, size=14, h=28):
        fill, border, txt = pal
        w = 12 + 8 + 7 + self.width(label, size, True) + 12
        self.rrect(x, y, w, h, h / 2, fill=fill, outline=border, stroke=1.5)
        cx, cy = x + 12 + 4, y + h / 2
        self.d.ellipse([(cx - 4) * self.r, (cy - 4) * self.r, (cx + 4) * self.r, (cy + 4) * self.r], fill=txt)
        self.text(x + 12 + 8 + 7, y + h / 2 + size * 0.36, label, size, txt, bold=True)
        return w

    def wrap(self, s, size, max_w, bold=False):
        lines, cur = [], ""
        for word in s.split():
            trial = f"{cur} {word}".strip()
            if self.width(trial, size, bold) <= max_w or not cur:
                cur = trial
            else:
                lines.append(cur)
                cur = word
        return lines + [cur]


TITLE_SIZE = 84


def hero():
    W, H, R = 1280, 410, 4
    c = Canvas(W, H, R)

    # Left: brand, title, tagline, legend chips, credits
    icon = draw_logo(40 * R)
    c.img.paste(icon, (64 * R, 52 * R), icon)
    c.text(116, 77, "SOURCEMARK  ·  BROWSER EXTENSION  ·  AI FOR GOOD", 15, MUTED, bold=True)
    # One line now, so it is set larger and centred in the old two-line block (cap tops 122 to 222).
    c.text(64, 201, NAME, TITLE_SIZE, INK, bold=True)
    for i, line in enumerate(c.wrap(SUBTITLE, 21, 540)):
        c.text(64, 252 + i * 30, line, 21, TAG)
    x = 64
    for label, pal in (("Matches", MINT), ("Changed", AMBER), ("Contradicts", CORAL), ("Outdated", LAV), ("Not found", SLATE)):
        x += c.chip(x, 314, label, pal) + 8
    credits = " · ".join(TEAM) + " — " + EVENT.replace(" \u00b7 ", ", ")
    size = 14
    while c.width(credits, size) > W - 128:
        size -= 0.5
    c.text(64, 384, credits, size, MUTED)

    # Right: example post (MOCK)
    px, py, pw = 672, 44, 548
    ph = 216
    c.shadow(px, py, pw, ph, 16, 6, 8, 22)
    c.rrect(px, py, pw, ph, 16, fill="#FFFFFF", outline=LINE, stroke=1)
    ax, ay = px + 22 + 20, py + 20 + 20
    c.d.ellipse([(ax - 20) * R, (ay - 20) * R, (ax + 20) * R, (ay + 20) * R], fill="#DCE7F3")
    c.text(ax, ay, "SD", 14, "#3B5275", bold=True, anchor="mm")
    c.text(px + 74, 80, "Science Digest", 15, INK, bold=True)
    c.text(px + 74, 99, "2h · shared a link", 13, MUTED)

    size = 22
    parts = [("Coffee ", None), ("prevents", AMBER), (" Alzheimer's, ", None), ("new study", LAV), (" shows.", None)]
    while sum(c.width(s, size) for s, _ in parts) + 12 > pw - 44:
        size -= 1
    base, x = 140, px + 22
    hl = None
    for s, pal in parts:
        w = c.width(s, size)
        if pal:
            top, bot = base - size * 0.98, base + size * 0.30
            c.rrect(x - 3, top, w + 6, bot - top, 4, fill=pal[0])
            c.d.rectangle([(x - 1) * R, (bot - 2) * R, (x + w + 1) * R, bot * R], fill=pal[1])
            if pal is AMBER:
                hl = (x - 3, top, x + w + 3, bot)
            c.text(x, base, s, size, INK)
            x += w + 6 if pal else w
            continue
        c.text(x, base, s, size, INK)
        x += w

    lx, ly, lw, lh = px + 22, 162, pw - 44, 76
    c.rrect(lx, ly, lw, lh, 10, fill="#F9FAFB", outline=LINE, stroke=1)
    c.text(lx + 14, ly + 24, "JOURNAL.EXAMPLE", 12, MUTED)
    c.text(lx + 14, ly + 45, "Caffeine intake and amyloid pathology in aged mice", 15, INK, bold=True)
    c.text(lx + 14, ly + 65, "Published 2019", 13, MUTED)

    # Hover evidence card anchored under the amber highlight
    cw, chh = lw, 170  # overlay spans the link preview, like a real hover card
    cx = lx
    cy = hl[3] + 12
    c.shadow(cx, cy, cw, chh, 14, 10, 12, 40)
    c.rrect(cx, cy, cw, chh, 14, fill="#FFFFFF", outline=AMBER[1], stroke=1.5)
    tx = hl[0] + 18  # caret points at the highlight
    caret = [(tx * R, (cy - 8) * R), ((tx + 9) * R, (cy + 1) * R), ((tx - 9) * R, (cy + 1) * R)]
    c.d.polygon(caret, fill="#FFFFFF")
    c.d.line([caret[2], caret[0], caret[1]], fill=AMBER[1], width=round(1.5 * R))
    w = c.chip(cx + 16, cy + 14, "Changed from source", AMBER)
    c.text(cx + 16 + w + 10, cy + 33, "Causality strengthened", 13, MUTED, bold=True)
    col1 = 120
    c2x = cx + 16 + col1 + 12
    c.text(cx + 16, cy + 66, "POST", 11, MUTED, bold=True)
    c.text(c2x, cy + 66, "SOURCE", 11, MUTED, bold=True)
    c.text(cx + 16, cy + 87, "“prevents”", 15, INK)
    for i, line in enumerate(c.wrap("“was associated with a lower incidence of”", 15, cw - 16 - (c2x - cx))):
        c.text(c2x, cy + 87 + i * 21, line, 15, INK)
    c.rrect(cx + 16, cy + 104, cw - 32, 30, 8, fill=SLATE[0])
    c.text(cx + 26, cy + 124, "Context: study in aged mice", 13, SLATE[2])
    c.text(cx + 16, cy + 156, "journal.example · 2019", 13, MUTED)
    c.text(cx + cw - 16, cy + 156, "Open evidence ›", 13, LINK, bold=True, anchor="rs")

    # Pointer resting on the highlight
    ox, oy, s = hl[2] - 7, hl[1] + 17, 0.95
    pts = [(3, 2), (3, 19), (8, 14.5), (11.5, 22), (14.5, 20.7), (11, 13.3), (18, 13.3)]
    poly = [((ox + px_ * s) * R, (oy + py_ * s) * R) for px_, py_ in pts]
    c.d.polygon(poly, fill="#111827", outline="#FFFFFF", width=round(1.6 * R))

    out = c.img.resize((W * 2, H * 2), Image.LANCZOS)
    out.save(OUT / "hero-banner.png", optimize=True)


def video_frame(name, lines):
    """A 1920x1080 frame on the Ink ground: the logo, then centred lines of (text, size, colour, bold)."""
    W, H, R = 1920, 1080, 2
    c = Canvas(W, H, R)
    c.d.rectangle([0, 0, W * R, H * R], fill=NAVY)
    logo = 168
    gap_logo = 56
    heights = [size * 1.25 for _, size, _, _ in lines]
    total = logo + gap_logo + sum(heights) + 24 * (len(lines) - 1)
    y = (H - total) / 2
    icon = draw_logo(logo * R)
    c.img.paste(icon, (round((W - logo) / 2 * R), round(y * R)), icon)
    y += logo + gap_logo
    for (text, size, colour, bold), h in zip(lines, heights):
        c.text(W / 2, y + size * 0.95, text, size, colour, bold=bold, anchor="ms")
        y += h + 24
    c.img.resize((W, H), Image.LANCZOS).save(OUT / name, optimize=True)


def main():
    OUT.mkdir(exist_ok=True)
    (OUT / "logo.svg").write_text(logo_svg())
    draw_logo(512, ss=8).save(OUT / "discord-icon-512.png", optimize=True)
    draw_logo(1024, ss=4).save(OUT / "logo-1024.png", optimize=True)
    hero()
    video_frame("video-title.png", [(NAME, 132, WHITE, True), (VIDEO_TAGLINE, 46, DARK_MUTED, False)])
    video_frame("video-end.png", [(NAME, 96, WHITE, True), (" · ".join(TEAM), 44, DARK_TEXT, False),
                                  (EVENT, 34, DARK_MUTED, False)])
    for name in ("hero-banner.png", "discord-icon-512.png", "logo-1024.png", "video-title.png", "video-end.png"):
        with Image.open(OUT / name) as im:
            print(name, im.size, im.mode, f"{(OUT / name).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
