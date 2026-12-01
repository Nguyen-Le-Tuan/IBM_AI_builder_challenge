"""Shared browser helpers for the Inline Evidence Highlights demo tooling.

Written by Claude (Anthropic) for the team's local end-to-end test and demo
recording. This is test tooling, not product code: it only drives the built
extension like a user would (real mouse drags, clicks and hovers) and reads
what the extension draws. It never changes the extension's DOM.

All pages driven here are the team's own MOCK fixture on 127.0.0.1.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
EXT_DIST = REPO / "extension" / "dist"
FEED = "http://127.0.0.1:8100/"
FEED_ORIGIN = "http://127.0.0.1:8100"
BACKEND = "http://127.0.0.1:8000"
SOURCES_ORIGIN = "http://127.0.0.1:8200"
BUDGET = int(os.environ.get("IEHL_BUDGET", "40"))  # model checks for one job (v3: 40; v2: 50); one ledger per --out folder
# Background colours of the extension's highlights (extension/src/content/highlights.ts), for pixel checks.
HIGHLIGHT_RGB = {"matches": (0xD5, 0xF2, 0xE1), "changed": (0xFC, 0xEB, 0xC0), "contradicts": (0xFA, 0xD7, 0xCF),
                 "time_mismatch": (0xE6, 0xE0, 0xF8), "not_found": (0xE5, 0xE9, 0xEE)}
PRIORITY = {"contradicts": 5, "changed": 4, "time_mismatch": 3, "not_found": 2, "matches": 1}
LABELS = {
    "matches": ("Matches source", "\u2713"),
    "changed": ("Changed from source", "\u2260"),
    "contradicts": ("Contradicts source", "\u2715"),
    "time_mismatch": ("Time mismatch", "\u23f1"),
    "not_found": ("Not found in source", "\u2205"),
}
ALLOWED_HOSTS = ("127.0.0.1:8100", "127.0.0.1:8200", "127.0.0.1:8000")

# Ask Playwright to report the service worker's own network requests on the context.
os.environ.setdefault("PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS", "1")


class Session:
    """One persistent Chromium context with the unpacked extension loaded."""

    def __init__(self, pw, out: Path, viewport=(1440, 900), video_dir: Path | None = None,
                 headless: bool = True, device_scale_factor: float = 1, extra_args: list | None = None):
        self.out = out
        self.profile = Path(tempfile.mkdtemp(prefix="iehl-profile-"))
        kwargs = dict(
            user_data_dir=str(self.profile),
            channel="chromium",
            headless=headless,
            viewport={"width": viewport[0], "height": viewport[1]},
            device_scale_factor=device_scale_factor,
            args=[
                f"--disable-extensions-except={EXT_DIST}",
                f"--load-extension={EXT_DIST}",
                "--hide-scrollbars",
                *(extra_args or []),
            ],
        )
        if video_dir is not None:
            kwargs["record_video_dir"] = str(video_dir)
            kwargs["record_video_size"] = {"width": viewport[0], "height": viewport[1]}
        self.ctx = pw.chromium.launch_persistent_context(**kwargs)
        self.ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=FEED_ORIGIN)
        self.console: list[dict] = []
        self.requests: list[dict] = []
        self.ctx.on("console", lambda m: self.console.append(
            {"type": m.type, "text": m.text, "url": (m.location or {}).get("url", "")}))
        self.ctx.on("weberror", lambda e: self.console.append({"type": "pageerror", "text": str(e.error)}))
        self.ctx.on("request", self._on_request)
        sws = self.ctx.service_workers
        self.sw = sws[0] if sws else self.ctx.wait_for_event("serviceworker", timeout=15000)
        self.extension_id = self.sw.url.split("/")[2]
        self.page = self.ctx.pages[0] if self.ctx.pages else self.ctx.new_page()

    def _on_request(self, req):
        sw = False
        try:
            sw = req.service_worker is not None
        except Exception:
            pass
        self.requests.append({"url": req.url, "method": req.method, "from_sw": sw, "t": time.time()})

    def close(self):
        try:
            self.ctx.close()
        finally:
            shutil.rmtree(self.profile, ignore_errors=True)


# ---------------------------------------------------------------- page reading

JS_TEXT_RECT = r"""
([sel, idx, startChar, endChar]) => {
  // Rect of characters [startChar, endChar) in the idx-th element matching sel,
  // measured over its full textContent (walks text nodes).
  const el = document.querySelectorAll(sel)[idx];
  if (!el) return null;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let pos = 0, n, s = null, e = null;
  while ((n = walker.nextNode())) {
    const len = n.data.length;
    if (s === null && startChar < pos + len) s = [n, startChar - pos];
    if (e === null && endChar <= pos + len) { e = [n, endChar - pos]; break; }
    pos += len;
  }
  if (!s || !e) return null;
  const r = document.createRange();
  r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]);
  const rects = Array.from(r.getClientRects()).filter(x => x.width > 0).map(x => ({left:x.left, top:x.top, right:x.right, bottom:x.bottom}));
  return rects;
}
"""

JS_PAINTED = r"""
() => {
  const out = [];
  if (!window.CSS || !CSS.highlights) return {supported: false, items: out};
  for (const [name, h] of CSS.highlights) {
    if (!name.startsWith('ieh-')) continue;
    for (const r of h) {
      const rects = Array.from(r.getClientRects()).filter(x => x.width > 0)
        .map(x => ({left:x.left, top:x.top, right:x.right, bottom:x.bottom}));
      out.push({name, priority: h.priority, text: r.toString(), rects});
    }
  }
  return {supported: true, items: out};
}
"""

JS_CARD = r"""
() => {
  const hosts = document.querySelectorAll('[data-ieh-card]');
  if (hosts.length === 0) return null;
  const host = hosts[hosts.length - 1];
  const sr = host.shadowRoot;
  const q = (s) => sr ? sr.querySelector(s) : null;
  const t = (s) => { const e = q(s); return e ? e.textContent : null; };
  const b = host.getBoundingClientRect();
  const btn = q('[data-ieh-copy]');
  const br = btn ? btn.getBoundingClientRect() : null;
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect();
                     return {left:r.left, top:r.top, right:r.right, bottom:r.bottom}; };
  const open = q('[data-ieh-open]');
  const also = q('[data-ieh-also]');
  return {
    count: hosts.length,
    theme: host.className,
    side: host.getAttribute('data-ieh-side') || (host.parentElement && host.parentElement.getAttribute('data-ieh-side')),
    icon: t('.card-icon'), label: t('.card-label'),
    post_quote: t('.card-post blockquote'), post_missing: t('.card-post .card-missing'),
    source_quote: t('.card-source blockquote'), source_missing: t('.card-source .card-missing'),
    unverified_note: t('.card-unverified-note'),
    chain: t('[data-ieh-chain]'), lost_hop: t('[data-ieh-lost-hop]'), note: t('.card-note'),
    verdict: t('[data-ieh-verdict]'),
    open: open ? {text: open.textContent, href: open.getAttribute('href'), target: open.getAttribute('target'),
                  rel: open.getAttribute('rel'), tag: open.tagName, rect: R(open)} : null,
    also: also ? {heading: (also.querySelector('h2') || {}).textContent || null, rect: R(also),
                  items: Array.from(also.querySelectorAll('[data-ieh-also-item]')).map(li => ({
                    icon: (li.querySelector('.card-also-icon') || {}).textContent || null,
                    label: (li.querySelector('.card-also-label') || {}).textContent || null,
                    note: (li.querySelector('.card-also-note') || {}).textContent || null,
                    lost_hop: (li.querySelector('[data-ieh-also-lost-hop]') || {}).textContent || null}))} : null,
    parts: {post: R(q('.card-post')), source: R(q('.card-source')), verdict: R(q('[data-ieh-verdict]')),
            chain: R(q('[data-ieh-chain]')), lost_hop: R(q('[data-ieh-lost-hop]')), header: R(q('.card-header'))},
    copy_button: btn ? btn.textContent : null,
    copy_rect: br ? {left:br.left, top:br.top, right:br.right, bottom:br.bottom} : null,
    rect: {left:b.left, top:b.top, right:b.right, bottom:b.bottom},
  };
}
"""

JS_CHECK_BUTTON = r"""
() => {
  const h = document.querySelector('[data-ieh-check]');
  if (!h || h.hasAttribute('hidden') || h.style.display === 'none') return null;
  // The rectangle is the "Check" button's own. Since the night branch the host also holds a second
  // button, "Other source…" (`choose`); `host` is the rectangle of both together.
  const R = (e) => { const r = e.getBoundingClientRect(); return {left:r.left, top:r.top, right:r.right, bottom:r.bottom}; };
  const buttons = h.shadowRoot ? h.shadowRoot.querySelectorAll('button') : [];
  const r = buttons.length ? R(buttons[0]) : R(h);
  const choose = h.shadowRoot ? h.shadowRoot.querySelector('button[data-part=choose]') : null;
  return {...r, host: R(h), choose: choose ? R(choose) : null,
          vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight};
}
"""

JS_STATUS = r"""
() => {
  // The extension's own "Checking..." state (read only).
  const h = document.querySelector('[data-ieh-status]');
  if (!h) return {present: false, visible: false};
  const visible = !h.hasAttribute('hidden') && getComputedStyle(h).display !== 'none';
  const r = h.getBoundingClientRect();
  const sr = h.shadowRoot;
  const span = sr ? sr.querySelector('[role=status]') : null;
  return {present: true, visible, text: span ? span.textContent : null,
          rect: {left:r.left, top:r.top, right:r.right, bottom:r.bottom}};
}
"""

JS_RESULT = r"""
() => {
  // The extension's result line after a check that paints nothing (T69). Read only.
  const h = document.querySelector('[data-ieh-result]');
  if (!h) return {present: false, visible: false};
  const visible = !h.hasAttribute('hidden') && getComputedStyle(h).display !== 'none';
  const r = h.getBoundingClientRect();
  const sr = h.shadowRoot;
  const span = sr ? sr.querySelector('[role=status]') : null;
  const cs = span ? getComputedStyle(span) : null;
  return {present: true, visible, text: span ? span.textContent : null, look: span ? span.className : null,
          background: cs ? cs.backgroundColor : null,
          rect: {left:r.left, top:r.top, right:r.right, bottom:r.bottom}, vw: innerWidth, vh: innerHeight};
}
"""

JS_SELECTION_STATE = r"""
() => {
  const s = document.getSelection();
  if (!s) return {rangeCount: 0, collapsed: true, chars: 0};
  return {rangeCount: s.rangeCount, collapsed: s.rangeCount === 0 || s.isCollapsed, chars: String(s).length};
}
"""

JS_CARD_BOX = r"""
() => {
  // Where the extension's card is, whether it was capped (B-07 fix), and how far its body can scroll. Read only.
  const hosts = document.querySelectorAll('[data-ieh-card]');
  if (hosts.length === 0) return null;
  const host = hosts[hosts.length - 1];
  const sr = host.shadowRoot;
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect();
                     return {left:r.left, top:r.top, right:r.right, bottom:r.bottom}; };
  const body = sr ? sr.querySelector('.card-body') : null;
  const b = R(host);
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  return {count: hosts.length, rect: b, vw, vh,
          inside_window: b.left >= 0 && b.top >= 0 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5,
          capped: host.hasAttribute('data-ieh-capped'), max_height: host.style.maxHeight || null,
          side: host.getAttribute('data-ieh-side'),
          header: R(sr && sr.querySelector('.card-header')), body: R(body),
          actions: R(sr && sr.querySelector('.card-actions')),
          body_overflow_y: body ? getComputedStyle(body).overflowY : null,
          body_scroll_top: body ? body.scrollTop : null,
          body_scroll_room: body ? body.scrollHeight - body.clientHeight : null,
          page_scroll_y: window.scrollY};
}
"""

JS_SELECTION_RECT = r"""
() => {
  const s = document.getSelection();
  if (!s || s.rangeCount === 0) return null;
  const r = s.getRangeAt(0).getBoundingClientRect();
  return {left:r.left, top:r.top, right:r.right, bottom:r.bottom};
}
"""

JS_QUOTE_IN_PAGE = r"""
(quote) => {
  // Where a quote sits on the source page that "Open evidence" opened (read only).
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = []; let text = ''; let n;
  while ((n = w.nextNode())) { nodes.push([n, text.length]); text += n.data; }
  const at = text.indexOf(quote);
  const base = {href: location.href, scrollY: Math.round(scrollY), innerHeight, docHeight: document.documentElement.scrollHeight};
  if (at < 0) return {...base, found: false};
  const locate = (pos) => { for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i][1] <= pos) return [nodes[i][0], pos - nodes[i][1]]; };
  const r = document.createRange();
  const a = locate(at), b = locate(at + quote.length - 1);
  r.setStart(a[0], a[1]); r.setEnd(b[0], b[1] + 1);
  const rs = Array.from(r.getClientRects()).filter(x => x.width > 0);
  const rect = {left: Math.min(...rs.map(x => x.left)), top: Math.min(...rs.map(x => x.top)),
                right: Math.max(...rs.map(x => x.right)), bottom: Math.max(...rs.map(x => x.bottom))};
  return {...base, found: true, rect, in_viewport: rect.top >= 0 && rect.bottom <= innerHeight};
}
"""

JS_PROMPT = r"""
() => {
  const h = document.querySelector('[data-ieh-source-prompt]');
  if (!h) return null;
  const visible = !h.hasAttribute('hidden') && getComputedStyle(h).display !== 'none';
  const sr = h.shadowRoot;
  const r = h.getBoundingClientRect();
  return {visible, text: sr ? sr.textContent.replace(/\s+/g,' ').trim() : null,
          rect: {left:r.left, top:r.top, right:r.right, bottom:r.bottom}};
}
"""


def text_rects(page, sel, idx=0, start=0, end=None):
    if end is None:
        end = page.evaluate("([s,i]) => document.querySelectorAll(s)[i].textContent.length", [sel, idx])
    return page.evaluate(JS_TEXT_RECT, [sel, idx, start, end])


def painted(page):
    return page.evaluate(JS_PAINTED)


def card(page):
    return page.evaluate(JS_CARD)


def check_button(page):
    return page.evaluate(JS_CHECK_BUTTON)


def prompt_state(page):
    return page.evaluate(JS_PROMPT)


def status_state(page):
    return page.evaluate(JS_STATUS)


def selection_rect(page):
    return page.evaluate(JS_SELECTION_RECT)


def result_line(page):
    return page.evaluate(JS_RESULT)


def selection_state(page):
    return page.evaluate(JS_SELECTION_STATE)


def card_box(page):
    return page.evaluate(JS_CARD_BOX)


def highlight_share(png: Path, rect, color: str, scale=1.0, tol=10):
    """Share of the pixels of one rectangle of a screenshot that have the highlight's background colour.

    Text pixels are dark, so a painted, visible highlight gives well over a third; a highlight hidden
    under the page selection, or no highlight at all, gives about zero.
    """
    from PIL import Image
    want = HIGHLIGHT_RGB.get(color)
    if want is None:
        return None
    box = tuple(int(round(v * scale)) for v in (rect["left"], rect["top"], rect["right"], rect["bottom"]))
    im = Image.open(png).convert("RGB").crop(box)
    px = list(im.getdata())
    if not px:
        return None
    hit = sum(1 for (r, g, b) in px if abs(r - want[0]) <= tol and abs(g - want[1]) <= tol and abs(b - want[2]) <= tol)
    return round(hit / len(px), 3)


def selection_text(page):
    """The text the extension sends as `post_text`: the selection Range's own text (`range.toString()`,
    extension/src/content/selection.ts). A finding's `post_span` counts in this text. It is not the
    rendered text: between two paragraphs it holds the page source's white space, not a blank line."""
    return page.evaluate(
        "() => { const s = document.getSelection(); return s && s.rangeCount ? s.getRangeAt(0).toString() : ''; }")


def selection_shown_text(page):
    """The selection as a reader sees it (`Selection.toString()`): one blank line between paragraphs."""
    return page.evaluate("() => String(document.getSelection())")


# ---------------------------------------------------------------- user actions

class Mouse:
    """Real mouse moves through page.mouse, remembering the position (for the overlay cursor)."""

    def __init__(self, page, on_move=None, on_click=None):
        self.page = page
        self.x, self.y = 720.0, 450.0
        self.on_move = on_move
        self.on_click = on_click

    def move(self, x, y, steps=25, pause=0.0):
        steps = max(1, int(steps))
        x0, y0 = self.x, self.y
        for i in range(1, steps + 1):
            t = i / steps
            e = t * t * (3 - 2 * t)  # smoothstep
            xi, yi = x0 + (x - x0) * e, y0 + (y - y0) * e
            self.page.mouse.move(xi, yi)
            if self.on_move:
                self.on_move(xi, yi)
        self.x, self.y = x, y
        if pause:
            time.sleep(pause)

    def click(self, pause=0.0):
        if self.on_click:
            self.on_click(self.x, self.y)
        self.page.mouse.down()
        time.sleep(0.06)
        self.page.mouse.up()
        if pause:
            time.sleep(pause)

    def drag(self, x1, y1, x2, y2, steps=40, approach_steps=20, hold=0.15):
        self.move(x1, y1, steps=approach_steps)
        time.sleep(hold)
        self.page.mouse.down()
        self.move(x2, y2, steps=steps)
        time.sleep(hold)
        self.page.mouse.up()


def scroll_into_view(mouse: Mouse, page, sel, idx=0, target_frac=0.45, step_px=80, pause=0.03):
    """Scroll with the mouse wheel (like a user) until the element's top sits near target_frac of the viewport."""
    vh = page.viewport_size["height"]
    for _ in range(200):
        top = page.evaluate("([s,i]) => document.querySelectorAll(s)[i].getBoundingClientRect().top", [sel, idx])
        delta = top - vh * target_frac
        at_end = page.evaluate("() => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight")
        at_top = page.evaluate("() => scrollY <= 0")
        if abs(delta) < step_px or (delta > 0 and at_end) or (delta < 0 and at_top):
            break
        page.mouse.wheel(0, step_px if delta > 0 else -step_px)
        time.sleep(pause)
    time.sleep(0.25)


def drag_select(mouse: Mouse, page, sel, idx=0, start=0, end=None, **kw):
    """Select characters [start, end) of an element with a real mouse drag."""
    rects = text_rects(page, sel, idx, start, end)
    if not rects:
        raise RuntimeError(f"no text rects for {sel}[{idx}]")
    first, last = rects[0], rects[-1]
    x1 = first["left"] + 1
    y1 = (first["top"] + first["bottom"]) / 2
    x2 = last["right"] - 1
    y2 = (last["top"] + last["bottom"]) / 2
    mouse.drag(x1, y1, x2, y2, **kw)
    return rects


def click_check_button(mouse: Mouse, page, steps=20, pause=0.0):
    b = check_button(page)
    if b is None:
        return None
    mouse.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, steps=steps, pause=0.25)
    t = time.time()
    mouse.click(pause=pause)
    return t


def wait_painted(page, timeout=90.0, interval=0.05):
    """Wait until any ieh-* highlight is registered. Returns (elapsed_s, painted) or (None, last)."""
    t0 = time.time()
    last = None
    while time.time() - t0 < timeout:
        last = painted(page)
        if last["items"]:
            return time.time() - t0, last
        time.sleep(interval)
    return None, last


def wait_painted_watch_status(page, timeout=90.0, interval=0.03, done=None):
    """Like wait_painted, and also samples the extension's "Checking..." state on the way.

    Returns (elapsed_s or None, painted, status) where status says whether the state was seen,
    every text it showed, where it first was, and whether it was still visible at the first paint.
    `done()` may end the wait early (a check that finished and painted nothing).
    """
    t0 = time.time()
    st = {"seen": False, "texts": [], "first_rect": None, "first_seen_s": None, "samples": 0,
          "visible_at_paint": None, "visible_at_end": None, "result_first_seen_s": None,
          "status_visible_with_result": None}
    last, elapsed = None, None
    grace_until = None
    while time.time() - t0 < timeout:
        both = page.evaluate("() => [(%s)(), (%s)(), (%s)()]" % (JS_STATUS, JS_PAINTED, JS_RESULT))
        s, last, res = both
        st["samples"] += 1
        if res.get("visible") and st["result_first_seen_s"] is None:
            # the result line of a check that painted nothing: the check is over
            st["result_first_seen_s"] = round(time.time() - t0, 3)
            st["status_visible_with_result"] = s["visible"]
        if s["visible"]:
            if not st["seen"]:
                st.update(seen=True, first_rect=s["rect"], first_seen_s=round(time.time() - t0, 3))
            if s["text"] not in st["texts"]:
                st["texts"].append(s["text"])
        if last["items"]:
            elapsed = time.time() - t0
            st["visible_at_paint"] = s["visible"]
            break
        if st["result_first_seen_s"] is not None:
            break
        if grace_until is None and done is not None and done(time.time() - t0):
            # The backend has answered. The paint, or the result line, follows a moment later:
            # keep sampling for a short while before deciding that nothing is shown.
            grace_until = time.time() + 2.0
        if grace_until is not None and time.time() > grace_until:
            break
        time.sleep(interval)
    st["visible_at_end"] = status_state(page)["visible"]
    return elapsed, last, st


def wait_card(page, timeout=3.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        c = card(page)
        if c is not None:
            return c
        time.sleep(0.05)
    return None


# ---------------------------------------------------------------- backend log

LOG_LINE = re.compile(r'"(POST|GET) (/checks[^ ]*) HTTP/1\.1" (\d{3})')


def backend_log_lines(log_path: Path):
    try:
        return log_path.read_text(errors="replace").splitlines()
    except FileNotFoundError:
        return []


def backend_requests(lines):
    out = []
    for ln in lines:
        m = LOG_LINE.search(ln)
        if m:
            out.append({"method": m.group(1), "path": m.group(2), "status": int(m.group(3))})
    return out


def fetch_annotation(check_id: str):
    """Read a stored result back from the backend (GET, no model call)."""
    with urllib.request.urlopen(f"{BACKEND}/checks/{check_id}", timeout=10) as r:
        return json.loads(r.read())


class Ledger:
    """Running count of POST /checks (each one is a model check against BUDGET)."""

    def __init__(self, path: Path):
        self.path = path

    def entries(self):
        if not self.path.exists():
            return []
        return [json.loads(x) for x in self.path.read_text().splitlines() if x.strip()]

    def count(self):
        return len(self.entries())

    def add(self, purpose: str, check_id: str | None, status: int | None):
        e = {"n": self.count() + 1, "purpose": purpose, "check_id": check_id, "status": status,
             "at": time.strftime("%Y-%m-%dT%H:%M:%S%z")}
        with self.path.open("a") as f:
            f.write(json.dumps(e) + "\n")
        return e


def new_backend_requests(log_path: Path, since_len: int):
    lines = backend_log_lines(log_path)
    return backend_requests(lines[since_len:]), len(lines)


def page_text(url: str) -> str:
    """Visible text of a fixture source page (MOCK, local), whitespace-normalised."""
    import html as _html
    with urllib.request.urlopen(url, timeout=10) as r:
        raw = r.read().decode("utf-8", "replace")
    raw = re.sub(r"(?is)<(script|style)[^>]*>.*?</\\1>", " ", raw)
    txt = _html.unescape(re.sub(r"<[^>]+>", " ", raw))
    return re.sub(r"\\s+", " ", txt).strip()


def lost_hop_is_right(ann: dict, finding: dict) -> bool | None:
    """Independent check of a finding's lost_at_hop against the fixture texts, ignoring case.

    d2->d1: the quote is in the study (d2) and not in the article (d1).
    d1->post: the quote is in the article (d1).
    """
    hop = finding.get("lost_at_hop")
    if not hop:
        return None
    urls = {s["doc_id"]: s["url"] for s in ann.get("sources", [])}
    q = re.sub(r"\\s+", " ", finding.get("source_quote", "")).strip().lower()
    if not q:
        return False
    t1 = page_text(urls["d1"]).lower() if "d1" in urls else ""
    t2 = page_text(urls["d2"]).lower() if "d2" in urls else ""
    if hop == "d2\u2192d1":
        return q in t2 and q not in t1
    if hop == "d1\u2192post":
        return q in t1
    return False


# ---------------------------------------------------------------- job, backend kind, expectations

def job_date(out: Path) -> str:
    """The UTC date on which this job (this --out folder) started, as YYYY-MM-DD. Written once."""
    f = out / "job.json"
    if f.exists():
        return json.loads(f.read_text())["date"]
    out.mkdir(parents=True, exist_ok=True)
    d = time.strftime("%Y-%m-%d", time.gmtime())
    f.write_text(json.dumps({"date": d, "budget": BUDGET}))
    return d


def is_replay_backend() -> bool:
    """True when port 8000 is tools/demo/replay_backend.py (stored results, no model), not the product backend."""
    try:
        with urllib.request.urlopen(BACKEND + "/__replay", timeout=3) as r:
            return r.status == 200 and json.loads(r.read()).get("replay") is True
    except Exception:  # noqa: BLE001
        return False


def rehearsal_out(out: Path) -> Path:
    """Rehearsals never write next to real results: they get their own folder under --out."""
    return out / "rehearsal"


def all_findings(ann):
    return [{**f, "claim_id": c.get("claim_id"), "_claim": c}
            for c in (ann or {}).get("claims", []) for f in c.get("findings", [])]


def _host(url):
    from urllib.parse import urlsplit
    try:
        return urlsplit(url).hostname or url
    except ValueError:
        return url


def _last_segment(url):
    from urllib.parse import urlsplit
    try:
        parts = [p for p in urlsplit(url).path.split("/") if p]
    except ValueError:
        return ""
    return parts[-1] if parts else ""


def chain_steps(ann):
    """The chain post -> ... the strip walks (at most two steps), as source dicts."""
    sources = {s["doc_id"]: s for s in ann.get("sources", [])}
    steps, seen, cur = [], {"post"}, "post"
    for _ in range(2):
        nxt = next((e["to"] for e in ann.get("provenance", [])
                    if e["from"] == cur and e["to"] not in seen and e["to"] in sources), None)
        if nxt is None:
            break
        seen.add(nxt)
        steps.append(sources[nxt])
        cur = nxt
    return steps


def expected_chain(ann):
    """The strip text the card should show (#96, #112), computed from the Annotation alone."""
    steps = chain_steps(ann)
    if not steps:
        return None
    text = "Post"
    for st in steps:
        host, seg = _host(st["url"]), _last_segment(st["url"])
        shares = any(o is not st and _host(o["url"]) == host for o in steps)
        text += " \u2192 " + (host + "/" + seg if shares and seg else host)
        if st.get("published_at"):
            text += " (" + st["published_at"] + ")"
    return text


def expected_verdict(ann, claim):
    """The verdict line the card should show (#116, #119), or None when it should show no line."""
    sources = ann.get("sources", [])
    names = []
    for i in claim.get("relative_to") or []:
        src = next((s for s in sources if s["doc_id"] == i), None)
        if src is None:
            continue
        host, seg = _host(src["url"]), _last_segment(src["url"])
        shares = any(o["doc_id"] != src["doc_id"] and _host(o["url"]) == host for o in sources)
        name = host + "/" + seg if shares and seg else host
        if name not in names:
            names.append(name)
    if not names:
        return None
    lead = {"supported": "Claim supported by ", "contradicted": "Claim contradicted by ",
            "not_established": "Claim not established by ",
            "conflicting": "Sources conflict on this claim: "}.get(claim.get("verdict"))
    return lead + ", ".join(names) if lead else None


def expected_open_href(finding, source_url):
    """The address "Open evidence" should carry (#115): a text fragment only for a verified quote."""
    from urllib.parse import quote
    q = (finding.get("source_quote") or "").strip()
    if finding.get("source_quote_verified") is True and q:
        def enc(part):  # encodeURIComponent, then "-" escaped
            return quote(part, safe="!~*'()").replace("-", "%2D")
        words = q.split()
        if len(words) >= 9:   # night branch 2026-12-01: a long quote is a range, first 4 words to last 4
            frag = enc(" ".join(words[:4])) + "," + enc(" ".join(words[-4:]))
        else:
            frag = enc(q)
        return source_url + ("" if "#" in source_url else "#") + ":~:text=" + frag
    return source_url


def source_url_of(ann, finding):
    return next((s["url"] for s in ann.get("sources", []) if s["doc_id"] == finding.get("source_doc")), None)


def region_changed(png_a: Path, png_b: Path, rect, scale=1.0, threshold=6.0):
    """Mean absolute pixel difference of one rectangle between two screenshots (0-255), and whether it passes."""
    from PIL import Image, ImageChops, ImageStat
    box = tuple(int(round(v * scale)) for v in (rect["left"], rect["top"], rect["right"], rect["bottom"]))
    a = Image.open(png_a).convert("RGB").crop(box)
    b = Image.open(png_b).convert("RGB").crop(box)
    if a.size != b.size or a.size[0] == 0 or a.size[1] == 0:
        return None, False
    diff = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3
    return round(diff, 2), diff > threshold
