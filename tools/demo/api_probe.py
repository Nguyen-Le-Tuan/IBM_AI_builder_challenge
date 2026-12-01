"""Send fixture posts straight to a backend and print what comes back. Development aid, no browser.

Written by Claude (Anthropic). Tooling, not product code. MOCK fixture posts only.

  python tools/demo/api_probe.py --backend http://127.0.0.1:8000 --posts p7,p13,p1 [--repeat 2]
Each request is one check (several model calls). --count-file adds one line per request to a ledger.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

FEED = "http://127.0.0.1:8100/"


def posts():
    raw = urllib.request.urlopen(FEED, timeout=10).read().decode()
    out = {}
    for m in re.finditer(r'<article class="post" data-post-id="(p\d+)".*?</article>', raw, re.S):
        body = m.group(0)
        paras = [html.unescape(re.sub(r"<[^>]+>", "", x)) for x in re.findall(r'<p class="post-text">(.*?)</p>', body, re.S)]
        link = re.search(r'<a class="post-link" href="([^"]+)"', body)
        out[m.group(1)] = {"text": paras[0] if paras else "", "all": paras, "url": link.group(1) if link else None}
    return out


def check(backend, text, url, timeout=300):
    req = urllib.request.Request(backend + "/checks", data=json.dumps({"post_text": text, "source_url": url}).encode(),
                                 headers={"Content-Type": "application/json"})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            acc = json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"error": e.code, "seconds": round(time.time() - t0, 1)}
    # With checks in the background the backend answers "running" until the result is ready.
    while True:
        try:
            with urllib.request.urlopen(f"{backend}/checks/{acc['check_id']}", timeout=30) as r:
                ann = json.loads(r.read())
        except urllib.error.HTTPError as e:
            return {"error": e.code, "seconds": round(time.time() - t0, 1)}
        if ann.get("status") != "running":
            break
        if time.time() - t0 > timeout:
            return {"error": "timeout", "seconds": round(time.time() - t0, 1)}
        time.sleep(0.4)
    ann["_seconds"] = round(time.time() - t0, 1)
    return ann


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="http://127.0.0.1:8000")
    ap.add_argument("--posts", default="p7,p13,p1,p2")
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--count-file", type=Path)
    ap.add_argument("--pause", type=float, default=0.0)
    ap.add_argument("--save", type=Path, help="folder for the Annotation JSON of each check")
    a = ap.parse_args()
    ps = posts()
    for pid in a.posts.split(","):
        p = ps[pid]
        for k in range(a.repeat):
            ann = check(a.backend, p["text"], p["url"])
            if a.count_file:
                with a.count_file.open("a") as f:
                    f.write(json.dumps({"post": pid, "backend": a.backend, "at": time.strftime("%H:%M:%S"),
                                        "error": ann.get("error")}) + "\n")
            if "error" in ann:
                print(f"{pid} #{k}: HTTP {ann['error']} after {ann['seconds']} s")
            else:
                if a.save:
                    a.save.mkdir(parents=True, exist_ok=True)
                    (a.save / f"probe_{pid}_{ann['check_id']}.json").write_text(json.dumps(ann, indent=2, ensure_ascii=False))
                fs = [(f["type"], f["color"], p["text"][f["post_span"]["start"]:f["post_span"]["end"]], f.get("lost_at_hop"),
                       f["source_quote_verified"], f["source_quote"][:60]) for c in ann["claims"] for f in c["findings"]]
                print(f"{pid} #{k}: {ann['_seconds']} s, sources {len(ann['sources'])}, claims {len(ann['claims'])}, "
                      f"verdicts {[c['verdict'] for c in ann['claims']]}")
                for x in fs:
                    print("     ", x)
            if a.pause:
                time.sleep(a.pause)


if __name__ == "__main__":
    main()
