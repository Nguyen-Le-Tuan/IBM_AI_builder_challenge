"""REHEARSAL ONLY: a stand-in for the backend that replays stored results. No model, no pipeline.

Written by Claude (Anthropic). Demo tooling, not product code.

Why it exists: every real check costs one of the job's model checks. This lets the team rehearse
tools/demo/e2e_check.py and tools/demo/record_demo.py (selectors, timing, capture) without spending any.

What it must never be used for: a test result or a video. Both scripts ask port 8000 what it is
(`GET /__replay`). When this stand-in answers, they switch to rehearsal: they write only under
`<out>/rehearsal/`, they stamp every result "rehearsal", and every recorded frame carries the words
"Rehearsal: stored result replayed, not a live check" (Journal §11).

It answers like the product backend does on the two endpoints the extension uses:
  POST /checks        -> 202 {"check_id", "status"} after --delay seconds, or 502 when no stored take fits
  GET  /checks/{id}   -> 200 the stored Annotation (with the new check_id), or 404
It picks a stored take whose source address equals the request's `source_url` and whose every
`post_span` cuts its `post_quote` out of the request's `post_text`. It never writes, logs or keeps
the request body (D-006); the access lines it prints look like uvicorn's and hold no post text.

  ~/iehl-demo/.venv-demo/bin/python tools/demo/replay_backend.py --takes ~/iehl-demo/out_2026-11-26/takes \
      --pidfile ~/iehl-demo/out/rehearsal/logs/backend.pid > ~/iehl-demo/out/rehearsal/logs/backend.log 2>&1 &
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TAKES: list[dict] = []
RESULTS: dict[str, dict] = {}
DELAY = 2.5
SEQ = 0
ASKED: dict[str, int] = {}


def findings(ann):
    return [f for c in ann.get("claims", []) for f in c.get("findings", [])]


def fits(ann, post_text, source_url):
    srcs = ann.get("sources", [])
    if source_url is None or not srcs or srcs[0].get("url") != source_url:
        return False
    for c in ann.get("claims", []):
        if c.get("post_quote") and c["post_quote"] not in post_text:
            return False
    for f in findings(ann):
        sp = f.get("post_span") or {}
        if f.get("post_quote") is not None and post_text[sp.get("start", 0):sp.get("end", 0)] != f["post_quote"]:
            return False
    return True


def page_missing(url):
    """True when a fixture source address (127.0.0.1:8200 only) answers 404."""
    if not url or not url.startswith("http://127.0.0.1:8200/"):
        return False
    import urllib.error
    import urllib.request
    try:
        urllib.request.urlopen(url, timeout=3).read()
    except urllib.error.HTTPError as e:
        return e.code == 404
    except Exception:  # noqa: BLE001
        return False
    return False


def richness(ann):
    """Prefer the take that exercises the most card features."""
    fs = findings(ann)
    spans = [(f["post_span"]["start"], f["post_span"]["end"]) for f in fs if f.get("post_span")]
    overlap = any(a[0] < b[1] and b[0] < a[1] for i, a in enumerate(spans) for b in spans[i + 1:])
    return (any(s.get("doc_id") == "d2" for s in ann.get("sources", [])), overlap,
            any(f.get("lost_at_hop") for f in fs), any(f.get("source_quote_verified") is True for f in fs), len(fs))


class Handler(BaseHTTPRequestHandler):
    server_version = "iehl-replay"

    def log_message(self, fmt, *args):  # uvicorn-like access line; never the body
        sys.stdout.write('INFO:     %s:%s - "%s" %s\n' % (self.client_address[0], self.client_address[1],
                                                         self.requestline, args[1] if len(args) > 1 else ""))
        sys.stdout.flush()

    def send_json(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Replay", "stored result, not a live check")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/__replay":
            return self.send_json(200, {"replay": True, "takes": len(TAKES)})
        if self.path.startswith("/checks/"):
            ann = RESULTS.get(self.path.split("/")[-1])
            return self.send_json(200, ann) if ann else self.send_json(404, {"detail": "check not found"})
        self.send_json(404, {"detail": "Not Found"})

    def do_POST(self):
        global SEQ
        if self.path != "/checks":
            return self.send_json(404, {"detail": "Not Found"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
            post_text, source_url = body["post_text"], body.get("source_url")
        except Exception:  # noqa: BLE001
            return self.send_json(422, {"detail": "invalid request"})
        time.sleep(DELAY)
        fitting = sorted((a for a in TAKES if fits(a, post_text, source_url)), key=richness, reverse=True)
        del body, post_text  # nothing of the request is kept
        if not fitting and page_missing(source_url):
            # The source page does not exist (fixture post p12): replay a stored result that has no source.
            fitting = [a for a in TAKES if not a.get("sources") and not a.get("claims")][:1]
        if not fitting:
            return self.send_json(502, {"detail": "no stored take fits this request (rehearsal stand-in)"})
        SEQ += 1
        # a repeated request walks down the list, so a retake in a rehearsal gets a different stored take
        turn = ASKED.get(source_url, 0)
        ASKED[source_url] = turn + 1
        ann = copy.deepcopy(fitting[turn % len(fitting)])
        ann["check_id"] = f"chk_replay{SEQ:04d}"
        RESULTS[ann["check_id"]] = ann
        self.send_json(202, {"check_id": ann["check_id"], "status": ann.get("status", "complete")})


def main():
    global DELAY
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--takes", type=Path, required=True, help="folder of stored Annotation JSON files (MOCK text only)")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--delay", type=float, default=2.5, help="seconds before POST /checks answers")
    ap.add_argument("--pidfile", type=Path, help="write this process's PID here (the PID to stop later)")
    a = ap.parse_args()
    DELAY = a.delay
    for f in sorted(a.takes.expanduser().glob("*.json")):
        try:
            ann = json.loads(f.read_text())
        except ValueError:
            continue
        if isinstance(ann, dict) and ann.get("status") == "complete" and "claims" in ann:
            TAKES.append(ann)
    if a.pidfile:
        a.pidfile.expanduser().parent.mkdir(parents=True, exist_ok=True)
        a.pidfile.expanduser().write_text(str(os.getpid()))
    print(f"REHEARSAL stand-in on 127.0.0.1:{a.port}: {len(TAKES)} stored takes, no model. Not a test backend.",
          flush=True)
    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
