"""Slide stills (build/slides/img/) and page pictures (final/) from Le Tuan's recording, blurred.

    python3 ~/iehl-video/build/page_pics.py

Every picture of a real post carries the D-037 line: on the slides, build.py adds it under the
picture (slots.json kind "real"); on the page pictures it is drawn into the image here.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
from takes import still, hide, REC, R1_BLUR, R5_BLUR  # noqa: E402
from scenes import font, VID  # noqa: E402

D037 = "Automated comparison with one source — not a verdict on the post or its author."
IMG = VID / "build/slides/img"
FINAL = VID / "final"
BG, TEXT, MUTED, BORDER = (244, 246, 248), (31, 35, 40), (87, 96, 106), (208, 213, 221)

r1, r5 = REC / "r1.mp4", REC / "r5.mp4"
F = {  # name: (source, seconds, blur boxes)
    "r5_sel": (r5, 54.3, R5_BLUR), "r5_card": (r5, 88.0, R5_BLUR),
    "r1_sel": (r1, 5.2, R1_BLUR), "r1_panel": (r1, 14.6, R1_BLUR), "r1_card": (r1, 24.0, R1_BLUR),
    "r1_none": (r1, 12.0, R1_BLUR),
}
frames = {k: hide(still(s, t), b) for k, (s, t, b) in F.items()}


def cut(k, x0, y0, x1, y1):
    return frames[k].crop((x0, y0, x1, y1))


# crops in full-frame (2560x1440) pixels
SLIDES = {
    "s3-toolbar.png": cut("r5_sel", 690, 292, 1812, 582),     # the mosquito post selected, the Check pill
    "s4-step1.png":   cut("r1_sel", 840, 262, 1420, 392),     # X post 1 selected, the Check pill
    "s4-step2.png":   cut("r1_panel", 2022, 208, 2528, 900),  # the panel: studies found, the first one picked
    "s4-step3.png":   cut("r1_card", 845, 262, 1525, 780),    # the highlight and its card
    "s5-card.png":    cut("r5_card", 520, 424, 1700, 1104),   # "insects" and its card
    "s6-panel.png":   cut("r1_panel", 1660, 205, 2530, 797),  # the panel, docked on X, after the search
    "s7-state.png":   None,                                    # a study it cannot read, said plainly (below)
}


def page_pic(img, size, path, pad=28):
    """Fit img on a light card of `size`, with the D-037 line underneath."""
    w, h = size
    band = 64 if w <= 700 else 84
    can = Image.new("RGB", size, BG)
    s = min((w - 2 * pad) / img.width, (h - band - 2 * pad) / img.height)
    im = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x, y = (w - im.width) // 2, pad + (h - band - 2 * pad - im.height) // 2
    d = ImageDraw.Draw(can)
    d.rectangle([x - 1, y - 1, x + im.width, y + im.height], outline=BORDER)
    can.paste(im, (x, y))
    f = font(15 if w <= 700 else 22)
    words, lines, cur = D037.split(), [], ""
    for word in words:
        if d.textlength(f"{cur} {word}".strip(), font=f) > w - 2 * pad and cur:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}".strip()
    lines.append(cur)
    ty = h - band + (band - len(lines) * (f.size + 6)) // 2
    for line in lines:
        d.text((w // 2, ty), line, font=f, fill=MUTED, anchor="mt")
        ty += f.size + 6
    can.save(path, optimize=True)
    print(path.name, can.size, f"{path.stat().st_size / 1e6:.2f} MB")


def wide(img, size=(976, 300), bg=(255, 255, 255)):
    can = Image.new("RGB", size, bg)
    s = min(size[0] / img.width, size[1] / img.height)
    im = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    can.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2))
    return can


SLIDES["s7-state.png"] = wide(cut("r1_none", 2040, 700, 2502, 895))


if __name__ == "__main__":
    slots = json.loads((IMG.parent / "slots.json").read_text())
    for name, im in SLIDES.items():
        im.save(IMG / name)
        slots[name]["kind"] = "real"
        slots[name].pop("swap", None)
        print(name, im.size)
    (IMG.parent / "slots.json").write_text(json.dumps(slots, indent=1) + "\n")
    FINAL.mkdir(exist_ok=True)
    page_pic(cut("r5_sel", 690, 245, 1815, 1130), (600, 600), FINAL / "step1-select.png")
    page_pic(cut("r1_panel", 2022, 208, 2528, 900), (600, 600), FINAL / "step2-source.png")
    page_pic(cut("r5_card", 590, 424, 1170, 1108), (600, 600), FINAL / "step3-card.png")
    page_pic(cut("r5_card", 560, 200, 2160, 1100), (1920, 1180), FINAL / "solution.png", pad=40)
