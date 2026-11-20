#!/usr/bin/env bash
# tools/agents/watch.sh — follow the agent loops on this machine from another terminal. Changes nothing.
#   watch.sh          the event log of every loop on this machine (log.txt), as it grows
#   watch.sh --run    the live view of the newest step (Bob, tests, Claude or Codex), as it grows
# The loop's own terminal already shows both. Use this from a second terminal, or after a loop was started in tmux.
# Ctrl+C here stops only the watching, never a loop.
. "$(dirname "$0")/lib.sh"
case "${1:-}" in
  --run)
    f="$(ls -t "$STATE_DIR"/runs/*/*.view 2>/dev/null | head -1)"
    [ -n "$f" ] || die "no live view file yet under $STATE_DIR/runs/"
    echo "Following $f (Ctrl+C stops watching; the loop keeps running)"
    exec tail -n 40 -F "$f" ;;
  ""|--log)
    touch "$STATE_DIR/log.txt"
    for d in "$STATE_DIR"/locks/*; do
      [ -f "$d/pid" ] && kill -0 "$(cat "$d/pid")" 2>/dev/null && echo "running: ${d##*/} (pid $(cat "$d/pid"))"
    done
    stop_requested && echo "STOP file present: loops on this machine will not run (tools/agents/stop.sh --clear)"
    echo "Following $STATE_DIR/log.txt (Ctrl+C stops watching; the loops keep running)"
    exec tail -n 40 -F "$STATE_DIR/log.txt" ;;
  *) die "usage: watch.sh [--run]" ;;
esac
