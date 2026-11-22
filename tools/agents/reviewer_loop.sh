#!/usr/bin/env bash
# tools/agents/reviewer_loop.sh — reviews every open PR into the base branch, so workers never wait for a human.
#
#   tools/agents/reviewer_loop.sh                  # dry run: prints what it would do, changes nothing
#   tools/agents/reviewer_loop.sh --once
#   tools/agents/reviewer_loop.sh --live --armed-by "Truyen Anh" --keep-awake
#
# For each open, team-authored PR that has no verdict on its current head:
#   1. mechanical checks, no model: branch name, lane paths, protected paths, linked approved issue, diff size
#   2. the lane's tests, in this loop's own clone, with secrets removed from the environment
#   3. a read-only model review (Claude Code; Codex if Claude fails) of the diff against the issue
# The script, not the model, posts the verdict, sets the label and (on PASS) squash-merges into the base branch.
# It never merges into main, never touches anyone's working copy, and never edits code.

. "$(dirname "$0")/lib.sh"

LIVE=0; ONCE=0; AWAKE=0; ARMED_BY=""
ORIG_ARGS=("$@")
while [ $# -gt 0 ]; do
  case "$1" in
    --live) LIVE=1 ;;
    --once) ONCE=1 ;;
    --keep-awake) AWAKE=1 ;;
    --armed-by) ARMED_BY="${2:-}"; shift ;;
    *) die "unknown option: $1" ;;
  esac
  shift
done
need git gh python3
if [ "$LIVE" = 1 ]; then
  [ -n "$ARMED_BY" ] || die "--live needs --armed-by \"<your name>\": the human who read HUMAN.md and starts this loop"
  need claude
  me="$(gh_login)"
  is_reviewer_login "$me" || die "gh is logged in as '$me', which is not in REVIEWER_LOGINS ($REVIEWER_LOGINS)"
  DRY_RUN=0
fi
[ "$BASE_BRANCH" != "main" ] || die "BASE_BRANCH is main; this loop never merges into main"
[ "$AWAKE" = 1 ] && keep_awake "$0" "${ORIG_ARGS[@]}"
acquire_lock "reviewer" || die "another reviewer loop is already running on this machine"

RC="$STATE_DIR/review-clone"
log "reviewer started (live=$LIVE, armed by '${ARMED_BY:-nobody}', base=$BASE_BRANCH, auto-merge=$AUTO_MERGE_TO_DEV)"

refresh_clone() { # SHA -> the clone sits at that commit, with nothing left over from the last review
  if [ ! -d "$RC/.git" ]; then gh repo clone "$REPO_SLUG" "$RC" -- --quiet || return 1; fi   # gh supplies the credentials (private repo)
  git -C "$RC" fetch --quiet origin '+refs/heads/*:refs/remotes/origin/*' || return 1
  git -C "$RC" checkout --quiet --force --detach "$1" || return 1
  case "$RC" in */review-clone) git -C "$RC" clean -fdq ;; esac
  mkdir -p "$RC/.review"
}

verdict() { # PR SHA VERDICT LABEL BODYFILE
  local pr="$1" sha="$2" v="$3" label="$4" file="$5" out="$STATE_DIR/runs/review-$1-$2.md"
  { printf 'REVIEW %s VERDICT: %s\n\nAutomated review by tools/agents/reviewer_loop.sh, started by %s. No human has read this PR yet.\n\n' "$sha" "$v" "${ARMED_BY:-dry run}"
    cat "$file"; } | cut -c1-12000 > "$out"
  log "PR #$pr $sha: $v"
  act gh pr comment "$pr" --body-file "$out"
  [ -n "$label" ] && act gh pr edit "$pr" --add-label "$label"
  return 0
}

model_review() { # RUN_DIR -> writes model.txt ; 0 when a verdict line was produced
  local d="$1" prompt
  prompt="$(cat "$AG_DIR/prompts/reviewer.md")"
  ( cd "$RC" && run_with_timeout "$REVIEW_TIMEOUT" claude -p "$prompt" --permission-mode dontAsk \
      --allowedTools "Read" "Grep" "Glob" --output-format json ) > "$d/claude.json" 2> "$d/claude.err"
  python3 - "$d/claude.json" > "$d/model.txt" 2>/dev/null <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8", errors="replace"))
print(d.get("result") or "")
PY
  grep -E -q '^VERDICT: (PASS|FAIL|NEEDS-HUMAN)' "$d/model.txt" && { echo "Claude Code" > "$d/model.who"; return 0; }
  if [ "$REVIEW_FALLBACK" = codex ] && command -v codex >/dev/null 2>&1; then
    log "Claude gave no verdict (quota, sign-in or error); trying Codex"
    run_with_timeout "$REVIEW_TIMEOUT" codex exec --sandbox read-only -C "$RC" -o "$d/model.txt" "$prompt" > "$d/codex.out" 2>&1
    grep -E -q '^VERDICT: (PASS|FAIL|NEEDS-HUMAN)' "$d/model.txt" 2>/dev/null && { echo "Codex" > "$d/model.who"; return 0; }
  fi
  return 1
}

review_pr() { # NUMBER BRANCH SHA TITLE
  local pr="$1" branch="$2" sha="$3" title="$4" code issue files bad lines d trc tcmd v rounds
  local short; short="$(printf '%s' "$sha" | cut -c1-7)"
  d="$STATE_DIR/runs/review-$pr-$short"; mkdir -p "$d"
  code="${branch%%/*}"

  # 1. mechanical checks
  : > "$d/mech.txt"
  lane_exists "$code" || echo "- Branch \`$branch\` does not start with a lane code." >> "$d/mech.txt"
  issue="$(pr_issue_number "$pr")"
  if [ -z "$issue" ]; then echo "- The PR body has no \`Issue: #<n>\` line." >> "$d/mech.txt"
  else
    has_label issue "$issue" approved || echo "- Issue #$issue is not labeled \`approved\`." >> "$d/mech.txt"
    has_label issue "$issue" "lane:$code" || echo "- Issue #$issue does not belong to lane $code." >> "$d/mech.txt"
  fi
  files="$(gh pr diff "$pr" --name-only 2>/dev/null)"
  [ -n "$files" ] || echo "- The PR has no changed files." >> "$d/mech.txt"
  if lane_exists "$code"; then
    bad="$(printf '%s\n' "$files" | path_violations "$code")"
    [ -z "$bad" ] || echo "- Files outside lane $code or in protected paths: $(printf '%s' "$bad" | tr '\n' ' ')" >> "$d/mech.txt"
  fi
  if [ -s "$d/mech.txt" ]; then
    { echo "Mechanical checks failed. No tests were run and no model was called."; echo; cat "$d/mech.txt"; } > "$d/body.md"
    verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md"; return 0
  fi
  # Lock files are generated, so they do not count toward the limit (D-020). The reviewer model still gets the full diff.
  lines="$(gh pr diff "$pr" 2>/dev/null | awk '/^diff --git /{skip = ($0 ~ /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/)} !skip' | wc -l | tr -d ' ')"
  if [ "$lines" -gt "$MAX_DIFF_LINES" ]; then
    echo "The diff is $lines lines, above the $MAX_DIFF_LINES-line limit for an automated review. A human reviews it or splits the issue." > "$d/body.md"
    verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md"; return 0
  fi
  if [ "$DRY_RUN" = 1 ]; then
    log "DRY-RUN PR #$pr ($branch, issue #$issue): mechanical checks passed; would run tests '$(lane_test_cmd "$code")' and a Claude review"
    return 0
  fi

  # 2. tests, in the review clone, without secrets
  refresh_clone "$sha" || { log "PR #$pr: cannot prepare the review clone"; return 1; }
  tcmd="$(lane_test_cmd "$code")"
  ( cd "$RC" && clean_run "$TEST_TIMEOUT" bash -c "$tcmd" ) > "$d/tests.txt" 2>&1; trc=$?
  { echo "Command: $tcmd"; echo "Exit code: $trc"; echo "--- last 120 lines ---"; tail -120 "$d/tests.txt"; } > "$RC/.review/tests.txt"
  gh issue view "$issue" --json title,body --jq '"# \(.title)\n\n\(.body)"' > "$RC/.review/issue.md"
  git -C "$RC" diff "origin/$BASE_BRANCH...$sha" > "$RC/.review/pr.diff"
  { echo "PR #$pr: $title"; echo "Lane: $code ($(lane_human "$code")), paths: $(lane_paths "$code")"; echo "Head: $sha"; echo "Tests exit code: $trc"; } > "$RC/.review/facts.txt"

  # 3. model review, read-only
  if ! model_review "$d"; then
    log "PR #$pr: no model verdict (quota or error); leaving it for the next pass"
    return 1
  fi
  v="$(grep '^VERDICT: ' "$d/model.txt" | tail -1 | sed 's/^VERDICT: //')"
  [ "$trc" = 0 ] || [ "$v" != PASS ] || v="FAIL"      # the model cannot pass a PR whose tests failed
  { echo "Reviewer: $(cat "$d/model.who"), read-only. Tests: \`$tcmd\` exit $trc."; echo
    [ "$trc" = 0 ] || { echo "Test output (tail):"; echo '```'; tail -40 "$d/tests.txt"; echo '```'; echo; }
    grep -v '^VERDICT: ' "$d/model.txt"; } > "$d/body.md"

  case "$v" in
    PASS)
      verdict "$pr" "$short" "PASS" "review:pass" "$d/body.md"
      if [ "$AUTO_MERGE_TO_DEV" = 1 ]; then
        if gh pr merge "$pr" --squash; then
          log "PR #$pr merged into $BASE_BRANCH"
          gh issue close "$issue" --comment "Merged into \`$BASE_BRANCH\` by PR #$pr after an automated review. A human still reviews \`$BASE_BRANCH\` before it reaches \`main\`." >/dev/null
          gh issue edit "$issue" --remove-label in-progress >/dev/null 2>&1
        else
          gh pr edit "$pr" --add-label needs-human >/dev/null
          gh pr comment "$pr" --body "NEEDS-HUMAN: the review passed but the merge into \`$BASE_BRANCH\` failed (conflict or branch rule)." >/dev/null
        fi
      fi ;;
    FAIL)
      rounds="$(counter_inc "review-fails-pr-$pr")"
      if [ "$rounds" -ge "$MAX_REVIEW_ROUNDS" ]; then
        echo >> "$d/body.md"; echo "This is failed round $rounds. The PR goes to a human." >> "$d/body.md"
        verdict "$pr" "$short" "FAIL" "needs-human" "$d/body.md"
      else
        verdict "$pr" "$short" "FAIL" "review:changes" "$d/body.md"
      fi ;;
    *) verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md" ;;
  esac
  return 0
}

while :; do
  if stop_requested; then log "reviewer: STOP file found, leaving"; break; fi
  did=0
  while IFS="$(printf '\t')" read -r n branch sha title; do
    [ -n "$n" ] || continue
    stop_requested && break
    [ "$(counter_get "reviewed-pr-$n")" = "$sha" ] && continue
    if review_pr "$n" "$branch" "$sha" "$title"; then
      [ "$DRY_RUN" = 1 ] || counter_set "reviewed-pr-$n" "$sha"
      did=1
    else
      nap 120
    fi
  done <<EOF
$(gh pr list --state open --base "$BASE_BRANCH" --limit 100 --json number,headRefName,headRefOid,title,labels,author,isDraft \
    --jq "[.[] | select(.isDraft | not) | select(.author.login as \$a | $(team_jq) | index(\$a))
           | select([.labels[].name] | any(. == \"review:pass\" or . == \"review:changes\" or . == \"needs-human\") | not)]
          | sort_by(.number) | .[] | \"\(.number)\t\(.headRefName)\t\(.headRefOid)\t\(.title)\"")
EOF
  [ "$ONCE" = 1 ] && break
  [ "$did" = 1 ] && nap 30 || nap "$POLL_SECONDS"
done
if [ "$DRY_RUN" != 1 ] && [ -n "$BOARD_ISSUE" ]; then "$AG_DIR/status.sh" --post >/dev/null 2>&1; fi
log "reviewer finished"
