"""A 2x2 grid of four real terminals from the team's IBM Bob workflow -> final/bob-terminals.png.

    python3 ~/iehl-video/build/bob_grid.py

Sources (all from the team's own screen recordings in raw/; home paths and machine names blurred):
  Brian      build/grid/brian_chk/brian_059.png      (bob_clip.py, template blur of every home-path line)
  Tuan       clips/bob2_tests.mp4 at 5.6 s           (bob_clip.py clip from last night, template blur)
  Lok Sang   build/grid/loksang_chk/loksang_035.png  (bob_clip.py; no home-path line on screen)
  Truyen Anh shots/ta/ta150.png, the reviewer pane   (the "Log:" paths are pixelated here)
"""
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

VID = Path.home() / "iehl-video"
FF = str(VID / "build/bin/ffmpeg")
FD = Path("/usr/share/fonts/truetype/noto")
INK = (27, 37, 89)
W, H = 2400, 1590


def font(size, bold=False):
    return ImageFont.truetype(str(FD / ("NotoSans-Bold.ttf" if bold else "NotoSans-Regular.ttf")), size)


def panel(img):
    """The terminal panel of a bob_clip frame: everything below the caption that is not the Ink ground."""
    a = np.asarray(img.convert("RGB")).astype(int)
    m = np.abs(a - np.array(INK)).sum(axis=2) > 36
    m[:150, :] = False
    ys, xs = np.where(m)
    return img.crop((xs.min() + 2, ys.min() + 2, xs.max() - 1, ys.max() - 1)).convert("RGB")


def frame_at(clip, t):
    b = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-ss", str(t), "-i", str(clip), "-frames:v", "1",
                        "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
    from io import BytesIO
    return Image.open(BytesIO(b)).convert("RGB")


def pixelate(img, box):
    x0, y0, x1, y1 = box
    r = img.crop(box)
    r = r.resize((max(1, r.width // 12), max(1, r.height // 12)), Image.BILINEAR).resize(r.size, Image.NEAREST)
    img.paste(r.filter(ImageFilter.GaussianBlur(5)), (x0, y0))
    return img


def ta_tile():
    im = Image.open(VID / "shots/ta/ta150.png").convert("RGB")
    im = pixelate(im, (1280 + 140, 40 + 210, 1280 + 1240, 40 + 231))   # Log: <home paths>
    return im.crop((1280, 40 + 100, 2560, 40 + 322))                   # from the banner to "waiting"


TILES = [
    ("Brian's laptop · the IBM Bob worker loop",
     "Claims the next approved issue (#179), labels it in-progress, and starts a Bob run with a budget cap.",
     lambda: panel(Image.open(VID / "build/grid/brian_chk/brian_059.png"))),
    ("Tuan's laptop · Bob's tests, then a Codex pre-check",
     "Bob's change passes the lane's tests (691 of 691). Then Codex reads it, read-only, before any pull request opens.",
     lambda: panel(frame_at(VID / "clips/bob2_tests.mp4", 5.6))),
    ("Lok Sang's laptop · a Claude pre-check, then the pull request",
     "Claude's read-only pre-check passes, so the loop commits, pushes and opens pull request #194 into dev.",
     lambda: panel(Image.open(VID / "build/grid/loksang_chk/loksang_035.png"))),
    ("Truyen Anh's laptop · the reviewer loop (Claude Code)",
     "Every pull request into dev gets mechanical checks, the lane's tests and a read-only Claude review, with Codex as backup. A PASS is merged into dev, never into main.",
     ta_tile),
]


def wrap(d, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        if d.textlength(f"{cur} {w}".strip(), font=f) > width and cur:
            lines.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}".strip()
    return lines + [cur]


def main():
    can = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(can)
    mx, gap = 70, 44
    d.text((mx, 58), "HOW WE USED IBM BOB", font=font(26, True), fill=(163, 171, 184))
    d.text((mx, 98), "Four laptops, one workflow.", font=font(64, True), fill=(255, 255, 255))
    d.text((mx, 186), "Stills from our own screen recordings. Home paths and machine names are blurred.",
           font=font(26), fill=(195, 208, 255))
    tw = (W - 2 * mx - gap) // 2
    box_h = 420
    top = 262
    row_h = 640
    for i, (title, desc, get) in enumerate(TILES):
        x = mx + (i % 2) * (tw + gap)
        y = top + (i // 2) * row_h
        d.text((x, y), f"{i + 1}", font=font(30, True), fill=(242, 185, 59))
        d.text((x + 34, y), title, font=font(30, True), fill=(255, 255, 255))
        ly = y + 46
        for line in wrap(d, desc, font(23), tw):
            d.text((x, ly), line, font=font(23), fill=(230, 232, 235))
            ly += 32
        by = y + 46 + 3 * 32 + 10
        t = get()
        bg = tuple(int(v) for v in np.median(np.asarray(t)[:, :8].reshape(-1, 3), axis=0))
        boxim = Image.new("RGB", (tw, box_h), bg)
        s = min((tw - 28) / t.width, (box_h - 24) / t.height)
        t2 = t.resize((round(t.width * s), round(t.height * s)), Image.LANCZOS)
        boxim.paste(t2, ((tw - t2.width) // 2 if t2.width < tw - 120 else 14, 12))
        mask = Image.new("L", boxim.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, tw - 1, box_h - 1], 16, fill=255)
        can.paste(boxim, (x, by), mask)
        ImageDraw.Draw(can).rounded_rectangle([x, by, x + tw - 1, by + box_h - 1], 16, outline=(255, 255, 255, 40), width=2)
    foot = ("IBM Bob wrote most of the product. Claude Code planned the issues, pre-checked and reviewed; "
            "Codex pre-checked, and reviewed as the backup reviewer. Only a teammate moves dev into main.")
    fy = top + 2 * row_h + 4
    for line in wrap(d, foot, font(23), W - 2 * mx):
        d.text((mx, fy), line, font=font(23), fill=(163, 171, 184))
        fy += 32
    out = VID / "final/bob-terminals.png"
    can.save(out, optimize=True)
    print(out, can.size, f"{out.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
