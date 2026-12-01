"""Record the product walkthrough video in one command (final cut of prompt v3).

Written by Claude (Anthropic). Demo tooling, not product code.

  ~/iehl-demo/.venv-demo/bin/python tools/demo/record_demo.py --out ~/iehl-demo/out

What it does:
  1. Checks the fixture (8100/8200) and backend (8000) are up and the check budget allows the run.
  2. Opens Playwright's Chromium with the built extension (extension/dist) and the demo overlay
     (tools/demo/overlay.js, fixture feed only), and records with CDP Page.startScreencast.
  3. Plays the scenes of the shot list (docs/demo/shot_list_<date>.md) with LIVE checks. Every scene
     is validated against what the extension actually drew; a p7 take that lacks what the scenes need
     (among them the lost-hop sentence on the card) is retaken, up to --max-retakes; optional beats
     ("Also flagged here", the quote highlighted in the source tab) and the p12, p1, p13 and p2 scenes
     are dropped (never staged) when their take does not show what their captions say.
     A scene is also left out when the test that backs it did not pass in this job (<out>/e2e/results.json).
  4. Renders title and end cards from HTML, cuts each scene to its own clip, cross-fades them,
     and writes demo_final_<date>.mp4, scenes/*.mp4, captions.srt and poster.png.
     <date> is the UTC date on which the job in --out started (out/job.json).
  5. Between scenes it saves still screenshots (1920x1080) to <out>/stills/, for the slides. They are
     the same takes as the video, without captions or callouts.

The overlay draws only a cursor, captions, callouts, a spotlight, step chips, a MOCK badge and a
text panel. It never changes the extension's highlights, its "Checking..." state or its card.

With tools/demo/replay_backend.py on port 8000 the run is a REHEARSAL: it writes rehearsal_<date>.mp4
under <out>/rehearsal/, and every frame says that stored results are replayed.

--proof runs scenes 3-5 once without and once with the overlay and compares what the extension
painted and which card it opened (2 checks). --no-overlay records without the overlay.
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iehl  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

HERE = Path(__file__).resolve().parent
DATE = None        # set in main() from out/job.json
REHEARSAL = False  # set in main(): port 8000 is the replay stand-in
REHEARSAL_NOTE = "Rehearsal: stored result replayed, not a live check"
BRANCH = "dev"     # set in main(): the branch the recording was made from
CSS_VIEW = (1280, 720)
DSF = 1.5  # 1280x720 CSS px -> 1920x1080 device px
OUT_W, OUT_H = 1920, 1080
FPS = 30
XFADE = 0.4
BADGE = "Local test page · all posts and sources are fictional (MOCK)"
CHIPS = ["Select", "Check", "Read the evidence"]
LABELS = {
    "matches": "Matches source", "changed": "Changed from source", "contradicts": "Contradicts source",
    "time_mismatch": "Time mismatch", "not_found": "Not found in source",
}
COLOR_WORD = {"matches": "Mint", "changed": "Amber", "contradicts": "Coral", "time_mismatch": "Lavender",
              "not_found": "Slate"}
CDP_PORT = 9333  # loopback only; the capture child process attaches here
CHECKS_PER_RUN = 4  # p7, p12 (no model call), p1, p13
LOST_TEXT = {
    "d1\u2192post": "Not in the post; the article has it.",
    "d2\u2192d1": "In the study; not found word for word in the article.",
}
RESULT_UNAVAILABLE = "\u2205 Source unavailable \u2014 not judged"
RESULT_NO_DIFF = "\u2713 No differences found against "
NARR: dict = {}   # narration line id -> {"text", "dur"}; filled in main() from <out>/narration/durations.json
GRANITE_MODEL = "granite3.3:8b"
# The "real public page" scene: two pages of US government agencies (public domain). One sentence of the
# first is checked against the second, which the reader names through "Other source…".
REAL_PAGE = {
    "url": "https://www.fda.gov/consumers/consumer-updates/spilling-beans-how-much-caffeine-too-much",
    "site": "fda.gov",
    "starts": "For most adults",
    "ends": "negative effects.",
    "source": "https://medlineplus.gov/caffeine.html",
    "source_site": "medlineplus.gov",
}
OLLAMA_URL = "http://127.0.0.1:11434"


def listening_pid(port: int):
    """PID of the process listening on 127.0.0.1:<port>, or None."""
    r = subprocess.run(["ss", "-ltnpH"], capture_output=True, text=True).stdout
    for line in r.splitlines():
        if f"127.0.0.1:{port} " in line:
            m = re.search(r"pid=(\d+)", line)
            return int(m.group(1)) if m else None
    return None


def start_backend(kind: str, log: Path, wait: float = 20.0):
    """Start the product backend on port 8000 for one model provider and return its PID.

    The command is the team's own start command: the shell loads backend/.env (this script never reads
    it), then, for Granite, three settings are overridden so that the local Ollama server is used.
    """
    extra = ""
    if kind == "granite":
        extra = f" LLM_PROVIDER=ollama LLM_MODEL={GRANITE_MODEL} LLM_BASE_URL={OLLAMA_URL}"
    cmd = (f"cd {iehl.REPO}/backend && set -a && . ./.env && set +a && export FETCH_ALLOW_LOOPBACK=1 "
           f"CHECKS_IN_BACKGROUND=1{extra} && exec .venv/bin/python -m uvicorn --factory "
           f"app.main:create_app_from_env --host 127.0.0.1 --port 8000")
    with log.open("a") as f:
        subprocess.Popen(["bash", "-c", cmd], stdout=f, stderr=subprocess.STDOUT, start_new_session=True)
    t0 = time.time()
    while time.time() - t0 < wait:
        pid = listening_pid(8000)
        if pid:
            return pid
        time.sleep(0.3)
    return None


def stop_backend():
    """Stop the backend on port 8000, only if it is this project's uvicorn process."""
    pid = listening_pid(8000)
    if not pid:
        return True
    try:
        cmdline = Path(f"/proc/{pid}/cmdline").read_text().replace("\0", " ")
    except OSError:
        return False
    if "app.main:create_app_from_env" not in cmdline:
        print(f"  port 8000 is held by another program (pid {pid}); not touched")
        return False
    subprocess.run(["kill", str(pid)])
    t0 = time.time()
    while time.time() - t0 < 10 and listening_pid(8000):
        time.sleep(0.2)
    return listening_pid(8000) is None
BUDGET = iehl.BUDGET

def ffmpeg_exe():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


FF = None


def ff(*args, quiet=True):
    cmd = [FF, "-hide_banner", "-y", *map(str, args)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg failed: " + " ".join(cmd[:12]) + "\n" + r.stderr[-2500:])
    return r


def media_duration(path: Path) -> float:
    r = subprocess.run([FF, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0


def union(rects):
    return {"left": min(r["left"] for r in rects), "top": min(r["top"] for r in rects),
            "right": max(r["right"] for r in rects), "bottom": max(r["bottom"] for r in rects)}


# ------------------------------------------------------------------ capture

class Screencast:
    def __init__(self, ctx, page, frames_dir: Path):
        self.dir = frames_dir
        self.dir.mkdir(parents=True, exist_ok=True)
        self.frames: list[tuple[float, Path]] = []
        self.cdp = ctx.new_cdp_session(page)
        self.cdp.on("Page.screencastFrame", self._on_frame)
        self.n = 0

    def _on_frame(self, ev):
        self.n += 1
        p = self.dir / f"f{self.n:06d}.jpg"
        p.write_bytes(base64.b64decode(ev["data"]))
        self.frames.append((time.time(), p))
        try:
            self.cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        except Exception:  # noqa: BLE001
            pass

    def start(self):
        self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92,
                                               "maxWidth": OUT_W, "maxHeight": OUT_H, "everyNthFrame": 1})

    def stop(self):
        try:
            self.cdp.send("Page.stopScreencast")
        except Exception:  # noqa: BLE001
            pass


class ProcCapture:
    """Device-pixel frames from tools/demo/capture.py, attached over a loopback CDP port."""

    def __init__(self, port: int, frames_dir: Path, prefix: str = iehl.FEED):
        self.port = port
        self.dir = frames_dir
        self.prefix = prefix
        self.proc = None

    def start(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        self.proc = subprocess.Popen([sys.executable, str(HERE / "capture.py"), "--cdp", f"http://127.0.0.1:{self.port}",
                                      "--dir", str(self.dir), "--width", str(CSS_VIEW[0]), "--height", str(CSS_VIEW[1]),
                                      "--scale", str(DSF), "--prefix", self.prefix])
        t0 = time.time()
        while not (self.dir / "READY").exists():
            if time.time() - t0 > 20 or self.proc.poll() is not None:
                raise RuntimeError("capture process did not start")
            time.sleep(0.05)

    def stop(self):
        (self.dir / "STOP").write_text("1")
        try:
            self.proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            self.proc.terminate()

    def pause(self):
        (self.dir / "PAUSE").write_text("1")
        time.sleep(0.25)  # let an in-flight capture finish

    def resume(self):
        (self.dir / "PAUSE").unlink(missing_ok=True)
        time.sleep(0.3)

    @property
    def frames(self):
        out = []
        for ln in (self.dir / "index.jsonl").read_text().splitlines():
            e = json.loads(ln)
            out.append((e["t"], self.dir / e["f"]))
        return out


# ------------------------------------------------------------------ director

class Director:
    def __init__(self, args, session: iehl.Session, overlay: bool, cast: Screencast | None):
        self.a = args
        self.s = session
        self.page = session.page
        self.overlay = overlay
        self.cast = cast
        self.mouse = iehl.Mouse(self.page)
        self.ledger = iehl.Ledger(args.out / "checks_ledger.jsonl")
        self.log = args.out / "logs" / "backend.log"
        self.takes = args.out / "takes"
        self.takes.mkdir(parents=True, exist_ok=True)
        self.scenes: list[dict] = []
        self.captions: list[dict] = []   # {t0, t1, text, scene}
        self.cur_scene = None
        self.cur_caption = None
        self.act = self.page       # the tab the cursor and the overlay calls go to
        self.casts = {"feed": cast}
        self.work = None           # set by main(): this take's work folder
        self.badge_text = BADGE + (" · " + REHEARSAL_NOTE if REHEARSAL else "")
        self.stills: list[str] = []
        self.skip = set(x for x in args.skip.split(",") if x)
        self.narr_events: list[dict] = []   # {id, t (wall clock), scene}
        self.narr_until = 0.0               # wall-clock time at which the line being spoken ends
        self.models: list[str] = []         # model names actually used by the scenes that are kept
        self.real_scene = False             # the "real public page" scene is in the take
        self.last_check = 0.0               # wall-clock time of the last check sent to the model provider

    # ---- which tests passed in this job (a scene is shown only when its test passed)
    def passed(self, *tids):
        # A rehearsal only tries the scripts out: it looks at the job's own results, one folder up.
        f = (self.a.out.parent if REHEARSAL else self.a.out) / "e2e" / "results.json"
        if not f.exists():
            return False
        res = json.loads(f.read_text())
        return all(res.get(t, {}).get("status") in ("PASS", "RECORDED") for t in tids)

    def still(self, name, page=None, cast=None):
        """A clean screenshot between scenes (no caption, no callout), for the slides. Capture is paused."""
        d = self.a.out / "stills"
        d.mkdir(parents=True, exist_ok=True)
        c = cast or self.cast
        pausable = hasattr(c, "pause")
        if pausable:
            c.pause()
        try:
            time.sleep(0.45)  # captions and callouts fade out in 0.3 s
            (page or self.page).screenshot(path=str(d / f"{name}.png"))
            self.stills.append(name)
        except Exception as e:  # noqa: BLE001
            print(f"  still {name}: {type(e).__name__}: {e}")
        finally:
            if pausable:
                c.resume()

    # ---- overlay helpers (no-ops without the overlay)
    def ov(self, fn, *args):
        if self.overlay:
            self.act.evaluate(f"(a) => window.__demo && window.__demo.{fn}(...a)", list(args))

    def caption(self, text, hold=0.0, say=None):
        """Show a caption. `say` names a narration line: it starts with the caption, never before the
        previous line has ended, and the caption is held at least until the line is over."""
        line = NARR.get(say) if say else None
        if line:
            wait = self.narr_until - time.time()
            if wait > 0:
                time.sleep(wait)
        now = time.time()
        if self.cur_caption:
            self.cur_caption["t1"] = now
            self.cur_caption = None
        if text:
            self.cur_caption = {"t0": now + 0.26, "t1": None, "text": text, "scene": self.cur_scene["id"]}
            self.captions.append(self.cur_caption)
        self.ov("caption", text or "")
        if line and self.cur_scene is not None:
            start = time.time() + 0.3
            self.narr_events.append({"id": say, "t": start, "scene": self.cur_scene["id"]})
            self.narr_until = start + line["dur"] + 0.3
            if hold:
                hold = max(hold, line["dur"] + 0.7)
        if hold:
            time.sleep(hold)

    def finish_line(self):
        """Wait until the narration line being spoken is over."""
        wait = self.narr_until - time.time()
        if wait > 0:
            time.sleep(wait)

    def drop_scenes(self, ids):
        """Forget scenes of a dropped take: the scenes, their captions and their narration."""
        ids = tuple(ids)
        self.scenes = [s for s in self.scenes if s["id"] not in ids]
        self.captions = [c for c in self.captions if c["scene"] not in ids]
        self.narr_events = [e for e in self.narr_events if e["scene"] not in ids]
        self.narr_until = 0.0

    def begin(self, sid, title, tests):
        self.cur_scene = {"id": sid, "title": title, "tests": tests, "t0": time.time(), "checks": 0, "cast": "feed"}
        return self.cur_scene

    def end(self, **meta):
        self.finish_line()
        sc = self.cur_scene
        sc["t1"] = time.time()
        sc.update(meta)
        if self.cur_caption:
            self.cur_caption["t1"] = sc["t1"]
            self.cur_caption = None
        self.ov("caption", "")
        self.scenes.append(sc)
        self.cur_scene = None
        return sc

    def abandon(self):
        """Drop the current scene (its captions too)."""
        sid = self.cur_scene["id"] if self.cur_scene else None
        self.captions = [c for c in self.captions if not (c["scene"] == sid and c.get("_attempt") is None)]
        self.narr_events = [e for e in self.narr_events if e["scene"] != sid]
        self.narr_until = 0.0
        self.cur_caption = None
        self.ov("caption", "")
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.cur_scene = None

    def feed(self, navigate=False):
        # Capture stops on navigation (CDP captureScreenshot hangs), so after capture starts
        # the recorder only scrolls; the feed is loaded once in main() before capture.
        if navigate:
            self.page.goto(iehl.FEED)
            self.page.wait_for_load_state("load")
            self.page.evaluate("() => window.scrollTo(0, 0)")
        time.sleep(0.5)
        self.ov("badge", self.badge_text)
        self.ov("chips", CHIPS)

    def move(self, x, y, dur=0.9, steps=None):
        steps = steps or max(12, int(dur * 45))
        per = dur / steps
        x0, y0 = self.mouse.x, self.mouse.y
        for i in range(1, steps + 1):
            t = i / steps
            e = t * t * (3 - 2 * t)
            self.act.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e)
            time.sleep(per)
        self.mouse.x, self.mouse.y = x, y

    def click(self, hold=0.3):
        self.act.mouse.down()
        time.sleep(0.08)
        self.act.mouse.up()
        time.sleep(hold)

    def drag_text(self, sel, idx=0, dur=1.6, approach=0.9):
        rects = iehl.text_rects(self.page, sel, idx)
        a, b = rects[0], rects[-1]
        self.move(a["left"] + 1, (a["top"] + a["bottom"]) / 2, dur=approach)
        time.sleep(0.25)
        self.page.mouse.down()
        self.move(b["right"] - 1, (b["top"] + b["bottom"]) / 2, dur=dur)
        time.sleep(0.2)
        self.page.mouse.up()
        return rects

    def log_len(self):
        return len(iehl.backend_log_lines(self.log))

    def scroll_to(self, sel, frac):
        """Wheel-scroll between scenes, with frame capture paused (a capture clip can race a scroll)."""
        pausable = hasattr(self.cast, "pause")
        if pausable:
            self.cast.pause()
        try:
            iehl.scroll_into_view(self.mouse, self.page, sel, target_frac=frac, step_px=60, pause=0.02)
        finally:
            if pausable:
                self.cast.resume()

    def live_check(self, purpose, timeout=60, on_status=None):
        """Click the extension's Check button; wait for paint or for the backend to finish.

        on_status(rect) is called once, when the extension's own "Checking..." state shows."""
        before = self.log_len()
        b = iehl.check_button(self.page)
        if b is None:
            return {"error": "no Check button"}
        self.last_check = time.time()
        self.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, dur=0.6)
        time.sleep(0.35)
        self.ov("step", 1)
        t_click = time.time()
        self.click(hold=0.1)
        painted, done, check_id = None, False, None
        status_seen = None
        t_done = None
        t0 = time.time()
        while time.time() - t0 < timeout:
            if status_seen is None:
                st = iehl.status_state(self.page)
                if st["visible"]:
                    status_seen = st
                    if on_status:
                        on_status(st["rect"])
            pt = iehl.painted(self.page)
            reqs, _ = iehl.new_backend_requests(self.log, before)
            gets = [r for r in reqs if r["method"] == "GET" and r["status"] == 200]
            if gets:
                done = True
                check_id = gets[-1]["path"].split("/")[-1]
            if pt["items"]:
                painted = pt
                break
            if iehl.result_line(self.page).get("visible"):
                painted = pt   # nothing painted: the extension shows its result line instead
                break
            time.sleep(0.05)
        time.sleep(0.4)
        reqs, _ = iehl.new_backend_requests(self.log, before)
        posts = [r for r in reqs if r["method"] == "POST"]
        for g in reqs:
            if g["method"] == "GET" and g["path"].startswith("/checks/"):
                check_id = g["path"].split("/")[-1]
        for p in posts:
            self.ledger.add(f"record:{purpose}", check_id, p["status"])
        if self.cur_scene is not None:
            self.cur_scene["checks"] += len(posts)
        ann = None
        if check_id:
            try:
                ann = iehl.fetch_annotation(check_id)
                (self.takes / f"take_{purpose}_{check_id}.json").write_text(json.dumps(ann, indent=2, ensure_ascii=False))
            except Exception as e:  # noqa: BLE001  (a failed check answers 502: the take has no result)
                print(f"  {purpose}: the check has no result ({type(e).__name__}); "
                      f"the extension's line reads {iehl.result_line(self.page).get('text')!r}")
                ann = None
        return {"painted": painted or iehl.painted(self.page), "check_id": check_id, "annotation": ann,
                "posts": [p["status"] for p in posts], "seconds": time.time() - t_click,
                "status_seen": status_seen, "status_after": iehl.status_state(self.page)["visible"],
                "result_line": iehl.result_line(self.page), "selection": iehl.selection_state(self.page)}

    def clear_painted(self):
        """Between takes: remove the highlights of a dropped take, so that nothing of it reaches the video.

        Uses the extension's own controls and no model check: pressing Check clears the old highlights at
        once; on the page banner, which has no link nearby, the extension then asks for a source address,
        and Cancel sends nothing (test E10). Returns True when nothing is painted afterwards."""
        page = self.page
        if not iehl.painted(page)["items"]:
            return True
        before = self.log_len()
        self.move(1180, 300, dur=0.3)
        self.click(hold=0.3)
        self.scroll_to("p.mock-banner", 0.1)
        self.drag_text("p.mock-banner", dur=0.8)
        time.sleep(0.4)
        b = iehl.check_button(page)
        if b:
            self.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, dur=0.4)
            self.click(hold=0.7)
            pr = iehl.prompt_state(page)
            if pr and pr["visible"]:
                xy = page.evaluate(
                    """() => { const h = document.querySelector('[data-ieh-source-prompt]');
                         const b = Array.from(h.shadowRoot.querySelectorAll('button')).find(x => x.textContent.trim() === 'Cancel');
                         const r = b.getBoundingClientRect(); return {x:(r.left+r.right)/2, y:(r.top+r.bottom)/2}; }""")
                self.move(xy["x"], xy["y"], dur=0.4)
                self.click(hold=0.5)
        self.move(1180, 300, dur=0.3)
        self.click(hold=0.4)
        reqs, _ = iehl.new_backend_requests(self.log, before)
        for r in reqs:
            if r["method"] == "POST":   # must not happen: Cancel sends nothing
                self.ledger.add("record:clear_painted", None, r["status"])
        ok = not iehl.painted(page)["items"]
        print(f"  cleared the dropped take's highlights with Check + Cancel on the banner: {ok}; "
              f"requests sent: {sum(1 for r in reqs if r['method'] == 'POST')}")
        return ok

    def quota_pause(self):
        """Between scenes: wait until the provider's per-minute token allowance has refilled.

        The free Groq tier allows 8,000 tokens a minute, about two checks. A check that starts too soon
        after another is answered 429 and retried for most of a minute, or fails. The wait is never
        inside a scene, so it is not in the video."""
        if REHEARSAL or not self.a.check_gap:
            return
        wait = self.last_check + self.a.check_gap - time.time()
        if wait > 0:
            print(f"  waiting {wait:.0f} s for the provider's per-minute allowance")
            time.sleep(wait)

    def visible_part(self, rect, box):
        """Is this part of the card on screen? In a capped card the body scrolls under the buttons."""
        if not rect or not box:
            return False
        limit = box["actions"]["top"] if box.get("capped") and box.get("actions") else box["rect"]["bottom"]
        return rect["top"] >= box["rect"]["top"] - 0.5 and rect["bottom"] <= limit + 0.5

    def deselect(self):
        """A user clicks an empty spot; the selection otherwise hides the highlights (bug B-02)."""
        self.move(1180, 300, dur=0.6)
        self.click(hold=0.4)

    def ranges(self, pt):
        """Distinct painted ranges, with the colour name and line rects."""
        seen, out = set(), []
        for it in sorted(pt["items"], key=lambda i: -i["priority"]):
            key = (it["text"], tuple((round(r["left"]), round(r["top"])) for r in it["rects"]))
            if key in seen:
                continue
            seen.add(key)
            out.append({**it, "color": it["name"].removeprefix("ieh-")})
        return out

    def to_device(self, r):
        return {k: v * DSF for k, v in r.items()}

    # ---------------------------------------------------------------- scenes
    def scene_feed(self):
        self.begin("s2_feed", "The feed", ["E01"])
        self.feed()
        self.move(1100, 600, dur=0.1)
        time.sleep(0.6)
        self.caption("A local test page. Every post and source here is fictional.", hold=3.6, say="intro")
        self.end()
        self.still("s2_feed")

    def p7_block(self, attempt, last_attempt=False):
        """Scenes 3-8 on p7. Returns True when the take shows everything the captions say.

        The "where the condition was lost" scene needs the card's main finding to be an omission finding
        with the lost-hop sentence. A take without it is retaken, except the last allowed one, which is
        kept without that scene."""
        page = self.page
        sel = 'article[data-post-id="p7"] .post-text'
        if attempt > 0:
            self.move(1180, 300, dur=0.4)
            self.click(hold=0.3)
            self.ov("captionRegion")
            try:
                cleared = self.clear_painted()
            except Exception as e:  # noqa: BLE001
                cleared = False
                print(f"  clear_painted: {type(e).__name__}: {e}")
            self.retake_clean = cleared
            if not cleared:
                print("  the dropped take's highlights could not be cleared; they would show in the next take")
        self.ov("captionRegion")
        # p7 near the top: the card (quotes, verdict, strip, "Also flagged here", buttons) needs the room below
        self.scroll_to('article[data-post-id="p7"]', 0.05)
        if attempt == 0:
            # still for the slides: the Check button on a selection (outside any scene)
            self.drag_text(sel, dur=0.8)
            time.sleep(0.5)
            if iehl.check_button(page):
                self.still("s3_check_button_on_selection")
            self.move(1180, 300, dur=0.4)
            self.click(hold=0.4)
        self.quota_pause()
        self.begin("s3_check", "Select p7 and press Check", ["E02", "E03", "E15"])
        self.ov("step", 0)
        post_rect = union(iehl.text_rects(page, sel))
        self.ov("callout", post_rect, "Select any post's text → Check", None, "bottom", "neutral", 40)
        self.caption("Select the text of a post, then press Check.", say="select")
        time.sleep(1.2)
        self.drag_text(sel)
        time.sleep(0.5)
        self.ov("clearCallouts")
        b = iehl.check_button(page)
        if b:
            self.ov("callout", b, "Check", None, "right", "neutral", 30, 3)
        time.sleep(1.0)
        self.ov("clearCallouts")
        self.caption("Comparing the post with the article it links, and the study that article cites.", say="compare")
        def on_status(rect):
            # point at the extension's own status, and take the cursor off it
            self.ov("callout", rect, "Checking…", "The extension's own status", "bottom", "neutral", 30, 3)
            self.move(rect["right"] + 130, (rect["top"] + rect["bottom"]) / 2 + 4, dur=0.5)
        r = self.live_check(f"p7_attempt{attempt}", on_status=on_status)
        self.ov("clearCallouts")
        time.sleep(max(0.0, 2.6 - r["seconds"]))
        ann = r["annotation"] or {}
        has_d2 = any(s.get("doc_id") == "d2" for s in ann.get("sources", []))
        ok_paint = bool(r["painted"]["items"])
        self.end(check_id=r["check_id"], check_seconds=round(r["seconds"], 2),
                 checking_state_shown=bool(r["status_seen"]), checking_state_gone=not r["status_after"])
        if not (ok_paint and has_d2):
            print(f"  p7 take {attempt}: painted={ok_paint}, d2={has_d2} -> retake")
            self.drop_scenes(("s3_check",))
            return False

        def retake(why, scenes, extra=()):
            print(f"  p7 take {attempt}: {why} -> retake")
            self.abandon()
            self.drop_scenes(tuple(scenes) + tuple(extra))
            return False

        # scene 4: highlights. Since the B-02 fix the extension drops the selection itself (test E23).
        self.begin("s4_highlights", "Highlights appear", ["E04", "E23"])
        sel_gone = iehl.selection_state(page)["collapsed"]
        if not sel_gone:
            self.deselect()
        rng = self.ranges(iehl.painted(page))
        self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
        for i, it in enumerate(rng[:3]):
            rr = union(it["rects"])
            self.ov("callout", rr, LABELS.get(it["color"], it["color"]), f"{COLOR_WORD.get(it['color'], '')} highlight",
                    "top" if i % 2 == 0 else "bottom", it["color"], 34)
        self.caption("The words that differ from the source are highlighted in the post.", hold=4.2, say="highlight")
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.end(painted=[(i["name"], i["text"]) for i in rng], selection_gone_without_click=sel_gone)
        self.still("s4_p7_highlights")

        # scene 5: hover card
        self.begin("s5_card", "Hover the phrase: the evidence card", ["E05", "E06", "E17", "E19"])
        self.ov("step", 2)
        target = rng[0]
        tr = target["rects"][0]
        hx, hy = tr["left"] + (tr["right"] - tr["left"]) * 0.35, (tr["top"] + tr["bottom"]) / 2
        self.move(hx, hy, dur=1.1)
        c = iehl.wait_card(page, 3.0)
        box = iehl.card_box(page)
        if not c or not c.get("post_quote") or not c.get("source_quote") or not c.get("chain") or not c.get("copy_rect"):
            return retake(f"card incomplete: {c}", ("s3_check", "s4_highlights"), ("s5_card",))
        if not box or not box["inside_window"]:
            return retake(f"card not inside the window: {box and box['rect']}", ("s3_check", "s4_highlights"), ("s5_card",))
        parts = c["parts"]
        fnd = next((f for cl in ann.get("claims", []) for f in cl.get("findings", [])
                    if f.get("post_quote") == c["post_quote"] and f.get("source_quote") == c["source_quote"]
                    and (f.get("explanation") or f.get("context_note")) == c.get("note")), None)
        if fnd is None:
            fnd = next((f for cl in ann.get("claims", []) for f in cl.get("findings", [])
                        if f.get("post_quote") == c["post_quote"] and f.get("source_quote") == c["source_quote"]), {})
        # The lost-hop scene: the sentence is on the card, it is the one for the finding's value, the fixture
        # text agrees with the value, and (for "not in the post") the post really lacks the quoted words.
        hop = fnd.get("lost_at_hop")
        post_text = "".join(page.evaluate("(s) => Array.from(document.querySelectorAll(s)).map(e => e.textContent)", sel))
        quote_low = re.sub(r"\s+", " ", (fnd.get("source_quote") or "")).strip().lower()
        lost_ok = bool(self.passed("E22") and not self.a.no_lost_hop and hop in LOST_TEXT
                       and c.get("lost_hop") == LOST_TEXT[hop] and self.visible_part(parts.get("lost_hop"), box)
                       and self.visible_part(parts.get("chain"), box)
                       and iehl.lost_hop_is_right(ann, fnd) is True
                       and (hop != "d1→post" or (quote_low and quote_low not in post_text.lower())))
        if not lost_ok and not last_attempt and self.passed("E22") and not self.a.no_lost_hop:
            return retake(f"the card's main finding has no usable lost-hop sentence (lost_at_hop={hop!r}, "
                          f"sentence={c.get('lost_hop')!r})", ("s3_check", "s4_highlights"), ("s5_card",))
        c_color = target["color"]
        card_rect = c["rect"]
        # while the card is open, captions sit beside it, never on it
        vw = CSS_VIEW[0]
        if vw - 16 - (card_rect["right"] + 28) >= 420:
            self.ov("captionRegion", card_rect["right"] + 28, vw - 16)
        elif card_rect["left"] - 28 - 16 >= 420:
            self.ov("captionRegion", 16, card_rect["left"] - 28)
        zoom_rect = union([card_rect, union(target["rects"])])
        self.ov("spotlight", zoom_rect, 12)
        self.caption(f"Pointing at the phrase opens its card: “{c['label']}”.", hold=3.0, say="card_open")
        doc_word = {"d1": "the article", "d2": "the study"}.get(fnd.get("source_doc"), "the source")
        verified = fnd.get("source_quote_verified") is True
        self.ov("callout", parts["post"], "What the post says", None, "left", "neutral", 40)
        self.ov("callout", parts["source"], "What the source says",
                f"Quoted from {doc_word}" + (", found word for word" if verified else ""), "right", c_color, 40)
        if verified:
            self.caption("Left: the post's words. Right: the source's own words, found in it word for word.",
                         hold=5.0, say="card_quotes")
        else:
            self.caption("Left: the post's words. Right: the words the check quotes from the source.", hold=4.5)
        self.ov("clearCallouts")
        claim = next((cl for cl in ann.get("claims", []) if fnd in cl.get("findings", [])), {})
        if (c.get("verdict") and self.visible_part(parts.get("verdict"), box)
                and c["verdict"] == iehl.expected_verdict(ann, claim)):
            self.ov("callout", parts["verdict"], "The verdict on the whole claim", "With the pages it was judged against",
                    "left", c_color, 40)
            self.caption("One line gives the verdict on the claim, and names the pages it was judged against.",
                         hold=3.8, say="verdict")
            self.ov("clearCallouts")
        if self.visible_part(parts.get("chain"), box) and c["chain"] == iehl.expected_chain(ann):
            self.ov("callout", parts["chain"], "The chain it followed: post → article → study",
                    "Each step names the page that was read", "left", "neutral", 40)
            self.caption("The strip shows the path the check followed: from the post to the article, then to the study.",
                         hold=4.2, say="chain")
            self.ov("clearCallouts")
        self.end(card=c, card_rect=card_rect, zoom_rect=zoom_rect, card_box=box,
                 card_finding=fnd, source_doc_word=doc_word)
        self.still("s5_card_quotes_verdict_strip")

        # scene 6: where the condition was lost (storyboard 0:50-1:20)
        if lost_ok:
            self.begin("s6_lost", "Where the condition was lost", ["E22", "E21"])
            self.ov("spotlight", zoom_rect, 12)
            self.ov("callout", union([parts["chain"], parts["lost_hop"]]), "Lost at this step", c["lost_hop"],
                    "left", c_color, 40)
            if hop == "d1→post":
                self.caption("Under the strip, the card names the step where a condition was lost: "
                             "between the article and the post.", hold=4.4, say="lost1")
                self.caption("The quoted words are in the article. The post does not have them.", hold=4.4,
                             say="lost2_post")
            else:
                self.caption("Under the strip, the card names the step where a condition was lost: "
                             "between the study and the article.", hold=4.4, say="lost1")
                self.caption("The quoted words are in the study. The article does not have them word for word.",
                             hold=4.4, say="lost2_article")
            self.ov("clearCallouts")
            self.end(lost_at_hop=hop, sentence=c["lost_hop"], source_quote=fnd.get("source_quote"),
                     quote_in_post=False if hop == "d1→post" else None)
            self.still("s6_card_lost_hop")

        # scene 6b: "Also flagged here", only when this take's card has the section, and it is on screen
        also = c.get("also")
        if (also and also.get("items") and also.get("heading") == "Also flagged here" and "also" not in self.skip
                and self.visible_part(also.get("rect"), box)):
            self.begin("s6b_also", "Also flagged here", ["E18"])
            self.ov("callout", also["rect"], "Also flagged here", "The other flags on the same words", "left", "neutral", 40)
            self.caption("When more than one flag falls on the same words, the card lists the others.", hold=3.4,
                         say="also")
            self.ov("clearCallouts")
            self.end(also=also)
        if also and also.get("items") and self.visible_part(also.get("rect"), box):
            self.still("s6b_also_flagged_here")

        # scene 7: copy evidence note
        self.begin("s7_copy", "Copy evidence note", ["E07"])
        page.evaluate("() => navigator.clipboard.writeText('')")
        cr = c["copy_rect"]
        self.ov("callout", cr, "Copy evidence note", None, "left", "neutral", 40, 3)
        self.caption("Copy evidence note puts both quotes and the source address on the clipboard.", say="copy")
        time.sleep(0.8)
        self.move((cr["left"] + cr["right"]) / 2, (cr["top"] + cr["bottom"]) / 2, dur=1.0)
        time.sleep(0.4)
        self.click(hold=0.7)
        self.ov("clearCallouts")
        clip = page.evaluate("() => navigator.clipboard.readText()")
        after = iehl.card(page)
        copied = bool(after and after.get("copy_button") == "Copied" and clip and len(clip.splitlines()) == 3)
        if copied:
            self.ov("panel", "Clipboard after the click (read back by the recorder)", clip)
            time.sleep(3.4)
            self.ov("panel", "", "")
        self.ov("spotlight", None)
        self.end(clipboard=clip, copied=copied)
        if not copied:
            print("  copy did not complete; dropping scene 7")
            self.scenes.pop()
            self.captions = [x for x in self.captions if x["scene"] != "s7_copy"]
        if not self.a.no_open_evidence:
            self.open_evidence_scenes(fnd, c_color)
        self.ov("captionRegion")
        self.move(1180, 650, dur=0.6)
        (self.takes / f"take_p7_attempt{attempt}_card.json").write_text(
            json.dumps({"card": c, "clipboard": clip, "card_box": box, "lost_hop_scene": lost_ok}, indent=2))
        return True

    def open_evidence_scenes(self, fnd, color):
        """Scenes 8a and 8b: click the card's own "Open evidence" link, then show the tab it opens.

        The tab is the fixture's source page (MOCK, 127.0.0.1:8200). It gets the same badge. Whether
        Chromium highlighted the quote is measured in this take (a pixel comparison with the same page
        opened without the text fragment); the caption and the callout say so only when it did.
        """
        page = self.page
        cur = iehl.card(page)
        o = cur and cur.get("open")
        if not o or o["tag"] != "A" or o["target"] != "_blank":
            print("  no Open evidence link on the card; scenes 8a/8b skipped")
            return
        self.begin("s8a_open", "Open evidence: the click", ["E16"])
        self.ov("spotlight", cur["rect"], 12)
        self.ov("callout", o["rect"], "Open evidence", None, "left", "neutral", 40, 3)
        self.caption("Open evidence opens the source in a new tab.", say="open")
        time.sleep(1.0)
        self.move((o["rect"]["left"] + o["rect"]["right"]) / 2, (o["rect"]["top"] + o["rect"]["bottom"]) / 2, dur=1.0)
        time.sleep(0.6)
        self.ov("clearCallouts")
        try:
            with self.s.ctx.expect_page(timeout=8000) as pi:
                self.click(hold=0.4)
            tab = pi.value
        except Exception as e:  # noqa: BLE001
            print(f"  Open evidence opened no tab ({type(e).__name__}); scenes 8a/8b dropped")
            self.abandon()
            return
        self.ov("spotlight", None)
        self.end(href=o["href"])
        feed_cast = self.casts["feed"]
        pausable = hasattr(feed_cast, "pause")
        if pausable:
            feed_cast.pause()
        src = None
        keep_xy = (self.mouse.x, self.mouse.y)
        try:
            tab.wait_for_load_state("load")
            time.sleep(0.8)
            if not tab.url.startswith(iehl.SOURCES_ORIGIN + "/"):
                print(f"  Open evidence went to {tab.url!r}, not the fixture; scene 8b dropped")
                return
            quote = (fnd.get("source_quote") or "").strip()
            info = tab.evaluate(iehl.JS_QUOTE_IN_PAGE, quote) if quote else {"found": False}
            highlighted, diff = False, None
            if info.get("found") and "#:~:text=" in o["href"]:
                a_png, b_png = self.work / "open_with_fragment.png", self.work / "open_without_fragment.png"
                tab.screenshot(path=str(a_png))
                plain = self.s.ctx.new_page()
                plain.goto(tab.url.split("#")[0])
                plain.wait_for_load_state("load")
                plain.evaluate("(y) => window.scrollTo(0, y)", info["scrollY"])
                time.sleep(0.4)
                plain.screenshot(path=str(b_png))
                plain.close()
                tab.bring_to_front()
                diff, highlighted = iehl.region_changed(a_png, b_png, info["rect"], scale=DSF)
            self.act = tab
            self.ov("badge", self.badge_text)
            tab.mouse.move(*keep_xy)
            time.sleep(0.5)
            if isinstance(feed_cast, ProcCapture):
                src = ProcCapture(CDP_PORT, self.work / "frames_src", prefix=iehl.SOURCES_ORIGIN + "/")
                src.start()
                self.casts["src"] = src
            self.begin("s8b_source", "Open evidence: the source tab", ["E16"])
            self.cur_scene["cast"] = "src" if src else "feed"
            time.sleep(0.6)
            if highlighted:
                q = info["rect"]
                self.move(min(q["left"] + 120, 1100), q["bottom"] + 26, dur=1.0)
                self.ov("callout", q, "The quoted words", "Highlighted by the browser", "bottom", color, 44)
                self.caption("The new tab shows the source, with the quoted words highlighted.", hold=3.6,
                             say="open_highlighted")
            else:
                self.move(520, 330, dur=1.0)
                self.caption("The new tab shows the source page.", hold=3.6)
            self.ov("clearCallouts")
            time.sleep(0.3)
            self.end(tab_url=tab.url, quote_highlighted=highlighted, quote_pixel_diff=diff, quote_on_page=info)
            if highlighted:
                self.still("s8b_source_tab_at_the_quote", page=tab, cast=src or feed_cast)
        finally:
            if src:
                src.stop()
            self.act = page
            self.mouse.x, self.mouse.y = keep_xy
            try:
                tab.close()
            except Exception:  # noqa: BLE001
                pass
            page.bring_to_front()
            time.sleep(0.5)
            if pausable:
                feed_cast.resume()

    def p2_scene(self):
        page = self.page
        sel = 'article[data-post-id="p2"] .post-text'
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)  # close the p7 card by clicking an empty spot
        self.scroll_to('article[data-post-id="p2"]', 0.3)
        self.begin("s9_p2", "A second post: two phrases", ["E08", "E05"])
        self.ov("step", 0)
        self.caption("Another post, citing a sleep survey.")
        time.sleep(0.6)
        for attempt in range(2):
            self.drag_text(sel, dur=1.3)
            time.sleep(0.4)
            r = self.live_check(f"p2_attempt{attempt}")
            self.deselect()
            rng = self.ranges(iehl.painted(page))
            spans = sorted((f["post_span"]["start"], f["post_span"]["end"])
                           for cl in (r["annotation"] or {}).get("claims", []) for f in cl.get("findings", []))
            disjoint = all(a[1] <= b[0] for a, b in zip(spans, spans[1:]))
            if len(rng) >= 2 and disjoint:
                if attempt > 0:
                    # Start the scene here, so the dropped attempt never reaches the video.
                    self.cur_scene["t0"] = time.time()
                    self.caption("Another post, citing a sleep survey.", hold=2.8)
                break
            print(f"  p2 attempt {attempt}: {len(rng)} ranges, disjoint spans={disjoint}")
            rng = []
            self.move(1180, 650, dur=0.4)  # leave the highlighted text so no card sits under the next drag
            self.click(hold=0.6)
        if len(rng) < 2:
            print("  p2: no take with two separate phrases; dropping scene")
            self.abandon()
            return
        self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
        for i, it in enumerate(rng[:3]):
            self.ov("callout", union(it["rects"]), LABELS.get(it["color"], it["color"]),
                    f"{COLOR_WORD.get(it['color'], '')} highlight", "bottom" if i % 2 == 0 else "top", it["color"], 34)
        self.caption(f"Here {len(rng)} separate phrases are highlighted.", hold=3.4)
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.ov("step", 2)
        last = rng[-1]
        lr = last["rects"][0]
        self.move((lr["left"] + lr["right"]) / 2, (lr["top"] + lr["bottom"]) / 2, dur=1.0)
        c = iehl.wait_card(page, 3.0)
        if not c or c.get("post_quote") != last["text"]:
            print("  p2: card for the second phrase did not open; dropping scene")
            self.abandon()
            return
        self.ov("spotlight", union([c["rect"], union(last["rects"])]), 12)
        self.caption(f"Pointing at “{c['post_quote']}” opens the card for that phrase.", hold=4.2)
        self.ov("spotlight", None)
        self.move(1180, 650, dur=0.6)
        self.end(check_id=r["check_id"], painted=[(i["name"], i["text"]) for i in rng], card=c)

    def p12_scene(self):
        """Scene 9: a post whose source page does not exist. The extension's own result line says so."""
        page = self.page
        sel = 'article[data-post-id="p12"] .post-text'
        if not self.passed("E26"):
            print("  p12: test E26 did not pass in this job; scene left out")
            return
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)
        self.scroll_to('article[data-post-id="p12"]', 0.35)
        href = page.evaluate("() => document.querySelector('article[data-post-id=\"p12\"] a.post-link').href")
        missing = False
        try:
            urllib.request.urlopen(href, timeout=5).read()
        except urllib.error.HTTPError as e:
            missing = e.code == 404
        except Exception:  # noqa: BLE001
            missing = False
        if not (href.startswith(iehl.SOURCES_ORIGIN + "/") and missing):
            print(f"  p12: its link {href!r} did not answer 404; scene left out")
            return
        self.begin("s9_p12", "A source that cannot be read", ["E26"])
        self.ov("captionTop", True)
        self.ov("step", 0)
        self.caption("This post links to a page that does not exist.", say="slate0")
        time.sleep(0.3)
        self.drag_text(sel, dur=1.0, approach=0.6)
        time.sleep(0.3)
        r = self.live_check("p12", timeout=30)
        ann = r["annotation"] or {}
        line = r["result_line"]
        pt = iehl.painted(page)
        if (r["check_id"] is None or ann.get("sources") or pt["items"] or not line.get("visible")
                or line.get("text") != RESULT_UNAVAILABLE):
            print(f"  p12: check_id={r['check_id']}, sources={len(ann.get('sources', []))}, painted={len(pt['items'])}, "
                  f"line={line.get('text')!r}; dropping scene")
            self.ov("captionTop", False)
            self.abandon()
            return
        lr = line["rect"]
        self.move(min(lr["left"] + 60, CSS_VIEW[0] - 60), lr["bottom"] + 34, dur=0.6)
        self.ov("spotlight", union(iehl.text_rects(page, sel) + [lr]), 14)
        self.ov("callout", lr, "Source unavailable — not judged", "The extension's own result line", "right",
                "not_found", 40)
        self.caption("The source could not be read. The extension judges nothing, and says so.", hold=4.6, say="slate1")
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.end(check_id=r["check_id"], result_line=line["text"], link=href, link_status=404,
                 sources_in_annotation=len(ann.get("sources", [])))
        self.still("s9_p12_source_unavailable")
        self.ov("captionTop", False)

    def p13_scene(self):
        """Scene 10, optional: a post whose number its own source contradicts. Shown only with a Coral finding."""
        page = self.page
        sel = 'article[data-post-id="p13"] .post-text'
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)
        self.scroll_to('article[data-post-id="p13"]', 0.55)
        self.quota_pause()
        self.begin("s10_p13", "A number the source contradicts", ["E27"])
        self.ov("captionTop", True)
        self.ov("step", 0)
        self.caption("One more post, citing a study about walking.", say="p13_intro")
        time.sleep(0.3)
        self.drag_text(sel, dur=1.0, approach=0.6)
        time.sleep(0.3)
        r = self.live_check("p13", timeout=45)
        ann = r["annotation"] or {}
        if not iehl.selection_state(page)["collapsed"] and iehl.painted(page)["items"]:
            self.deselect()
        rng = self.ranges(iehl.painted(page))
        coral = [it for it in rng if it["color"] == "contradicts"]
        if not coral:
            print(f"  p13: no Coral finding in this take ({[(i['color'], i['text']) for i in rng]}); dropping scene")
            self.ov("captionTop", False)
            self.abandon()
            return
        target = coral[0]
        self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
        self.ov("callout", union(target["rects"]), LABELS["contradicts"], "Coral highlight", "top", "contradicts", 34)
        self.caption("Here a phrase is marked “Contradicts source”.", hold=3.4, say="coral1")
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.ov("step", 2)
        tr = target["rects"][0]
        self.move(tr["left"] + (tr["right"] - tr["left"]) * 0.5, (tr["top"] + tr["bottom"]) / 2, dur=1.0)
        c = iehl.wait_card(page, 3.0)
        box = iehl.card_box(page)
        fnd = next((f for cl in ann.get("claims", []) for f in cl.get("findings", [])
                    if c and f.get("post_quote") == c.get("post_quote") and f.get("source_quote") == c.get("source_quote")), {})
        if (not c or c.get("label") != LABELS["contradicts"] or not c.get("post_quote") or not c.get("source_quote")
                or not box or not box["inside_window"] or fnd.get("source_quote_verified") is not True):
            print(f"  p13: the Coral card did not open as needed ({c and c.get('label')}); dropping scene")
            self.ov("captionTop", False)
            self.abandon()
            return
        card_rect = c["rect"]
        vw = CSS_VIEW[0]
        if vw - 16 - (card_rect["right"] + 28) >= 420:
            self.ov("captionRegion", card_rect["right"] + 28, vw - 16)
        elif card_rect["left"] - 28 - 16 >= 420:
            self.ov("captionRegion", 16, card_rect["left"] - 28)
        self.ov("spotlight", union([card_rect, union(target["rects"])]), 12)
        numbers = bool(re.search(r"\b70 percent\b", c["post_quote"]) and re.search(r"\b7 percent\b", c["source_quote"]))
        if numbers:
            self.caption("The post says 70 percent. Its source says 7 percent.", hold=4.0, say="coral2_numbers")
        else:
            self.caption("Its card puts the post's words next to the source's own words.", hold=4.0,
                         say="coral2_generic")
        self.ov("spotlight", None)
        self.end(check_id=r["check_id"], painted=[(i["name"], i["text"]) for i in rng], card=c, card_finding=fnd,
                 numbers_captioned=numbers)
        self.still("s10_p13_contradicts_card")
        self.ov("captionTop", False)
        self.ov("captionRegion")
        self.move(1180, 650, dur=0.6)

    def p14_scene(self):
        """Scene 10b: a post that presents an old source as new. Shown only with a Lavender finding that the
        source's own date confirms."""
        page = self.page
        sel = 'article[data-post-id="p14"] .post-text'
        if not self.passed("E29"):
            print("  p14: test E29 did not pass in this job; scene left out")
            return
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)
        self.scroll_to('article[data-post-id="p14"]', 0.55)
        self.quota_pause()
        self.begin("s10b_p14", "An old source presented as new", ["E29"])
        self.ov("captionTop", True)
        self.ov("step", 0)
        self.caption("A post that calls its study brand-new.", say="lav0")
        time.sleep(0.3)
        self.drag_text(sel, dur=1.0, approach=0.6)
        time.sleep(0.3)
        r = self.live_check("p14", timeout=45)
        ann = r["annotation"] or {}
        if not iehl.selection_state(page)["collapsed"] and iehl.painted(page)["items"]:
            self.deselect()
        rng = self.ranges(iehl.painted(page))
        lav = [it for it in rng if it["color"] == "time_mismatch"]
        fnd = next((f for cl in ann.get("claims", []) for f in cl.get("findings", []) if f.get("color") == "time_mismatch"), None)
        dates = {s_["doc_id"]: s_.get("published_at", "") for s_ in ann.get("sources", [])}
        src_date = dates.get(fnd["source_doc"], "") if fnd else ""
        m = re.match(r"(\d{4})-(\d{2})-(\d{2})", src_date)
        old = False
        if m:
            import datetime
            old = (datetime.date.today() - datetime.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))).days > 365
        if not lav or not fnd or not old or src_date not in (fnd.get("explanation") or ""):
            print(f"  p14: no confirmed Lavender finding in this take ({[(i['color'], i['text']) for i in rng]}, "
                  f"source date {src_date!r}); dropping scene")
            self.ov("captionTop", False)
            self.abandon()
            return
        target = lav[0]
        self.ov("step", 2)
        self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
        self.ov("callout", union(target["rects"]), LABELS["time_mismatch"], "Lavender highlight", "top", "time_mismatch", 34)
        if m.group(1) == "2023":
            self.caption("The source is dated 2023. Presenting it as new is flagged: “Time mismatch”.", hold=4.0,
                         say="lav1_2023")
        else:
            self.caption("The source is more than a year old. Presenting it as new is flagged: “Time mismatch”.",
                         hold=4.0, say="lav1_generic")
        self.ov("clearCallouts")
        self.ov("spotlight", None)
        self.end(check_id=r["check_id"], painted=[(i["name"], i["text"]) for i in rng], source_date=src_date,
                 note=fnd.get("explanation"))
        # a still of its card, outside the scene
        tr = target["rects"][0]
        self.move(tr["left"] + (tr["right"] - tr["left"]) * 0.5, (tr["top"] + tr["bottom"]) / 2, dur=0.6)
        if iehl.wait_card(page, 2.5):
            self.still("s10b_p14_time_mismatch_card")
        self.ov("captionTop", False)
        self.move(1180, 650, dur=0.5)

    def granite_scene(self):
        """Scenes 12 and 12b: the same check on IBM Granite, served by Ollama on this machine.

        The backend on port 8000 is restarted with the Ollama provider for these scenes, and put back on
        its usual provider afterwards. The wait for the local model is cut between the two scenes, and
        the caption says so. Nothing is said about what Granite finds: the scene shows what it returned."""
        page = self.page
        sel = 'article[data-post-id="p2"] .post-text'
        try:
            tags = json.loads(urllib.request.urlopen(OLLAMA_URL + "/api/tags", timeout=3).read())
            have = any(m.get("name") == GRANITE_MODEL for m in tags.get("models", []))
        except Exception:  # noqa: BLE001
            have = False
        if REHEARSAL or not have:
            print(f"  granite: skipped (rehearsal={REHEARSAL}, model on the local Ollama server={have})")
            return
        if not stop_backend() or not start_backend("granite", self.log):
            print("  granite: the backend could not be restarted for Granite; scene skipped")
            if not listening_pid(8000):
                start_backend("groq", self.log)
            return
        try:
            time.sleep(1.0)
            self.move(1180, 300, dur=0.4)
            self.click(hold=0.3)
            self.ov("captionRegion")
            self.scroll_to('article[data-post-id="p2"]', 0.22)
            self.begin("s12_granite", "The same check on IBM Granite, on this machine", ["granite"])
            self.ov("badge", self.badge_text + " · model: IBM Granite 3.3, local")
            self.ov("step", 0)
            self.caption("The same check can run on IBM Granite 3.3, on this laptop's own GPU.", say="granite1")
            time.sleep(0.8)
            self.drag_text(sel, dur=1.4)
            time.sleep(0.4)
            before = self.log_len()
            b = iehl.check_button(page)
            if b is None:
                self.abandon()
                return
            self.move((b["left"] + b["right"]) / 2, (b["top"] + b["bottom"]) / 2, dur=0.6)
            time.sleep(0.3)
            self.ov("step", 1)
            t_click = time.time()
            self.click(hold=0.1)
            texts = []
            while time.time() - t_click < 4.5:
                st = iehl.status_state(page)
                if st["visible"] and st.get("text") not in texts:
                    texts.append(st.get("text"))
                    if len(texts) == 1:
                        self.ov("callout", st["rect"], "Checking…", "The extension's own status", "bottom", "neutral", 30, 3)
                if iehl.painted(page)["items"]:
                    break
                time.sleep(0.1)
            self.ov("clearCallouts")
            self.end(status_texts=texts)
            # the rest of the wait is not in the video
            pt, line = iehl.painted(page), iehl.result_line(page)
            while not pt["items"] and not line.get("visible") and time.time() - t_click < 240:
                time.sleep(0.25)
                pt, line = iehl.painted(page), iehl.result_line(page)
            seconds = round(time.time() - t_click, 1)
            reqs, _ = iehl.new_backend_requests(self.log, before)
            check_id = next((g["path"].split("/")[-1] for g in reversed(reqs)
                             if g["method"] == "GET" and g["path"].startswith("/checks/")), None)
            ann = iehl.fetch_annotation(check_id) if check_id and pt["items"] else {}
            if ann:
                (self.takes / f"take_granite_p2_{check_id}.json").write_text(json.dumps(ann, indent=2, ensure_ascii=False))
            rng = self.ranges(pt) if pt["items"] else []
            if not rng:
                print(f"  granite: nothing painted after {seconds} s (result line: {line.get('text')!r}); scenes dropped")
                self.drop_scenes(("s12_granite",))
                return
            time.sleep(0.6)
            self.begin("s12b_granite", "Granite's result", ["granite"])
            if not iehl.selection_state(page)["collapsed"]:
                self.deselect()
            self.ov("step", 2)
            self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
            for i, it in enumerate(rng[:2]):
                self.ov("callout", union(it["rects"]), LABELS.get(it["color"], it["color"]),
                        f"{COLOR_WORD.get(it['color'], '')} highlight", "top" if i % 2 == 0 else "bottom", it["color"], 34)
            self.caption("Granite's result for this post. The wait for the local model was cut from this video.",
                         hold=4.4, say="granite2")
            self.ov("clearCallouts")
            self.ov("spotlight", None)
            tr = rng[0]["rects"][0]
            self.move(tr["left"] + (tr["right"] - tr["left"]) * 0.5, (tr["top"] + tr["bottom"]) / 2, dur=1.0)
            c = iehl.wait_card(page, 3.0)
            box = iehl.card_box(page)
            if c and box and box["inside_window"]:
                self.ov("spotlight", union([c["rect"], union(rng[0]["rects"])]), 12)
                time.sleep(2.0)
                self.ov("spotlight", None)
            self.end(check_id=check_id, model=GRANITE_MODEL, seconds_waited=seconds,
                     painted=[(i["name"], i["text"]) for i in rng], card=c)
            self.still("s12b_granite_result")
            self.models.append(f"IBM {GRANITE_MODEL} via Ollama, local")
            self.move(1180, 650, dur=0.5)
        finally:
            self.ov("badge", self.badge_text)
            self.ov("captionRegion")
            stop_backend()
            if not start_backend("groq", self.log):
                print("  WARNING: the usual backend could not be started again on port 8000")

    def real_page_scene(self):
        """Scene 13: the extension on a real public page. Nothing here is MOCK, and the badge says so.

        The page must answer an ordinary visit (status 200); a block or a bot check ends the scene, and
        nothing is done to get around one. The scene shows whatever the check returns."""
        if REHEARSAL:
            print("  real page: skipped in a rehearsal")
            return
        import real_page_probe
        page = self.page
        feed_cast = self.casts["feed"]
        pausable = hasattr(feed_cast, "pause")
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)
        if pausable:
            feed_cast.pause()
        tab, cap = None, None
        keep_xy = (self.mouse.x, self.mouse.y)
        try:
            tab = self.s.ctx.new_page()
            r = tab.goto(REAL_PAGE["url"], wait_until="domcontentloaded", timeout=40000)
            tab.wait_for_timeout(2500)
            if not r or r.status != 200:
                print(f"  real page: {REAL_PAGE['site']} answered {r and r.status}; scene skipped")
                return
            found = tab.evaluate(real_page_probe.JS_FIND, [REAL_PAGE["starts"], REAL_PAGE["ends"]])
            if not found:
                print("  real page: the sentence is not on the page any more; scene skipped")
                return
            iehl.scroll_into_view(iehl.Mouse(tab), tab, found["tag"], idx=found["idx"], target_frac=0.3)
            self.act = tab
            self.ov("badge", f"Real public page · {REAL_PAGE['site']} · live check")
            self.ov("chips", CHIPS)
            self.ov("captionTop", False)
            tab.mouse.move(*keep_xy)
            time.sleep(0.6)
            if isinstance(feed_cast, ProcCapture):
                cap = ProcCapture(CDP_PORT, self.work / "frames_real", prefix="https://www.fda.gov/")
                cap.start()
                self.casts["real"] = cap
            self.quota_pause()
            self.begin("s13_real", "A real public page", ["real page"])
            self.cur_scene["cast"] = "real" if cap else "feed"
            self.ov("step", 0)
            self.caption(f"The same extension on a real public page: {REAL_PAGE['site']}.", say="real1")
            time.sleep(0.6)
            rects = iehl.text_rects(tab, found["tag"], found["idx"], found["start"], found["end"])
            a, b = rects[0], rects[-1]
            self.move(a["left"] + 1, (a["top"] + a["bottom"]) / 2, dur=0.8)
            time.sleep(0.2)
            tab.mouse.down()
            self.move(b["right"] - 1, (b["top"] + b["bottom"]) / 2, dur=1.5)
            time.sleep(0.2)
            tab.mouse.up()
            time.sleep(0.5)
            btn = iehl.check_button(tab)
            if not btn or not btn.get("choose"):
                print("  real page: no 'Other source…' button; scene dropped")
                self.abandon()
                return
            c = btn["choose"]
            self.ov("callout", c, "Other source…", "The reader names the source", "right", "neutral", 30, 3)
            self.move((c["left"] + c["right"]) / 2, (c["top"] + c["bottom"]) / 2, dur=0.8)
            time.sleep(0.5)
            self.click(hold=0.6)
            self.ov("clearCallouts")
            fld = tab.evaluate("""() => { const h = document.querySelector('[data-ieh-source-prompt]');
                if (!h || h.hasAttribute('hidden')) return null;
                const r = h.shadowRoot.querySelector('[data-part=input]').getBoundingClientRect();
                const p = h.getBoundingClientRect();
                return {x:(r.left+r.right)/2, y:(r.top+r.bottom)/2, panel:{left:p.left, top:p.top, right:p.right, bottom:p.bottom}}; }""")
            if not fld:
                print("  real page: the link prompt did not open; scene dropped")
                self.abandon()
                return
            self.move(fld["x"], fld["y"], dur=0.7)
            self.click(hold=0.2)
            tab.keyboard.press("Control+A")
            tab.keyboard.type(REAL_PAGE["source"], delay=22)
            self.ov("callout", fld["panel"], "The source to compare with", REAL_PAGE["source_site"], "left", "neutral", 30)
            time.sleep(1.0)
            self.ov("step", 1)
            t_click = time.time()
            tab.keyboard.press("Enter")
            self.ov("clearCallouts")
            pt, line = iehl.painted(tab), iehl.result_line(tab)
            while not pt["items"] and not line.get("visible") and time.time() - t_click < 60:
                time.sleep(0.15)
                pt, line = iehl.painted(tab), iehl.result_line(tab)
            seconds = round(time.time() - t_click, 1)
            time.sleep(0.5)
            self.last_check = time.time()
            self.ledger.add("record:real_page", None, 202)
            if self.cur_scene is not None:
                self.cur_scene["checks"] += 1
            rng = self.ranges(pt) if pt["items"] else []
            text = line.get("text") or ""
            self.ov("step", 2)
            if rng:
                if not iehl.selection_state(tab)["collapsed"]:
                    self.deselect()
                for i, it in enumerate(rng[:2]):
                    self.ov("callout", union(it["rects"]), LABELS.get(it["color"], it["color"]),
                            f"{COLOR_WORD.get(it['color'], '')} highlight", "top" if i % 2 == 0 else "bottom", it["color"], 34)
                self.caption(f"Checked against {REAL_PAGE['source_site']}. The differences are highlighted on the real page.",
                             hold=4.2, say="real2")
                self.ov("clearCallouts")
                tr = rng[0]["rects"][0]
                self.move(tr["left"] + (tr["right"] - tr["left"]) * 0.5, (tr["top"] + tr["bottom"]) / 2, dur=0.9)
                card = iehl.wait_card(tab, 3.0)
                box = iehl.card_box(tab)
                if card and box and box["inside_window"]:
                    self.ov("spotlight", union([card["rect"], union(rng[0]["rects"])]), 12)
                    time.sleep(3.2)
                    self.ov("spotlight", None)
                outcome = {"painted": [(i["name"], i["text"]) for i in rng], "card": card}
            elif line.get("visible") and text.startswith(RESULT_NO_DIFF):
                self.ov("callout", line["rect"], "No differences found", "The extension's own result line", "right", "matches", 40)
                self.caption(f"Checked against {REAL_PAGE['source_site']}: the check found no difference.", hold=4.2,
                             say="real2")
                self.ov("clearCallouts")
                outcome = {"result_line": text}
            else:
                print(f"  real page: the check gave {text!r} after {seconds} s; scene dropped")
                self.abandon()
                return
            self.end(url=REAL_PAGE["url"], source=REAL_PAGE["source"], seconds=seconds, **outcome)
            self.still("s13_real_page", page=tab, cast=cap or feed_cast)
            self.real_scene = True
        except Exception as e:  # noqa: BLE001
            print(f"  real page: {type(e).__name__}: {e}; scene dropped")
            if self.cur_scene is not None:
                self.abandon()
        finally:
            if cap:
                cap.stop()
            self.act = page
            self.mouse.x, self.mouse.y = keep_xy
            if tab is not None:
                try:
                    tab.close()
                except Exception:  # noqa: BLE001
                    pass
            page.bring_to_front()
            time.sleep(0.5)
            if pausable:
                feed_cast.resume()

    def p1_scene(self):
        page = self.page
        sel = 'article[data-post-id="p1"] .post-text'
        self.move(1180, 300, dur=0.4)
        self.click(hold=0.3)
        self.scroll_to('article[data-post-id="p1"]', 0.3)
        self.quota_pause()
        self.begin("s9b_p1", "A faithful post: nothing highlighted", ["E08", "E26"])
        self.ov("step", 0)
        self.caption("A post worded like its source.", say="p1_intro")
        time.sleep(0.3)
        self.drag_text(sel, dur=1.0, approach=0.6)
        time.sleep(0.3)
        r = self.live_check("p1", timeout=30)
        ann = r["annotation"] or {}
        nfind = sum(len(c.get("findings", [])) for c in ann.get("claims", []))
        line = r["result_line"]
        pt = iehl.painted(page)
        rng = self.ranges(pt)
        if (r["check_id"] is not None and ann.get("status") == "complete" and rng
                and all(it["color"] == "matches" for it in rng)):
            # The post says what its source says: a Mint highlight and a card with both wordings.
            target = rng[0]
            if not iehl.selection_state(page)["collapsed"]:
                self.deselect()
            self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
            self.ov("callout", union(target["rects"]), LABELS["matches"], "Mint highlight", "bottom", "matches", 34)
            self.caption("Here the post says what its source says: “Matches source”.", hold=3.4, say="mint1")
            self.ov("clearCallouts")
            self.ov("spotlight", None)
            self.ov("step", 2)
            tr = target["rects"][0]
            self.move(tr["left"] + (tr["right"] - tr["left"]) * 0.4, (tr["top"] + tr["bottom"]) / 2, dur=1.0)
            c = iehl.wait_card(page, 3.0)
            box = iehl.card_box(page)
            fnd = next((f for cl in ann.get("claims", []) for f in cl.get("findings", [])
                        if c and f.get("post_quote") == c.get("post_quote") and f.get("source_quote") == c.get("source_quote")), {})
            claim = next((cl for cl in ann.get("claims", []) if fnd in cl.get("findings", [])), {})
            if (not c or c.get("label") != LABELS["matches"] or not c.get("source_quote") or not box
                    or not box["inside_window"] or fnd.get("source_quote_verified") is not True
                    or claim.get("verdict") != "supported" or c.get("verdict") != iehl.expected_verdict(ann, claim)):
                print(f"  p1: the Mint card did not open as needed ({c and c.get('label')}, {c and c.get('verdict')}); dropping scene")
                self.abandon()
                return
            card_rect = c["rect"]
            vw = CSS_VIEW[0]
            if vw - 16 - (card_rect["right"] + 28) >= 420:
                self.ov("captionRegion", card_rect["right"] + 28, vw - 16)
            elif card_rect["left"] - 28 - 16 >= 420:
                self.ov("captionRegion", 16, card_rect["left"] - 28)
            self.ov("spotlight", union([card_rect, union(target["rects"])]), 12)
            self.caption("The source says the same. That does not prove the claim.", hold=4.2, say="mint2")
            self.ov("spotlight", None)
            self.end(check_id=r["check_id"], painted=[(i["name"], i["text"]) for i in rng], card=c, card_finding=fnd,
                     verdict=claim.get("verdict"))
            self.still("s9b_p1_matches_card")
            self.ov("captionRegion")
            self.move(1180, 650, dur=0.6)
            return
        if r["check_id"] is None or ann.get("status") != "complete" or pt["items"] or nfind:
            print(f"  p1: check_id={r['check_id']}, findings={nfind}, painted={len(pt['items'])}; dropping scene")
            self.abandon()
            return
        has_line = bool(line.get("visible") and (line.get("text") or "").startswith(RESULT_NO_DIFF)
                        and ann.get("claims") and self.passed("E26"))
        if has_line:
            # No click here: a click would hide the extension's result line.
            lr = line["rect"]
            self.move(min(lr["left"] + 60, CSS_VIEW[0] - 60), lr["bottom"] + 34, dur=0.6)
            self.ov("spotlight", union(iehl.text_rects(page, sel) + [lr]), 14)
            self.ov("callout", lr, "No differences found", "The extension's own result line", "right", "matches", 40)
            self.caption("The check found nothing to flag. One line says so, and nothing is highlighted.", hold=4.6,
                         say="nodiff")
            self.ov("clearCallouts")
        else:
            self.deselect()
            self.ov("spotlight", union(iehl.text_rects(page, sel)), 14)
            self.caption("The check finished and found nothing to flag, so nothing is highlighted.", hold=4.0)
        self.ov("spotlight", None)
        self.end(check_id=r["check_id"], findings=nfind, result_line=line.get("text") if has_line else None)
        if has_line:
            self.still("s9b_p1_no_differences")


# ------------------------------------------------------------------ post-production

END_NOTE = ""   # one more line for the end card; set by a spliced re-cut


def render_cards(pw, out: Path, sha: str, model: str, extra_models=(), narrated=False, real_scene=False):
    logo = (iehl.REPO / "assets" / "logo.svg").read_text()
    common = """<style>
      html,body{margin:0;width:1920px;height:1080px;background:#1F2A44;color:#fff;
        font-family:'Noto Sans','DejaVu Sans',sans-serif;-webkit-font-smoothing:antialiased}
      .wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
      .logo svg{width:190px;height:190px;border-radius:40px;box-shadow:0 16px 50px rgba(0,0,0,.35)}
      h1{font-size:86px;margin:46px 0 14px;font-weight:700;letter-spacing:-1px}
      .sub{font-size:38px;color:#DCE3EE;max-width:1400px;line-height:1.35}
      .dev{margin-top:46px;font-size:24px;color:#9FB0C8;letter-spacing:.3px}
      .bar{width:120px;height:8px;border-radius:4px;background:#F4C95D;margin:34px auto 0}
      .end{font-size:30px;line-height:1.75;color:#DCE3EE}
      .end b{color:#fff}
      code{font-family:'DejaVu Sans Mono',monospace;font-size:27px;color:#F4C95D}
    </style>"""
    title = f"""<!doctype html><meta charset=utf-8>{common}<div class=wrap><div class=logo>{logo}</div>
      <h1>Inline Evidence Highlights</h1>
      <div class=sub>See exactly where a post differs from the source it cites.</div>
      <div class=bar></div><div class=dev>Development build · local test page{' · ' + REHEARSAL_NOTE if REHEARSAL else ''}</div></div>"""
    rehearsal = f"<br><b>{REHEARSAL_NOTE}</b>" if REHEARSAL else ""
    more_models = "".join(f"<br>Granite scene: <code>{m}</code>" for m in extra_models)
    mock_line = "All posts and sources are fictional (MOCK)"
    if real_scene:
        mock_line = (f"All posts and sources are fictional (MOCK), except the {REAL_PAGE['site']} scene "
                     f"(public pages of {REAL_PAGE['site']} and {REAL_PAGE['source_site']})")
    credits = ("<br><span style='font-size:22px;color:#9FB0C8'>Voice: Piper text-to-speech, LJ Speech voice "
               "(public domain) · Music: generated for this video</span>") if narrated else ""
    end = f"""<!doctype html><meta charset=utf-8>{common}<div class=wrap><div class=logo>{logo}</div>
      <h1 style="font-size:60px">Inline Evidence Highlights</h1>
      <div class=end>Recorded from <code>{BRANCH}</code> at <code>{sha}</code> on {DATE}<br>
      Model: <code>{model}</code> via Groq{more_models}{END_NOTE}<br>
      {mock_line} · Not medical advice{credits}{rehearsal}</div></div>"""
    b = pw.chromium.launch()
    pg = b.new_page(viewport={"width": 1920, "height": 1080})
    paths = {}
    for name, html in (("title", title), ("end", end)):
        f = out / "video" / f"{name}.html"
        f.write_text(html)
        pg.goto(f.as_uri())
        time.sleep(0.3)
        p = out / "video" / f"{name}.png"
        pg.screenshot(path=str(p))
        paths[name] = p
    b.close()
    return paths


def frames_to_clip(frames, t0, t1, dst: Path, zoom=None):
    """Assemble screencast frames in [t0, t1] into a 30 fps CFR clip; optional eased zoom."""
    sel = [(t, p) for t, p in frames if t0 <= t <= t1]
    prior = [(t, p) for t, p in frames if t < t0]
    if prior:
        sel.insert(0, (t0, prior[-1][1]))
    if not sel:
        raise RuntimeError(f"no frames for {dst.name}")
    lst = dst.with_suffix(".txt")
    lines = []
    for i, (t, p) in enumerate(sel):
        nxt = sel[i + 1][0] if i + 1 < len(sel) else t1
        d = max(nxt - max(t, t0), 0.001)
        lines += [f"file '{p}'", f"duration {d:.4f}"]
    lines.append(f"file '{sel[-1][1]}'")
    lst.write_text("\n".join(lines) + "\n")
    vf = f"scale={OUT_W}:{OUT_H}:flags=lanczos,fps={FPS}"
    if zoom:
        # zoom = {cx, cy (device px), z, t_in, ramp}
        Z, ti, ramp = zoom["z"], zoom["t_in"], zoom["ramp"]
        e = f"(clip((t-{ti})/{ramp},0,1))"
        ez = f"({e}*{e}*(3-2*{e}))"
        zf = f"(1+({Z}-1)*{ez})"
        sw, sh = f"trunc({OUT_W}*{zf}/2)*2", f"trunc({OUT_H}*{zf}/2)*2"
        cx, cy = zoom["cx"], zoom["cy"]
        vf += (f",scale=w='{sw}':h='{sh}':eval=frame:flags=lanczos,"
               f"crop={OUT_W}:{OUT_H}:x='clip({cx}*(iw/{OUT_W})-{OUT_W}/2,0,iw-{OUT_W})'"
               f":y='clip({cy}*(ih/{OUT_H})-{OUT_H}/2,0,ih-{OUT_H})'")
    ff("-f", "concat", "-safe", "0", "-i", lst, "-vf", vf + ",format=yuv420p",
       "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-an", "-movflags", "+faststart", dst)
    return media_duration(dst)


def still_clip(png: Path, dur: float, dst: Path):
    ff("-loop", "1", "-t", f"{dur}", "-i", png, "-vf", f"scale={OUT_W}:{OUT_H},fps={FPS},format=yuv420p",
       "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-tune", "stillimage", "-an", "-movflags", "+faststart", dst)
    return dur


def xfade_all(clips, durs, dst: Path):
    inputs = []
    for c in clips:
        inputs += ["-i", c]
    parts, last, off = [], "0:v", 0.0
    for i in range(1, len(clips)):
        off += durs[i - 1] - XFADE
        lab = f"v{i}"
        parts.append(f"[{last}][{i}:v]xfade=transition=fade:duration={XFADE}:offset={off:.3f}[{lab}]")
        last = lab
    fc = ";".join(parts) + f";[{last}]format=yuv420p[out]"
    ff(*inputs, "-filter_complex", fc, "-map", "[out]", "-r", FPS, "-c:v", "libx264", "-preset", "slow",
       "-crf", "18", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", dst)


def srt_time(t):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


# ------------------------------------------------------------------ proof

def card_summary(c):
    if c is None:
        return None
    out = {k: c.get(k) for k in ("label", "icon", "post_quote", "source_quote", "verdict", "chain", "lost_hop", "note",
                                 "copy_button")}
    out["open_href"] = (c.get("open") or {}).get("href")
    out["also"] = [(i["icon"], i["label"], i["note"]) for i in ((c.get("also") or {}).get("items") or [])]
    return out


def expected_card(ann, painted_item_text):
    """The card's main finding at the middle of a painted range, computed from the Annotation.

    The extension's rule (hover.ts, #121 and #133): the highest priority wins; among equal priorities a
    finding whose `lost_at_hop` is a string comes first; then the painted order."""
    pri = {"contradicts": 5, "changed": 4, "time_mismatch": 3, "not_found": 2, "matches": 1}
    fs = [f for c in ann.get("claims", []) for f in c.get("findings", [])]
    tgt = next((f for f in fs if f.get("post_quote") == painted_item_text), None)
    if not tgt:
        return None
    mid = (tgt["post_span"]["start"] + tgt["post_span"]["end"]) / 2
    under = [(i, f) for i, f in enumerate(fs) if f["post_span"]["start"] <= mid < f["post_span"]["end"]]
    if not under:
        return None
    under.sort(key=lambda t: (-pri.get(t[1]["color"], 0), 0 if isinstance(t[1].get("lost_at_hop"), str) else 1, t[0]))
    best = under[0][1]
    return {"post_quote": best.get("post_quote"), "type": best["type"],
            "note": best.get("explanation") or best.get("context_note"), "lost_at_hop": best.get("lost_at_hop")}


def proof_run(pw, args):
    results = {}
    for mode in ("no_overlay", "overlay"):
        vid = args.out / "proof" / mode / "pwvideo"
        s = iehl.Session(pw, args.out, viewport=CSS_VIEW, device_scale_factor=DSF, video_dir=vid)
        if mode == "overlay":
            s.page.add_init_script(path=str(HERE / "overlay.js"))
        cast = Screencast(s.ctx, s.page, args.out / "proof" / mode / "frames")
        cast.start()
        d = Director(args, s, overlay=(mode == "overlay"), cast=cast)
        d.feed(navigate=True)
        sel = 'article[data-post-id="p7"] .post-text'
        iehl.scroll_into_view(d.mouse, s.page, 'article[data-post-id="p7"]', target_frac=0.32, step_px=40)
        d.cur_scene = {"id": "proof", "checks": 0}
        d.drag_text(sel)
        r = d.live_check(f"proof_{mode}")
        d.deselect()
        rng = d.ranges(iehl.painted(s.page))
        if mode == "overlay":
            d.ov("callout", union(rng[0]["rects"]), "callout", None, "top", "changed")
            d.ov("spotlight", union(rng[0]["rects"]), 12)
            d.ov("caption", "caption")
        tr = rng[0]["rects"][0]
        d.move(tr["left"] + (tr["right"] - tr["left"]) * 0.35, (tr["top"] + tr["bottom"]) / 2, dur=0.8)
        c = iehl.wait_card(s.page, 3.0)
        time.sleep(0.6)
        shot = args.out / "proof" / mode / "card.png"
        s.page.screenshot(path=str(shot))
        t_card = time.time()
        time.sleep(1.0)
        all_painted = sorted(i["text"] for i in iehl.painted(s.page)["items"])
        ann = r["annotation"]
        exp_painted = sorted(f["post_quote"] for cl in ann["claims"] for f in cl["findings"])
        results[mode] = {"check_id": r["check_id"], "painted": all_painted, "expected_painted": exp_painted,
                         "painted_matches_annotation": all_painted == exp_painted,
                         "card": card_summary(c), "expected_card": expected_card(ann, rng[0]["text"]),
                         "card_matches_expected": bool(c) and (c["post_quote"], c["note"]) == (
                             (expected_card(ann, rng[0]["text"]) or {}).get("post_quote"),
                             (expected_card(ann, rng[0]["text"]) or {}).get("note")),
                         "screenshot": str(shot), "t_card": t_card}
        cast.stop()
        frames = cast.frames
        s.close()
        # sharpness evidence: one frame from each capture at the card moment
        cs = [p for t, p in frames if t <= t_card]
        if cs:
            shutil.copy(cs[-1], args.out / "proof" / mode / "screencast_frame.jpg")
        vids = sorted(vid.glob("*.webm"))
        if vids:
            # Playwright video starts at context creation; take the frame near the end-minus-1.6s
            dur = media_duration(vids[0])
            ff("-ss", f"{max(dur - 1.6, 0):.2f}", "-i", vids[0], "-frames:v", "1",
               args.out / "proof" / mode / "pwvideo_frame.png")
    same_findings = results["no_overlay"]["painted"] == results["overlay"]["painted"]
    same_card = results["no_overlay"]["card"] == results["overlay"]["card"]
    verdict = {
        "both_runs_painted_exactly_their_annotation": all(r["painted_matches_annotation"] for r in results.values()),
        "both_runs_opened_the_expected_card": all(r["card_matches_expected"] for r in results.values()),
        "identical_painted_text_across_runs": same_findings,
        "identical_card_across_runs": same_card,
        "note": "The two runs are separate live checks, so model output may differ between them; "
                "the per-run comparison with its own Annotation is the overlay test.",
    }
    results["verdict"] = verdict
    (args.out / "proof" / "overlay_proof.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))
    print(json.dumps(verdict, indent=2))


# ------------------------------------------------------------------ main

def preflight(args, needed):
    for url in (iehl.FEED, "http://127.0.0.1:8200/coffee-news.html"):
        urllib.request.urlopen(url, timeout=5).read()
    try:
        urllib.request.urlopen(iehl.BACKEND + "/checks/chk_preflight", timeout=5)
    except urllib.error.HTTPError:
        pass  # 404 means the backend answers
    used = iehl.Ledger(args.out / "checks_ledger.jsonl").count()
    if used + needed > BUDGET:
        raise SystemExit(f"budget: {used} checks used, this run needs up to {needed}; cap is {BUDGET}")
    return used


def main():
    global FF, DATE, REHEARSAL, BRANCH
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path.home() / "iehl-demo" / "out")
    ap.add_argument("--model", default="openai/gpt-oss-120b",
                    help="model id for the end card, as given by the team (never read from .env)")
    ap.add_argument("--max-retakes", type=int, default=2)
    ap.add_argument("--proof", action="store_true", help="overlay on/off comparison (2 checks)")
    ap.add_argument("--no-overlay", action="store_true")
    ap.add_argument("--zoom", action="store_true", help="slow zoom on the card in scene 5 (crops the MOCK badge)")
    ap.add_argument("--skip", default="p2", help="comma list of scenes to skip: p12,p1,p13,p2,also "
                                                    "(p2 is not in the final shot list, so it is skipped by default)")
    ap.add_argument("--no-lost-hop", action="store_true",
                    help="never show the lost-hop scene, and do not retake p7 for it")
    ap.add_argument("--name", default="demo_final", help="file name of the video, before _<date>.mp4")
    ap.add_argument("--no-narration", action="store_true", help="no spoken lines and no music")
    ap.add_argument("--retake-pause", type=float, default=5.0, help="extra seconds to wait before a p7 retake")
    ap.add_argument("--check-gap", type=float, default=65.0,
                    help="least seconds between two checks sent to the model provider (its per-minute allowance); 0: none")
    ap.add_argument("--drop", default="", help="with --rebuild: comma list of scene ids to leave out, e.g. s6b_also")
    ap.add_argument("--no-open-evidence", action="store_true", help="leave out the Open evidence scenes (7a, 7b)")
    ap.add_argument("--rebuild", default="", help="take_meta_*.json: re-cut a recorded take, no checks")
    ap.add_argument("--only", default="", help="record only these scenes, with no feed and no p7 scenes: "
                                               "comma list of p13,p14,p1,p12. The take is meant for --splice")
    ap.add_argument("--splice", default="", help="with --rebuild: take_meta_*.json of a second recording whose "
                                                 "scenes are added to the cut (the end card names its commit)")
    ap.add_argument("--splice-after", default="s10_p13", help="with --splice: the scene id they follow")
    ap.add_argument("--scene-start", default="",
                    help="with --rebuild: SCENE=SECONDS to start a scene later, e.g. s9_p2=21.0")
    a = ap.parse_args()
    a.out = a.out.expanduser()
    FF = ffmpeg_exe()
    if a.rebuild:
        meta = json.loads(Path(a.rebuild).expanduser().read_text())
        REHEARSAL, DATE = bool(meta.get("rehearsal")), meta.get("date")
        if REHEARSAL:
            a.out = iehl.rehearsal_out(a.out)
        DATE = DATE or iehl.job_date(a.out)
        rebuild(a, meta)
        return
    REHEARSAL = iehl.is_replay_backend()
    if REHEARSAL:
        a.out = iehl.rehearsal_out(a.out)
        print(f"REHEARSAL: port 8000 is the replay stand-in. Every frame will say so. Writing to {a.out}")
    DATE = iehl.job_date(a.out)
    nfile = (a.out.parent if REHEARSAL else a.out) / "narration" / "durations.json"
    if nfile.exists() and not a.no_narration:
        NARR.update(json.loads(nfile.read_text()))
    # The product commit under test: where this branch left origin/dev (the demo tooling commits sit on top).
    base = subprocess.run(["git", "-C", str(iehl.REPO), "merge-base", "HEAD", "origin/dev"],
                          capture_output=True, text=True).stdout.strip() or "HEAD"
    sha = subprocess.run(["git", "-C", str(iehl.REPO), "rev-parse", "--short", base],
                         capture_output=True, text=True).stdout.strip()
    branch_base = subprocess.run(["git", "-C", str(iehl.REPO), "log", "-1", "--format=%h", "origin/dev"],
                                 capture_output=True, text=True).stdout.strip()
    cur = subprocess.run(["git", "-C", str(iehl.REPO), "rev-parse", "--abbrev-ref", "HEAD"],
                         capture_output=True, text=True).stdout.strip()
    if cur.startswith("night/"):
        # a night branch carries product changes of its own: name it, and its own head commit
        BRANCH = cur
        sha = subprocess.run(["git", "-C", str(iehl.REPO), "rev-parse", "--short", "HEAD"],
                             capture_output=True, text=True).stdout.strip()
    with sync_playwright() as pw:
        if a.proof:
            preflight(a, 2)
            proof_run(pw, a)
            return
        n_scenes = sum(1 for k in ("p12", "p1", "p13", "p14", "real") if k not in a.skip.split(",")) + \
            (2 if "p2" not in a.skip.split(",") else 0)
        used0 = preflight(a, 1 + a.max_retakes + n_scenes)
        stamp = time.strftime("%H%M%S")
        work = a.out / "video" / f"work_{stamp}"
        s = iehl.Session(pw, a.out, viewport=CSS_VIEW, device_scale_factor=DSF,
                         extra_args=[f"--remote-debugging-port={CDP_PORT}", "--remote-debugging-address=127.0.0.1"])
        if not a.no_overlay:
            # The overlay runs on the two fixture origins, and on the one real page of the "real public
            # page" scene, which this flag names (it must be set before overlay.js runs).
            host = REAL_PAGE["url"].split("/")[2]
            s.ctx.add_init_script(f"if (location.hostname === {host!r}) window.__iehlDemoRealPage = true;")
            # context-wide, so the source tab that "Open evidence" opens gets the badge too;
            # overlay.js itself runs only on the two fixture origins
            s.ctx.add_init_script(path=str(HERE / "overlay.js"))
        cast = ProcCapture(CDP_PORT, work / "frames")
        d = Director(a, s, overlay=not a.no_overlay, cast=cast)
        d.work = work
        work.mkdir(parents=True, exist_ok=True)
        d.page.goto(iehl.FEED)
        d.page.wait_for_load_state("load")
        cast.start()
        time.sleep(0.5)
        only = set(filter(None, a.only.split(",")))
        try:
            ok = bool(only)
            if only:
                d.skip = {"p13", "p14", "p1", "p12", "p2", "real", "granite"} - only
                d.feed()   # the badge and the step chips, as in every page scene
                d.move(1100, 600, dur=0.1)
            else:
                d.scene_feed()
            for attempt in range(0 if only else a.max_retakes + 1):
                if attempt > 0 and not REHEARSAL:
                    time.sleep(a.retake_pause)  # the model provider limits requests per minute
                if d.p7_block(attempt, last_attempt=(attempt == a.max_retakes)):
                    ok = True
                    break
            if not ok:
                print("p7 never produced a usable take; scenes 3-8 dropped")
            skip = d.skip
            # The other colours: Coral (p13), Mint (p1), then the Slate line (p12); Granite last.
            if "p13" not in skip:
                d.p13_scene()
            if "p14" not in skip:
                d.p14_scene()
            if "p1" not in skip:
                d.p1_scene()
            if "p12" not in skip:
                d.p12_scene()
            if "p2" not in skip:
                d.p2_scene()
            if "real" not in skip:
                d.real_page_scene()
            if "granite" not in skip:
                d.granite_scene()
            time.sleep(0.5)
        finally:
            for c in d.casts.values():
                c.stop()
            s.close()
        frames = {name: c.frames for name, c in d.casts.items()}
        print(f"captured {', '.join(f'{len(v)} {k} frames' for k, v in frames.items())}; "
              f"checks this run: {d.ledger.count() - used0}" + (" (rehearsal: no model check)" if REHEARSAL else ""))
        for name, fr in frames.items():  # a stalled capture must never reach the video
            mine = [sc for sc in d.scenes if sc.get("cast", "feed") == name]
            if not mine:
                continue
            ts = [t for t, _ in fr]
            # the part of each gap between frames that falls inside a scene (capture is paused on purpose
            # between scenes: during scrolls, and while the other tab is shown)
            gaps = [max((min(b, sc["t1"]) - max(a, sc["t0"]) for sc in mine), default=0) for a, b in zip(ts, ts[1:])]
            end_gap = mine[-1]["t1"] - (ts[-1] if ts else 0)
            if not ts or end_gap > 1.0 or (gaps and max(gaps) > 1.0):
                raise SystemExit(f"{name} capture stalled (largest gap {max(gaps or [0]):.1f}s, ended {end_gap:.1f}s "
                                 f"early); frames kept in {work}")

        postproduce(a, pw, frames, d.scenes, d.captions, sha, branch_base, stamp,
                    d.ledger.count() - used0, d.ledger.count(), work, d.narr_events, d.models, d.real_scene)


def postproduce(a, pw, frames, scenes, captions, sha, branch_base, stamp, checks_run, checks_total, work,
                narr_events=(), models=(), real_scene=False):
    vdir = a.out / "video"
    sdir = vdir / "scenes"
    sdir.mkdir(parents=True, exist_ok=True)
    for old in sdir.glob("*.mp4"):
        old.unlink()
    narrated = bool(NARR) and bool(narr_events)
    real_scene = real_scene and any(sc["id"] == "s13_real" for sc in scenes)
    cards = render_cards(pw, a.out, sha, a.model, extra_models=list(models), narrated=narrated, real_scene=real_scene)
    clips, durs, timeline = [], [], []
    title_mp4 = sdir / "s1_title.mp4"
    durs.append(still_clip(cards["title"], 3.6, title_mp4))
    clips.append(title_mp4)
    timeline.append({"id": "s1_title", "title": "Title card", "tests": [], "dur": durs[-1]})
    for sc in scenes:
        dst = sdir / f"{sc['id']}.mp4"
        zoom = None
        if a.zoom and sc["id"] == "s5_card" and sc.get("zoom_rect"):
            zr = sc["zoom_rect"]
            zoom = {"cx": (zr["left"] + zr["right"]) / 2 * DSF, "cy": (zr["top"] + zr["bottom"]) / 2 * DSF,
                    "z": 1.28, "t_in": 0.8, "ramp": 2.2}
        dur = frames_to_clip(frames[sc.get("cast", "feed")], sc["t0"], sc["t1"], dst, zoom=zoom)
        clips.append(dst)
        durs.append(dur)
        timeline.append({**{k: sc.get(k) for k in ("id", "title", "tests", "checks")}, "dur": dur,
                         "t0_wall": sc["t0"]})
    end_mp4 = sdir / "s11_end.mp4"
    end_line = ("end_mixed" if real_scene else "end_mock") if narrated else None
    durs.append(still_clip(cards["end"], max(5.5, NARR[end_line]["dur"] + 1.6) if end_line else 5.5, end_mp4))
    clips.append(end_mp4)
    timeline.append({"id": "s11_end", "title": "End card", "tests": [], "dur": durs[-1]})

    final = vdir / f"{'rehearsal' if REHEARSAL else a.name}_{DATE}.mp4"
    xfade_all(clips, durs, final)
    total = media_duration(final)

    # captions: scene-relative wall time -> final timeline; a caption cut below 2.5 s by a trim is dropped
    starts, acc = {}, 0.0
    for item in timeline:
        starts[item["id"]] = acc
        acc += item["dur"] - XFADE
    srt, n = [], 0
    for c in captions:
        c.pop("final_t0", None)
        c.pop("final_t1", None)
        sc = next((x for x in timeline if x["id"] == c["scene"]), None)
        if sc is None or c["t1"] is None:
            continue
        t0 = starts[sc["id"]] + max(c["t0"] - sc["t0_wall"], 0)
        t1 = starts[sc["id"]] + min(c["t1"] - sc["t0_wall"], sc["dur"])
        if t1 - t0 < 2.5:
            continue
        n += 1
        srt.append(f"{n}\n{srt_time(t0)} --> {srt_time(t1)}\n{c['text']}\n")
        c["final_t0"], c["final_t1"] = round(t0, 2), round(t1, 2)
    (vdir / "captions.srt").write_text("\n".join(srt))
    # narration: wall-clock time inside a scene -> the final timeline; then the audio is mixed in
    audio = None
    timeline_lines = []
    if narrated:
        for e in narr_events:
            sc = next((x for x in timeline if x["id"] == e["scene"]), None)
            if sc is None:
                continue
            timeline_lines.append({"id": e["id"], "t": starts[sc["id"]] + max(e["t"] - sc["t0_wall"], 0)})
        timeline_lines.append({"id": end_line, "t": starts["s11_end"] + 0.7})
        import audio as audio_mod
        silent = vdir / f"{final.stem}_silent.mp4"
        shutil.move(final, silent)
        audio = audio_mod.mix(silent, timeline_lines, (a.out.parent if REHEARSAL else a.out) / "narration", final)
        (vdir / "narration_timeline.json").write_text(json.dumps(audio, indent=1))
        if audio["overlapping_lines"]:
            print(f"NOTE: narration lines overlap: {audio['overlapping_lines']}")
    s5 = starts.get("s5_card")
    poster_t = (s5 + 6.0) if s5 is not None else 1.0
    ff("-ss", f"{poster_t:.2f}", "-i", final, "-frames:v", "1", vdir / "poster.png")
    meta = {"sha": sha, "branch": BRANCH, "origin_dev": branch_base, "model": a.model, "duration": total, "date": DATE,
            "rehearsal": REHEARSAL, "video": str(final),
            "checks_this_run": checks_run, "checks_total": checks_total, "work": str(work),
            "narr_events_wall": list(narr_events), "narration": timeline_lines, "audio": audio and {k: audio[k] for k in ("seconds", "voice_peak", "mix_peak")},
            "models": [a.model + " via Groq"] + list(models), "real_scene": real_scene,
            "casts": {"feed": "frames", "src": "frames_src", "real": "frames_real"},
            "timeline": timeline, "scenes": scenes, "captions": captions,
            "capture": "tools/demo/capture.py: CDP Page.captureScreenshot JPEG q92, 1280x720 CSS px "
                       "at device scale 1.5 -> 1920x1080 device px"}
    (vdir / f"take_meta_{stamp}.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False, default=str))
    shutil.copy(vdir / f"take_meta_{stamp}.json", vdir / "take_meta_latest.json")
    print(f"wrote {final} ({total:.1f}s), {len(clips)} clips, {n} captions")
    if total > 180:
        print(f"NOTE: the contest allows 3 minutes; this cut is {total:.1f}s. Use --skip also, or --rebuild with --drop.")


def branch_of(sha: str) -> str:
    """The branch a recorded commit belongs to: "dev" when origin/dev has it, else a local branch that does."""
    git = ["git", "-C", str(iehl.REPO)]
    if subprocess.run(git + ["merge-base", "--is-ancestor", sha, "origin/dev"]).returncode == 0:
        return "dev"
    names = subprocess.run(git + ["branch", "--contains", sha, "--format=%(refname:short)"],
                           capture_output=True, text=True).stdout.split()
    if not names:
        raise SystemExit(f"no branch contains {sha}; the end card cannot name where the take was recorded")
    night = [n for n in names if n.startswith("night/")]
    return (night or names)[0]


def rebuild(a, meta):
    """Re-cut a recorded take from its saved frames (no browser, no checks)."""
    global BRANCH
    # The end card names the branch the take was recorded from; a re-cut must not fall back to "dev".
    BRANCH = meta.get("branch") or branch_of(meta["sha"])
    work = Path(meta["work"])
    frames = {}
    for name, sub in {"feed": "frames", "src": "frames_src", "real": "frames_real", **(meta.get("casts") or {})}.items():
        idx = work / sub / "index.jsonl"
        if idx.exists():
            frames[name] = [(e["t"], work / sub / e["f"]) for e in map(json.loads, idx.read_text().splitlines())]
    drop = set(filter(None, a.drop.split(",")))
    scenes = [sc for sc in meta["scenes"] if sc["id"] not in drop]
    meta["captions"] = [c for c in meta["captions"] if c["scene"] not in drop]
    events = [e for e in meta.get("narr_events_wall", []) if e["scene"] not in drop]
    spliced = []
    if a.splice:
        # Scenes of a second recording join this cut. Their frames stay in their own work folder and are
        # read under their own cast names; every time is wall-clock, so nothing has to be shifted.
        global END_NOTE
        other = json.loads(Path(a.splice).expanduser().read_text())
        owork = Path(other["work"])
        for name, sub in (other.get("casts") or {"feed": "frames"}).items():
            idx = owork / sub / "index.jsonl"
            if idx.exists():
                frames["splice_" + name] = [(e["t"], owork / sub / e["f"])
                                            for e in map(json.loads, idx.read_text().splitlines())]
        add = [dict(sc, cast="splice_" + sc.get("cast", "feed"), spliced_from=other["sha"]) for sc in other["scenes"]
               if sc["id"] not in drop]
        ids = [sc["id"] for sc in add]
        if not add:
            raise SystemExit("--splice: the second recording has no scene to add")
        at = next((i for i, sc in enumerate(scenes) if sc["id"] == a.splice_after), None)
        if at is None:
            raise SystemExit(f"--splice-after: no scene {a.splice_after!r} in this take")
        scenes[at + 1:at + 1] = add
        meta["captions"] += [c for c in other["captions"] if c["scene"] in ids]
        events += [e for e in other.get("narr_events_wall", []) if e["scene"] in ids]
        titles = " and ".join(f"\u201c{sc['title']}\u201d" for sc in add)
        if other["sha"] != meta["sha"]:
            END_NOTE = (f"<br><span style='font-size:24px'>The scene {titles} was recorded later, at "
                        f"<code>{other['sha']}</code></span>")
        spliced = [{"scenes": ids, "sha": other["sha"], "meta": str(a.splice), "work": str(owork)}]
        print(f"spliced {ids} (recorded at {other['sha']}) after {a.splice_after}")
    for spec in filter(None, a.scene_start.split(",")):
        sid, off = spec.split("=")
        sc = next(x for x in scenes if x["id"] == sid)
        sc.setdefault("t0_recorded", sc["t0"])
        sc["t0"] = sc["t0_recorded"] + float(off)
        sc["trim_note"] = f"starts {float(off):.1f}s after the recorded scene start"
    with sync_playwright() as pw:
        nfile = a.out / "narration" / "durations.json"
        if nfile.exists() and not a.no_narration:
            NARR.update(json.loads(nfile.read_text()))
        postproduce(a, pw, frames, scenes, meta["captions"], meta["sha"], meta.get("origin_dev"),
                    time.strftime("%H%M%S"), meta.get("checks_this_run"), meta.get("checks_total"), work,
                    events, [m for m in meta.get("models", [])[1:]], bool(meta.get("real_scene")))
    if spliced:
        latest = a.out / "video" / "take_meta_latest.json"
        made = json.loads(latest.read_text())
        made["spliced"] = spliced
        latest.write_text(json.dumps(made, indent=2, ensure_ascii=False, default=str))

if __name__ == "__main__":
    main()
