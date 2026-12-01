"""How consistently does the pipeline find what each fixture post was written to show? No browser.

Written by Claude (Anthropic). Tooling, not product code. MOCK fixture posts only.

This is NOT the project's held-out evaluation and says nothing about real posts. The fixture posts were
written by the team with one planted difference each; this script repeats each check a few times and
counts how often the planted difference comes back, and how often a wrong strong label appears.

  python tools/demo/consistency.py --backend http://127.0.0.1:8000 --runs 5 --label groq --out <out>
"""
from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path

import api_probe

# What each post was written to show (fixture design; see fixture/index.html and the test reports).
EXPECT = {
    "p1": {"about": "faithful to its source", "want": "no 'changed' or 'contradicts' finding"},
    "p2": {"about": "'guarantees ... for everyone'", "want": "causality or certainty strengthened, or scope broadened"},
    "p7": {"about": "'prevents', and the mice are left out", "want": "causality_strengthened and an omission finding"},
    "p13": {"about": "70 percent against the source's 7", "want": "quantity_contradicted (Coral)"},
    "p12": {"about": "its source page does not exist", "want": "no source, nothing judged"},
    "p14": {"about": "'brand-new study', source dated 2023", "want": "stale_presented_as_new (Lavender)"},
}


def judge(pid, ann):
    fs = [f for c in ann.get("claims", []) for f in c.get("findings", [])]
    types = {f["type"] for f in fs}
    colors = {f["color"] for f in fs}
    if pid == "p1":
        return not ({"changed", "contradicts"} & colors)
    if pid == "p2":
        return bool(types & {"causality_strengthened", "certainty_strengthened", "scope_broadened"})
    if pid == "p7":
        return "causality_strengthened" in types and bool(types & {"population_omitted", "condition_omitted"})
    if pid == "p13":
        return any(f["type"] == "quantity_contradicted" and f["color"] == "contradicts" for f in fs)
    if pid == "p12":
        return not ann.get("sources") and not fs
    if pid == "p14":
        return any(f["type"] == "stale_presented_as_new" and f["color"] == "time_mismatch" for f in fs)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="http://127.0.0.1:8000")
    ap.add_argument("--runs", type=int, default=5)
    ap.add_argument("--label", default="groq")
    ap.add_argument("--pause", type=float, default=3.0)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--count-file", type=Path)
    a = ap.parse_args()
    posts = api_probe.posts()
    rows = {}
    for pid, exp in EXPECT.items():
        p = posts[pid]
        r = {"about": exp["about"], "want": exp["want"], "runs": 0, "as_designed": 0, "failed": 0, "seconds": [],
             "coral": 0, "mint": 0, "unverified": 0, "lost_hop": 0, "findings": []}
        for _ in range(a.runs):
            ann = api_probe.check(a.backend, p["text"], p["url"])
            if a.count_file:
                with a.count_file.open("a") as f:
                    f.write(json.dumps({"post": pid, "backend": a.backend, "at": time.strftime("%H:%M:%S"),
                                        "error": ann.get("error"), "purpose": "consistency"}) + "\n")
            if "error" in ann:
                r["failed"] += 1
            else:
                fs = [f for c in ann.get("claims", []) for f in c.get("findings", [])]
                r["runs"] += 1
                r["as_designed"] += bool(judge(pid, ann))
                r["seconds"].append(ann["_seconds"])
                r["coral"] += any(f["color"] == "contradicts" for f in fs)
                r["mint"] += any(f["color"] == "matches" for f in fs)
                r["unverified"] += sum(1 for f in fs if not f["source_quote_verified"])
                r["lost_hop"] += any(f.get("lost_at_hop") for f in fs)
                r["findings"].append(sorted((f["type"], f["color"]) for f in fs))
            time.sleep(a.pause)
        r["median_seconds"] = round(statistics.median(r["seconds"]), 1) if r["seconds"] else None
        rows[pid] = r
        print(f"{a.label} {pid}: as designed {r['as_designed']}/{r['runs']} (failed {r['failed']}), "
              f"median {r['median_seconds']} s, Coral in {r['coral']}, Mint in {r['mint']}, lost hop in {r['lost_hop']}, "
              f"unverified quotes {r['unverified']}", flush=True)
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / f"consistency_{a.label}.json").write_text(json.dumps(rows, indent=1))


if __name__ == "__main__":
    main()
