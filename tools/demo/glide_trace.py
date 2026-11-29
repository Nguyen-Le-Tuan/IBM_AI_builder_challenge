"""Trace for the stale-card bug (B-06 of the 2026-11-29 report): which card shows along one post's highlight.

Written by Claude (Anthropic). Demo tooling, not product code. Costs one model check.

It checks one fixture post, then moves the pointer over the painted text twice:
  glide: left to right, 6 px at a time, never leaving the highlight;
  fresh: to the same points, each time arriving from outside the highlight.
For each stretch it prints the card's main note and the notes under "Also flagged here" (N1+[N2] means
main N1, with N2 listed). When the two passes differ, the open card did not follow the pointer.
The trace goes to <out>/e2e/glide_<post>.json.

  ~/iehl-demo/.venv-demo/bin/python tools/demo/glide_trace.py --out ~/iehl-demo/out --post p2
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e_check  # noqa: E402
import iehl  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
ap.add_argument("--out", type=Path, default=Path.home() / "iehl-demo" / "out")
ap.add_argument("--post", default="p2", help="fixture post id whose findings overlap, such as p2")
a = ap.parse_args()
out, POST = a.out.expanduser(), a.post
if iehl.is_replay_backend():
    sys.exit("the rehearsal stand-in is on port 8000; this trace needs the real backend")
if iehl.Ledger(out / "checks_ledger.jsonl").count() >= iehl.BUDGET:
    sys.exit(f"the ledger already holds {iehl.BUDGET} checks")
with sync_playwright() as pw:
    s = iehl.Session(pw, out)
    try:
        r = e2e_check.Run(out, s)
        r.goto()
        iehl.drag_select(r.mouse, r.page, e2e_check.post_sel(POST))
        time.sleep(0.3)
        res = r.check_selection("E20", f"{POST}_glide")
        ann = res["annotation"]
        fs = r.findings(ann)
        print("findings:", [(f["type"], f["post_span"], f.get("post_quote")) for f in fs])
        pt = iehl.painted(r.page)
        rects = [x for i in pt["items"] for x in i["rects"]]
        left, right = min(x["left"] for x in rects), max(x["right"] for x in rects)
        y = (rects[0]["top"] + rects[0]["bottom"]) / 2
        def read():
            c = iehl.card(r.page)
            if not c:
                return None
            return (c["note"], tuple(i["note"] for i in ((c.get("also") or {}).get("items") or [])))
        notes = {}
        def short(v):
            if v is None: return "-"
            def n(t):
                notes.setdefault(t, "N%d" % (len(notes) + 1)); return notes[t]
            return n(v[0]) + "+[" + ",".join(n(t) for t in v[1]) + "]"
        # pass 1: glide left to right, 6 px at a time, never leaving the highlight
        r.mouse.move(1380, 860, steps=3); time.sleep(0.2)
        r.mouse.move(left + 3, y, steps=8); time.sleep(0.25)
        glide = []
        x = left + 3
        while x < right - 1:
            r.mouse.move(x, y, steps=2); time.sleep(0.12)
            glide.append((round(x), short(read())))
            x += 6
        r.page.screenshot(path=str(out / "screenshots" / f"E20-{POST}-glide-end.png"))
        # pass 2: arrive from outside at the same points
        fresh = []
        x = left + 3
        while x < right - 1:
            r.mouse.move(1380, 860, steps=3); time.sleep(0.15)
            r.mouse.move(x, y, steps=5); time.sleep(0.2)
            fresh.append((round(x), short(read())))
            if x > right - 14:
                r.page.screenshot(path=str(out / "screenshots" / f"E20-{POST}-fresh-end.png"))
            x += 6
        def runs(seq):
            o = []
            for x, v in seq:
                if o and o[-1][2] == v: o[-1][1] = x
                else: o.append([x, x, v])
            return o
        print("highlight x from", round(left), "to", round(right))
        print("glide :", runs(glide))
        print("fresh :", runs(fresh))
        print("notes :", {v: k for k, v in notes.items()})
        (out / "e2e" / f"glide_{POST}.json").write_text(json.dumps({"check_id": res["check_id"], "glide": runs(glide), "fresh": runs(fresh), "notes": {v: k for k, v in notes.items()}, "findings": [(f["type"], f["post_span"]) for f in fs]}, indent=1, ensure_ascii=False))
    finally:
        s.close()
