#!/usr/bin/env bash
# tools/agents/status.sh — one screen: lanes, open PRs, issues per lane, what waits for a human.
#   status.sh            print it          status.sh lanes     print the lane table only
#   status.sh --post     also post it on the AGENT BOARD issue (BOARD_ISSUE in config.sh)
. "$(dirname "$0")/lib.sh"
need gh
print_lanes() {
  echo "Lanes (tools/agents/config.sh):"
  lanes | while IFS='|' read -r code human login tool paths; do
    printf '  %-3s %-11s @%-16s %-9s %s\n' "$code" "$human" "$login" "$tool" "$paths"
  done
}
if [ "${1:-}" = lanes ]; then print_lanes; exit 0; fi
report() {
  echo "DIGEST $(date -u +%Y-%m-%dT%H:%MZ) (base branch: $BASE_BRANCH)"
  [ "$(pause_state)" = on ] && echo "PAUSED: issue #$BOARD_ISSUE carries the label '$PAUSE_LABEL'. No loop starts anything until it is removed."
  echo
  echo "Open PRs into $BASE_BRANCH:"
  gh pr list --state open --base "$BASE_BRANCH" --limit 100 --json number,title,headRefName,labels \
    --jq '.[] | "  #\(.number) \(.headRefName)  [\([.labels[].name] | join(", "))]  \(.title)"'
  echo
  echo "Waiting for a human (needs-human):"
  gh issue list --state open --label needs-human --limit 100 --json number,title --jq '.[] | "  issue #\(.number) \(.title)"'
  gh pr list --state open --label needs-human --limit 100 --json number,title --jq '.[] | "  PR #\(.number) \(.title)"'
  echo
  lanes | while IFS='|' read -r code human login tool paths; do
    echo "Lane $code ($human):"
    echo "  ready:       $(ready_issues "$code" | cut -f1 | sed 's/^/#/' | tr '\n' ' ')"
    echo "  in progress: $(stalled_issues "$code" | cut -f1 | sed 's/^/#/' | tr '\n' ' ')"
  done
  echo
  echo "Merged into $BASE_BRANCH in the last 24 h:"
  gh pr list --state merged --base "$BASE_BRANCH" --limit 50 --json number,title,mergedAt \
    --jq "[.[] | select(.mergedAt > (now - 86400 | todate))] | .[] | \"  #\(.number) \(.title)\""
  echo
  echo "This machine, latest loop counters:"
  for f in "$STATE_DIR"/counters/cost-*; do [ -e "$f" ] && echo "  ${f##*/cost-}: $(cat "$f") Bobcoins, $(counter_get "runs-${f##*/cost-}") runs"; done | tail -4
  stop_requested && echo "STOP file is present: loops on this machine will not run."
}
if [ "${1:-}" = "--post" ]; then
  [ -n "$BOARD_ISSUE" ] || die "BOARD_ISSUE is empty in config.sh"
  out="$STATE_DIR/runs/digest-$(date +%s).md"; { echo '```'; report; echo '```'; } > "$out"
  gh issue comment "$BOARD_ISSUE" --body-file "$out"
else
  print_lanes; echo; report
fi
