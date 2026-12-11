#!/usr/bin/env python3
"""Cut a short, privacy-safe clip of a terminal recording for the SourceMark video.

    python3 tools/video/bob_clip.py clip --src raw/brian_bob.mov --start 14.5 --dur 9 --speed 1.5 \
        --crop 0,660,2980,1200 --blur-template tpl/brianchin.png \
        --caption "The loop hands Bob the next task" --sub "Brian Chin's laptop" --out clips/bob1.mp4

    python3 tools/video/bob_clip.py card --json review.json --caption "..." --sub "..." --out clips/bob4.mp4

clip: decodes [start, start+dur) of --src, crops it, speeds it up by --speed (a "sped up" tag is
added when the speed is above 1), and blurs every text line in which a --blur-template matches
(OpenCV normalized cross-correlation on each frame, so it follows the terminal as it scrolls).
Templates are small crops of a username, cut from a frame of the same recording; any line that
holds a home path is blurred across the whole crop. --blur-box adds static boxes (crop pixels).

card: renders a review comment (a JSON file with the real PR title and comment lines) as a card,
held with a slow zoom.

Both place the picture on the Ink ground (1920x1080, 30 fps) under a caption, in the style of
assets/video-title.png, and leave the bottom band free for subtitles. Needs ffmpeg (or FFMPEG=path),
numpy, OpenCV and Pillow.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1920, 1080, 30
INK = (27, 37, 89)
WHITE = (255, 255, 255)
MUTED = (163, 171, 184)
FONT_DIR = Path("/usr/share/fonts/truetype/noto")
SANS, SANS_BOLD = FONT_DIR / "NotoSans-Regular.ttf", FONT_DIR / "NotoSans-Bold.ttf"
MONO = Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf")
PANEL_TOP, PANEL_MAX_W, PANEL_MAX_H = 178, 1760, 740   # bottom edge at most 918; subtitles go below


def ffmpeg_bin():
    path = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if not path:
        sys.exit("ffmpeg was not found. Put it on PATH or set FFMPEG=/path/to/ffmpeg.")
    return path


def font(path, size):
    return ImageFont.truetype(str(path), size)


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius, fill=255)
    return mask


def base_frame(caption, sub):
    """The Ink ground with the caption and its muted line, centred at the top."""
    img = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(img)
    d.text((W / 2, 92), caption, font=font(SANS_BOLD, 46), fill=WHITE, anchor="ms")
    if sub:
        d.text((W / 2, 138), sub, font=font(SANS, 28), fill=MUTED, anchor="ms")
    return img


def place_panel(frame, panel, tag=None):
    """Scale the panel to fit the panel box, round its corners, add a hairline and a soft shadow."""
    scale = min(PANEL_MAX_W / panel.width, PANEL_MAX_H / panel.height)
    pw, ph = round(panel.width * scale), round(panel.height * scale)
    panel = panel.resize((pw, ph), Image.LANCZOS)
    x, y = (W - pw) // 2, PANEL_TOP + (PANEL_MAX_H - ph) // 2
    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle([x, y + 10, x + pw, y + ph + 10], 18, fill=110)
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    frame.paste(Image.new("RGB", (W, H), (8, 12, 32)), (0, 0), shadow)
    frame.paste(panel, (x, y), rounded_mask((pw, ph), 18))
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.rounded_rectangle([x, y, x + pw - 1, y + ph - 1], 18, outline=(255, 255, 255, 40), width=2)
    if tag:
        f = font(SANS_BOLD, 24)
        tw = od.textlength(tag, font=f)
        bx1, by0 = x + pw - 18, y + 18
        od.rounded_rectangle([bx1 - tw - 32, by0, bx1, by0 + 40], 20, fill=(15, 21, 51, 220),
                             outline=(255, 255, 255, 70), width=1)
        od.text((bx1 - 16, by0 + 20), tag, font=f, fill=(255, 255, 255, 255), anchor="rm")
    frame.paste(overlay, (0, 0), overlay)
    return frame


def blur_lines(rgb, templates, threshold, boxes, pad=6, extra_below=0):
    """Blur, across the full width, each text line where a template matches (and `extra_below`
    pixels under it, for a path that wraps onto the next line); then static boxes."""
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    bands = []
    for t in templates:
        if gray.shape[0] < t.shape[0] or gray.shape[1] < t.shape[1]:
            continue
        r = cv2.matchTemplate(gray, t, cv2.TM_CCOEFF_NORMED)
        ys, _ = np.where(r >= threshold)
        for yy in np.unique(ys):
            bands.append((max(0, int(yy) - pad), min(gray.shape[0], int(yy) + t.shape[0] + pad + extra_below)))
    rects = [(0, y0, rgb.shape[1], y1) for y0, y1 in bands] + list(boxes)
    for x0, y0, x1, y1 in rects:
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(rgb.shape[1], x1), min(rgb.shape[0], y1)
        if x1 - x0 < 2 or y1 - y0 < 2:
            continue
        region = rgb[y0:y1, x0:x1]
        small = cv2.resize(region, (max(1, (x1 - x0) // 14), max(1, (y1 - y0) // 14)), interpolation=cv2.INTER_AREA)
        region[:] = cv2.GaussianBlur(cv2.resize(small, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR), (0, 0), 6)
    return rgb, len(bands)


def encoder(out):
    out.parent.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen([ffmpeg_bin(), "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo",
                             "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                             "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
                             "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)


def fade(img, i, n, frames=8):
    """Fade from and to the Ink ground over the first and last few frames."""
    k = min(1.0, (i + 1) / frames, (n - i) / frames)
    if k >= 1.0:
        return img
    return Image.blend(Image.new("RGB", img.size, INK), img, k)


def video_size(src):
    """Width and height of the first video stream, read from ffmpeg's banner."""
    import re
    err = subprocess.run([ffmpeg_bin(), "-hide_banner", "-i", src], capture_output=True, text=True).stderr
    m = re.search(r"Video: .*?, (\d{2,5})x(\d{2,5})", err)
    if not m:
        sys.exit(f"Cannot read the frame size of {src}")
    return int(m.group(1)), int(m.group(2))


def cmd_clip(a):
    cx, cy, cw, ch = (int(v) for v in a.crop.split(","))
    # Match on a taller strip than the crop, so that a line cut by the crop's edge still matches.
    _, vh = video_size(a.src)
    margin = 4 * max(a.line_h, 20)
    top = min(margin, cy)
    bottom = min(margin, vh - (cy + ch))
    cy, ch, inner = cy - top, ch + top + bottom, (top, top + ch)
    templates = [cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2GRAY) for p in a.blur_template]
    boxes = [tuple(int(v) for v in b.split(",")) for b in a.blur_box]
    boxes = [(x0, y0 + inner[0], x1, y1 + inner[0]) for x0, y0, x1, y1 in boxes]   # crop -> strip pixels
    vf = f"crop={cw}:{ch}:{cx}:{cy},setpts=(PTS-STARTPTS)/{a.speed},fps={FPS}"
    dec = subprocess.Popen([ffmpeg_bin(), "-hide_banner", "-loglevel", "error", "-ss", str(a.start), "-t",
                            str(a.dur), "-i", a.src, "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                           stdout=subprocess.PIPE)
    frames, size = [], cw * ch * 3
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        frames.append(np.frombuffer(buf, np.uint8).reshape(ch, cw, 3).copy())
    dec.wait()
    if not frames:
        sys.exit("No frames decoded: check --start, --dur and --crop.")
    tag = a.tag if a.tag is not None else ("sped up" if a.speed > 1.01 else None)
    base = base_frame(a.caption, a.sub)
    enc = encoder(Path(a.out))
    blurred_lines, counts = 0, []
    for i, rgb in enumerate(frames):
        rgb, nb = blur_lines(rgb, templates, a.threshold, boxes, extra_below=a.wrap_lines * a.line_h)
        rgb = rgb[inner[0]:inner[1]]
        blurred_lines += nb
        counts.append(nb)
        frame = place_panel(base.copy(), Image.fromarray(rgb), tag)
        enc.stdin.write(np.asarray(fade(frame, i, len(frames))).tobytes())
        if a.check_dir and i in (0, len(frames) // 2, len(frames) - 1):
            Path(a.check_dir).mkdir(parents=True, exist_ok=True)
            frame.save(Path(a.check_dir) / f"{Path(a.out).stem}_{i:03d}.png")
    enc.stdin.close()
    enc.wait()
    print(f"{a.out}: {len(frames)} frames, {len(frames) / FPS:.2f} s, {blurred_lines} line blurs in all")
    if templates:
        dips = [i for i in range(1, len(counts) - 1) if counts[i] < min(counts[i - 1], counts[i + 1])]
        print(f"  blurred lines per frame: min {min(counts)}, max {max(counts)}; "
              f"frames with fewer than both neighbours (check them): {dips[:20] or 'none'}")


def wrap(draw, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if draw.textlength(trial, font=f) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    return lines + [cur] if cur else lines


def render_card(data):
    """A review comment as a card: header, the verdict line, a few real lines of the comment, merged."""
    cw = 1500
    card = Image.new("RGB", (cw, 900), (255, 255, 255))
    d = ImageDraw.Draw(card)
    border, text, muted = (208, 213, 221), (31, 35, 40), (87, 96, 106)
    y = 34
    for line in wrap(d, data["title"], font(SANS_BOLD, 30), cw - 80):
        d.text((40, y + 26), line, font=font(SANS_BOLD, 30), fill=text, anchor="ls")
        y += 42
    y += 12
    d.text((40, y + 22), data["subtitle"], font=font(SANS, 22), fill=muted, anchor="ls")
    y += 50
    d.line([(0, y), (cw, y)], fill=border, width=2)
    y += 30
    mono = font(MONO, 30)
    # the verdict line, with PASS in a mint chip (the "Matches" colours of the banner)
    head, verdict = data["verdict_line"].rsplit(" ", 1)
    d.text((40, y + 30), head + " ", font=mono, fill=text, anchor="ls")
    vx = 40 + d.textlength(head + " ", font=mono)
    vw = d.textlength(verdict, font=mono)
    d.rounded_rectangle([vx - 10, y - 2, vx + vw + 10, y + 42], 10, fill=(213, 242, 225), outline=(143, 209, 169), width=2)
    d.text((vx, y + 30), verdict, font=mono, fill=(31, 107, 69), anchor="ls")
    y += 70
    body = font(SANS, 25)
    for para in data["lines"]:
        for line in wrap(d, para, body, cw - 80):
            d.text((40, y + 26), line, font=body, fill=text, anchor="ls")
            y += 36
        y += 14
    y += 10
    d.line([(0, y), (cw, y)], fill=border, width=2)
    y += 28
    mw = d.textlength("Merged", font=font(SANS_BOLD, 24)) + 44
    d.rounded_rectangle([40, y, 40 + mw, y + 44], 22, fill=(130, 80, 223))
    d.text((40 + mw / 2, y + 22), "Merged", font=font(SANS_BOLD, 24), fill=WHITE, anchor="mm")
    d.text((40 + mw + 18, y + 22), data["merged_line"], font=font(SANS, 24), fill=muted, anchor="lm")
    y += 44 + 34
    return card.crop((0, 0, cw, y))


def cmd_card(a):
    data = json.loads(Path(a.json).read_text(encoding="utf-8"))
    card = render_card(data)
    base = base_frame(a.caption, a.sub)
    n = round(a.dur * FPS)
    enc = encoder(Path(a.out))
    for i in range(n):
        z = 1.0 + 0.04 * i / max(1, n - 1)          # a slow push-in
        c = card.resize((round(card.width * z), round(card.height * z)), Image.LANCZOS)
        frame = base.copy()
        scale = min(PANEL_MAX_W / card.width, PANEL_MAX_H / card.height, 1.0)
        c = c.resize((round(c.width * scale), round(c.height * scale)), Image.LANCZOS)
        x, y = (W - c.width) // 2, PANEL_TOP + (PANEL_MAX_H - c.height) // 2
        shadow = Image.new("L", (W, H), 0)
        ImageDraw.Draw(shadow).rounded_rectangle([x, y + 10, x + c.width, y + c.height + 10], 18, fill=110)
        frame.paste(Image.new("RGB", (W, H), (8, 12, 32)), (0, 0), shadow.filter(ImageFilter.GaussianBlur(18)))
        frame.paste(c, (x, y), rounded_mask(c.size, 18))
        enc.stdin.write(np.asarray(fade(frame, i, n)).tobytes())
        if a.check_dir and i in (0, n - 1):
            Path(a.check_dir).mkdir(parents=True, exist_ok=True)
            frame.save(Path(a.check_dir) / f"{Path(a.out).stem}_{i:03d}.png")
    enc.stdin.close()
    enc.wait()
    print(f"{a.out}: {n} frames, {n / FPS:.2f} s")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("clip")
    c.add_argument("--src", required=True)
    c.add_argument("--start", type=float, required=True)
    c.add_argument("--dur", type=float, required=True, help="seconds of the source to use")
    c.add_argument("--speed", type=float, default=1.0)
    c.add_argument("--crop", required=True, help="x,y,w,h in source pixels")
    c.add_argument("--blur-template", action="append", default=[])
    c.add_argument("--blur-box", action="append", default=[], help="x0,y0,x1,y1 in crop pixels")
    c.add_argument("--threshold", type=float, default=0.75)
    c.add_argument("--wrap-lines", type=int, default=0, help="also blur this many lines under a match")
    c.add_argument("--line-h", type=int, default=0, help="the terminal's line height in source pixels")
    c.add_argument("--tag", default=None, help='corner tag; default "sped up" when --speed > 1')
    c.add_argument("--caption", required=True)
    c.add_argument("--sub", default="")
    c.add_argument("--out", required=True)
    c.add_argument("--check-dir", default=None, help="save the first, middle and last frames here")
    k = sub.add_parser("card")
    k.add_argument("--json", required=True)
    k.add_argument("--dur", type=float, default=5.0)
    k.add_argument("--caption", required=True)
    k.add_argument("--sub", default="")
    k.add_argument("--out", required=True)
    k.add_argument("--check-dir", default=None)
    a = ap.parse_args()
    cmd_clip(a) if a.cmd == "clip" else cmd_card(a)


if __name__ == "__main__":
    main()
