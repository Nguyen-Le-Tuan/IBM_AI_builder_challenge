"""Does Chromium highlight the quote for the address that "Open evidence" builds? No model check.

Written by Claude (Anthropic). Test tooling, not product code.

Reads stored takes (Annotation JSON of earlier live checks of this job), builds for each verified finding
the address the card's "Open evidence" link carries (iehl.expected_open_href, which test E16 compares with
the real link), opens it, and compares the window with the same page opened without the text fragment.
A quote that is one run of text on the page is highlighted; one that crosses two paragraphs is not
(bug B-08 of the 2026-12-01 report).

  ~/iehl-demo/.venv-demo/bin/python tools/demo/fragment_probe.py --out ~/iehl-demo/out
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iehl  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path.home() / "iehl-demo" / "out")
    a = ap.parse_args()
    out = a.out.expanduser()
    shots = out / "screenshots"
    seen, cases = set(), []
    for take in sorted((out / "takes").glob("*.json")):
        ann = json.loads(take.read_text())
        if not isinstance(ann, dict) or "claims" not in ann:
            continue
        for f in iehl.all_findings(ann):
            url = iehl.source_url_of(ann, f)
            if f.get("source_quote_verified") is not True or not url:
                continue
            href = iehl.expected_open_href(f, url)
            if href in seen or "#:~:text=" not in href:
                continue
            seen.add(href)
            cases.append({"take": take.name, "source_quote": f["source_quote"], "href": href})
    rows = []
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        for k, c in enumerate(cases):
            pg = ctx.new_page()
            pg.goto(c["href"])
            pg.wait_for_load_state("load")
            time.sleep(1.0)
            info = pg.evaluate(iehl.JS_QUOTE_IN_PAGE, c["source_quote"].strip())
            across = pg.evaluate("(q) => document.body.innerText.replace(/\\s+/g, ' ').includes(q.replace(/\\s+/g, ' '))",
                                 c["source_quote"])
            s1 = shots / f"B08-fragment-{k}.png"
            pg.screenshot(path=str(s1))
            y = pg.evaluate("() => scrollY")
            plain = ctx.new_page()
            plain.goto(c["href"].split("#")[0])
            plain.wait_for_load_state("load")
            plain.evaluate("(y) => window.scrollTo(0, y)", y)
            time.sleep(0.5)
            s2 = shots / f"B08-fragment-{k}-plain.png"
            plain.screenshot(path=str(s2))
            diff, changed = iehl.region_changed(s1, s2, {"left": 0, "top": 0, "right": 1440, "bottom": 900}, threshold=0.02)
            rows.append({**c, "one_run_of_text_on_the_page": bool(info.get("found")),
                         "on_the_page_across_blocks": across, "window_pixel_diff": diff,
                         "chromium_highlighted": changed, "screenshots": [str(s1), str(s2)]})
            pg.close()
            plain.close()
        b.close()
    (out / "e2e").mkdir(parents=True, exist_ok=True)
    (out / "e2e" / "fragment_probe.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False))
    for r in rows:
        print(f"one run: {r['one_run_of_text_on_the_page']!s:5}  highlighted: {r['chromium_highlighted']!s:5}  "
              f"diff {r['window_pixel_diff']}  {r['source_quote'][:90]!r}")


if __name__ == "__main__":
    main()
