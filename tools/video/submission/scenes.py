"""Render the SourceMark video's own scene clips (1920x1080, 30 fps) into ~/iehl-video/clips/.

    /home/truyen-anh-thach/iehl-demo/.venv-demo/bin/python ~/iehl-video/build/scenes.py [names...]

Scenes: b1_feed (a MOCK feed illustration), b2_words (block 2's animated words), b3_title (the title
frame, then the banner), b8_future (block 8's drawings), b9_end (the end frame), and placeholders
p4_takeA, p5_takeB, p6_card made of the night's MOCK screenshots (each with a "Demo page (MOCK)" pill),
to be replaced by T4's real takes. Ink & Marker tokens; Noto Sans, as in the banner.
"""
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HOME = Path.home()
VID = HOME / "iehl-video"
REPO = HOME / "IBM-night"
CLIPS = VID / "clips"
FF = os.environ.get("FFMPEG", str(VID / "build/bin/ffmpeg"))
W, H, FPS = 1920, 1080, 30
INK = (27, 37, 89)
WHITE = (255, 255, 255)
MUTED = (163, 171, 184)
INK_SOFT = (175, 192, 255)
BG = (244, 246, 248)
FD = Path("/usr/share/fonts/truetype/noto")


def font(size, bold=False):
    return ImageFont.truetype(str(FD / ("NotoSans-Bold.ttf" if bold else "NotoSans-Regular.ttf")), size)


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def ramp(t, a, b):
    return ease((t - a) / (b - a)) if b > a else float(t >= b)


class Enc:
    def __init__(self, name):
        CLIPS.mkdir(parents=True, exist_ok=True)
        self.path = CLIPS / f"{name}.mp4"
        self.p = subprocess.Popen([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt",
                                   "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264",
                                   "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", str(self.path)],
                                  stdin=subprocess.PIPE)
        self.n = 0

    def put(self, img):
        self.p.stdin.write(np.asarray(img.convert("RGB")).tobytes())
        self.n += 1

    def close(self):
        self.p.stdin.close()
        self.p.wait()
        print(f"{self.path.name}: {self.n} frames, {self.n / FPS:.1f} s")


def fade_ink(img, k):
    return img if k >= 1 else Image.blend(Image.new("RGB", img.size, INK), img.convert("RGB"), max(0.0, k))


def rounded(img, r):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.width - 1, img.height - 1], r, fill=255)
    return m


def panel_on(frame, panel, box=(80, 70, 1760, 820), pill=None, radius=18):
    """Fit `panel` into box (x, y, maxw, maxh), centred, with shadow and an optional pill."""
    bx, by, mw, mh = box
    s = min(mw / panel.width, mh / panel.height)
    pw, ph = round(panel.width * s), round(panel.height * s)
    p = panel.convert("RGB").resize((pw, ph), Image.LANCZOS)
    x, y = bx + (mw - pw) // 2, by + (mh - ph) // 2
    sh = Image.new("L", frame.size, 0)
    ImageDraw.Draw(sh).rounded_rectangle([x, y + 10, x + pw, y + ph + 10], radius, fill=110)
    frame.paste(Image.new("RGB", frame.size, (8, 12, 32)), (0, 0), sh.filter(ImageFilter.GaussianBlur(18)))
    frame.paste(p, (x, y), rounded(p, radius))
    if pill:
        d = ImageDraw.Draw(frame)
        f = font(24, True)
        tw = d.textlength(pill, font=f)
        d.rounded_rectangle([x + pw - tw - 50, y + 16, x + pw - 16, y + 58], 21, fill=(15, 21, 51))
        d.text((x + pw - 33, y + 37), pill, font=f, fill=WHITE, anchor="rm")
    return frame


# ---------------------------------------------------------------- block 1: a MOCK feed illustration
FEED_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#F4F6F8;font-family:"Noto Sans",sans-serif;color:#1F2937}
.col{width:880px;margin:0 auto;padding:40px 0 400px}
.post{background:#fff;border:1px solid #E5E7EB;border-radius:20px;padding:26px 30px;margin-bottom:26px;box-shadow:0 4px 16px rgba(16,24,40,.06)}
.who{display:flex;align-items:center;gap:16px;margin-bottom:16px}
.av{width:56px;height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px}
.name{font-weight:700;font-size:22px}.meta{color:#6B7280;font-size:17px}
.txt{font-size:27px;line-height:1.45}
.photo{height:250px;border-radius:14px;margin-top:16px;background:linear-gradient(180deg,#CFE3F7,#E8F1E4)}
.link{border:1px solid #E5E7EB;border-radius:14px;background:#F9FAFB;padding:16px 20px;margin-top:16px}
.dom{font-size:15px;color:#6B7280;letter-spacing:1px}.lt{font-size:21px;font-weight:700;margin-top:4px}
.acts{display:flex;gap:36px;color:#6B7280;font-size:18px;margin-top:16px}
</style></head><body><div class="col">
<div class="post"><div class="who"><div class="av" style="background:#E6E0F8;color:#5B4A9E">HG</div><div><div class="name">Hiking Group</div><div class="meta">3h</div></div></div>
<div class="txt">What a morning on the ridge. Thank you all for coming!</div><div class="photo"></div><div class="acts"><span>Like</span><span>Comment</span><span>Share</span></div></div>
<div class="post" id="cited"><div class="who"><div class="av" style="background:#DCE7F3;color:#3B5275">SD</div><div><div class="name">Science Digest</div><div class="meta">2h · shared a link</div></div></div>
<div class="txt">Scientists say coffee prevents Alzheimer's. A new study shows it!</div>
<div class="link"><div class="dom">JOURNAL.EXAMPLE</div><div class="lt">Caffeine intake and amyloid pathology in aged mice</div></div>
<div class="acts"><span>Like</span><span>Comment</span><span>Share</span></div></div>
<div class="post"><div class="who"><div class="av" style="background:#D5F2E1;color:#1F6B45">BC</div><div><div class="name">Book Club</div><div class="meta">5h</div></div></div>
<div class="txt">Next month we read something short. Ideas welcome.</div><div class="acts"><span>Like</span><span>Comment</span><span>Share</span></div></div>
</div></body></html>"""


def shot_html(html, path, width=1920, height=1080, selector=None, transparent=False, full=False, scale=1, box_of=None):
    from playwright.sync_api import sync_playwright
    tmp = VID / "build" / "_tmp.html"
    tmp.write_text(html, encoding="utf-8")
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": width, "height": height}, device_scale_factor=scale)
        pg.goto(tmp.as_uri())
        out = []
        if box_of:
            out.append(pg.query_selector(box_of).bounding_box())
        if selector:
            for i, el in enumerate(pg.query_selector_all(selector)):
                q = Path(str(path).replace("{i}", str(i)))
                el.screenshot(path=str(q), omit_background=transparent)
                out.append(q)
        else:
            pg.screenshot(path=str(path), full_page=full, omit_background=transparent)
            out.append(Path(path))
        b.close()
    tmp.unlink()
    return out


def b1_feed(dur=15.0):
    src = VID / "build" / "feed_mock.png"
    res = shot_html(FEED_HTML.replace("width:880px", "width:980px"), src, width=1920, height=1080, full=True,
                    scale=2, box_of="#cited")
    cited = res[0]
    feed = Image.open(src).convert("RGB")            # 2x pixels
    e = Enc("b1_feed")
    n = round(dur * FPS)
    cy_end = (cited["y"] + cited["height"] / 2)        # CSS px
    for i in range(n):
        t = i / FPS
        s1 = ramp(t, 0.8, 6.0)                         # scroll until the cited post is centred
        z = 1.25 + 0.5 * ramp(t, 6.0, 12.5)            # then push in on it
        cy = H / 2 + (cy_end - H / 2) * s1
        cw, ch = W / z, H / z
        box = (W / 2 - cw / 2, cy - ch / 2, W / 2 + cw / 2, cy + ch / 2)
        fr = feed.crop(tuple(round(v * 2) for v in box)).resize((W, H), Image.LANCZOS)
        d = ImageDraw.Draw(fr)
        d.rounded_rectangle([1640, 30, 1890, 74], 22, fill=(27, 37, 89))
        d.text((1765, 52), "Illustration (MOCK)", font=font(20, True), fill=WHITE, anchor="mm")
        e.put(fade_ink(fr, min(1, (i + 1) / 12, (n - i) / 8)))
    e.close()


# ---------------------------------------------------------------- block 2: the words shift
def layer_draw(fr, opacity, paint):
    """Paint on a transparent layer, then composite it with the given opacity (0..1)."""
    if opacity <= 0:
        return
    lay = Image.new("RGBA", fr.size, (0, 0, 0, 0))
    paint(ImageDraw.Draw(lay))
    if opacity < 1:
        lay.putalpha(lay.getchannel("A").point(lambda v: round(v * opacity)))
    fr.alpha_composite(lay)


def b2_words(dur=15.0):
    e = Enc("b2_words")
    n = round(dur * FPS)
    size = 70
    f = font(size)
    probe = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    while probe.textlength("Drinking coffee was linked to a lower risk in mice.", font=f) > 1600:
        size -= 2
        f = font(size)
    sp = probe.textlength(" ", font=f)
    wid = lambda s: probe.textlength(s, font=f)
    lab = font(26, True)
    base = 560
    top, bot = base - size * 0.95, base + size * 0.30
    for i in range(n):
        t = i / FPS
        a = ramp(t, 0.2, 1.0)            # fade in
        out_ = ramp(t, 4.0, 4.6)         # "was linked to" fades out in place
        m = ramp(t, 4.55, 5.0)           # then the slot closes to the new width
        in_ = ramp(t, 4.95, 5.5)         # then "causes" fades in
        g = ramp(t, 7.0, 8.0)            # "in mice" fades away in place
        gc = ramp(t, 7.95, 8.7)          # then the gap closes
        fr = Image.new("RGBA", (W, H), INK + (255,))
        slot = wid("was linked to") * (1 - m) + wid("causes") * m
        mice = (wid("in mice") + sp) * (1 - gc)
        total = wid("Drinking coffee") + sp + slot + sp + wid("a lower risk") + mice + wid(".")
        x0 = (W - total) / 2
        layer_draw(fr, a * (1 - out_), lambda d: d.text((W / 2, 420), "WHAT THE STUDY SAYS", font=lab, fill=MUTED, anchor="ms"))
        layer_draw(fr, a * in_, lambda d: d.text((W / 2, 420), "WHAT THE POST SAYS", font=lab, fill=MUTED, anchor="ms"))
        layer_draw(fr, a, lambda d: d.text((x0, base), "Drinking coffee", font=f, fill=WHITE, anchor="ls"))
        xs = x0 + wid("Drinking coffee") + sp

        def old(d, x=xs):
            d.text((x, base), "was ", font=f, fill=WHITE, anchor="ls")
            lx = x + wid("was ")
            d.rectangle([lx - 4, bot - 6, lx + wid("linked to") + 4, bot - 1], fill=INK_SOFT)
            d.text((lx, base), "linked to", font=f, fill=WHITE, anchor="ls")
        layer_draw(fr, a * (1 - out_), old)

        def new(d, x=xs):
            cx = x + (slot - wid("causes")) / 2
            d.rounded_rectangle([cx - 10, top, cx + wid("causes") + 10, bot], 10, fill=(252, 235, 192))
            d.rectangle([cx - 8, bot - 5, cx + wid("causes") + 8, bot], fill=(232, 196, 104))
            d.text((cx, base), "causes", font=f, fill=(31, 35, 40), anchor="ls")
        layer_draw(fr, a * in_, new)
        xr = xs + slot + sp
        layer_draw(fr, a, lambda d: d.text((xr, base), "a lower risk", font=f, fill=WHITE, anchor="ls"))
        xm = xr + wid("a lower risk") + sp

        def mice_paint(d):
            d.rectangle([xm - 4, bot - 6 + 14 * g, xm + wid("in mice") + 4, bot - 1 + 14 * g], fill=INK_SOFT)
            d.text((xm, base + 14 * g), "in mice", font=f, fill=WHITE, anchor="ls")
        layer_draw(fr, a * (1 - g), mice_paint)
        xd = xr + wid("a lower risk") + mice
        layer_draw(fr, a, lambda d: d.text((xd, base), ".", font=f, fill=WHITE, anchor="ls"))
        layer_draw(fr, a * 0.6, lambda d: d.text((W / 2, 690), "An illustration we wrote (MOCK)", font=font(22), fill=MUTED, anchor="ms"))
        e.put(fade_ink(fr.convert("RGB"), min(1, (n - i) / 8)))
    e.close()


# ---------------------------------------------------------------- block 3: title, then the banner
def b3_title(dur=12.0):
    title = Image.open(REPO / "assets/video-title.png").convert("RGB")
    banner = Image.open(REPO / "assets/hero-banner.png").convert("RGB")
    bframe = Image.new("RGB", (W, H), BG)
    bw = W
    bh = round(banner.height * bw / banner.width)
    bframe.paste(banner.resize((bw, bh), Image.LANCZOS), (0, (H - bh) // 2 - 40))
    e = Enc("b3_title")
    n = round(dur * FPS)
    for i in range(n):
        t = i / FPS
        k = ramp(t, dur * 0.45, dur * 0.45 + 0.8)
        fr = Image.blend(title, bframe, k) if 0 < k < 1 else (title if k == 0 else bframe)
        e.put(fade_ink(fr, min(1, (i + 1) / 10)))
    e.close()


# ---------------------------------------------------------------- block 8: the future, drawn
ICON = {
    "News articles": '<rect x="10" y="8" width="44" height="48" rx="5"/><rect x="17" y="16" width="14" height="12" rx="2"/><line x1="36" y1="18" x2="47" y2="18"/><line x1="36" y1="25" x2="47" y2="25"/><rect class="hl" style="fill:#F2D58A" x="15" y="33" width="34" height="6" rx="2"/><line x1="17" y1="36" x2="47" y2="36"/><line x1="17" y1="45" x2="40" y2="45"/>',
    "Newsletters": '<rect x="8" y="14" width="48" height="36" rx="5"/><polyline points="9,16 32,34 55,16"/><rect class="hl" style="fill:#8FD1A9" x="18" y="40" width="22" height="6" rx="2"/>',
    "Video captions": '<rect x="6" y="10" width="52" height="36" rx="5"/><polygon style="fill:#fff;stroke:none" points="27,19 39,27 27,35"/><rect class="hl" style="fill:#B9AEE9" x="14" y="50" width="36" height="7" rx="2"/><line x1="17" y1="53.5" x2="47" y2="53.5"/>',
    "The classroom": '<rect x="8" y="8" width="48" height="32" rx="4"/><line x1="20" y1="40" x2="14" y2="56"/><line x1="44" y1="40" x2="50" y2="56"/><rect class="hl" style="fill:#F2D58A" x="14" y="16" width="26" height="6" rx="2"/><line x1="16" y1="19" x2="38" y2="19"/><line x1="16" y1="29" x2="46" y2="29"/>',
    "The clinic": '<rect x="10" y="10" width="44" height="44" rx="10"/><path d="M32 21v22M21 32h22"/><rect class="hl" style="fill:#8FD1A9" x="18" y="47" width="28" height="5" rx="2"/>',
    "The family chat": '<path d="M8 14h30a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H20l-8 7v-7H8a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z"/><path d="M48 28h8a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5h-2v6l-7-6H34a5 5 0 0 1-5-5v-3"/><rect class="hl" style="fill:#EE9A8C" x="10" y="21" width="24" height="6" rx="2"/>',
}


def b8_future(dur=23.0):
    tiles = "".join(f'<div class="t"><svg width="130" height="130" viewBox="0 0 64 64" fill="none" stroke="#fff" '
                    f'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">{svg}</svg><div>{name}</div></div>'
                    for name, svg in ICON.items())
    html = ('<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:transparent;'
            'font-family:"Noto Sans",sans-serif}.g{display:flex;flex-wrap:wrap;gap:30px;width:1300px;padding:20px}'
            '.t{width:400px;height:300px;box-sizing:border-box;border-radius:28px;background:rgba(255,255,255,.08);'
            'border:2px solid rgba(255,255,255,.2);display:flex;flex-direction:column;align-items:center;'
            'justify-content:center;color:#fff;font-size:34px;font-weight:700;gap:18px}.hl{stroke:none}</style></head>'
            f'<body><div class="g">{tiles}</div></body></html>')
    paths = shot_html(html, VID / "build" / "tile_{i}.png", width=1400, height=800, selector=".t", transparent=True)
    imgs = [Image.open(p).convert("RGBA") for p in paths]
    logo = Image.open(REPO / "assets/logo-1024.png").convert("RGBA").resize((64, 64), Image.LANCZOS)
    starts = [0.10, 0.18, 0.26, 0.42, 0.56, 0.70]
    e = Enc("b8_future")
    n = round(dur * FPS)
    tw, th = imgs[0].size
    gx, gy = (W - (3 * tw + 2 * 40)) // 2, 150
    for i in range(n):
        t = i / FPS
        fr = Image.new("RGBA", (W, H), INK + (255,))
        dim = 1 - 0.45 * ramp(t, dur * 0.86, dur * 0.86 + 0.8)
        for j, im in enumerate(imgs):
            k = ramp(t, dur * starts[j], dur * starts[j] + 0.7)
            if k <= 0:
                continue
            x = gx + (j % 3) * (tw + 40)
            y = gy + (j // 3) * (th + 40) + round(18 * (1 - k))
            layer = im.copy()
            layer.putalpha(im.getchannel("A").point(lambda v: round(v * k * dim)))
            fr.alpha_composite(layer, (x, y))
        k = ramp(t, dur * 0.86, dur * 0.86 + 0.8)
        if k > 0:
            d = ImageDraw.Draw(fr)
            lg = logo.copy()
            lg.putalpha(logo.getchannel("A").point(lambda v: round(v * k)))
            label = "SourceMark"
            f = font(40, True)
            lw = 64 + 18 + d.textlength(label, font=f)
            x0 = (W - lw) / 2
            fr.alpha_composite(lg, (round(x0), 830))
            d.text((x0 + 82, 862), label, font=f, fill=(255, 255, 255, round(255 * k)), anchor="lm")
        e.put(fade_ink(fr.convert("RGB"), min(1, (i + 1) / 10, (n - i) / 8)))
    e.close()
    for p in paths:
        p.unlink()


def b9_end(dur=12.0):
    end = Image.open(REPO / "assets/video-end.png").convert("RGB")
    e = Enc("b9_end")
    n = round(dur * FPS)
    for i in range(n):
        e.put(fade_ink(end, min(1, (i + 1) / 12, (n - i) / 30)))
    e.close()


# ---------------------------------------------------------------- MOCK placeholders for T4's takes
MOCK = REPO / "docs/handoff/night_2026-12-11"


def slideshow(name, items, dur):
    """items: (image, weight). Each image held with a slow push-in, crossfading into the next."""
    imgs = [(Image.open(p).convert("RGB") if isinstance(p, (str, Path)) else p, w) for p, w in items]
    total_w = sum(w for _, w in imgs)
    e = Enc(name)
    n = round(dur * FPS)
    bounds, acc = [], 0.0
    for _, w in imgs:
        bounds.append((acc, acc + w / total_w * dur))
        acc += w / total_w * dur

    def frame_of(j, t):
        a, b = bounds[j]
        z = 1.0 + 0.05 * ramp(t, a, b)
        im = imgs[j][0]
        im = im.resize((round(im.width * z), round(im.height * z)), Image.LANCZOS)
        return panel_on(Image.new("RGB", (W, H), INK), im, box=(80, 60, 1760, 830), pill="Demo page (MOCK)")

    for i in range(n):
        t = i / FPS
        j = next(k for k, (a, b) in enumerate(bounds) if t < b or k == len(bounds) - 1)
        fr = frame_of(j, t)
        if j + 1 < len(bounds) and t > bounds[j][1] - 0.5:
            fr = Image.blend(fr, frame_of(j + 1, t), ramp(t, bounds[j][1] - 0.5, bounds[j][1]))
        e.put(fade_ink(fr, min(1, (i + 1) / 8, (n - i) / 8)))
    e.close()


def placeholders():
    card = Image.open(REPO / "assets/hero-banner.png").crop((1340, 80, 2450, 680))
    slideshow("p4_takeA", [(MOCK / "u2-toolbar-x-light.png", 1), (MOCK / "u4-highlight-x-light.png", 1), (card, 2)], 38)
    slideshow("p5_takeB", [(MOCK / "u3-searching-x-light.png", 1), (MOCK / "u3-results-x-light.png", 1.4),
                           (MOCK / "u3-picked-x-dark.png", 1.2), (MOCK / "u4-highlight-x-dark.png", 1)], 25)
    slideshow("p6_card", [(card, 1), (Image.open(MOCK / "u3-none-x-light.png").crop((300, 0, 1276, 262)), 1)], 15)


ALL = {"b1_feed": b1_feed, "b2_words": b2_words, "b3_title": b3_title, "b8_future": b8_future,
       "b9_end": b9_end, "placeholders": placeholders}

if __name__ == "__main__":
    for name in (sys.argv[1:] or list(ALL)):
        ALL[name]()
