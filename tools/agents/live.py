#!/usr/bin/env python3
"""tools/agents/live.py: show a long-running step on the terminal while it runs, and keep its full output in files.

Process tooling, not product code. Written by Claude on 2026-11-19 at Le Tuan's request, so that the loops are not
silent for up to 45 minutes while Bob, Claude, Codex or the tests run.

Reads the step's combined stdout and stderr on stdin. Writes:
  --raw FILE     every line, unchanged (for bob and claude: the JSON events)
  --err FILE     lines that are not JSON events (bob and claude modes only)
  --result FILE  bob: {"type": "result", "stats": ..., "last_message": ...}, the shape the worker loop reads the cost from
                 claude: the final reply text, which is where the loops look for the VERDICT line
  --view FILE    a copy of what was printed to the terminal
Prints a readable line per event to stderr, and a heartbeat when the step has been quiet for --heartbeat seconds.

Modes:
  bob     IBM Bob Shell `bob run --format stream-json` (events read from Bob Shell 2.1.0's renderer:
          message, tool_use, tool_result, error, result)
  claude  Claude Code `claude -p --output-format stream-json --verbose` (system, assistant, user, result)
  plain   any other command: lines are shown as they come, indented

The exit code is always 0; the caller takes the step's own exit code from the pipeline.
"""
import argparse
import json
import os
import queue
import sys
import threading
import time

COLOR = sys.stderr.isatty() and not os.environ.get("NO_COLOR")


def paint(code, text):
    return f"\033[{code}m{text}\033[0m" if COLOR else text


def one_line(text, limit):
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 3] + "..."


def fmt_secs(secs):
    secs = int(secs)
    return f"{secs // 60}m{secs % 60:02d}s" if secs >= 60 else f"{secs}s"


class View:
    def __init__(self, args):
        self.args = args
        self.label = args.label or args.mode
        self.raw = open(args.raw, "ab") if args.raw else None
        self.err = open(args.err, "a", encoding="utf-8") if args.err else None
        self.view = open(args.view, "a", encoding="utf-8") if args.view else None
        self.start = time.time()
        self.last_output = time.time()
        self.tools = 0
        self.text = ""          # assistant text not printed yet
        self.last_text = ""     # last assistant text, for the result file
        self.thinking = False
        self.result = None      # bob: stats dict; claude: reply text
        self.result_event = None
        self.tool_names = {}

    # --- output ---
    def say(self, text, code=None):
        stamp = time.strftime("%H:%M:%S")
        line = f"  {stamp}   {text}"
        print(paint(code, line) if code else line, file=sys.stderr, flush=True)
        if self.view:
            self.view.write(line + "\n")
            self.view.flush()
        self.last_output = time.time()

    def heartbeat(self):
        self.say(f"... {self.label} still running, {fmt_secs(time.time() - self.start)} so far"
                 + (f", {self.tools} tool calls" if self.args.mode != "plain" else ""), "2")

    def flush_text(self):
        if self.text.strip():
            who = "Bob" if self.args.mode == "bob" else "Claude"
            self.say(f"{who}: {one_line(self.text, 300)}", "37")
            self.last_text = self.text
        self.text = ""

    # --- input ---
    def line(self, raw):
        if self.raw:
            self.raw.write(raw)
            self.raw.flush()
        text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
        if self.args.mode == "plain":
            if text.strip():
                self.say(f"{self.args.prefix}| {one_line(text, 220)}", "2")
            return
        event = None
        if text.startswith("{"):
            try:
                event = json.loads(text)
            except ValueError:
                event = None
        if not isinstance(event, dict):
            if self.err:
                self.err.write(text + "\n")
                self.err.flush()
            if text.strip():
                self.say(f"{self.args.prefix}| {one_line(text, 220)}", "33")
            return
        if self.args.mode == "bob":
            self.bob_event(event)
        else:
            self.claude_event(event)

    # --- IBM Bob Shell stream-json ---
    def bob_event(self, e):
        kind = e.get("type")
        if kind == "message":
            content = e.get("content")
            if not isinstance(content, str):
                content = json.dumps(content)[:2000]
            if e.get("role") == "user":
                self.say(f"prompt sent to Bob ({len(content)} characters)", "2")
                return
            if e.get("isReasoning"):
                if not self.thinking:
                    self.say("Bob is thinking...", "2")
                    self.thinking = True
                return
            self.thinking = False
            # Chunks are treated as deltas; if a chunk repeats the text so far, it replaces it.
            self.text = content if content.startswith(self.text) and self.text else self.text + content
        elif kind == "tool_use":
            self.flush_text()
            self.thinking = False
            self.tools += 1
            name = e.get("tool_name") or "tool"
            self.tool_names[e.get("tool_id")] = name
            self.say(f"-> {name} {describe_params(e.get('parameters'))}", "36")
        elif kind == "tool_result":
            name = self.tool_names.get(e.get("tool_id"), "tool")
            if e.get("status") == "error":
                msg = (e.get("error") or {}).get("message") if isinstance(e.get("error"), dict) else e.get("error")
                self.say(f"   <- {name} failed: {one_line(msg or '', 200)}", "31")
            else:
                out = e.get("output")
                out = out if isinstance(out, str) else json.dumps(out) if out is not None else ""
                first = next((l for l in out.splitlines() if l.strip()), "")
                lines = len(out.splitlines())
                self.say(f"   <- ok ({lines} lines){': ' + one_line(first, 140) if first else ''}", "2")
        elif kind == "error":
            self.flush_text()
            self.say(f"Bob error: {one_line(e.get('message', ''), 300)}", "31")
        elif kind == "result":
            self.flush_text()
            stats = e.get("stats") or {}
            self.result = stats
            self.result_event = e
            cost = stats.get("session_costs")
            cost = f"{cost:.3f}" if isinstance(cost, (int, float)) else "unknown"
            self.say(f"Bob finished: cost {cost} Bobcoins (cap {stats.get('max_cost', '?')}), "
                     f"{stats.get('tool_calls', self.tools)} tool calls, {fmt_secs((stats.get('duration_ms') or 0) / 1000)}", "32")

    # --- Claude Code stream-json ---
    def claude_event(self, e):
        kind, sub = e.get("type"), e.get("subtype")
        if kind == "system" and sub == "init":
            self.say(f"Claude session started (model {e.get('model', '?')}, read-only tools)", "2")
        elif kind == "assistant":
            for block in (e.get("message") or {}).get("content") or []:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    self.text += block.get("text") or ""
                    self.flush_text()
                elif block.get("type") == "tool_use":
                    self.tools += 1
                    self.tool_names[block.get("id")] = block.get("name")
                    self.say(f"-> {block.get('name')} {describe_params(block.get('input'))}", "36")
                elif block.get("type") == "thinking" and not self.thinking:
                    self.say("Claude is thinking...", "2")
                    self.thinking = True
        elif kind == "user":
            for block in (e.get("message") or {}).get("content") or []:
                if isinstance(block, dict) and block.get("type") == "tool_result" and block.get("is_error"):
                    name = self.tool_names.get(block.get("tool_use_id"), "tool")
                    content = block.get("content")
                    self.say(f"   <- {name} failed: {one_line(content if isinstance(content, str) else json.dumps(content), 200)}", "31")
        elif kind == "result":
            self.result = e.get("result") or ""
            self.result_event = e
            state = "with an error" if e.get("is_error") else "done"
            self.say(f"Claude {state}: {e.get('num_turns', '?')} turns, {fmt_secs((e.get('duration_ms') or 0) / 1000)}",
                     "31" if e.get("is_error") else "32")

    def finish(self):
        self.flush_text()
        if self.args.mode == "bob":
            if self.args.result and self.result_event is not None:
                out = dict(self.result_event)
                out["last_message"] = self.last_text or None
                with open(self.args.result, "w", encoding="utf-8") as f:
                    json.dump(out, f)
            if self.result_event is None:
                self.say("Bob ended without a result event (see the exit code below)", "33")
        elif self.args.mode == "claude":
            if self.args.result:
                with open(self.args.result, "w", encoding="utf-8") as f:
                    f.write((self.result or "") + ("\n" if self.result else ""))
            if self.result_event is None:
                self.say("Claude ended without a result (quota, sign-in or error; see the exit code below)", "33")
        for f in (self.raw, self.err, self.view):
            if f:
                f.close()


def describe_params(params):
    """One short line about a tool call: the path or command, never a whole file body."""
    if isinstance(params, str):
        try:
            params = json.loads(params)
        except ValueError:
            return one_line(params, 160)
    if not isinstance(params, dict):
        return one_line(json.dumps(params), 160) if params is not None else ""
    for key in ("command", "path", "file_path", "pattern", "regex", "query", "url", "directory"):
        if params.get(key):
            extra = ""
            for body in ("content", "diff", "new_string", "new_str"):
                if isinstance(params.get(body), str):
                    extra = f" ({len(params[body].splitlines())} lines)"
                    break
            return one_line(f"{params[key]}{extra}", 160)
    keys = ", ".join(sorted(params))
    return f"({keys})" if keys else ""


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--mode", choices=["bob", "claude", "plain"], default="plain")
    p.add_argument("--raw")
    p.add_argument("--err")
    p.add_argument("--result")
    p.add_argument("--view")
    p.add_argument("--label", default="")
    p.add_argument("--prefix", default="")
    p.add_argument("--heartbeat", type=int, default=60)
    args = p.parse_args()

    v = View(args)
    # A reader thread, not select(): select() does not work on pipes with the Windows Python that Git Bash runs.
    lines = queue.Queue()

    def reader():
        for raw in iter(sys.stdin.buffer.readline, b""):
            lines.put(raw)
        lines.put(None)

    threading.Thread(target=reader, daemon=True).start()
    try:
        while True:
            try:
                raw = lines.get(timeout=5)
            except queue.Empty:
                if args.heartbeat > 0 and time.time() - v.last_output >= args.heartbeat:
                    v.heartbeat()
                continue
            if raw is None:
                break
            v.line(raw)
    except KeyboardInterrupt:
        pass
    finally:
        v.finish()
    return 0


if __name__ == "__main__":
    sys.exit(main())
