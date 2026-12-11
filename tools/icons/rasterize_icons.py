"""Rasterize the extension's icons (extension/icons/*.svg -> *.png) with Playwright's Chromium.

Night 2026-12-11 (D-043). Written by Claude Code, not by IBM Bob. Tooling, not product code.
No SVG rasterizer (rsvg-convert, inkscape, convert) was installed on the laptop, so this renders
each SVG at its exact pixel size, with a transparent background, in headless Chromium.

Usage: ~/iehl-demo/.venv-demo/bin/python tools/icons/rasterize_icons.py
"""
import base64
from pathlib import Path

from playwright.sync_api import sync_playwright

ICONS = Path(__file__).resolve().parents[2] / "extension" / "icons"
# Each size has its own drawing; only 128 uses the master.
JOBS = [("icon16.svg", 16, "icon16.png"), ("icon32.svg", 32, "icon32.png"),
        ("icon48.svg", 48, "icon48.png"), ("icon.svg", 128, "icon128.png")]


def main() -> None:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        for svg_name, size, png_name in JOBS:
            data = base64.b64encode((ICONS / svg_name).read_bytes()).decode()
            page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
            page.set_content(
                "<!doctype html><html><body style='margin:0;background:transparent'>"
                f"<img src='data:image/svg+xml;base64,{data}' width='{size}' height='{size}' style='display:block'>"
                "</body></html>")
            page.wait_for_load_state("load")
            page.screenshot(path=str(ICONS / png_name), omit_background=True,
                            clip={"x": 0, "y": 0, "width": size, "height": size})
            page.close()
            print(f"{png_name}: {size}x{size}")
        browser.close()


if __name__ == "__main__":
    main()
