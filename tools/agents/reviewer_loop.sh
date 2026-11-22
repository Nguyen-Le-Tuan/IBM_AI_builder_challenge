#!/usr/bin/env bash
# tools/agents/reviewer_loop.sh — reviews every open PR into the base branch, so workers never wait for a human.
#
#   tools/agents/reviewer_loop.sh                  # dry run: prints what it would do, changes nothing
#   tools/agents/reviewer_loop.sh --once
#   tools/agents/reviewer_loop.sh --live --armed-by "Truyen Anh" --keep-awake
#   tools/agents/reviewer_loop.sh --live --armed-by "Truyen Anh" --rereview 9    # review PR 9 once more, see below
#
# For each open, team-authored PR that has no verdict on its current head:
#   1. mechanical checks, no model: branch name, author, lane paths, protected paths, linked approved issue,
#      secret scan, diff size
#   2. the lane's tests, in this loop's own clone, on the PR's head merged with the base branch, with secrets and
#      this laptop's GitHub login removed from the environment
#   3. a read-only model review (Claude Code; Codex if Claude fails) of the diff against the issue
# The script, not the model, posts the verdict, sets the label and (on PASS) squash-merges into the base branch,
# and only when the PR's head is still the commit that was reviewed.
# It never merges into main, never touches anyone's working copy, and never edits code.
# While the AGENT BOARD issue carries the label `pause` it reviews and merges nothing, and waits.
#
# It runs in the foreground and shows every step on the terminal: which PRs it sees, the checks, the tests and the
# model's review as they happen, the verdict, the merge, and a countdown to the next check. Keep the terminal open:
# closing it, or Ctrl+C, stops the loop and the review it started. tools/agents/watch.sh follows the log elsewhere.

. "$(dirname "$0")/lib.sh"

LIVE=0; ONCE=0; AWAKE=0; ARMED_BY=""; REREVIEW=""
ORIG_ARGS=("$@")
while [ $# -gt 0 ]; do
  case "$1" in
    --live) LIVE=1 ;;
    --once) ONCE=1 ;;
    --keep-awake) AWAKE=1 ;;
    --armed-by) ARMED_BY="${2:-}"; shift ;;
    --rereview) case "${2:-}" in ''|*[!0-9]*) die "--rereview needs a pull request number, got '${2:-}'" ;; esac
                REREVIEW="$REREVIEW $2"; shift ;;
    *) die "unknown option: $1" ;;
  esac
  shift
done
LOG_TAG="reviewer"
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

# --rereview N (workflow review P8, 2026-11-22). The loop reviews each head once per machine, so after a human took
# `needs-human` off a PR, or fixed something outside it, nothing happened unless someone deleted a counter file by
# hand. This forgets the head reviewed here and the count of failed rounds, and takes off the loop's own two verdict
# labels. `needs-human` stays: a human removes it, which says the question is settled.
# It works while a reviewer loop is running: that loop reviews the PR at its next check, and this call then ends.
for n in $REREVIEW; do
  if [ "$DRY_RUN" = 1 ]; then
    log "DRY-RUN would forget the review of PR #$n on this machine and remove its labels review:pass and review:changes"
  else
    rm -f "$STATE_DIR/counters/reviewed-pr-$n" "$STATE_DIR/counters/review-fails-pr-$n"
    pr_label_remove "$n" "review:pass"; pr_label_remove "$n" "review:changes"
    log "PR #$n is reviewed again at the next check: forgot the head reviewed on this machine and its failed rounds, removed review:pass and review:changes (armed by $ARMED_BY)"
    has_label pr "$n" needs-human && warn "PR #$n still carries needs-human: remove that label, or the loop keeps skipping the PR"
  fi
done
if ! acquire_lock "reviewer"; then
  if [ -n "$REREVIEW" ]; then good "a reviewer loop is already running on this machine; it picks up PR(s)$REREVIEW at its next check. Nothing else to do here."; exit 0; fi
  die "another reviewer loop is already running on this machine (tools/agents/stop.sh --now ends it)"
fi
install_stop_handler
# The digest is posted when the loop ends, also when it ends by Ctrl+C, a closed terminal or stop.sh --now (P8).
post_digest() {
  if [ "$DRY_RUN" != 1 ] && [ -n "$BOARD_ISSUE" ]; then say "posting the digest on the AGENT BOARD issue #$BOARD_ISSUE"; "$AG_DIR/status.sh" --post >/dev/null 2>&1; fi
}
STOP_HOOK=post_digest

RC="$STATE_DIR/review-clone"
if [ "$LIVE" = 1 ]; then
  mode_line="LIVE, armed by $ARMED_BY: posts verdicts and labels"
  [ "$AUTO_MERGE_TO_DEV" = 1 ] && mode_line="$mode_line, squash-merges PASS PRs into $BASE_BRANCH"
else mode_line="DRY RUN: reads GitHub and prints what it would do; posts nothing, runs no tests, starts no model"; fi
banner "Reviewer loop (B2): every open team PR into $BASE_BRANCH; never merges into main" \
  "$mode_line" \
  "Per PR: mechanical checks -> lane tests (${TEST_TIMEOUT}s) -> read-only Claude review (${REVIEW_TIMEOUT}s, Codex as backup)" \
  "Keep this terminal open. Closing it or Ctrl+C stops the loop AND the review it started." \
  "Stop at the next check from another terminal: tools/agents/stop.sh   Follow the log: tools/agents/watch.sh" \
  "Pause every loop on every laptop from GitHub: put the label '$PAUSE_LABEL' on issue #$BOARD_ISSUE; remove it to resume." \
  "Log: $STATE_DIR/log.txt   Review files: $STATE_DIR/runs/review-*"
log "reviewer started (live=$LIVE, armed by '${ARMED_BY:-nobody}', base=$BASE_BRANCH, auto-merge=$AUTO_MERGE_TO_DEV)"

# The clone holds the PR's head merged with the base branch, so the tests and the model see what a merge would
# produce, not the head alone (workflow review P2, 2026-11-22). The merge commit never leaves the clone.
BASE_SHA=""
refresh_clone() { # SHA -> 0: ready, nothing left over from the last review; 2: SHA conflicts with the base branch; 1: git failed
  if [ ! -d "$RC/.git" ]; then say "cloning $REPO_SLUG into $RC (first review on this machine)"; gh repo clone "$REPO_SLUG" "$RC" -- --quiet || return 1; fi   # gh supplies the credentials (private repo)
  git -C "$RC" fetch --quiet origin '+refs/heads/*:refs/remotes/origin/*' || return 1
  git -C "$RC" merge --abort >/dev/null 2>&1   # a merge left over from a review that was cut off
  git -C "$RC" checkout --quiet --force --detach "$1" || return 1
  case "$RC" in */review-clone) git -C "$RC" clean -fdq ;; esac
  BASE_SHA="$(git -C "$RC" rev-parse --short "origin/$BASE_BRANCH")" || return 1
  if ! git -C "$RC" -c user.name="reviewer loop" -c user.email="reviewer-loop@localhost" \
        merge --quiet --no-edit "origin/$BASE_BRANCH" >/dev/null 2>&1; then
    git -C "$RC" merge --abort >/dev/null 2>&1
    return 2
  fi
  mkdir -p "$RC/.review"
}

verdict() { # PR SHA VERDICT LABEL BODYFILE
  local pr="$1" sha="$2" v="$3" label="$4" file="$5" out="$STATE_DIR/runs/review-$1-$2.md"
  { printf 'REVIEW %s VERDICT: %s\n\nAutomated review by tools/agents/reviewer_loop.sh, started by %s. No human has read this PR yet.\n\n' "$sha" "$v" "${ARMED_BY:-dry run}"
    cat "$file"; } | cut -c1-12000 > "$out"
  case "$v" in PASS) good "PR #$pr $sha: VERDICT $v" ;; *) warn "PR #$pr $sha: VERDICT $v${label:+ (label $label)}" ;; esac
  sed -n '1,40p' "$file" | while IFS= read -r l; do say "| $l"; done
  [ "$(wc -l < "$file")" -gt 40 ] && say "| ... (full text: $out)"
  act gh pr comment "$pr" --body-file "$out" >/dev/null
  [ -n "$label" ] && act pr_label_add "$pr" "$label"
  [ "$DRY_RUN" = 1 ] || say "posted the review comment on PR #$pr${label:+ and added the label $label}"
  return 0
}

model_review() { # RUN_DIR -> writes model.txt ; 0 when a verdict line was produced (shown live by readonly_model)
  local d="$1" prompt
  prompt="$(cat "$AG_DIR/prompts/reviewer.md")"
  readonly_model claude "$RC" "$prompt" "$d/model.txt" "$REVIEW_TIMEOUT" && { echo "Claude Code" > "$d/model.who"; return 0; }
  if [ "$REVIEW_FALLBACK" = codex ] && command -v codex >/dev/null 2>&1; then
    warn "Claude gave no verdict (quota, sign-in or error; see $d/model-claude.log); trying Codex"
    readonly_model codex "$RC" "$prompt" "$d/model.txt" "$REVIEW_TIMEOUT" && { echo "Codex" > "$d/model.who"; return 0; }
  fi
  return 1
}

review_pr() { # NUMBER BRANCH SHA AUTHOR TITLE
  local pr="$1" branch="$2" sha="$3" author="$4" title="$5" code issue files bad lines d trc tcmd v rounds t0 rc now hits
  local short; short="$(printf '%s' "$sha" | cut -c1-7)"
  d="$STATE_DIR/runs/review-$pr-$short"; mkdir -p "$d"
  code="${branch%%/*}"
  step "PR #$pr $short ($branch): $title"
  say "files for this review: $d"

  # 1. mechanical checks
  say "1/3 mechanical checks: lane, author, linked approved issue, paths, secret scan, diff size"
  : > "$d/mech.txt"
  lane_exists "$code" || echo "- Branch \`$branch\` does not start with a lane code." >> "$d/mech.txt"
  # The worker loop and submit.sh both run as the lane's owner, so a PR from another account was opened some other
  # way (AGENTS.md section 4 lists the author check; workflow review P4).
  if lane_exists "$code" && [ "$author" != "$(lane_login "$code")" ]; then
    echo "- The PR was opened by @$author, but lane $code belongs to @$(lane_login "$code")." >> "$d/mech.txt"
  fi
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
  # Secret scan of the whole diff (P4). Only the file names are reported: the comment is posted on GitHub.
  gh pr diff "$pr" > "$d/gh.diff" 2>/dev/null
  hits="$(diff_secret_files < "$d/gh.diff")"
  [ -z "$hits" ] || echo "- The diff adds something that looks like a secret or an API key in: $(printf '%s' "$hits" | tr '\n' ' '). The match is not repeated here. If it is real, revoke it; deleting the line is not enough." >> "$d/mech.txt"
  if [ -s "$d/mech.txt" ]; then
    warn "PR #$pr: mechanical checks failed"
    { echo "Mechanical checks failed. No tests were run and no model was called."; echo; cat "$d/mech.txt"; } > "$d/body.md"
    verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md"; return 0
  fi
  # Lock files are generated, so they do not count toward the limit (D-020). The reviewer model still gets the full diff.
  lines="$(awk '/^diff --git /{skip = ($0 ~ /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/)} !skip' "$d/gh.diff" | wc -l | tr -d ' ')"
  say "issue #$issue, lane $code, $(printf '%s\n' "$files" | wc -l | tr -d ' ') files, $lines diff lines (limit $MAX_DIFF_LINES, lock files not counted)"
  if [ "$lines" -gt "$MAX_DIFF_LINES" ]; then
    echo "The diff is $lines lines, above the $MAX_DIFF_LINES-line limit for an automated review. A human reviews it or splits the issue." > "$d/body.md"
    verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md"; return 0
  fi
  if [ "$DRY_RUN" = 1 ]; then
    log "DRY-RUN PR #$pr ($branch, issue #$issue): mechanical checks passed; would run tests '$(lane_test_cmd "$code")' and a Claude review"
    return 0
  fi

  good "PR #$pr: mechanical checks passed"

  # 2. tests, in the review clone, on the head merged with the base branch, without secrets
  refresh_clone "$sha"; rc=$?
  if [ "$rc" = 2 ]; then
    warn "PR #$pr: $short does not merge cleanly into $BASE_BRANCH"
    echo "The head \`$short\` does not merge cleanly into \`$BASE_BRANCH\` (at \`$BASE_SHA\`). No tests were run and no model was called. A human resolves the conflict." > "$d/body.md"
    verdict "$pr" "$short" "NEEDS-HUMAN" "needs-human" "$d/body.md"; return 0
  fi
  [ "$rc" = 0 ] || { warn "PR #$pr: cannot prepare the review clone"; return 1; }
  tcmd="$(lane_test_cmd "$code")"
  say "2/3 lane tests in $RC at $short merged with $BASE_BRANCH ($BASE_SHA), secrets removed: $tcmd"
  t0="$(date +%s)"
  watch_step plain "tests" "$d/tests" -- in_dir "$RC" clean_run "$TEST_TIMEOUT" bash -c "$tcmd"
  trc="$WATCH_RC"
  if [ "$trc" = 0 ]; then good "PR #$pr: tests passed in $(( $(date +%s) - t0 ))s"
  else warn "PR #$pr: tests failed (exit $trc after $(( $(date +%s) - t0 ))s); the PR cannot pass"; fi
  { echo "Command: $tcmd"; echo "Exit code: $trc"; echo "--- last 120 lines ---"; tail -120 "$d/tests.log"; } > "$RC/.review/tests.txt"
  gh issue view "$issue" --json title,body --jq '"# \(.title)\n\n\(.body)"' > "$RC/.review/issue.md"
  git -C "$RC" diff "origin/$BASE_BRANCH...$sha" > "$RC/.review/pr.diff"
  { echo "PR #$pr: $title"; echo "Lane: $code ($(lane_human "$code")), paths: $(lane_paths "$code")"; echo "Head: $sha"
    echo "This folder and the tests: the head merged with $BASE_BRANCH at $BASE_SHA"; echo "Tests exit code: $trc"; } > "$RC/.review/facts.txt"

  # 3. model review, read-only
  say "3/3 read-only model review of the diff against issue #$issue"
  if ! model_review "$d"; then
    warn "PR #$pr: no model verdict (quota or error); leaving it for the next pass"
    return 1
  fi
  v="$(grep '^VERDICT: ' "$d/model.txt" | tail -1 | sed 's/^VERDICT: //')"
  [ "$trc" = 0 ] || [ "$v" != PASS ] || v="FAIL"      # the model cannot pass a PR whose tests failed
  { echo "Reviewer: $(cat "$d/model.who"), read-only. Tests: \`$tcmd\` exit $trc, run on \`$short\` merged with \`$BASE_BRANCH\` at \`$BASE_SHA\`."; echo
    [ "$trc" = 0 ] || { echo "Test output (tail):"; echo '```'; tail -40 "$d/tests.log"; echo '```'; echo; }
    grep -v '^VERDICT: ' "$d/model.txt"; } > "$d/body.md"

  # While the review ran, a human may have paused every loop (P6) or parked this issue (blocked, needs-human, or
  # approved removed; P3). Then no PASS is posted and nothing is merged; the PR is reviewed again afterwards.
  if [ "$v" = PASS ] && paused "PR #$pr"; then
    warn "PR #$pr: the review passed, but the loops were paused meanwhile; no verdict posted, nothing merged. It is reviewed again after the pause."
    return 1
  fi
  if [ "$v" = PASS ] && issue_hold "$issue" approved; then
    warn "PR #$pr: the review passed, but issue #$issue $ISSUE_HOLD now; no verdict posted, nothing merged"
    gh pr comment "$pr" --body "HELD: the automated review of \`$short\` passed, but issue #$issue $ISSUE_HOLD, so no verdict was posted and nothing was merged. The reviewer loop reviews this PR again once a human clears that." >/dev/null 2>&1
    return 1
  fi

  case "$v" in
    PASS)
      verdict "$pr" "$short" "PASS" "review:pass" "$d/body.md"
      if [ "$AUTO_MERGE_TO_DEV" = 1 ]; then
        say "squash-merging PR #$pr into $BASE_BRANCH, only if its head is still $short"
        # --match-head-commit: GitHub refuses the merge when a push arrived after the reviewed commit (P2).
        if gh pr merge "$pr" --squash --match-head-commit "$sha"; then
          good "PR #$pr merged into $BASE_BRANCH; closing issue #$issue"
          gh issue close "$issue" --comment "Merged into \`$BASE_BRANCH\` by PR #$pr after an automated review. A human still reviews \`$BASE_BRANCH\` before it reaches \`main\`." >/dev/null
          gh issue edit "$issue" --remove-label in-progress >/dev/null 2>&1
        else
          now="$(gh pr view "$pr" --json headRefOid --jq .headRefOid 2>/dev/null)"
          if [ -n "$now" ] && [ "$now" != "$sha" ]; then
            warn "PR #$pr: not merged, its head moved from $short to $(printf '%s' "$now" | cut -c1-7) during the review; the new head is reviewed on the next pass"
            pr_label_remove "$pr" "review:pass"
            gh pr comment "$pr" --body "NOT MERGED: the head changed from \`$short\` to \`$(printf '%s' "$now" | cut -c1-7)\` during the review, so the PASS above does not cover it. The reviewer loop reviews the new head." >/dev/null
          else
            warn "PR #$pr: the merge into $BASE_BRANCH failed (conflict or branch rule); labeled needs-human"
            pr_label_add "$pr" needs-human
            gh pr comment "$pr" --body "NEEDS-HUMAN: the review passed but the merge into \`$BASE_BRANCH\` failed (conflict or branch rule)." >/dev/null
          fi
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

PASS_NO=0
while :; do
  if stop_requested; then log "reviewer: STOP file found ($STATE_DIR/STOP), leaving"; break; fi
  if paused reviewer; then [ "$ONCE" = 1 ] && break; nap "$POLL_SECONDS" "next look at the pause label"; continue; fi
  did=0; seen=0; todo=0; queue=""
  PASS_NO=$((PASS_NO + 1))
  step "pass $PASS_NO: asking GitHub for open PRs into $BASE_BRANCH"
  # Every open PR is listed, so the terminal shows why a PR is or is not reviewed now.
  if ! all="$(gh pr list --state open --base "$BASE_BRANCH" --limit 100 --json number,headRefName,headRefOid,title,labels,author,isDraft \
      --jq "sort_by(.number) | .[] | \"\(.number)\t\(.headRefName)\t\(.headRefOid)\t\(.isDraft)\t\(.author.login)\t\([.labels[].name] | join(\",\"))\t\(.title)\"")"; then
    warn "gh pr list failed (network or sign-in); trying again later"
    [ "$ONCE" = 1 ] && break
    nap 120 "retry after a GitHub error"; continue
  fi
  while IFS="$(printf '\t')" read -r n branch sha draft author labels title; do
    [ -n "$n" ] || continue
    seen=$((seen + 1))
    short="$(printf '%s' "$sha" | cut -c1-7)"
    why=""
    if [ "$draft" = true ]; then why="draft"
    elif ! is_team_login "$author"; then why="author @$author is not a team account"
    else
      case ",$labels," in
        *,needs-human,*) why="waits for a human (needs-human)" ;;
        *,review:pass,*) why="already passed (review:pass)" ;;
        *,review:changes,*) why="sent back to the worker (review:changes)" ;;
      esac
      [ -z "$why" ] && [ "$(counter_get "reviewed-pr-$n")" = "$sha" ] && why="already reviewed at $short on this machine"
      # A PR is left alone while a human has parked its issue with `blocked` or `needs-human` (P3).
      if [ -z "$why" ]; then
        linked="$(pr_issue_number "$n")"
        [ -n "$linked" ] && issue_hold "$linked" && why="issue #$linked $ISSUE_HOLD"
      fi
    fi
    if [ -n "$why" ]; then say "PR #$n $branch @ $short: skip, $why"
    else
      say "PR #$n $branch @ $short: to review"
      todo=$((todo + 1))
      queue="$queue$n$(printf '\t')$branch$(printf '\t')$sha$(printf '\t')$author$(printf '\t')$title
"
    fi
  done <<EOF
$all
EOF
  if [ "$seen" = 0 ]; then log "no open PR into $BASE_BRANCH"
  elif [ "$todo" = 0 ]; then log "$seen open PR(s), none waiting for a review"
  else log "$seen open PR(s), $todo to review now"; fi
  while IFS="$(printf '\t')" read -r n branch sha author title; do
    [ -n "$n" ] || continue
    stop_requested && break
    paused reviewer && break
    if review_pr "$n" "$branch" "$sha" "$author" "$title"; then
      [ "$DRY_RUN" = 1 ] || counter_set "reviewed-pr-$n" "$sha"
      did=1
    else
      [ "$ONCE" = 1 ] || nap 120 "next attempt after a failed review step"
    fi
  done <<EOF
$queue
EOF
  [ "$ONCE" = 1 ] && break
  if [ "$did" = 1 ]; then nap 30 "next GitHub check"; else nap "$POLL_SECONDS" "next GitHub check for PRs"; fi
done
post_digest
good "reviewer finished"
