#!/usr/bin/env bash
# tools/agents/stop.sh — stop every agent loop on this machine within about 30 seconds.
#   stop.sh           create the STOP file (a running Bob or Claude call finishes its current run first)
#   stop.sh --now     also end the loop processes right away (a model call already running may still finish)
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
    pkill -TERM -P "$pid" 2>/dev/null; kill -TERM "$pid" 2>/dev/null && log "ended loop ${d##*/} (pid $pid)"
  done
fi
echo "Loops on this machine stop at their next check. Each machine has its own STOP file: run this on every laptop that runs a loop."
