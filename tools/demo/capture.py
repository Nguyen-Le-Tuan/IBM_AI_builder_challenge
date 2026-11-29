"""Frame grabber for the demo recording (run by record_demo.py as a child process).

Written by Claude (Anthropic). Demo tooling, not product code.

Attaches over CDP (loopback debugging port) to the browser record_demo.py drives, and grabs
device-pixel JPEG frames of one fixture tab (the feed, or with --prefix the source tab that "Open evidence" opens) with Page.captureScreenshot (device pixels, clipped to the visual viewport)
until a stop file appears; it pauses while a PAUSE file exists. Each frame's wall-clock time goes to index.jsonl. It only reads pixels.
"""

from __future__ import annotations

import argparse
import base64
import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

FEED_PREFIX = "http://127.0.0.1:8100/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cdp", required=True)
    ap.add_argument("--dir", type=Path, required=True)
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--height", type=int, default=720)
    ap.add_argument("--scale", type=float, default=1.5)
    ap.add_argument("--quality", type=int, default=92)
    ap.add_argument("--prefix", default=FEED_PREFIX, help="address prefix of the tab to grab (fixture pages only)")
    a = ap.parse_args()
    a.dir.mkdir(parents=True, exist_ok=True)
    stop = a.dir / "STOP"
    idx = (a.dir / "index.jsonl").open("a")
    with sync_playwright() as pw:
        browser = pw.chromium.connect_over_cdp(a.cdp)
        page = None
        while page is None and not stop.exists():
            for ctx in browser.contexts:
                for p in ctx.pages:
                    if p.url.startswith(a.prefix):
                        page = p  # the newest matching tab
            time.sleep(0.05)
        if page is None:
            return
        cdp = page.context.new_cdp_session(page)
        (a.dir / "READY").write_text("1")
        n = 0
        pause = a.dir / "PAUSE"
        clip = {"x": 0, "y": 0, "width": a.width, "height": a.height, "scale": a.scale}
        while not stop.exists():
            if pause.exists():  # the recorder scrolls only while paused (a clip can race a scroll)
                time.sleep(0.01)
                continue
            t0 = time.time()
            try:
                m = cdp.send("Page.getLayoutMetrics")
                vv, cs = m["cssVisualViewport"], m["cssContentSize"]
                clip["x"] = max(0, min(vv["pageX"], cs["width"] - a.width))
                clip["y"] = max(0, min(vv["pageY"], cs["height"] - a.height))
                r = cdp.send("Page.captureScreenshot",
                             {"format": "jpeg", "quality": a.quality, "clip": clip, "captureBeyondViewport": False})
            except Exception:  # noqa: BLE001
                time.sleep(0.05)
                continue
            t1 = time.time()
            n += 1
            f = a.dir / f"f{n:06d}.jpg"
            f.write_bytes(base64.b64decode(r["data"]))
            idx.write(json.dumps({"t": (t0 + t1) / 2, "f": f.name}) + "\n")
            idx.flush()
    idx.close()


if __name__ == "__main__":
    main()
