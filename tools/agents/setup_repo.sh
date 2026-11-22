#!/usr/bin/env bash
# tools/agents/setup_repo.sh — one-time GitHub setup, run by the repo owner. Prints its plan unless --apply is given.
#   creates the labels, the integration branch (BASE_BRANCH) from main, and the AGENT BOARD issue.
# Protecting main is done by hand in the GitHub UI (HUMAN.md section 5): it is the humans' guarantee.
. "$(dirname "$0")/lib.sh"
need gh
[ "${1:-}" = "--apply" ] && DRY_RUN=0
label() { act gh label create "$1" --color "$2" --description "$3" --force; }
label approved        0E8A16 "In scope; brief is final (humans only)"
label in-progress     FBCA04 "Claimed by a worker"
label blocked         B60205 "Do not start"
label needs-human     D93F0B "Waiting for a human decision; agents skip it"
label fix             5319E7 "Allowed after the feature freeze"
label "$PAUSE_LABEL"  B60205 "On the AGENT BOARD issue: every agent loop waits until it is removed"
label contract-change 1D76DB "Changes contracts/; needs every owner's approval"
label "review:pass"    C2E0C6 "Automated review passed on the current head"
label "review:changes" F9D0C4 "Automated review found problems; the worker fixes them"
lanes | while IFS='|' read -r code human login tool paths; do label "lane:$code" BFD4F2 "Owned by $code ($human)"; done
if gh api "repos/$REPO_SLUG/branches/$BASE_BRANCH" >/dev/null 2>&1; then
  log "branch $BASE_BRANCH already exists"
else
  sha="$(gh api "repos/$REPO_SLUG/git/ref/heads/main" --jq .object.sha)" || die "cannot read main"
  act gh api "repos/$REPO_SLUG/git/refs" -f ref="refs/heads/$BASE_BRANCH" -f sha="$sha"
fi
if [ -z "$BOARD_ISSUE" ]; then
  act gh issue create --title "AGENT BOARD" --body "Digests and cross-lane messages from the agent loops (AGENTS.md section 5). Only comments from the four team accounts count. Pin this issue."
  echo "Put the new issue number into BOARD_ISSUE in tools/agents/config.sh, and pin the issue."
fi
[ "$DRY_RUN" = 1 ] && echo "Dry run only. Re-run with --apply to make these changes on GitHub."
