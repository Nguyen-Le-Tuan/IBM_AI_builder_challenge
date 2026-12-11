"""Cut the product takes from Le Tuan's screen recordings (rec/r1.mp4 ... r5.mp4, 2560x1440).

    python3 ~/iehl-video/build/takes.py [a1 a4 b5 c6 stills]

a1  block 1: the mosquito post on r/science, clean (r5 at 0.3 s), with a slow push-in
a4  block 4 (Take A): Le Tuan's SECOND check of the mosquito post (r5 52.8-91.2 s): select,
    Check, the wait (sped up), the highlights, the card on "insects", then a slow push-in on the card
b5  block 5 (Take B): X post 1, no link (r1 1.6-27.3 s): select, Check, the study panel, pick, the card
c6  block 6: the panel's unpickable study ("No abstract to compare with"), then the selected words
stills  the slide and page stills, blurred, into shots/final/

Names, handles and avatars are pixelated and blurred in every frame (static boxes: the pages do not
scroll in these segments). The D-037 line is added by assemble.py for blocks marked "real".
Real-post footage stays in ~/iehl-video and never goes into the repo (D-037 (b)).
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
from scenes import Enc, INK, W, H, FPS, FF, VID, font, ease, ramp, panel_on, fade_ink  # noqa: E402

REC = VID / "rec"
SHOTS = VID / "shots/final"

# Boxes to hide, in full-frame (2560x1440) pixels: x0, y0, x1, y1
R5_BLUR = [(756, 262, 1104, 300)]                      # u/<poster> and the poster's flair
R1_BLUR = [(845, 190, 1064, 260),                       # poster's avatar, name, handle
           (1684, 274, 2016, 402),                      # "Relevant people": avatar, name, handle, bio
           (846, 1178, 912, 1246),                      # the test account's avatar by "Post your reply"
           (484, 1342, 806, 1412),                      # the test account's name and handle
           (846, 1370, 1626, 1412)]                     # "Discover more": another person's post
R5_CROP = (560, 200, 1600, 900)
R1_CROP = (296, 140, 2258, 1270)


def hide(img, boxes):
    """Pixelate, then blur, each box (in img's own pixels)."""
    for x0, y0, x1, y1 in boxes:
        x0, y0, x1, y1 = (max(0, round(v)) for v in (x0, y0, x1, y1))
        x1, y1 = min(img.width, x1), min(img.height, y1)
        if x1 - x0 < 2 or y1 - y0 < 2:
            continue
        r = img.crop((x0, y0, x1, y1))
        small = r.resize((max(1, r.width // 14), max(1, r.height // 14)), Image.BILINEAR)
        r = small.resize(r.size, Image.NEAREST).filter(ImageFilter.GaussianBlur(6))
        img.paste(r, (x0, y0))
    return img


def frames(src, t0, t1):
    """Full-resolution frames of src between t0 and t1, at 30 fps."""
    p = subprocess.Popen([FF, "-hide_banner", "-loglevel", "error", "-ss", f"{t0:.3f}", "-i", str(src),
                          "-t", f"{t1 - t0:.3f}", "-vf", f"fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    size = 2560 * 1440 * 3
    while True:
        b = p.stdout.read(size)
        if len(b) < size:
            break
        yield Image.frombuffer("RGB", (2560, 1440), b, "raw", "RGB", 0, 1)
    p.wait()


def still(src, t):
    b = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(src), "-frames:v", "1",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return Image.frombuffer("RGB", (2560, 1440), b, "raw", "RGB", 0, 1).copy()


def view(full, crop, blur):
    """Hide the boxes in full-frame pixels, then cut `crop` (x, y, w, h) and scale it to 1920x1080."""
    x, y, w, h = crop
    full = hide(full.copy(), blur)
    return full.crop((round(x), round(y), round(x + w), round(y + h))).resize((W, H), Image.LANCZOS)


def lerp_crop(a, b, k):
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(4))


def sped_tag(img):
    d = ImageDraw.Draw(img)
    f = font(24, True)
    tw = d.textlength("sped up", font=f)
    d.rounded_rectangle([W - tw - 70, 22, W - 24, 64], 21, fill=(15, 21, 51))
    d.text((W - 47, 43), "sped up", font=f, fill=(255, 255, 255), anchor="rm")
    return img


def segment(enc, src, t0, t1, crop, blur, speed=1.0, crop_to=None, ease_from=None, ease_to=None, tag=False):
    """Write src[t0:t1] at `speed`. With crop_to, the crop moves from crop to crop_to between the
    times ease_from and ease_to (source seconds)."""
    ease_from = t0 if ease_from is None else ease_from
    ease_to = t1 if ease_to is None else ease_to
    acc = 0.0
    for i, fr in enumerate(frames(src, t0, t1)):
        acc += 1.0
        if acc < speed and i > 0:
            continue
        acc -= speed
        t = t0 + i / FPS
        c = lerp_crop(crop, crop_to, ramp(t, ease_from, ease_to)) if crop_to else crop
        out = view(fr, c, blur)
        enc.put(sped_tag(out) if tag else out)
    return fr


def push(enc, full, crop, crop_to, dur, blur, fade_in=0):
    """A held frame with a slow push-in (and an optional fade in from Ink, in frames)."""
    full = hide(full.copy(), blur)
    n = round(dur * FPS)
    for i in range(n):
        c = lerp_crop(crop, crop_to, ease(i / max(1, n - 1)))
        fr = full.crop(tuple(round(v) for v in (c[0], c[1], c[0] + c[2], c[1] + c[3]))).resize((W, H), Image.LANCZOS)
        enc.put(fade_ink(fr, (i + 1) / fade_in) if fade_in and i < fade_in else fr)


def a1():
    """Block 1: the post as anyone would meet it in the feed: clean, before any check."""
    e = Enc("a1_post")
    full = still(REC / "r5.mp4", 0.3)
    push(e, full, R5_CROP, (650, 228, 1220, 686), 15.0, R5_BLUR, fade_in=15)
    e.close()


def a4():
    """Block 4, Take A: the second check of the mosquito post."""
    src = REC / "r5.mp4"
    e = Enc("a4_takeA")
    segment(e, src, 52.6, 55.2, R5_CROP, R5_BLUR)                             # select, the pill, Check
    segment(e, src, 55.2, 78.9, R5_CROP, R5_BLUR, speed=8.0, tag=True)        # the wait, sped up
    card = (470, 420, 1209, 680)                                              # "insects" and its card
    segment(e, src, 78.9, 88.6, R5_CROP, R5_BLUR, crop_to=card, ease_from=83.5, ease_to=88.5)  # the card flickers at 89.3
    last = still(src, 88.0)
    push(e, last, card, (585, 470, 969, 545), 14.0, R5_BLUR)                  # to POST | SOURCE and the reason; long enough for any voice
    e.close()


def b5():
    """Block 5, Take B: X post 1 has no link; the panel finds studies; Le Tuan picks one."""
    src = REC / "r1.mp4"
    e = Enc("b5_takeB")
    segment(e, src, 1.9, 6.0, R1_CROP, R1_BLUR)                               # select, Check (clicks 1.95, 5.75)
    segment(e, src, 6.0, 10.3, R1_CROP, R1_BLUR, speed=3.0, tag=True)         # searching
    segment(e, src, 10.3, 15.4, R1_CROP, R1_BLUR)                             # the studies, the pick (13.55), Check against (15.15)
    segment(e, src, 15.4, 20.3, R1_CROP, R1_BLUR, speed=3.0, tag=True)        # checking
    card = (820, 180, 1100, 619)                                              # the highlight and its card
    segment(e, src, 20.3, 27.3, R1_CROP, R1_BLUR, crop_to=card, ease_from=22.0, ease_to=25.5)
    last = still(src, 27.0)
    push(e, last, card, (860, 302, 850, 478), 8.0, R1_BLUR)
    e.close()
    (VID / "clips/b5_takeB.clicks.json").write_text(json.dumps([0.05, 3.85, 8.78, 10.38]))


def c6():
    """Block 6: honest (a study it cannot read is shown, not guessed at), then private (only the
    words you select)."""
    e = Enc("c6_honest")
    p1 = still(REC / "r1.mp4", 12.0)
    panel = p1.crop((2036, 540, 2506, 900))                                  # an available study, then one with no abstract
    sel = hide(still(REC / "r5.mp4", 54.3), R5_BLUR).crop((690, 292, 1812, 582))  # the selected words and the pill
    n1, n2, fade = round(7.5 * FPS), round(8.5 * FPS), 12

    def f1(i):
        z = 1.0 + 0.06 * ease(i / n1)
        im = panel.resize((round(panel.width * z), round(panel.height * z)), Image.LANCZOS)
        return panel_on(Image.new("RGB", (W, H), INK), im, box=(160, 110, 1600, 800))

    def f2(i):
        z = 1.0 + 0.05 * ease(i / n2)
        im = sel.resize((round(sel.width * z), round(sel.height * z)), Image.LANCZOS)
        return panel_on(Image.new("RGB", (W, H), INK), im, box=(110, 200, 1700, 640))

    for i in range(n1):
        fr = f1(i)
        if i >= n1 - fade:
            fr = Image.blend(fr, f2(0), (i - (n1 - fade)) / fade)
        e.put(fade_ink(fr, min(1, (i + 1) / 8)))
    for i in range(n2):
        e.put(f2(i))
    e.close()


def stills():
    """Stills for the slides (build/slides/img/) and the page pictures, all blurred."""
    SHOTS.mkdir(parents=True, exist_ok=True)
    r1, r5 = REC / "r1.mp4", REC / "r5.mp4"
    out = {
        "r5_select.png":  (r5, 54.3, R5_BLUR, (640, 236, 1220, 360)),    # the selected title + Check pill
        "r5_card.png":    (r5, 88.0, R5_BLUR, (560, 200, 1600, 900)),    # highlights + the "insects" card
        "r5_cardclose.png": (r5, 88.0, R5_BLUR, (580, 400, 1000, 715)),  # the card, close
        "r1_select.png":  (r1, 5.2, R1_BLUR, (820, 180, 840, 400)),      # X post 1 selected + pill
        "r1_panel.png":   (r1, 14.6, R1_BLUR, (2020, 205, 510, 1205)),   # the panel, first study picked
        "r1_card.png":    (r1, 24.0, R1_BLUR, (830, 180, 720, 600)),     # the card on X post 1
        "r1_full.png":    (r1, 14.6, R1_BLUR, R1_CROP),
    }
    for name, (src, t, blur, (x, y, w, h)) in out.items():
        im = hide(still(src, t), blur).crop((x, y, x + w, y + h))
        im.save(SHOTS / name)
        print(name, im.size)


ALL = {"a1": a1, "a4": a4, "b5": b5, "c6": c6, "stills": stills}



# ---------------------------------------------------------------- Take A, v2: the camera follows the hand
# The recording has no pointer (GNOME's recorder hid it), so a pointer is drawn where Le Tuan's real
# actions happened (the drag across the title, the Check button, the word "insects", "Open evidence"),
# with a ring at each click. Beats are timed to his words in voice/04_words.json.
import json  # noqa: E402

MARKER = (242, 185, 59)


def _pointer(scale=1.0):
    s = 3
    pts = [(0, 0), (0, 25), (6.5, 19.5), (11, 29.5), (15, 27.5), (10.5, 18), (18, 18)]
    im = Image.new("RGBA", (round(26 * scale * s), round(36 * scale * s)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = [((x + 2) * scale * s, (y + 2) * scale * s) for x, y in pts]
    d.polygon(p, fill=(255, 255, 255, 255), outline=(20, 20, 20, 255), width=round(1.6 * scale * s))
    return im.resize((im.width // s, im.height // s), Image.LANCZOS)


POINTER = _pointer(1.45)


def keyed(keys, t, f=lambda a, b, k: a + (b - a) * k, smooth=True):
    """Value at time t from [(t0, v0), (t1, v1), ...]; linear or eased between keys, held outside."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0) if t1 > t0 else 1.0
            return f(v0, v1, ease(k) if smooth else k)
    return keys[-1][1]


def tup(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def follow(name, src, dur, s_keys, crop_keys, ptr_keys, clicks, blur, tag_span=None, cut_keys=None):
    """Render `dur` seconds: source time from s_keys (linear), crop from crop_keys (eased), pointer
    from ptr_keys (eased; None hides it), rings and click sounds at `clicks` (output seconds)."""
    e = Enc(name)
    dec = frames(src, s_keys[0][1], max(v for _, v in s_keys) + 0.2)
    cur, cur_t, shown = None, -1.0, None
    for i in range(round(dur * FPS)):
        t = i / FPS
        s = keyed(s_keys, t, smooth=False)
        while cur is None or cur_t + 0.5 / FPS < s:
            try:
                fr = next(dec)
            except StopIteration:
                break
            cur, cur_t, shown = fr, (cur_t + 1.0 / FPS if cur is not None else s_keys[0][1]), None
        if shown is None:
            shown = hide(cur.copy(), blur)
        c = keyed(crop_keys, t, tup)
        out = shown.crop(tuple(round(v) for v in (c[0], c[1], c[0] + c[2], c[1] + c[3]))).resize((W, H), Image.LANCZOS)
        sx = W / c[2]
        p = keyed(ptr_keys, t, lambda a, b, k: None if a is None or b is None else tup(a, b, k))
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for tc in clicks:
            if tc <= t < tc + 0.5 and p is not None:
                k = (t - tc) / 0.5
                r = 10 + 46 * ease(k)
                ox, oy = (p[0] - c[0]) * sx, (p[1] - c[1]) * sx
                d.ellipse([ox - r, oy - r, ox + r, oy + r], outline=MARKER + (round(235 * (1 - k)),), width=6)
        if p is not None:
            ov.alpha_composite(POINTER, (round((p[0] - c[0]) * sx), round((p[1] - c[1]) * sx)))
        out = Image.alpha_composite(out.convert("RGBA"), ov).convert("RGB")
        if tag_span and tag_span[0] <= t < tag_span[1]:
            sped_tag(out)
        e.put(out)
    e.close()
    (CLIPS_DIR / f"{name}.clicks.json").write_text(json.dumps(clicks))


CLIPS_DIR = VID / "clips"


def a4v2():
    w = json.loads((VID / "voice/04_words.json").read_text())

    def at(word, after=0.0):
        for x in w:
            if x["s"] >= after and x["w"].lower().strip(".,:;!?").startswith(word):
                return 0.25 + x["s"]
        raise SystemExit(f"no word {word!r} in 04_words.json")

    T_hl, T_chk = at("highlight"), at("check")
    T_light, T_rest = at("light"), at("rest")
    T_post = at("what", after=T_rest - 0.25 + 2.0)
    T_add, T_open = at("additionally"), at("open", after=at("additionally") - 0.25)
    dur = 0.25 + 38.6 + 0.35 + 1.0
    WIDE, TITLE = (560, 200, 1600, 900), (640, 230, 1220, 686)
    PILL, CARD, POSTSRC = (470, 300, 900, 506), (470, 420, 1209, 680), (585, 470, 969, 545)
    GUARD0, GUARD1 = (600, 420, 1400, 788), (700, 600, 1000, 563)
    start, end_t, check_t = (707, 318), (1533, 492), (775, 543)
    insects, open_ev = (833, 447), (705, 1059)
    t_drag0 = T_hl - 0.15
    t_wait0 = T_chk + 0.8
    t_wait1 = max(t_wait0 + 1.2, T_light - 0.6)
    t_hl1 = t_wait1 + 2.0
    s_keys = [(0, 52.6), (t_drag0, 52.6), (t_drag0 + 0.001, 53.2), (t_drag0 + 1.1, 53.85), (t_drag0 + 1.55, 54.4), (T_chk, 54.4),
              (t_wait0, 55.2), (t_wait1, 78.9), (t_hl1, 80.9), (T_rest, 80.9), (T_rest + 7.6, 88.5),
              (T_open + 0.25, 88.5), (T_open + 0.2501, 94.3), (T_open + 1.45, 95.5), (dur, 95.5)]
    crop_keys = [(0.4, WIDE), (t_drag0 - 0.4, TITLE), (t_drag0 + 1.6, TITLE), (T_chk - 0.3, PILL), (T_chk + 0.4, PILL),
                 (t_wait0 + 0.6, TITLE), (T_rest + 0.5, TITLE), (T_rest + 2.0, CARD), (T_post - 0.2, CARD),
                 (T_post + 1.3, POSTSRC), (T_add, POSTSRC), (T_add + 1.2, CARD), (T_open + 0.25, CARD),
                 (T_open + 0.2501, GUARD0), (dur - 0.5, GUARD1)]
    ptr_keys = [(t_drag0 - 1.0, None), (t_drag0 - 0.9, (1150, 720)), (t_drag0, start), (t_drag0 + 1.1, end_t),
                (T_chk - 0.9, end_t), (T_chk - 0.1, check_t), (T_rest - 0.9, check_t), (T_rest - 0.05, insects),
                (T_open - 1.1, insects), (T_open - 0.15, open_ev), (T_open + 0.25, open_ev), (T_open + 0.2501, None)]
    clicks = [round(t_drag0, 2), round(T_chk, 2), round(T_open, 2)]
    print("beats:", {k: round(v, 2) for k, v in dict(T_hl=T_hl, T_chk=T_chk, T_light=T_light, T_rest=T_rest,
                                                       T_post=T_post, T_open=T_open).items()})
    follow("a4_takeA", REC / "r5.mp4", dur, s_keys, crop_keys, ptr_keys, clicks, R5_BLUR,
           tag_span=(t_wait0, t_wait1))


ALL["a4v2"] = a4v2


if __name__ == "__main__":
    for name in (sys.argv[1:] or list(ALL)):
        ALL[name]()
