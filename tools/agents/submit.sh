#!/usr/bin/env bash
# tools/agents/submit.sh — for lanes driven by hand (Bob IDE): commit, push and open the PR for the work in this checkout.
#   tools/agents/submit.sh <CODE> <ISSUE> ["note about who wrote the change"]
# Run it from the checkout where Bob made the changes. It creates the lane branch if you are not on it,
# refuses files outside the lane, and asks before it pushes.
. "$(dirname "$0")/lib.sh"
CODE="${1:-}"; ISSUE="${2:-}"; NOTE="${3:-Written by IBM Bob in the IDE (lane $CODE), driven and checked by the human who owns the lane.}"
lane_exists "$CODE" && [ -n "$ISSUE" ] || die "usage: submit.sh <CODE> <ISSUE> [note]"
need git gh
DIR="$(git rev-parse --show-toplevel)" || die "not inside a git checkout"
me="$(gh_login)"; [ "$me" = "$(lane_login "$CODE")" ] || die "gh is logged in as '$me' but lane $CODE belongs to '$(lane_login "$CODE")'"
has_label issue "$ISSUE" approved || die "issue #$ISSUE is not labeled approved"
has_label issue "$ISSUE" "lane:$CODE" || die "issue #$ISSUE does not belong to lane $CODE"
TITLE="$(gh issue view "$ISSUE" --json title --jq .title)"
BRANCH="$(branch_for "$CODE" "$TITLE" "$ISSUE")"
cur="$(git -C "$DIR" rev-parse --abbrev-ref HEAD)"
if [ "$cur" != "$BRANCH" ]; then git -C "$DIR" checkout -q -b "$BRANCH" 2>/dev/null || git -C "$DIR" checkout -q "$BRANCH" || die "cannot switch to $BRANCH"; fi
echo "Lane $CODE, issue #$ISSUE: $TITLE"; echo "Branch: $BRANCH -> PR into $BASE_BRANCH"; echo "Files:"; changed_files "$DIR" | sed 's/^/  /'
printf 'Commit, push and open the PR? [y/N] '; read -r ans; [ "$ans" = y ] || die "cancelled"
DRY_RUN=0
submit_work "$CODE" "$ISSUE" "$TITLE" "$BRANCH" "$DIR" "$NOTE"
