#!/usr/bin/env bash
# tools/agents/stop.sh — stop every agent loop on this machine within about 30 seconds.
#   stop.sh           create the STOP file (a running Bob or Claude call finishes its current run first)
#   stop.sh --now     also end the loops right away: each loop ends the Bob, Claude, Codex or test run it started
#                     (up to about 40 s), then exits. The same happens on Ctrl+C in the loop's terminal.
#   stop.sh --clear   remove the STOP file so loops can be started again
. "$(dirname "$0")/lib.sh"
case "${1:-}" in
  --clear) rm -f "$STATE_DIR/STOP"; log "STOP cleared"; exit 0 ;;
esac
date -u > "$STATE_DIR/STOP"; log "STOP requested on $(hostname)"
if [ "${1:-}" = "--now" ]; then
  for d in "$STATE_DIR"/locks/*; do
    [ -f "$d/pid" ] || continue
    pid="$(cat "$d/pid")"
    # TERM to the loop only: its stop handler (lib.sh) ends what it started. Killing its children from here, as
    # before 2026-11-19, could leave `bob run` going, because timeout runs Bob in a process group of its own.
    kill -TERM "$pid" 2>/dev/null && log "asked loop ${d##*/} (pid $pid) to stop; it ends its running step first"
  done
fi
echo "Loops on this machine stop at their next check. Each machine has its own STOP file: run this on every laptop that runs a loop."
