"""End-to-end functional test of the built extension in Playwright's Chromium (E01-E28).

Written by Claude (Anthropic). Test tooling, not product code.

Drives the MOCK fixture on 127.0.0.1:8100 like a user: real mouse drags,
clicks and hovers. Reads what the extension draws; never changes it.
Each POST /checks is one model check and is written to the ledger.

E01-E19 are the tests of prompt v2. E04-E07 and E15-E19 are all read from the one p7 check
that E03 makes. Two more are this tooling's own, and cost no extra check unless E21 needs one:
  E20  every painted finding can be reached with the pointer, as a card or under "Also flagged here";
  E21  the lost-hop sentence is shown for an omission finding, and the fixture text agrees with it.
E22-E28 are the tests of prompt v3 (the fixes after the 2026-11-29 run, the result line, p12, p13):
  E22  B-01: a card's main finding is the omission finding, with the lost-hop sentence;
  E23  B-02: right after a check paints, the highlights show without a click;
  E24  B-06: the open card follows the pointer on p2 (the E20 sweep);
  E25  B-07: every card is inside the window at 1440x900 and 1280x720, and a capped card's body scrolls;
  E26  the result line (p12, p1, the banner) and when it hides;
  E27  p13: what the model returns;
  E28  no console error on the feed and the source pages.
E22-E25 are computed from the takes of the run, like E20.
With tools/demo/replay_backend.py on port 8000 this is a REHEARSAL: results go to <out>/rehearsal/.

Usage (servers already running):
  ~/iehl-demo/.venv-demo/bin/python tools/demo/e2e_check.py --out ~/iehl-demo/out [--only E02,E03]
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

LABELS = iehl.LABELS
P7_GROUP = {"E03", "E04", "E05", "E06", "E07", "E15", "E16", "E17", "E18", "E19"}
COMPUTED = {"E20", "E22", "E23", "E24", "E25"}  # worked out after every run from the takes

LOST_TEXT = {
    "d1→post": "Not in the post; the article has it.",
    "d2→d1": "In the study; not found word for word in the article.",
}
FOOTER = "Checked with Inline Evidence Highlights. Not medical advice."


def post_sel(pid):
    return f'article[data-post-id="{pid}"] .post-text'


def overlaps(a, b):
    return a["left"] < b["right"] and b["left"] < a["right"] and a["top"] < b["bottom"] and b["top"] < a["bottom"]


def dist_point_rect(x, y, r):
    dx = max(r["left"] - x, 0, x - r["right"])
    dy = max(r["top"] - y, 0, y - r["bottom"])
    return (dx * dx + dy * dy) ** 0.5


class Run:
    def __init__(self, out: Path, s: iehl.Session):
        self.out = out
        self.s = s
        self.page = s.page
        self.mouse = iehl.Mouse(s.page)
        self.shots = out / "screenshots"
        self.shots.mkdir(parents=True, exist_ok=True)
        self.takes = out / "takes"
        self.takes.mkdir(parents=True, exist_ok=True)
        self.log = out / "logs" / "backend.log"
        self.ledger = iehl.Ledger(out / "checks_ledger.jsonl")
        self.results_path = out / "e2e" / "results.json"
        self.results_path.parent.mkdir(parents=True, exist_ok=True)
        self.results = json.loads(self.results_path.read_text()) if self.results_path.exists() else {}
        self.timings = []
        self.rehearsal = iehl.is_replay_backend()
        self.reach = {}   # purpose -> {"reach": [...], "cards": [...], "annotation": ann}
        self.after = {}   # purpose -> what the page showed right after the check, before any click
        self.layout = {}  # label -> card placement rows (E25)
        self.hover_boxes = {}  # purpose -> card boxes seen while hovering each painted range

    # -------------------------------------------------- helpers
    def shot(self, tid, step):
        p = self.shots / f"{tid}-{step}.png"
        self.page.screenshot(path=str(p))
        return str(p)

    def record(self, tid, status, note, **details):
        self.results[tid] = {"status": status, "note": note, **details,
                             "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
        if self.rehearsal:
            self.results[tid]["rehearsal"] = "stored result replayed, not a live check; not a test result"
        self.results_path.write_text(json.dumps(self.results, indent=2, ensure_ascii=False))
        print(f"[{tid}] {status}: {note}")

    def goto(self, url=iehl.FEED):
        self.page.goto(url)
        self.page.wait_for_load_state("load")
        self.page.evaluate("() => window.scrollTo(0, 0)")
        time.sleep(0.4)
        self.mouse.move(1380, 860, steps=2)

    def log_len(self):
        return len(iehl.backend_log_lines(self.log))

    def check_selection(self, tid, purpose, timeout=90):
        """Click Check on the current selection; wait for paint; capture the Annotation."""
        before = self.log_len()
        sel_rect = iehl.selection_rect(self.page)
        t_click = iehl.click_check_button(self.mouse, self.page)
        if t_click is None:
            return {"error": "no Check button"}

        # The wait ends at the paint or at the extension's result line (every check that paints nothing
        # now gets one, a failed check too). The backend log no longer says when a check is over: with
        # checks in the background, GET answers 200 while the check still runs.
        elapsed, pt, status = iehl.wait_painted_watch_status(self.page, timeout=timeout)
        time.sleep(0.6)
        status["visible_after_0.6s"] = iehl.status_state(self.page)["visible"]
        # What a user sees right after the check, before any click (E23, E26).
        t_wait = time.time()
        res = iehl.result_line(self.page)
        while not (pt and pt["items"]) and not res.get("visible") and time.time() - t_wait < 2.5:
            time.sleep(0.1)
            res = iehl.result_line(self.page)
        sel_after = iehl.selection_state(self.page)
        shot_after = self.shot(tid, f"{purpose}-after-check")
        shares = []
        for it in (pt or {}).get("items", []):
            color = it["name"].removeprefix("ieh-")
            if it["rects"]:
                shares.append({"text": it["text"], "color": color,
                               "share": iehl.highlight_share(Path(shot_after), it["rects"][0], color)})
        # Before the B-02 fix a user had to click an empty spot to drop the selection that covered the
        # highlights. Do that only if a selection is still there over painted text; a click would also
        # hide the result line.
        clicked = False
        if pt and pt["items"] and not sel_after["collapsed"]:
            self.mouse.move(1400, 300, steps=15)
            self.mouse.click(pause=0.4)
            clicked = True
        self.after[f"{tid}:{purpose}"] = {
            "painted_ranges": len((pt or {}).get("items", [])), "selection": sel_after, "result_line": res,
            "result_first_seen_s": status.get("result_first_seen_s"),
            "checking_visible_with_result": status.get("status_visible_with_result"),
            "highlight_pixel_share": shares, "clicked_away": clicked, "screenshot": shot_after}
        reqs, _ = iehl.new_backend_requests(self.log, before)
        posts = [r for r in reqs if r["method"] == "POST"]
        gets = [r for r in reqs if r["method"] == "GET"]
        check_id = None
        for g in gets:
            if g["path"].startswith("/checks/"):
                check_id = g["path"].split("/")[-1]
        for p in posts:
            self.ledger.add(f"{tid}:{purpose}", check_id, p["status"])
        ann = None
        if check_id:
            try:
                ann = iehl.fetch_annotation(check_id)
                (self.takes / f"e2e_{tid}_{purpose}_{check_id}.json").write_text(
                    json.dumps(ann, indent=2, ensure_ascii=False))
            except Exception as e:  # noqa: BLE001
                ann = {"fetch_error": str(e)}
        if elapsed is not None:
            self.timings.append({"test": tid, "purpose": purpose, "seconds": round(elapsed, 2)})
        return {"elapsed": elapsed, "painted": pt, "posts": posts, "gets": gets, "status": status,
                "sel_rect": sel_rect, "check_id": check_id, "annotation": ann, "budget_used": self.ledger.count(),
                "after": self.after[f"{tid}:{purpose}"]}

    def findings(self, ann):
        out = []
        for c in (ann or {}).get("claims", []):
            for f in c.get("findings", []):
                out.append({**f, "claim_id": c["claim_id"]})
        return out

    def compare_paint(self, selected_text, ann, pt):
        """Each finding's span text in the selection vs its post_quote vs what is painted."""
        painted_texts = sorted(i["text"] for i in pt["items"])
        rows = []
        for f in self.findings(ann):
            sp = f.get("post_span") or {}
            span_text = selected_text[sp.get("start", 0):sp.get("end", 0)]
            rows.append({"type": f["type"], "color": f["color"], "post_quote": f.get("post_quote"),
                         "span_text": span_text,
                         "quote_eq_span": f.get("post_quote") in (None, span_text),
                         "painted": span_text in painted_texts})
        return painted_texts, rows

    def hover_each(self, tid, pt, ann):
        """Hover every painted range; read the card; check placement; move away."""
        seen = []
        fs = self.findings(ann)
        for k, item in enumerate(pt["items"]):
            r = item["rects"][0]
            x, y = (r["left"] + r["right"]) / 2, (r["top"] + r["bottom"]) / 2
            self.mouse.move(x, y, steps=20)
            c = iehl.wait_card(self.page, 2.5)
            shot = self.shot(tid, f"hover{k}")
            entry = {"range_text": item["text"], "highlight": item["name"], "pointer": [x, y], "screenshot": shot}
            if c:
                entry["card"] = c
                entry["box"] = iehl.card_box(self.page)
                entry["over_phrase"] = any(overlaps(c["rect"], rr) for rr in item["rects"])
                entry["pointer_to_card_px"] = round(dist_point_rect(x, y, c["rect"]), 1)
                color = item["name"].removeprefix("ieh-")
                entry["label_ok"] = (c["label"], c["icon"]) == LABELS.get(color)
                match = [f for f in fs if f.get("post_quote") == c["post_quote"] and
                         (f.get("explanation") or f.get("context_note")) == c["note"]]
                entry["finding_type"] = match[0]["type"] if match else None
                entry["finding"] = match[0] if match else None
            seen.append(entry)
            # move away to an empty area -> card should close
            self.mouse.move(1400, 880, steps=15)
            time.sleep(0.4)
            entry["closed_after_leave"] = iehl.card(self.page) is None
        return seen

    # -------------------------------------------------- tests
    def E01(self):
        self.goto()
        time.sleep(1.0)
        errs = [m for m in self.s.console if m["type"] in ("error", "pageerror")]
        ext_errs = [m for m in errs if "favicon.ico" not in m["text"] + m.get("url", "")]
        shot = self.shot("E01", "feed")
        ok = bool(self.s.extension_id) and not ext_errs
        self.record("E01", "PASS" if ok else "FAIL",
                    f"service worker {self.s.sw.url}; console errors other than favicon 404: {len(ext_errs)}",
                    console_errors=errs, screenshot=shot,
                    chromium=self.s.ctx.browser.version if self.s.ctx.browser else None)

    def E02(self):
        self.goto()
        iehl.drag_select(self.mouse, self.page, post_sel("p7"))
        time.sleep(0.3)
        b1 = iehl.check_button(self.page)
        sel1 = iehl.selection_text(self.page)
        s1 = self.shot("E02", "button")
        h1 = b1 and b1.get("host", b1)
        inside1 = b1 is not None and h1["left"] >= 0 and h1["top"] >= 0 and h1["right"] <= b1["vw"] and h1["bottom"] <= b1["vh"]
        # near the bottom edge: shrink the window so p7's text sits ~6 px above the bottom
        rect = iehl.text_rects(self.page, post_sel("p7"))[-1]
        self.page.mouse.click(1400, 20)  # clear selection on an empty area
        orig = self.page.viewport_size
        self.page.set_viewport_size({"width": orig["width"], "height": int(rect["bottom"] + 6)})
        time.sleep(0.4)
        iehl.drag_select(self.mouse, self.page, post_sel("p7"))
        time.sleep(0.3)
        b2 = iehl.check_button(self.page)
        s2 = self.shot("E02", "bottom-edge")
        h2 = b2 and b2.get("host", b2)
        inside2 = b2 is not None and h2["top"] >= 0 and h2["bottom"] <= b2["vh"] and h2["right"] <= b2["vw"]
        self.page.set_viewport_size(orig)
        ok = inside1 and inside2 and sel1 == "Coffee prevents Alzheimer's, a new study shows."
        self.record("E02", "PASS" if ok else "FAIL",
                    f"button inside window: normal={inside1}, bottom edge={inside2}",
                    selection=sel1, button=b1, button_bottom_edge=b2, screenshots=[s1, s2])

    def E03_E07(self):
        self.goto()
        iehl.drag_select(self.mouse, self.page, post_sel("p7"))
        time.sleep(0.3)
        sel = iehl.selection_text(self.page)
        self.shot("E03", "selected")
        r = self.check_selection("E03", "p7")
        prompt = iehl.prompt_state(self.page)
        s_paint = self.shot("E04", "painted")
        ann, pt = r["annotation"], r["painted"]
        # E03
        posts_ok = [p["status"] for p in r["posts"]] == [202]
        gets_ok = bool(r["gets"]) and all(g["status"] == 200 for g in r["gets"])
        no_prompt = prompt is None or not prompt["visible"]
        self.record("E03", "PASS" if (posts_ok and gets_ok and no_prompt) else "FAIL",
                    f"prompt shown={not no_prompt}; backend POST {[p['status'] for p in r['posts']]}, "
                    f"GET {[g['status'] for g in r['gets']]}",
                    check_id=r["check_id"], budget_used=r["budget_used"])
        # E04
        painted_texts, rows = self.compare_paint(sel, ann, pt)
        ok4 = bool(rows) and all(x["quote_eq_span"] and x["painted"] for x in rows)
        self.record("E04", "PASS" if ok4 else "FAIL",
                    f"{len(rows)} findings, {len(pt['items'])} painted ranges: {painted_texts}",
                    rows=rows, screenshot=s_paint)
        # E05 / E06
        hovers = self.hover_each("E05", pt, ann)
        ok5 = bool(hovers) and all(h.get("card") and not h["over_phrase"] and h["closed_after_leave"]
                                    and h["pointer_to_card_px"] < 60 for h in hovers)
        reachable = {h.get("finding_type") for h in hovers if h.get("card")}
        all_types = [f["type"] for f in self.findings(ann)]
        self.record("E05", "PASS" if ok5 else "FAIL",
                    f"{len(hovers)} ranges hovered; cards for finding types {sorted(t for t in reachable if t)} "
                    f"of {all_types}",
                    hovers=[{k: v for k, v in h.items()} for h in hovers])
        cards = [h["card"] for h in hovers if h.get("card")]
        omissions = [f for f in self.findings(ann) if f.get("lost_at_hop")]
        lost_shown = [c["lost_hop"] for c in cards if c.get("lost_hop")]
        ok6 = bool(cards) and all(h.get("label_ok") for h in hovers if h.get("card")) and \
            all(c["post_quote"] and c["source_quote"] for c in cards) and \
            all(c["chain"] for c in cards)
        note6 = (f"labels ok; chain: {cards[0]['chain'] if cards else None}; omission findings with lost_at_hop: "
                 f"{[(f['type'], f['lost_at_hop']) for f in omissions]}; lost-hop sentence shown on a card: {lost_shown}")
        self.record("E06", "PASS" if ok6 and (not omissions or lost_shown) else ("PARTIAL" if ok6 else "FAIL"),
                    note6, cards=cards)
        # E07: copy evidence note from the first card that has the button
        self.E07(pt, ann)
        # v2 tests, all read from this same check
        self.E15_part("live", r)
        self.E16(hovers, ann)
        self.E17(hovers, ann)
        self.E18(pt, ann)
        self.E19(hovers, ann)
        self.keep_boxes("E03:p7", hovers)
        self.keep_reach("E03:p7", pt, ann)
        self.card_layout("p7")

    # -------------------------------------------------- v2: E15-E19
    def E15_part(self, part, r=None, data=None):
        """The "Checking..." state. `live` comes from a real check, `backend_down` from E12."""
        if part == "live":
            st, sel = r["status"], r["sel_rect"]
            below = bool(st["first_rect"] and sel and st["first_rect"]["top"] >= sel["bottom"] - 2)
            data = {"seen": st["seen"], "texts": st["texts"], "first_seen_s": st["first_seen_s"],
                    "below_checked_text": below, "status_rect": st["first_rect"], "checked_text_rect": sel,
                    "visible_at_first_paint": st["visible_at_paint"], "visible_after": st["visible_after_0.6s"],
                    "ok": st["seen"] and bool(st["texts"]) and all(t.startswith("Checking\u2026") for t in st["texts"])
                          and below
                          and st["visible_at_paint"] is False and st["visible_after_0.6s"] is False}
        parts = dict(self.results.get("E15", {}).get("parts", {}))
        parts[part] = data
        live, down = parts.get("live"), parts.get("backend_down")
        if any(x and not x["ok"] for x in (live, down)):
            status = "FAIL"
        else:
            status = "PASS" if live and down else "PARTIAL"
        missing = [k for k, v in (("live check", live), ("backend stopped (run E12)", down)) if not v]
        self.record("E15", status,
                    f"live: {live and {k: live[k] for k in ('seen', 'texts', 'below_checked_text', 'visible_at_first_paint')}}; "
                    f"backend stopped: {down and {k: down[k] for k in ('seen', 'visible_after_5s')}}"
                    + (f"; not run yet: {missing}" if missing else ""), parts=parts)

    def rehover(self, h):
        self.mouse.move(1400, 880, steps=8)
        time.sleep(0.3)
        self.mouse.move(h["pointer"][0], h["pointer"][1], steps=20)
        return iehl.wait_card(self.page, 2.5)

    def E16(self, hovers, ann):
        """Open evidence: where it shows, what the link carries, and what a click opens."""
        rows = []
        for h in hovers:
            c, f = h.get("card"), h.get("finding")
            if not c or not f:
                continue
            url = iehl.source_url_of(ann, f)
            want_link = bool(url and url.startswith(("http://", "https://")))
            o = c.get("open")
            row = {"post_quote": f.get("post_quote"), "verified": f.get("source_quote_verified") is True,
                   "source_url": url, "link_expected": want_link, "link_shown": o is not None}
            if o:
                row["href"] = o["href"]
                row["expected_href"] = iehl.expected_open_href(f, url)
                row["attrs_ok"] = (o["tag"], o["text"], o["target"], o["rel"]) == \
                    ("A", "Open evidence", "_blank", "noopener noreferrer")
                row["href_ok"] = row["href"] == row["expected_href"]
                row["has_text_fragment"] = "#:~:text=" in o["href"]
            row["ok"] = row["link_shown"] == want_link and (not o or (row["attrs_ok"] and row["href_ok"]))
            rows.append(row)
        # click one link: a verified finding first (its address carries the text fragment)
        click = None
        order = sorted((h for h in hovers if h.get("card") and h["card"].get("open") and h.get("finding")),
                       key=lambda h: h["finding"].get("source_quote_verified") is not True)
        if order:
            h = order[0]
            f = h["finding"]
            c = self.rehover(h)
            if c and c.get("open"):
                b = c["open"]["rect"]
                self.mouse.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, steps=30)
                s0 = self.shot("E16", "link")
                try:
                    with self.s.ctx.expect_page(timeout=8000) as pi:
                        self.mouse.click()
                    tab = pi.value
                    tab.wait_for_load_state("load")
                    time.sleep(1.2)
                    quote = (f.get("source_quote") or "").strip()
                    info = tab.evaluate(iehl.JS_QUOTE_IN_PAGE, quote)
                    s1 = str(self.shots / "E16-source-tab.png")
                    tab.screenshot(path=s1)
                    click = {"opened": True, "tab_url": tab.url, "verified": f.get("source_quote_verified") is True,
                             "quote": quote, "page": info, "screenshots": [s0, s1],
                             "same_page_as_source": tab.url.split("#")[0] == iehl.source_url_of(ann, f).split("#")[0]}
                    if info.get("found"):
                        # The same page without the text fragment, at the same scroll position: a pixel
                        # difference on the quote means Chromium highlighted it.
                        plain = self.s.ctx.new_page()
                        plain.goto(iehl.source_url_of(ann, f).split("#")[0])
                        plain.wait_for_load_state("load")
                        plain.evaluate("(y) => window.scrollTo(0, y)", info["scrollY"])
                        time.sleep(0.5)
                        s2 = str(self.shots / "E16-source-tab-no-fragment.png")
                        plain.screenshot(path=s2)
                        diff, changed = iehl.region_changed(Path(s1), Path(s2), info["rect"])
                        plain.close()
                        click.update(quote_pixel_diff=diff, chromium_highlighted_quote=changed,
                                     scrolled=info["scrollY"] > 0, quote_in_viewport=info.get("in_viewport"))
                        click["screenshots"].append(s2)
                    else:
                        # The quote is not one run of text on the page (for example it crosses two paragraphs).
                        # Compare the whole window with the same page opened without the text fragment.
                        plain = self.s.ctx.new_page()
                        plain.goto(iehl.source_url_of(ann, f).split("#")[0])
                        plain.wait_for_load_state("load")
                        time.sleep(0.5)
                        s2 = str(self.shots / "E16-source-tab-no-fragment.png")
                        plain.screenshot(path=s2)
                        norm = plain.evaluate(
                            "(q) => document.body.innerText.replace(/\\s+/g, ' ').includes(q.replace(/\\s+/g, ' '))", quote)
                        vp = plain.viewport_size
                        plain.close()
                        diff, changed = iehl.region_changed(Path(s1), Path(s2),
                                                            {"left": 0, "top": 0, "right": vp["width"], "bottom": vp["height"]},
                                                            threshold=0.02)
                        click.update(quote_pixel_diff=diff, chromium_highlighted_quote=changed,
                                     quote_is_one_run_of_text=False, quote_on_page_across_blocks=norm,
                                     scrolled=info["scrollY"] > 0, quote_in_viewport=None)
                        click["screenshots"].append(s2)
                    tab.close()
                except Exception as e:  # noqa: BLE001
                    click = {"opened": False, "error": f"{type(e).__name__}: {e}"}
                self.page.bring_to_front()
                self.mouse.move(1400, 880, steps=10)
        ok = bool(rows) and all(r["ok"] for r in rows) and bool(click and click.get("opened") and click.get("same_page_as_source"))
        hl = click and click.get("chromium_highlighted_quote")
        self.record("E16", "PASS" if ok else "FAIL",
                    f"{len(rows)} cards; link shown where expected, attributes and address right: "
                    f"{all(r['ok'] for r in rows) if rows else None}; verified cards with a text fragment: "
                    f"{sum(1 for r in rows if r.get('has_text_fragment'))}; click opened a new tab at the source: "
                    f"{bool(click and click.get('opened'))}; Chromium highlighted the quote: {hl} "
                    f"(quote in view: {click and click.get('quote_in_viewport')}, page scrolled: {click and click.get('scrolled')})",
                    cards=rows, click=click)

    def E17(self, hovers, ann):
        """Verdict line: the text the card shows against the claim's verdict and sources."""
        claims = {c["claim_id"]: c for c in ann.get("claims", [])}
        rows = []
        for h in hovers:
            c, f = h.get("card"), h.get("finding")
            if not c or not f:
                continue
            claim = claims[f["claim_id"]]
            want = iehl.expected_verdict(ann, claim)
            rows.append({"post_quote": f.get("post_quote"), "verdict": claim.get("verdict"),
                         "relative_to": claim.get("relative_to"), "line": c.get("verdict"), "expected": want,
                         "ok": c.get("verdict") == want, "chain": c.get("chain")})
        ok = bool(rows) and all(r["ok"] for r in rows)
        self.record("E17", "PASS" if ok else "FAIL",
                    f"{len(rows)} cards; lines: {sorted({str(r['line']) for r in rows})}; "
                    f"verdicts in the Annotation: {sorted({str(r['verdict']) for r in rows})}; "
                    f"every line equals the one computed from the Annotation: {ok}", cards=rows)

    def E18(self, pt, ann):
        """Also flagged here: at every sampled point under two or more painted findings."""
        pts = []
        for it in pt["items"]:
            for r in it["rects"]:
                for frac in (0.2, 0.5, 0.8):
                    pts.append((round(r["left"] + (r["right"] - r["left"]) * frac, 1), round((r["top"] + r["bottom"]) / 2, 1)))
        rows, single = [], 0
        for x, y in sorted(set(pts)):
            under = [it for it in pt["items"] if any(r["left"] <= x <= r["right"] and r["top"] <= y <= r["bottom"] for r in it["rects"])]
            colors = sorted((it["name"].removeprefix("ieh-") for it in under), key=lambda c: -iehl.PRIORITY.get(c, 0))
            self.mouse.move(1400, 880, steps=4)
            time.sleep(0.15)
            self.mouse.move(x, y, steps=12)
            c = iehl.wait_card(self.page, 2.0)
            if len(under) < 2:
                single += 1
                if c and c.get("also"):
                    rows.append({"at": [x, y], "under": colors, "ok": False, "problem": "section shown for one finding",
                                 "also": c["also"]})
                continue
            also = (c or {}).get("also") or {}
            got = [(i["icon"], i["label"]) for i in also.get("items", [])]
            want = [(LABELS[k][1], LABELS[k][0]) for k in colors[1:]]
            row = {"at": [x, y], "under": colors, "main_label": c and c["label"], "heading": also.get("heading"),
                   "listed": got, "expected_listed": want, "notes": [i["note"] for i in also.get("items", [])],
                   "ok": bool(c) and c["label"] == LABELS[colors[0]][0] and also.get("heading") == "Also flagged here"
                         and got == want}
            if not rows or not any(r.get("shot") for r in rows):
                row["shot"] = self.shot("E18", "also-flagged")
            rows.append(row)
        self.mouse.move(1400, 880, steps=10)
        overl = [r for r in rows if len(r["under"]) >= 2]
        if not overl and all(r["ok"] for r in rows):
            self.record("E18", "NOT RUN", f"no point of this take lies under two findings ({single} points sampled); "
                        "the section was shown at none of them", points=rows)
            return
        ok = all(r["ok"] for r in rows)
        self.record("E18", "PASS" if ok else "FAIL",
                    f"{len(overl)} sampled points under two or more findings (of {len(overl) + single}); main card is the "
                    f"top-priority finding and the others are listed by priority with icon and label: {ok}", points=rows)

    def E19(self, hovers, ann):
        """The strip on one host: host plus page name per step, no query string, no fragment."""
        steps = iehl.chain_steps(ann)
        want = iehl.expected_chain(ann)
        chains = sorted({str(h["card"].get("chain")) for h in hovers if h.get("card")})
        hosts = [iehl._host(s["url"]) for s in steps]
        if len(steps) < 2 or len(set(hosts)) != 1:
            self.record("E19", "NOT RUN", f"this take's chain has {len(steps)} step(s) on hosts {hosts}; "
                        f"the one-host rule needs two steps on one host. Strip shown: {chains}", chains=chains)
            return
        ok = chains == [want] and "?" not in want and "#" not in want
        self.record("E19", "PASS" if ok else "FAIL",
                    f"strip: {chains}; expected from the Annotation: {want!r}; no query string or fragment: "
                    f"{all('?' not in c and '#' not in c for c in chains)}", chains=chains, expected=want,
                    source_urls=[s["url"] for s in steps])

    def E07(self, pt, ann):
        res = None
        for k, item in enumerate(pt["items"]):
            r = item["rects"][0]
            self.mouse.move((r["left"] + r["right"]) / 2, (r["top"] + r["bottom"]) / 2, steps=20)
            c = iehl.wait_card(self.page, 2.5)
            if not c:
                continue
            # The card's main finding: same post quote and same note (several findings can share the words).
            fs = self.findings(ann)
            f = next((f for f in fs if f.get("post_quote") == c["post_quote"]
                      and (f.get("explanation") or f.get("context_note")) == c["note"]),
                     next((f for f in fs if f.get("post_quote") == c["post_quote"]), None))
            expect_button = bool(f and f.get("source_quote_verified") is True and f.get("source_quote"))
            if not c["copy_rect"]:
                res = {"card": c, "button": False, "expected_button": expect_button}
                continue
            b = c["copy_rect"]
            self.page.evaluate("() => navigator.clipboard.writeText('')")
            self.mouse.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, steps=30)
            s1 = self.shot("E07", "button")
            self.mouse.click()
            time.sleep(0.5)
            c2 = iehl.card(self.page)
            s2 = self.shot("E07", "copied")
            clip = self.page.evaluate("() => navigator.clipboard.readText()")
            src_url = next((s["url"] for s in ann["sources"] if s["doc_id"] == f["source_doc"]), None) if f else None
            want = (f'Post: "{f["post_quote"]}"\nSource: "{f["source_quote"]}" {src_url}\n{FOOTER}') if f else None
            res = {"card": c, "button": True, "expected_button": expect_button,
                   "after_click_label": c2["copy_button"] if c2 else None,
                   "clipboard": clip, "expected_clipboard": want, "screenshots": [s1, s2]}
            break
        if res is None:
            self.record("E07", "FAIL", "no card opened")
            return
        ok = res["button"] and res.get("after_click_label") == "Copied" and res.get("clipboard") == res.get("expected_clipboard")
        self.record("E07", "PASS" if ok else "FAIL",
                    f"button shown={res['button']} (expected {res['expected_button']}); after click: "
                    f"{res.get('after_click_label')}; clipboard lines={len((res.get('clipboard') or '').splitlines())}",
                    **res)
        self.mouse.move(1400, 880, steps=10)

    def run_post(self, tid, pid, purpose=None, url=iehl.FEED, prep=None, select=None):
        self.goto(url)
        if prep:
            prep()
        if select:
            select()
        else:
            iehl.drag_select(self.mouse, self.page, post_sel(pid))
        time.sleep(0.3)
        sel = iehl.selection_text(self.page)
        self.shown = iehl.selection_shown_text(self.page)
        self.shot(tid, f"{pid}-selected")
        r = self.check_selection(tid, purpose or pid)
        shot = self.shot(tid, f"{pid}-painted")
        painted_texts, rows = self.compare_paint(sel, r["annotation"], r["painted"] or {"items": []})
        hovers = self.hover_each(tid, r["painted"], r["annotation"]) if r["painted"] and r["painted"]["items"] else []
        self.keep_boxes(f"{tid}:{purpose or pid}", hovers)
        self.keep_reach(f"{tid}:{purpose or pid}", r["painted"], r["annotation"])
        return sel, r, painted_texts, rows, hovers, shot

    def E08(self):
        out = {}
        for pid in ("p2", "p1"):
            sel, r, painted_texts, rows, hovers, shot = self.run_post("E08", pid)
            out[pid] = {"selection": sel, "check_id": r["check_id"], "painted": painted_texts,
                        "findings": [(x["type"], x["color"], x["span_text"]) for x in rows],
                        "cards": [(h["card"]["label"], h["card"]["post_quote"]) for h in hovers if h.get("card")],
                        "screenshot": shot, "elapsed": r["elapsed"]}
        note = "; ".join(f"{k}: {len(v['findings'])} findings {[(t, c) for t, c, _ in v['findings']]}"
                         for k, v in out.items())
        self.record("E08", "RECORDED", note, posts=out)

    def drag_across(self, first_sel, last_sel, first_idx=0, last_idx=0):
        a = iehl.text_rects(self.page, first_sel, first_idx)[0]
        b = iehl.text_rects(self.page, last_sel, last_idx)[-1]
        self.mouse.drag(a["left"] + 1, (a["top"] + a["bottom"]) / 2, b["right"] - 1, (b["top"] + b["bottom"]) / 2,
                        steps=60)

    def E09(self):
        out = {}
        sel8 = post_sel("p8")
        prev = self.results.get("E09", {}).get("posts", {})
        def sel_p8():
            iehl.scroll_into_view(self.mouse, self.page, 'article[data-post-id="p8"]', target_frac=0.15)
            self.drag_across(sel8, sel8, 0, self.page.evaluate("(s)=>document.querySelectorAll(s).length-1", sel8))
        if prev.get("p8", {}).get("check_id") and not self.__dict__.get("redo_p8"):
            out["p8"] = prev["p8"]  # keep the earlier p8 run (no second model check)
            take = next(iter(self.takes.glob(f"e2e_E09_p8_{prev['p8'].get('check_id')}.json")), None)
            if take is not None:
                # Select p8 again, without a check, and compare the stored Annotation's spans with the
                # text the extension sends. What was painted is kept from the live check.
                self.goto()
                sel_p8()
                time.sleep(0.3)
                _, rows = self.compare_paint(iehl.selection_text(self.page), json.loads(take.read_text()),
                                             {"items": [{"text": t} for t in prev["p8"]["painted"]]})
                out["p8"] = {**prev["p8"], "rows": rows,
                             "rows_note": "spans compared again with the Range text, from the stored take; "
                                          "the painted list is the live check's"}
                self.page.mouse.click(1400, 20)
        else:
            sel, r, painted_texts, rows, hovers, shot = self.run_post("E09", "p8", select=sel_p8)
            out["p8"] = {"selection_chars": len(sel), "selection_paragraphs": self.shown.count("\n\n") + 1,
                         "selection_ends": sel[-60:], "post_status": [x["status"] for x in r["posts"]],
                         "check_id": r["check_id"], "rows": rows, "painted": painted_texts, "screenshot": shot}

        def expand():
            iehl.scroll_into_view(self.mouse, self.page, 'article[data-post-id="p10"]', target_frac=0.3)
            s = self.page.locator('article[data-post-id="p10"] summary').bounding_box()
            self.mouse.move(s["x"] + s["width"] / 2, s["y"] + s["height"] / 2, steps=15)
            self.mouse.click(pause=0.4)
        sel10 = post_sel("p10")
        if prev.get("p10", {}).get("check_id") and not self.__dict__.get("redo_p10"):
            out["p10"] = prev["p10"]  # keep the earlier p10 run (no second model check)
        else:
            sel, r, painted_texts, rows, hovers, shot = self.run_post(
                "E09", "p10", prep=expand, select=lambda: self.drag_across(sel10, sel10, 0, 1))
            out["p10"] = {"selection": sel, "check_id": r["check_id"], "rows": rows, "painted": painted_texts,
                          "screenshot": shot, "post_status": [x["status"] for x in r["posts"]]}
        failed = [k for k in ("p8", "p10") if not out[k].get("check_id")]
        all_rows = out["p8"]["rows"] + out["p10"]["rows"]
        ok = all(x["quote_eq_span"] and x["painted"] for x in all_rows)
        status = "INCOMPLETE" if failed else ("PASS" if ok else "FAIL")
        self.record("E09", status,
                    f"p8: {len(out['p8']['rows'])} findings, p10: {len(out['p10']['rows'])} findings; "
                    f"every finding's post_quote equals its painted span: {ok}"
                    + (f"; the check of {failed} failed (see the ledger), so that post is not covered" if failed else ""),
                    posts=out)

    def sweep(self, tid, pt, ann, label):
        """List the distinct cards that open over the painted text, in two passes.

        "sweep": the pointer glides along every painted character without leaving the highlight.
        "fresh": the pointer comes from outside to three points of every painted range.
        A card seen only in the fresh pass means the open card did not follow the pointer.
        """
        cards = {}
        stops = []
        for item in pt["items"]:
            # Leave the text before each painted range: the card of the range before may lie over this one,
            # and a pointer that comes to it under that card rightly opens nothing. Inside one range the
            # pointer glides without leaving, which is where the cards must follow it (bug B-06).
            stops.append(("leave", 0, 0))
            for r in item["rects"]:
                y = (r["top"] + r["bottom"]) / 2
                x = r["left"] + 2
                while x < r["right"]:
                    stops.append(("sweep", x, y))
                    x += 4
        for item in pt["items"]:
            for r in item["rects"]:
                for frac in (0.2, 0.5, 0.8):
                    stops.append(("fresh", r["left"] + (r["right"] - r["left"]) * frac, (r["top"] + r["bottom"]) / 2))
        for how, x, y in stops:
            if how == "leave":
                self.mouse.move(1400, 880, steps=3)
                time.sleep(0.15)
                continue
            if how == "fresh":
                self.mouse.move(1400, 880, steps=3)
                time.sleep(0.12)
                self.mouse.move(x, y, steps=6)
                time.sleep(0.12)
            else:
                self.mouse.move(x, y, steps=1)
                time.sleep(0.03)
            c = iehl.card(self.page)
            if c:
                also = [(i["label"], i["note"]) for i in ((c.get("also") or {}).get("items") or [])]
                listed_hops = [[i["note"], i.get("lost_hop")] for i in ((c.get("also") or {}).get("items") or [])
                               if i.get("lost_hop")]
                key = (c["label"], c["post_quote"], c["note"], tuple(also))
                if key not in cards:
                    cards[key] = {"label": c["label"], "post_quote": c["post_quote"], "note": c["note"],
                                  "listed_hops": listed_hops,
                                  "lost_hop": c["lost_hop"], "chain": c["chain"], "also": also, "at": [x, y],
                                  "seen_in": [how],
                                  "screenshot": self.shot(tid, f"{label}-sweep{len(cards)}")}
                elif how not in cards[key]["seen_in"]:
                    cards[key]["seen_in"].append(how)
        fs = self.findings(ann)
        reach = []
        for f in fs:
            note = f.get("explanation") or f.get("context_note")
            mains = [v for v in cards.values() if v["post_quote"] == f.get("post_quote") and v["note"] == note]
            lists = [v for v in cards.values() if (LABELS.get(f["color"], ("",))[0], note) in v["also"]]
            gliding = any("sweep" in v["seen_in"] for v in mains + lists)
            reach.append({"type": f["type"], "color": f["color"], "span": f["post_span"], "lost_at_hop": f.get("lost_at_hop"),
                          "as_card": bool(mains), "under_also_flagged": bool(lists),
                          "reachable": bool(mains or lists), "while_gliding_along_the_text": gliding})
        self.mouse.move(1400, 880, steps=10)
        return list(cards.values()), reach

    # -------------------------------------------------- own tests: E20, E21
    def keep_reach(self, purpose, pt, ann):
        """Sweep the pointer over every painted character of this take; keep what each finding can show."""
        if not pt or not pt.get("items"):
            self.reach[purpose] = {"reach": [], "cards": [], "lost": [], "findings": 0}
            return
        tid = purpose.split(":")[0]
        cards, reach = self.sweep(tid, pt, ann, purpose.split(":")[-1])
        lost = []
        for f in self.findings(ann):
            if not f.get("lost_at_hop"):
                continue
            note = f.get("explanation") or f.get("context_note")
            shown = [c for c in cards if c.get("lost_hop") and c["note"] == note]
            # Since the night branch a listed finding carries its sentence too ("Also flagged here").
            listed = [h[1] for c in cards for h in c.get("listed_hops", []) if h[0] == note]
            sentence = shown[0]["lost_hop"] if shown else (listed[0] if listed else None)
            lost.append({"type": f["type"], "lost_at_hop": f["lost_at_hop"],
                         "right_per_fixture_text": iehl.lost_hop_is_right(ann, f),
                         "sentence_shown": sentence, "shown_in": "main card" if shown else ("list" if listed else None),
                         "sentence_matches_value": sentence is not None and sentence == LOST_TEXT.get(f["lost_at_hop"]),
                         "screenshot": shown[0]["screenshot"] if shown else None})
        self.reach[purpose] = {"reach": reach, "cards": cards, "lost": lost, "findings": len(reach)}

    def E20(self):
        """Every painted finding can be reached with the pointer (as a card, or under "Also flagged here")."""
        posts = dict(self.results.get("E20", {}).get("posts", {}))
        posts.update({k: {"reach": v["reach"], "findings": v["findings"]} for k, v in self.reach.items()})
        if not posts:
            return
        rows = [(k, x) for k, v in posts.items() for x in v["reach"]]
        if not rows:
            self.record("E20", "NOT RUN", f"no finding painted in {sorted(posts)}", posts=posts)
            return
        unreachable = [(k, x["type"]) for k, x in rows if not x["reachable"]]
        only_listed = [(k, x["type"]) for k, x in rows if x["reachable"] and not x["as_card"]]
        only_fresh = [(k, x["type"]) for k, x in rows if x["reachable"] and not x.get("while_gliding_along_the_text", True)]
        self.record("E20", "FAIL" if unreachable else ("PARTIAL" if only_fresh else "PASS"),
                    f"{len(rows)} findings in {sorted(posts)}; reachable by no pointer position: {unreachable}; "
                    f"shown only when the pointer arrives from outside the highlight, not while it glides along the "
                    f"text (the open card does not follow the pointer): {only_fresh}; "
                    f"reachable only as a line under 'Also flagged here' (no quotes, no lost-hop sentence): {only_listed}",
                    posts=posts)

    def E21(self, attempts=2):
        """Lost hop: the sentence is shown for an omission finding, and the fixture text agrees with it.

        Uses the takes of this run first. Only when none has a `lost_at_hop` finding does it make up to
        `attempts` more p7 checks (one model check each).
        """
        takes = dict(self.results.get("E21", {}).get("takes", {}))
        takes.update(self.results.get("_v3", {}).get("lost", {}))   # sweeps of earlier invocations of this job
        takes.update({k: v["lost"] for k, v in self.reach.items() if v["lost"]})
        k = 0
        while not takes and k < attempts:
            self.goto()
            iehl.drag_select(self.mouse, self.page, post_sel("p7"))
            time.sleep(0.3)
            r = self.check_selection("E21", f"p7_try{k}")
            self.keep_reach(f"E21:p7_try{k}", iehl.painted(self.page), r["annotation"])
            if self.reach[f"E21:p7_try{k}"]["lost"]:
                takes[f"E21:p7_try{k}"] = self.reach[f"E21:p7_try{k}"]["lost"]
            k += 1
        rows = [x for v in takes.values() for x in v]
        if not rows:
            self.record("E21", "NOT RUN", f"no take gave a finding with lost_at_hop ({k} extra p7 checks made)", takes=takes)
            return
        wrong = [x for x in rows if x["right_per_fixture_text"] is not True]
        hidden = [x for x in rows if not x["sentence_shown"]]
        mismatch = [x for x in rows if x["sentence_shown"] and not x["sentence_matches_value"]]
        # Only one finding can be a card's main finding. A take passes when the sentence is on screen for one
        # of its lost-hop findings and every other one has the same hop (so nothing different stays hidden).
        dark = [k for k, v in takes.items() if not any(x["sentence_shown"] for x in v)]
        other_hop_hidden = [k for k, v in takes.items()
                            if {x["lost_at_hop"] for x in v if not x["sentence_shown"]}
                            - {x["lost_at_hop"] for x in v if x["sentence_shown"]}]
        ok = not wrong and not mismatch and not dark
        self.record("E21", "PASS" if ok and not other_hop_hidden else ("PARTIAL" if ok else "FAIL"),
                    f"{len(rows)} findings with lost_at_hop in {sorted(takes)}; hop wrong per the fixture text: {len(wrong)}; "
                    f"sentence does not match the value: {len(mismatch)}; takes where no card shows the sentence: {dark}; "
                    f"findings listed under 'Also flagged here' without their sentence: {len(hidden)} "
                    f"(with a hop the main card does not name, in takes: {other_hop_hidden})",
                    takes=takes)

    # -------------------------------------------------- v3: E22-E28
    def keep_boxes(self, purpose, hovers):
        self.hover_boxes[purpose] = [{"range_text": h["range_text"], "box": h.get("box")} for h in hovers if h.get("box")]

    def card_layout(self, label):
        """E25, on the page as it stands (highlights painted): at two window sizes, hover each painted range,
        read where the card is, and use the wheel inside a capped card. No model check."""
        orig = self.page.viewport_size
        rows = []
        for vw, vh in ((1440, 900), (1280, 720)):
            self.page.set_viewport_size({"width": vw, "height": vh})
            time.sleep(0.5)
            away = (vw - 40, vh - 20)
            pt = iehl.painted(self.page)
            done = set()
            for item in pt["items"]:
                if not item["rects"]:
                    continue
                r = item["rects"][0]
                key = (round(r["left"]), round(r["top"]), round(r["right"]))
                if key in done:
                    continue
                done.add(key)
                x, y = (r["left"] + r["right"]) / 2, (r["top"] + r["bottom"]) / 2
                self.mouse.move(*away, steps=8)
                time.sleep(0.3)
                self.mouse.move(x, y, steps=20)
                c = iehl.wait_card(self.page, 2.5)
                box = iehl.card_box(self.page)
                row = {"window": [vw, vh], "range_text": item["text"], "phrase": {k: round(r[k]) for k in r},
                       "card": bool(c), "box": box,
                       "screenshot": self.shot("E25", f"{label}-{vw}x{vh}-card")}
                if box and box["capped"]:
                    # into the card through the gap, then the wheel
                    cx = (box["rect"]["left"] + box["rect"]["right"]) / 2
                    cy = (box["body"]["top"] + box["body"]["bottom"]) / 2
                    self.mouse.move(cx, cy, steps=25)
                    time.sleep(0.3)
                    tops = []
                    for _ in range(14):
                        self.page.mouse.wheel(0, 60)
                        time.sleep(0.12)
                        b = iehl.card_box(self.page)
                        tops.append(None if b is None else round(b["body_scroll_top"]))
                        if b is None:
                            break
                    end = iehl.card_box(self.page)
                    row["wheel"] = {"scroll_tops": tops, "card_still_open": end is not None,
                                    "reached_end": bool(end) and abs(end["body_scroll_top"] - end["body_scroll_room"]) <= 1,
                                    "page_scrolled": bool(end) and end["page_scroll_y"] != box["page_scroll_y"],
                                    "actions_inside_card": bool(end) and end["actions"] is not None
                                    and end["actions"]["bottom"] <= end["rect"]["bottom"] + 0.5,
                                    "screenshot": self.shot("E25", f"{label}-{vw}x{vh}-card-scrolled")}
                    for _ in range(14):
                        self.page.mouse.wheel(0, -60)
                        time.sleep(0.05)
                rows.append(row)
                self.mouse.move(*away, steps=8)
                time.sleep(0.3)
        self.page.set_viewport_size(orig)
        time.sleep(0.4)
        self.mouse.move(1400, 880, steps=5)
        self.layout[label] = rows

    def E26(self):
        """The result line after a check that paints nothing: p12 (its source page does not exist), and hiding."""
        self.goto()
        iehl.scroll_into_view(self.mouse, self.page, 'article[data-post-id="p12"]', target_frac=0.45)
        rects = iehl.drag_select(self.mouse, self.page, post_sel("p12"))
        time.sleep(0.3)
        sel = iehl.selection_text(self.page)
        r = self.check_selection("E26", "p12")
        ann = r["annotation"] or {}
        line = r["after"]["result_line"]
        text_rect = iehl.text_rects(self.page, post_sel("p12"))[-1]
        p12 = {"selection": sel, "check_id": r["check_id"], "posts": [x["status"] for x in r["posts"]],
               "gets": [x["status"] for x in r["gets"]],
               "sources": len(ann.get("sources", [])), "claims": len(ann.get("claims", [])),
               "painted": len((r["painted"] or {}).get("items", [])),
               "line": line, "line_first_seen_s": r["after"]["result_first_seen_s"],
               "checking_seen": r["status"]["seen"], "checking_visible_after": r["status"]["visible_after_0.6s"],
               "below_text": bool(line.get("rect")) and line["rect"]["top"] >= text_rect["bottom"] - 2,
               "inside_window": bool(line.get("rect")) and line["rect"]["left"] >= 0 and line["rect"]["top"] >= 0
               and line["rect"]["right"] <= line["vw"] and line["rect"]["bottom"] <= line["vh"],
               "selection_after": r["after"]["selection"], "screenshot": r["after"]["screenshot"]}
        # Scrolling: does the line stay with the text?
        y0 = self.page.evaluate("() => scrollY")
        self.page.mouse.wheel(0, -120)
        time.sleep(0.5)
        y1 = self.page.evaluate("() => scrollY")
        l2 = iehl.result_line(self.page)
        t2 = iehl.text_rects(self.page, post_sel("p12"))[-1]
        scroll = {"page_scrolled_px": y1 - y0, "line_visible": l2.get("visible"),
                  "line_top_before": line.get("rect", {}).get("top"), "line_top_after": (l2.get("rect") or {}).get("top"),
                  "text_bottom_before": text_rect["bottom"], "text_bottom_after": t2["bottom"],
                  "screenshot": self.shot("E26", "p12-after-scroll")}
        scroll["line_followed_text"] = (not l2.get("visible")) or abs(
            (scroll["line_top_after"] - scroll["line_top_before"]) - (t2["bottom"] - text_rect["bottom"])) <= 2
        # Hiding: a new selection hides the line. Select another post: p12's text is still selected, and a
        # drag that starts on selected text moves the text instead of selecting.
        self.page.mouse.wheel(0, 120)
        time.sleep(0.4)
        iehl.drag_select(self.mouse, self.page, post_sel("p13"))
        time.sleep(0.4)
        l3 = iehl.result_line(self.page)
        btn = iehl.check_button(self.page)
        hide = {"after_new_selection_visible": l3.get("visible"), "check_button_shown": btn is not None,
                "new_selection": iehl.selection_text(self.page),
                "screenshot": self.shot("E26", "p12-new-selection"),
                "on_press_of_check": "not observable on its own with the mouse: making the selection already hid the line"}
        self.page.mouse.click(1400, 20)
        time.sleep(0.3)
        others = dict(self.results.get("E26", {}).get("others", {}))
        for k, v in self.after.items():
            if k != "E26:p12" and v.get("result_line", {}).get("visible"):
                others[k] = {"line": v["result_line"]["text"], "look": v["result_line"].get("look"),
                             "painted_ranges": v["painted_ranges"], "screenshot": v.get("screenshot")}
        want = "∅ Source unavailable — not judged"
        ok = (line.get("visible") and line.get("text") == want and p12["sources"] == 0 and p12["painted"] == 0
              and p12["posts"] == [202] and hide["after_new_selection_visible"] is False)
        self.record("E26", "PASS" if ok else "FAIL",
                    f"p12: line {line.get('text')!r} (look {line.get('look')}), sources in the Annotation: {p12['sources']}, "
                    f"claims: {p12['claims']}, first seen after {p12['line_first_seen_s']} s; hides on a new selection: "
                    f"{hide['after_new_selection_visible'] is False}; stays with the text when the page scrolls: "
                    f"{scroll['line_followed_text']}; other lines seen in this run: "
                    f"{ {k: v['line'] for k, v in others.items()} }",
                    p12=p12, scroll=scroll, hide=hide, others=others)

    def E27(self):
        """p13: its source says 7 percent, the post 70. Record what the model returns; do not judge it."""
        def sel13():
            iehl.scroll_into_view(self.mouse, self.page, 'article[data-post-id="p13"]', target_frac=0.3)
            iehl.drag_select(self.mouse, self.page, post_sel("p13"))
        sel, r, painted_texts, rows, hovers, shot = self.run_post("E27", "p13", select=sel13)
        ann = r["annotation"] or {}
        fs = self.findings(ann)
        cards = [{"label": h["card"]["label"], "icon": h["card"]["icon"], "post_quote": h["card"]["post_quote"],
                  "source_quote": h["card"]["source_quote"], "verdict": h["card"]["verdict"],
                  "also": [(i["label"], i["note"]) for i in ((h["card"].get("also") or {}).get("items") or [])],
                  "inside_window": (h.get("box") or {}).get("inside_window"), "screenshot": h["screenshot"]}
                 for h in hovers if h.get("card")]
        coral = [f for f in fs if f["color"] == "contradicts"]
        self.record("E27", "RECORDED",
                    f"p13: {len(fs)} findings {[(f['type'], f['color'], f.get('post_quote')) for f in fs]}; "
                    f"verdicts {[c.get('verdict') for c in ann.get('claims', [])]}; Coral findings: {len(coral)}; "
                    f"every post_quote equals its painted span: {all(x['quote_eq_span'] and x['painted'] for x in rows) if rows else None}",
                    selection=sel, check_id=r["check_id"], rows=rows, painted=painted_texts, cards=cards,
                    result_line=r["after"]["result_line"], screenshot=shot, elapsed=r["elapsed"])

    def E29(self):
        """p14: its source is dated 2023, and the post calls the study brand-new. A "Time mismatch" (Lavender)
        finding is expected only because the dates confirm it; the note must state the source's date."""
        def sel14():
            iehl.scroll_into_view(self.mouse, self.page, 'article[data-post-id="p14"]', target_frac=0.35)
            iehl.drag_select(self.mouse, self.page, post_sel("p14"))
        sel, r, painted_texts, rows, hovers, shot = self.run_post("E29", "p14", select=sel14)
        ann = r["annotation"] or {}
        fs = self.findings(ann)
        lav = [f for f in fs if f["color"] == "time_mismatch"]
        dates = {s_["doc_id"]: s_.get("published_at") for s_ in ann.get("sources", [])}
        cards = [h["card"] for h in hovers if h.get("card") and h["card"]["label"] == LABELS["time_mismatch"][0]]
        painted_lav = [i for i in (r["painted"] or {}).get("items", []) if i["name"] == "ieh-time_mismatch"]
        ok = (bool(lav) and all(dates.get(f["source_doc"]) and dates[f["source_doc"]] in (f.get("explanation") or "")
                                and f["source_quote_verified"] for f in lav)
              and bool(painted_lav) and bool(cards) and all(x["quote_eq_span"] and x["painted"] for x in rows))
        self.record("E29", "PASS" if ok else "FAIL",
                    f"p14: {len(fs)} findings {[(f['type'], f['color'], f.get('post_quote')) for f in fs]}; source dates "
                    f"{dates}; Lavender findings {len(lav)}, painted {len(painted_lav)}, card with the label "
                    f"'Time mismatch' opened: {bool(cards)}; note: {lav[0].get('explanation') if lav else None!r}",
                    selection=sel, check_id=r["check_id"], rows=rows, painted=painted_texts, screenshot=shot,
                    cards=[{k: c[k] for k in ("label", "icon", "post_quote", "source_quote", "note", "verdict")} for c in cards])

    def E28(self):
        """No console error on the feed and on every fixture page (the favicon 404 of B-05 included)."""
        pages = [iehl.FEED, iehl.FEED + "rerender.html"] + [
            f"{iehl.SOURCES_ORIGIN}/{n}" for n in ("coffee-news.html", "coffee-abstract.html", "sleep-report.html",
                                                    "walking-study.html", "nap-study.html")]
        rows = []
        for url in pages:
            n = len(self.s.console)
            n_req = len(self.s.requests)
            self.page.goto(url)
            self.page.wait_for_load_state("load")
            time.sleep(1.2)
            msgs = self.s.console[n:]
            errs = [m for m in msgs if m["type"] in ("error", "pageerror")]
            fav = [q["url"] for q in self.s.requests[n_req:] if "favicon" in q["url"]]
            rows.append({"url": url, "console_errors": errs, "favicon_requests": fav, "ok": not errs and not fav})
        self.goto()
        ok = all(r["ok"] for r in rows)
        self.record("E28", "PASS" if ok else "FAIL",
                    f"{len(rows)} pages loaded; pages with a console error or a favicon request: "
                    f"{[r['url'] for r in rows if not r['ok']]}", pages=rows)

    def finalize_v3(self):
        """E22-E25, computed from what the takes of this run (and of earlier invocations of this job) showed."""
        store = self.results.setdefault("_v3", {})
        store.setdefault("after", {}).update(self.after)
        store.setdefault("layout", {}).update(self.layout)
        store.setdefault("hover_boxes", {}).update(self.hover_boxes)
        store.setdefault("lost", {}).update({k: v["lost"] for k, v in self.reach.items() if v["lost"]})
        self.results_path.write_text(json.dumps(self.results, indent=2, ensure_ascii=False))
        after, layout, boxes, lost = store["after"], store["layout"], store["hover_boxes"], store["lost"]

        # E22
        if lost:
            shown = {k: [x for x in v if x["sentence_shown"]] for k, v in lost.items()}
            shown = {k: v for k, v in shown.items() if v}
            good = {k: v for k, v in shown.items() if all(x["sentence_matches_value"] for x in v)}
            sentences = sorted({x["sentence_shown"] for v in shown.values() for x in v})
            self.record("E22", "PASS" if good else "FAIL",
                        f"takes with a lost-hop finding: {sorted(lost)}; takes where a card's main finding is that "
                        f"finding and shows the sentence: {sorted(shown)}; sentences shown: {sentences}",
                        takes=lost, shown_in=sorted(shown), sentences=sentences)
        # E23
        rows = {k: v for k, v in after.items() if v.get("painted_ranges")}
        if rows:
            def unseen(v):
                # A range under a higher-priority range is drawn in that range's colour, so its own
                # colour is not on screen. It counts as shown when an overlapping range shows its colour.
                items = v.get("highlight_pixel_share", [])
                shown = [x for x in items if (x["share"] or 0) >= 0.3]
                return [x for x in items if (x["share"] or 0) < 0.3
                        and not any(y["text"] in x["text"] or x["text"] in y["text"] for y in shown)]
            bad = [k for k, v in rows.items() if not v["selection"]["collapsed"] or v.get("clicked_away") or unseen(v)]
            self.record("E23", "PASS" if not bad else "FAIL",
                        f"{len(rows)} checks that painted ({sorted(rows)}); right after the paint, with no click: the page "
                        f"selection was gone and the highlight colour showed on the painted text in "
                        f"{len(rows) - len(bad)} of them; failing: {bad}",
                        checks={k: {"selection": v["selection"], "highlight_pixel_share": v.get("highlight_pixel_share"),
                                    "clicked_away": v.get("clicked_away"), "screenshot": v.get("screenshot")}
                                for k, v in rows.items()})
        # E24
        def partly(v):
            sp = [(x["span"]["start"], x["span"]["end"]) for x in v["reach"]]
            return any(a != b and a[0] < b[1] and b[0] < a[1] for i, a in enumerate(sp) for b in sp[i + 1:])
        allp = self.results.get("E20", {}).get("posts", {})
        p2 = {k: v for k, v in allp.items() if k.endswith(":p2") or partly(v)}
        if p2:
            r2 = [(k, x) for k, v in p2.items() for x in v["reach"]]
            unreach = [(k, x["type"]) for k, x in r2 if not x["reachable"]]
            stale = [(k, x["type"]) for k, x in r2 if x["reachable"] and not x.get("while_gliding_along_the_text", True)]
            overl = sorted(k for k, v in p2.items() if partly(v))
            self.record("E24", "NOT RUN" if not r2 else ("PASS" if not unreach and not stale else "FAIL"),
                        f"takes swept: {sorted(p2)}; takes whose findings overlap partly (the case of bug B-06): {overl}; "
                        f"spans: { {k: [(x['span']['start'], x['span']['end']) for x in v['reach']] for k, v in p2.items()} }; "
                        f"reachable by no pointer position: {unreach}; shown only when the pointer arrives from outside, "
                        f"not while it glides along the text: {stale}", posts=p2, partly_overlapping=overl)
        # E25
        lay = [x for v in layout.values() for x in v]
        hov = [(k, b) for k, v in boxes.items() for b in v]
        if lay or hov:
            outside = [(x["window"], x["range_text"]) for x in lay if not (x["box"] or {}).get("inside_window")]
            outside += [(k, b["range_text"]) for k, b in hov if not b["box"].get("inside_window")]
            capped = [x for x in lay if (x["box"] or {}).get("capped")]
            wheel_bad = [(x["window"], x["range_text"]) for x in capped
                         if not (x["wheel"]["card_still_open"] and x["wheel"]["reached_end"]
                                 and not x["wheel"]["page_scrolled"] and x["wheel"]["actions_inside_card"])]
            sizes = sorted({tuple(x["window"]) for x in lay})
            ok = not outside and not wheel_bad and (1440, 900) in sizes and (1280, 720) in sizes
            self.record("E25", "PASS" if ok else "FAIL",
                        f"window sizes tried on p7: {sizes}; cards read: {len(lay)} there and {len(hov)} while hovering "
                        f"the other takes at 1440x900; not fully inside the window: {outside}; capped cards: {len(capped)}; "
                        f"capped cards whose body did not scroll to its end with the wheel, or that closed, or where "
                        f"the page scrolled: {wheel_bad}",
                        layout=layout, hover_boxes={k: [{"range_text": b["range_text"], "inside_window": b["box"]["inside_window"],
                                                         "capped": b["box"]["capped"], "rect": b["box"]["rect"]} for b in v]
                                                    for k, v in boxes.items()})

    def prompt_button(self, text):
        return self.page.evaluate(
            """(t) => { const h = document.querySelector('[data-ieh-source-prompt]');
                 const b = Array.from(h.shadowRoot.querySelectorAll('button')).find(x => x.textContent.trim() === t);
                 const r = b.getBoundingClientRect(); return {x:(r.left+r.right)/2, y:(r.top+r.bottom)/2}; }""", text)

    def prompt_input(self):
        return self.page.evaluate(
            """() => { const h = document.querySelector('[data-ieh-source-prompt]');
                 const r = h.shadowRoot.querySelector('[data-part=input]').getBoundingClientRect();
                 return {x:(r.left+r.right)/2, y:(r.top+r.bottom)/2}; }""")

    def E10(self):
        self.goto()
        iehl.drag_select(self.mouse, self.page, "p.mock-banner")
        time.sleep(0.3)
        before = self.log_len()
        iehl.click_check_button(self.mouse, self.page)
        time.sleep(0.6)
        p1 = iehl.prompt_state(self.page)
        s1 = self.shot("E10", "prompt")
        if not p1 or not p1["visible"]:
            self.record("E10", "FAIL", "no link prompt", prompt=p1, screenshot=s1)
            return
        b = self.prompt_button("Cancel")
        self.mouse.move(b["x"], b["y"], steps=20)
        self.mouse.click()
        time.sleep(3.0)
        reqs, _ = iehl.new_backend_requests(self.log, before)
        p2 = iehl.prompt_state(self.page)
        cancel_ok = not any(r["method"] == "POST" for r in reqs) and (not p2 or not p2["visible"])
        s2 = self.shot("E10", "cancelled")
        # again, and paste the source address
        iehl.drag_select(self.mouse, self.page, "p.mock-banner")
        time.sleep(0.3)
        iehl.click_check_button(self.mouse, self.page)
        time.sleep(0.6)
        i = self.prompt_input()
        self.mouse.move(i["x"], i["y"], steps=15)
        self.mouse.click(pause=0.2)
        self.page.evaluate("() => navigator.clipboard.writeText('http://127.0.0.1:8200/sleep-report.html')")
        self.page.keyboard.press("Control+V")
        time.sleep(0.3)
        s3 = self.shot("E10", "pasted")
        sb = self.prompt_button("Check")
        sel = "MOCK test page. Every post, author, article and study here is fictional."
        before2 = self.log_len()
        self.mouse.move(sb["x"], sb["y"], steps=15)
        t0 = time.time()
        self.mouse.click()
        elapsed, pt = iehl.wait_painted(self.page, timeout=60)
        time.sleep(1.0)
        reqs2, _ = iehl.new_backend_requests(self.log, before2)
        posts = [r for r in reqs2 if r["method"] == "POST"]
        cid = next((g["path"].split("/")[-1] for g in reqs2 if g["method"] == "GET"), None)
        for p in posts:
            self.ledger.add("E10:banner+pasted-link", cid, p["status"])
        ann = iehl.fetch_annotation(cid) if cid else None
        if ann:
            (self.takes / f"e2e_E10_banner_{cid}.json").write_text(json.dumps(ann, indent=2))
        res10 = iehl.result_line(self.page)
        s4 = self.shot("E10", "after-submit")
        self.after["E10:banner"] = {"painted_ranges": len(pt["items"]) if pt else 0,
                                    "selection": iehl.selection_state(self.page), "result_line": res10,
                                    "claims": len((ann or {}).get("claims", [])),
                                    "sources": len((ann or {}).get("sources", [])), "screenshot": s4}
        sent_ok = [p["status"] for p in posts] == [202]
        self.record("E10", "PASS" if (cancel_ok and sent_ok) else "FAIL",
                    f"prompt opened; cancel sent nothing={cancel_ok}; pasted link sent POST {[p['status'] for p in posts]}; "
                    f"painted {len(pt['items']) if pt else 0} ranges (banner text is not a claim, so none is fine)",
                    prompt_text=p1["text"], check_id=cid, budget_used=self.ledger.count(),
                    findings=len(self.findings(ann)), screenshots=[s1, s2, s3, s4], elapsed=elapsed)

    def E11(self):
        url = iehl.FEED + "rerender.html"
        self.goto(url)
        iehl.drag_select(self.mouse, self.page, ".post-text")
        time.sleep(0.3)
        r = self.check_selection("E11", "p11")
        before = r["painted"]
        s1 = self.shot("E11", "painted")
        # the pointer sweep, before the post re-renders (p11's findings often overlap partly: E24)
        self.keep_reach("E11:p11", r["painted"], r["annotation"])
        btn = self.page.locator(".post-expand").bounding_box()
        self.mouse.move(btn["x"] + btn["width"] / 2, btn["y"] + btn["height"] / 2, steps=15)
        self.mouse.click(pause=0.8)
        after = iehl.painted(self.page)
        s2 = self.shot("E11", "expanded")
        self.record("E11", "RECORDED",
                    f"before expand: {[(i['name'], i['text']) for i in before['items']]}; after expand: "
                    f"{[(i['name'], i['text'], len(i['rects'])) for i in after['items']]}",
                    check_id=r["check_id"], screenshots=[s1, s2])

    def E12(self):
        """Run with the backend stopped."""
        self.goto()
        iehl.drag_select(self.mouse, self.page, post_sel("p7"))
        time.sleep(0.3)
        n_err = len(self.s.console)
        sel_rect = iehl.selection_rect(self.page)
        iehl.click_check_button(self.mouse, self.page)
        _, _, st = iehl.wait_painted_watch_status(self.page, timeout=5.0, interval=0.01)
        pt = iehl.painted(self.page)
        self.E15_part("backend_down", data={
            "seen": st["seen"], "texts": st["texts"], "samples": st["samples"], "visible_after_5s": st["visible_at_end"],
            "checked_text_rect": sel_rect,
            "ok": st["visible_at_end"] is False and all(t.startswith("Checking\u2026") for t in st["texts"])})
        c = iehl.card(self.page)
        pr = iehl.prompt_state(self.page)
        failed_line = iehl.result_line(self.page)
        s = self.shot("E12", "backend-down")
        # page still works: a new selection shows the button again
        self.page.mouse.click(1400, 20)
        iehl.drag_select(self.mouse, self.page, post_sel("p1"))
        time.sleep(0.3)
        b = iehl.check_button(self.page)
        new_console = self.s.console[n_err:]
        ok = not pt["items"] and c is None and b is not None and not [m for m in new_console if m["type"] == "pageerror"]
        self.results.setdefault("_v3", {})["failed_line"] = failed_line
        self.record("E12", "PASS" if ok else "FAIL",
                    f"result line after the failed check: {failed_line.get('text')!r} (visible {failed_line.get('visible')}); "
                    f"painted={len(pt['items'])}, card={c is not None}, prompt visible={bool(pr and pr['visible'])}, "
                    f"page still selects and shows Check={b is not None}; new console messages: "
                    f"{[m['text'][:80] for m in new_console]}", screenshot=s)

    def network_summary(self):
        hosts = {}
        for r in self.s.requests:
            h = r["url"].split("/")[2] if "://" in r["url"] else r["url"]
            key = ("sw " if r["from_sw"] else "page ") + h
            hosts[key] = hosts.get(key, 0) + 1
        return hosts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path.home() / "iehl-demo" / "out")
    ap.add_argument("--only", default="E01,E02,E03,E08,E09,E10,E11,E26,E27,E28,E29,E21",
                    help="E03 also gives E04-E07 and E15-E19; E20 and E22-E25 are computed after every run; "
                         "E12 needs the backend stopped, so run it on its own")
    ap.add_argument("--headed", action="store_true")
    a = ap.parse_args()
    a.out = a.out.expanduser()
    if iehl.is_replay_backend():
        a.out = iehl.rehearsal_out(a.out)
        print(f"REHEARSAL: port 8000 is the replay stand-in. Nothing here is a test result. Writing to {a.out}")
    iehl.job_date(a.out)
    only, seen = [], set()
    for tid in a.only.split(","):
        tid = "E03" if tid in P7_GROUP else tid
        if tid not in seen and tid not in COMPUTED:
            seen.add(tid)
            only.append(tid)
    only.sort(key=lambda t: t == "E21")  # E21 last: it reuses the other takes
    with sync_playwright() as pw:
        s = iehl.Session(pw, a.out, viewport=(1440, 900), headless=not a.headed)
        run = Run(a.out, s)
        try:
            for tid in only:
                fn = getattr(run, "E03_E07" if tid == "E03" else tid)
                try:
                    fn()
                except Exception as e:  # noqa: BLE001
                    run.record(tid, "ERROR", f"{type(e).__name__}: {e}")
                    try:
                        run.shot(tid, "error")
                    except Exception:  # noqa: BLE001
                        pass
        finally:
            try:
                run.E20()
            except Exception as e:  # noqa: BLE001
                run.record("E20", "ERROR", f"{type(e).__name__}: {e}")
            try:
                run.finalize_v3()
            except Exception as e:  # noqa: BLE001
                run.record("E22-E25", "ERROR", f"{type(e).__name__}: {e}")
            net = run.network_summary()
            timings_path = a.out / "e2e" / "timings.jsonl"
            with timings_path.open("a") as f:
                for t in run.timings:
                    f.write(json.dumps(t) + "\n")
            netp = a.out / "e2e" / f"network_{int(time.time())}.json"
            netp.write_text(json.dumps({"by_host": net, "requests": s.requests}, indent=2))
            print("network by host:", net)
            print(f"checks used so far: {run.ledger.count()} of {iehl.BUDGET}"
                  + (" (rehearsal: none of these was a model check)" if run.rehearsal else ""))
            s.close()


if __name__ == "__main__":
    main()
