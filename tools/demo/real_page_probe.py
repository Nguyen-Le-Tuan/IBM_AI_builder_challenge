"""Try the extension on a real public page: select one sentence, name the source, check, report.

Written by Claude (Anthropic). Test tooling, not product code.

Only for public pages that allow an ordinary automated visit (it stops when a page answers with a
block or a bot check; it never tries to get around one). The text of the selected sentence goes to the
backend on 127.0.0.1:8000 and from there to the configured model provider.

  python tools/demo/real_page_probe.py --url <page> --starts "For most adults" --ends "negative effects." \
      --source <source page> --out <out>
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

JS_FIND = r"""
([starts, ends]) => {
  const els = Array.from(document.querySelectorAll('p, li, h1, h2, h3'));
  for (let i = 0; i < els.length; i++) {
    const t = els[i].textContent;
    const a = t.indexOf(starts);
    if (a < 0) continue;
    const b = t.indexOf(ends, a);
    if (b < 0) continue;
    const tag = els[i].localName;
    const idx = Array.from(document.querySelectorAll(tag)).indexOf(els[i]);
    return {tag, idx, start: a, end: b + ends.length, text: t.slice(a, b + ends.length)};
  }
  return null;
}
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--starts", required=True)
    ap.add_argument("--ends", required=True)
    ap.add_argument("--source", default="", help="the source link to give through 'Other source…'; empty: plain Check")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--timeout", type=float, default=120)
    a = ap.parse_args()
    shots = a.out.expanduser() / "screenshots"
    shots.mkdir(parents=True, exist_ok=True)
    res = {"url": a.url, "source_given": a.source}
    with sync_playwright() as pw:
        s = iehl.Session(pw, a.out.expanduser(), viewport=(1280, 720))
        page = s.page
        try:
            r = page.goto(a.url, wait_until="domcontentloaded", timeout=40000)
            page.wait_for_timeout(2000)
            res["status"] = r.status if r else None
            res["title"] = page.title()
            if not r or r.status != 200:
                res["stopped"] = "the page did not answer 200; not continuing"
                print(json.dumps(res, indent=1))
                return
            found = page.evaluate(JS_FIND, [a.starts, a.ends])
            if not found:
                res["stopped"] = "sentence not found on the page"
                print(json.dumps(res, indent=1))
                return
            res["sentence"] = found["text"]
            mouse = iehl.Mouse(page)
            iehl.scroll_into_view(mouse, page, found["tag"], idx=found["idx"], target_frac=0.3)
            iehl.drag_select(mouse, page, found["tag"], idx=found["idx"], start=found["start"], end=found["end"])
            time.sleep(0.5)
            res["selection"] = iehl.selection_text(page)
            b = iehl.check_button(page)
            if not b:
                res["stopped"] = "no Check button"
                print(json.dumps(res, indent=1))
                return
            page.screenshot(path=str(shots / "real-1-selected.png"))
            if a.source:
                c = b["choose"]
                mouse.move((c["left"] + c["right"]) / 2, (c["top"] + c["bottom"]) / 2, steps=15)
                mouse.click(pause=0.6)
                pr = iehl.prompt_state(page)
                res["prompt"] = pr and pr["text"][:160]
                res["prefilled"] = page.evaluate(
                    "() => document.querySelector('[data-ieh-source-prompt]').shadowRoot.querySelector('[data-part=input]').value")
                fld = page.evaluate("""() => { const r = document.querySelector('[data-ieh-source-prompt]').shadowRoot
                    .querySelector('[data-part=input]').getBoundingClientRect(); return {x:(r.left+r.right)/2, y:(r.top+r.bottom)/2}; }""")
                mouse.move(fld["x"], fld["y"], steps=10)
                mouse.click(pause=0.2)
                page.keyboard.press("Control+A")
                page.keyboard.type(a.source, delay=5)
                page.screenshot(path=str(shots / "real-2-prompt.png"))
                page.keyboard.press("Enter")
            else:
                mouse.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, steps=15)
                mouse.click()
            t0 = time.time()
            elapsed, pt, st = iehl.wait_painted_watch_status(page, timeout=a.timeout)
            res["seconds"] = round(time.time() - t0, 1)
            res["status_texts"] = st["texts"]
            res["painted"] = [(i["name"], i["text"]) for i in pt["items"]]
            res["result_line"] = iehl.result_line(page).get("text")
            page.screenshot(path=str(shots / "real-3-result.png"))
            if pt["items"]:
                r0 = pt["items"][0]["rects"][0]
                mouse.move((r0["left"] + r0["right"]) / 2, (r0["top"] + r0["bottom"]) / 2, steps=15)
                c = iehl.wait_card(page, 3.0)
                if c:
                    res["card"] = {k: c[k] for k in ("label", "post_quote", "source_quote", "verdict", "chain", "lost_hop", "note")}
                    res["card_inside_window"] = (iehl.card_box(page) or {}).get("inside_window")
                    res["open_href"] = (c.get("open") or {}).get("href")
                page.screenshot(path=str(shots / "real-4-card.png"))
            res["console_errors"] = [m["text"][:120] for m in s.console if m["type"] in ("error", "pageerror")][:5]
        finally:
            s.close()
    (a.out.expanduser() / "real_page_probe.json").write_text(json.dumps(res, indent=1, ensure_ascii=False))
    print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
