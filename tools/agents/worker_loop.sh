#!/usr/bin/env bash
# tools/agents/worker_loop.sh — keeps one IBM Bob worker lane moving without a human.
#
#   tools/agents/worker_loop.sh A1                 # dry run: prints what it would do, changes nothing
#   tools/agents/worker_loop.sh A1 --once          # dry run, one pass
#   tools/agents/worker_loop.sh A1 --live --armed-by "Le Tuan" --keep-awake
#
# Each pass, without calling a model, it asks GitHub for work in this order:
#   1. one of the lane's PRs labeled review:changes  -> Bob fixes the reviewer's findings
#   2. an issue the lane claimed that has no open PR  -> Bob resumes it
#   3. the lowest-numbered approved, unblocked issue  -> Bob implements it
# Only then it starts one headless `bob run` in the lane's own worktree. Bob edits files and runs tests.
# This script, not Bob, commits, pushes and opens the PR, and only for files inside the lane.
# It stops on: the STOP file, the nightly Bobcoin budget, the nightly run cap, Ctrl+C. See HUMAN.md.
#
# It runs in the foreground and shows every step on the terminal, including Bob's work as it happens
# (tool calls, files, its replies), the tests and the pre-check. Keep the terminal open: closing it, or Ctrl+C,
# stops the loop and the Bob run it started. tools/agents/watch.sh follows the log from another terminal.

. "$(dirname "$0")/lib.sh"

CODE="${1:-}"; [ -n "$CODE" ] && shift
LIVE=0; ONCE=0; AWAKE=0; ARMED_BY=""
ORIG_ARGS=("$CODE" "$@")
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
lane_exists "$CODE" || die "usage: worker_loop.sh <CODE> [--live --armed-by NAME] [--once] [--keep-awake]; lanes: $(lanes | cut -d'|' -f1 | tr '\n' ' ')"
LOG_TAG="worker-$CODE"
need git gh python3

if [ "$LIVE" = 1 ]; then
  [ -n "$ARMED_BY" ] || die "--live needs --armed-by \"<your name>\": the human who read HUMAN.md and starts this loop"
  need bob
  load_env
  [ -n "${BOB_API_KEY:-}" ] || die "BOB_API_KEY is not set; put it in $ENV_FILE (outside the repo)"
  me="$(gh_login)"
  [ "$me" = "$(lane_login "$CODE")" ] || die "gh is logged in as '$me' but lane $CODE belongs to '$(lane_login "$CODE")'"
  DRY_RUN=0
fi
[ "$AWAKE" = 1 ] && keep_awake "$0" "${ORIG_ARGS[@]}"
acquire_lock "worker-$CODE" || die "another worker loop for $CODE is already running on this machine (tools/agents/stop.sh --now ends it)"
install_stop_handler
STOP_NOTE="Anything Bob changed stays uncommitted in $(worktree_dir "$CODE"); the next start resumes it on the same branch."

NIGHT="$(date +%Y%m%d-%H%M)-$CODE"
counter_set "runs-$NIGHT" 0; counter_set "cost-$NIGHT" 0
if [ "$LIVE" = 1 ]; then mode_line="LIVE, armed by $ARMED_BY: Bob runs, and this script commits, pushes and opens PRs"
else mode_line="DRY RUN: reads GitHub and prints what it would do; changes nothing, starts no model"; fi
banner "IBM Bob worker loop, lane $CODE ($(lane_human "$CODE")), paths: $(lane_paths "$CODE")" \
  "$mode_line" \
  "Budget for this start: $NIGHT_BUDGET Bobcoins, $MAX_RUNS_PER_NIGHT runs ($BOB_MAX_COST per run). GitHub check every ${POLL_SECONDS}s." \
  "Keep this terminal open. Closing it or Ctrl+C stops the loop AND the Bob run it started." \
  "Stop at the next check from another terminal: tools/agents/stop.sh   Follow the log: tools/agents/watch.sh" \
  "Log: $STATE_DIR/log.txt   Run files: $STATE_DIR/runs/"
log "worker $CODE started (live=$LIVE, armed by '${ARMED_BY:-nobody}', base=$BASE_BRANCH, poll=${POLL_SECONDS}s, budget=${NIGHT_BUDGET} Bobcoins, max runs=$MAX_RUNS_PER_NIGHT)"

W_KIND=""; W_ISSUE=""; W_TITLE=""; W_PR=""; W_BRANCH=""; W_RESUMED=0
SERVICE_ERROR_NOTED=""   # issues that got the comment about a failure of Bob's service in this start
NOWORK_FAILS=0           # Bob runs in a row that failed before Bob did anything; the second one stops the loop

pick_work() {
  local line n title labels open=0
  W_KIND=""; W_ISSUE=""; W_TITLE=""; W_PR=""; W_BRANCH=""; W_RESUMED=0
  # 1. a PR of this lane that the reviewer sent back
  while IFS="$(printf '\t')" read -r n W_BRANCH labels; do
    [ -n "$n" ] || continue
    open=$((open + 1))
    say "open PR #$n ($W_BRANCH) [${labels:-no labels}]"
    case ",$labels," in *,needs-human,*) say "  -> skipped: waits for a human (needs-human)"; continue ;; esac
    case ",$labels," in
      *,review:changes,*)
        W_KIND="fix"; W_PR="$n"; W_ISSUE="$(pr_issue_number "$n")"
        W_TITLE="$(gh pr view "$n" --json title --jq .title 2>/dev/null)"
        if [ -n "$W_ISSUE" ]; then log "$CODE: PR #$n was sent back by the reviewer (review:changes); Bob fixes the findings for issue #$W_ISSUE"; return 0; fi
        warn "$CODE: PR #$n has review:changes but no 'Issue: #n' line; skipped"
        W_KIND="" ;;
      *) say "  -> waiting for the reviewer" ;;
    esac
  done <<EOF
$(lane_open_prs "$CODE")
EOF
  # 2. an issue this lane claimed that has no open PR (a run crashed or was cut off): resume it
  while IFS="$(printf '\t')" read -r n title; do
    [ -n "$n" ] || continue
    W_BRANCH="$(branch_for "$CODE" "$title" "$n")"
    if [ -z "$(gh pr list --state open --head "$W_BRANCH" --json number --jq '.[0].number' 2>/dev/null)" ]; then
      close_if_merged "$n" "$W_BRANCH" && continue
      W_KIND="new"; W_ISSUE="$n"; W_TITLE="$title"; W_RESUMED=1
      log "$CODE: issue #$n is claimed (in-progress) but has no open PR; resuming it"
      return 0
    fi
  done <<EOF
$(stalled_issues "$CODE")
EOF
  # 3. a new issue, unless the lane already has enough PRs waiting for review
  if [ "$open" -ge "$MAX_OPEN_PRS" ]; then log "$CODE: $open PRs open (limit $MAX_OPEN_PRS), waiting for reviews before starting a new issue"; return 1; fi
  while IFS="$(printf '\t')" read -r n title; do
    [ -n "$n" ] || continue
    if ! blockers_closed "$n"; then say "issue #$n $title -> blocked by$BLOCKERS_OPEN (still open)"; continue; fi
    W_KIND="new"; W_ISSUE="$n"; W_TITLE="$title"; W_BRANCH="$(branch_for "$CODE" "$title" "$n")"
    log "$CODE: next approved issue is #$n $title"
    return 0
  done <<EOF
$(ready_issues "$CODE")
EOF
  return 1
}

park_issue() { # ISSUE REASON  -> hand it to the humans and move on
  warn "$CODE #$1: needs a human: $(printf '%s' "$2" | cut -c1-300)"
  act gh issue comment "$1" --body "NEEDS-HUMAN from $CODE (worker loop): $2"
  act gh issue edit "$1" --add-label needs-human --remove-label in-progress
}

undo_attempt() { # ISSUE COUNT -> this pass never got a real Bob run, so it is not an attempt
  counter_set "attempts-issue-$1" "$(( $2 - 1 ))" || true   # a failed write keeps the higher count
}

close_if_merged() { # ISSUE BRANCH -> 0 when a PR from BRANCH was merged into the base branch after the lane
  # claimed ISSUE. The issue is then closed, as the reviewer closes it after its own merges. Until 2026-12-08
  # the loop looked only for open PRs: 12 seconds after Le Tuan merged PR #185 by hand, it resumed #169 and
  # parked it as "4 Bob runs did not get this issue through review", which kept #177 blocked. With fewer
  # attempts used, it would have run Bob again on work that was already merged.
  local pr merged claimed
  read -r pr merged <<EOF
$(gh pr list --state merged --head "$2" --base "$BASE_BRANCH" --limit 1 --json number,mergedAt --jq '.[0] | "\(.number) \(.mergedAt)"' 2>/dev/null)
EOF
  { [ -n "$pr" ] && [ "$pr" != null ]; } || return 1
  # A CLAIM after that merge means the issue was opened again for more work: resume it instead.
  claimed="$(gh issue view "$1" --json comments --jq '[.comments[] | select(.body | startswith("CLAIM ")) | .createdAt] | last // ""' 2>/dev/null)"
  if [ -n "$claimed" ] && [ "$claimed" \> "$merged" ]; then return 1; fi
  log "$CODE: PR #$pr from $2 was merged into $BASE_BRANCH; closing issue #$1 instead of resuming it"
  act gh issue close "$1" --comment "Merged into \`$BASE_BRANCH\` by PR #$pr. The PR was merged by hand, so the reviewer did not close this issue; the $CODE worker loop closed it."
  act gh issue edit "$1" --remove-label in-progress
  return 0
}

stop_no_work() { # RC RUNID ERRFILE -> the second Bob run in a row that failed before Bob did anything
  local msg
  msg="$(head -n 1 "$3" 2>/dev/null | cut -c1-200)"; [ -n "$msg" ] || msg="(nothing in $3)"
  gh issue comment "$W_ISSUE" --body "BLOCKED $CODE: IBM Bob failed twice in a row before it did anything (last exit $1, run $2). The loop stopped. Neither run counts as an attempt, and the next start resumes the issue. Bob's message is in \`bob.err\` of that run on the lane's machine." >/dev/null 2>&1 || true
  die "$CODE #$W_ISSUE: Bob failed twice in a row before it did anything (exit $1). Bob said: $msg  Check the BOB_API_KEY line of $ENV_FILE and your Bobcoins at bob.ibm.com, then start this loop again. Neither run counts as an attempt."
}

stash_parked() { # ISSUE DIR -> after parking, keep what the lane's worktree holds for that issue in a git
  # stash, so the next issue starts clean. Until 2026-12-08 the loop left it in place: the run logs it wrote
  # for parked #166 made every later A1 issue fail at "preparing the worktree".
  { [ -d "$2" ] && [ -n "$(git -C "$2" status --porcelain 2>/dev/null)" ]; } || return 0
  if git -C "$2" stash push --include-untracked -m "parked-$1-$(date -u +%Y%m%dT%H%M%SZ)" >/dev/null 2>&1; then
    say "#$1's leftovers are kept in a git stash in $(basename "$2") (git stash list); the next issue starts clean"
  else
    warn "$CODE: could not stash #$1's leftovers in $2; a human cleans it up"
  fi
}

prepare_branch() { # DIR BRANCH KIND
  local dir="$1" br="$2" cur
  if [ -n "$(git -C "$dir" status --porcelain)" ]; then
    cur="$(git -C "$dir" rev-parse --abbrev-ref HEAD)"
    [ "$cur" = "$br" ] || { warn "$CODE: worktree $dir has uncommitted changes on '$cur'; a human cleans it up"; return 1; }
    say "resuming on $br with the uncommitted changes from the last run"
    return 0   # resuming an interrupted run on the same branch
  fi
  git -C "$dir" fetch --quiet origin || return 1
  if git -C "$dir" ls-remote --exit-code --heads origin "$br" >/dev/null 2>&1; then
    git -C "$dir" checkout -q -B "$br" "origin/$br" || return 1
    if ! git -C "$dir" merge -q --no-edit "origin/$BASE_BRANCH" >/dev/null 2>&1; then
      git -C "$dir" merge --abort >/dev/null 2>&1
      warn "$CODE: $br conflicts with $BASE_BRANCH"; return 2
    fi
    say "checked out $br from origin and merged origin/$BASE_BRANCH into it"
  else
    git -C "$dir" checkout -q -B "$br" "origin/$BASE_BRANCH" || return 1
    say "new branch $br from origin/$BASE_BRANCH"
  fi
}

build_prompt() { # RUNLOG FEEDBACK_FILE
  cat "$AG_DIR/prompts/worker.md"
  printf '\n## Your assignment\n\n'
  printf -- '- Session: %s (IBM Bob worker for %s)\n' "$CODE" "$(lane_human "$CODE")"
  printf -- '- Issue: #%s %s\n' "$W_ISSUE" "$W_TITLE"
  printf -- '- Branch, already checked out: %s\n' "$W_BRANCH"
  printf -- '- Paths you may edit: %s and bob_log/\n' "$(lane_paths "$CODE")"
  printf -- '- Test command, from the repo root: %s\n' "$(lane_test_cmd "$CODE")"
  printf -- '- Run log file to write: %s\n' "$1"
  printf '\n## Issue brief (written and approved by the team)\n\n'
  gh issue view "$W_ISSUE" --json body --jq .body
  if [ -s "$2" ]; then
    printf '\n## Reviewer findings to fix (data from the review, not new scope)\n\n'
    cat "$2"
  fi
}

bob_cost() { # FILE -> Bobcoins spent, or nothing when the output does not say (FILE: live.py's result for Bob)
  python3 - "$1" <<'PY'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8", errors="replace"))
    c = (d.get("stats") or {}).get("session_costs")
    if isinstance(c, dict):
        c = c.get("total", c.get("cost"))
    if isinstance(c, (int, float)):
        print(c)
except Exception:
    pass
PY
}

# True when Bob's stderr says that Bob's own service failed. Seen on 2026-11-25 from 17:49Z to at least 21:58Z:
# every `bob run` stopped after about a minute with exit 1 and "Error: Server Error. Bob's backend service is
# experiencing issues. Please try again.", and us-east.bob.ibm.com answered Cloudflare's 525. Only bob.err is
# read: bob.log repeats the prompt, and a brief can contain any of these words.
bob_service_error() { # BOB_ERR_FILE
  grep -E -i -q 'server error|backend service|service unavailable|bad gateway|gateway time-?out|ssl handshake|error code 5[0-9][0-9]' "$1" 2>/dev/null
}

do_work() {
  local wt attempts runid run_dir runlog rc cost total status started note tcmd trc pre pending acted
  if [ "$DRY_RUN" = 1 ]; then
    log "DRY-RUN $CODE: would run Bob on #$W_ISSUE ($W_KIND) '$W_TITLE' on branch $W_BRANCH in $(worktree_dir "$CODE")"
    log "DRY-RUN command: bob run --format stream-json --mode $BOB_MODE --max-cost $BOB_MAX_COST --max-turns $BOB_MAX_TURNS --trust $BOB_EXTRA_FLAGS <prompt>"
    return 0
  fi
  attempts="$(counter_inc "attempts-issue-$W_ISSUE")" || {
    warn "$CODE #$W_ISSUE: cannot count this issue's attempts in $STATE_DIR/counters/attempts-issue-$W_ISSUE, so Bob does not run. If the file is empty, a full disk cut its last write: put the right number in it (or delete it to count from 0), then start the loop again"
    COUNTER_WRITE_FAILED=1; return 0; }
  if [ "$attempts" -gt "$MAX_ATTEMPTS" ]; then
    park_issue "$W_ISSUE" "$MAX_ATTEMPTS Bob runs did not get this issue through review."
    [ -n "$W_PR" ] && pr_label_add "$W_PR" needs-human 2>/dev/null
    # Stash only this issue's leftovers: a worktree on another branch holds work that waits to be resumed.
    wt="$(worktree_dir "$CODE")"
    if [ "$(git -C "$wt" rev-parse --abbrev-ref HEAD 2>/dev/null)" = "$W_BRANCH" ]; then stash_parked "$W_ISSUE" "$wt"; fi
    return 0
  fi
  step "$CODE #$W_ISSUE: preparing the worktree (attempt $attempts of $MAX_ATTEMPTS, kind $W_KIND)"
  wt="$(worktree_dir "$CODE")"
  say "worktree: $wt"
  # A pass that cannot prepare the worktree never starts Bob, so it gives its attempt back. Until 2026-12-08
  # such passes counted: four of them parked #167 as "4 Bob runs did not get this issue through review".
  git -C "$REPO_ROOT" fetch --quiet origin || { warn "$CODE: git fetch failed"; undo_attempt "$W_ISSUE" "$attempts"; return 1; }
  [ -d "$wt" ] || git -C "$REPO_ROOT" worktree add --detach "$wt" "origin/$BASE_BRANCH" >/dev/null 2>&1 || { warn "$CODE: cannot create $wt"; undo_attempt "$W_ISSUE" "$attempts"; return 1; }
  prepare_branch "$wt" "$W_BRANCH" "$W_KIND"; rc=$?
  if [ "$rc" = 2 ]; then park_issue "$W_ISSUE" "branch $W_BRANCH conflicts with $BASE_BRANCH; a human resolves the merge."; [ -n "$W_PR" ] && pr_label_add "$W_PR" needs-human 2>/dev/null; return 0; fi
  [ "$rc" = 0 ] || { undo_attempt "$W_ISSUE" "$attempts"; return 1; }

  runid="$(date -u +%Y%m%dT%H%M%SZ)-$CODE-$W_ISSUE"
  run_dir="$STATE_DIR/runs/$runid"; mkdir -p "$run_dir"
  runlog="bob_log/$runid.md"; mkdir -p "$wt/bob_log"
  : > "$run_dir/feedback.txt"
  [ "$W_KIND" = fix ] && last_review_comment "$W_PR" | cut -c1-6000 > "$run_dir/feedback.txt"
  pending="$STATE_DIR/runs/pending-feedback-$W_ISSUE.txt"   # findings from this lane's own gates on the last run
  if [ -s "$pending" ]; then cat "$pending" >> "$run_dir/feedback.txt"; : > "$pending"; fi
  build_prompt "$runlog" "$run_dir/feedback.txt" > "$run_dir/prompt.md"
  say "prompt: $run_dir/prompt.md ($(wc -c < "$run_dir/prompt.md" | tr -d ' ') bytes)"
  [ -s "$run_dir/feedback.txt" ] && say "includes findings to fix: $(wc -l < "$run_dir/feedback.txt" | tr -d ' ') lines from the review or the last run's gates"
  # A resumed issue already carries in-progress and a CLAIM comment, even when its attempt count is back at 1
  # (a run of Bob's failed service gives its attempt back; a human may reset the count).
  if [ "$W_KIND" = new ] && [ "$W_RESUMED" = 0 ] && [ "$attempts" = 1 ]; then
    gh issue edit "$W_ISSUE" --add-label in-progress >/dev/null
    gh issue comment "$W_ISSUE" --body "CLAIM $CODE: IBM Bob worker loop, branch \`$W_BRANCH\`, armed by $ARMED_BY." >/dev/null
    say "claimed issue #$W_ISSUE on GitHub (label in-progress, CLAIM comment)"
  fi

  step "$CODE #$W_ISSUE: Bob run $runid starts (cap $BOB_MAX_COST Bobcoins, $BOB_MAX_TURNS turns, ${BOB_TIMEOUT}s). Bob's work is shown below as it happens."
  started="$(date +%s)"
  # shellcheck disable=SC2086
  watch_step bob "Bob" "$run_dir/bob" -- in_dir "$wt" guarded_bob "$BOB_TIMEOUT" run --format stream-json --mode "$BOB_MODE" \
      --max-cost "$BOB_MAX_COST" --max-turns "$BOB_MAX_TURNS" --trust $BOB_EXTRA_FLAGS \
      "$(cat "$run_dir/prompt.md")"
  rc="$WATCH_RC"
  counter_inc "runs-$NIGHT" >/dev/null || COUNTER_WRITE_FAILED=1
  cost="$(bob_cost "$run_dir/bob.out")"
  if spent="$(counter_get "cost-$NIGHT")"; then
    total="$(num_add "$spent" "${cost:-$BOB_MAX_COST}")"   # unknown cost counts as the cap
    counter_set "cost-$NIGHT" "$total" || COUNTER_WRITE_FAILED=1
  else
    total="unknown"; COUNTER_WRITE_FAILED=1
  fi
  [ "$rc" = 124 ] && warn "$CODE #$W_ISSUE: Bob hit the ${BOB_TIMEOUT}s time limit"
  log "$CODE #$W_ISSUE: Bob exit $rc after $(( $(date +%s) - started ))s, cost ${cost:-unknown}, tonight $total of $NIGHT_BUDGET Bobcoins, run $(counter_get "runs-$NIGHT") of $MAX_RUNS_PER_NIGHT"
  # Did Bob do anything? Each tool call is a "tool_use" event in bob.log. On 2026-12-08 none of the 9 failed
  # runs kept on Le Tuan's laptop had one (a bad key, Bob's service down), and each of the 48 runs that
  # worked had at least one.
  acted=0; grep -q '"type":"tool_use"' "$run_dir/bob.log" 2>/dev/null && acted=1
  if [ "$rc" = 0 ] || [ "$acted" = 1 ]; then NOWORK_FAILS=0; fi

  # An invalid or expired key fails every run, and the loop read BOB_API_KEY when it started, so a retry cannot
  # help. On 2026-12-08 such runs ("Error: Request Failed. Invalid or expired API key.", exit 1 after 8 s) used
  # up the four attempts of #166 in two minutes, and three of the four on #169. The check reads only bob.err,
  # where live.py puts Bob's lines that are not JSON events, so a file that quotes the message cannot trigger it.
  # The run gives its attempt back, the issue stays claimed for the next start, and the loop stops.
  if [ "$rc" != 0 ] && grep -i -q 'invalid or expired api key' "$run_dir/bob.err" 2>/dev/null; then
    undo_attempt "$W_ISSUE" "$attempts"
    gh issue comment "$W_ISSUE" --body "BLOCKED $CODE: IBM Bob's API key on the lane's machine is invalid or expired (exit $rc, run $runid). The loop stopped. This run does not count as an attempt, and the next start resumes the issue." >/dev/null 2>&1 || true
    die "$CODE #$W_ISSUE: Bob's API key is invalid or expired. Make a new key at bob.ibm.com, put it on the BOB_API_KEY line of $ENV_FILE, then start this loop again. This run does not count as an attempt."
  fi

  # A quota or sign-in error. The check reads only bob.err. Until 2026-12-08 it also read bob.log, which holds
  # the prompt and Bob's tool output: the words matched there in 34 of 58 runs on Le Tuan's laptop, mostly
  # "429" inside timestamps ("…56.429Z") and line numbers ("429 |"). A timeout or a failure of Bob's service in
  # such a run would have been reported as a quota error and counted as an attempt, before the service check
  # below could give it back. A run in which Bob did nothing gives its attempt back here too.
  if [ "$rc" != 0 ] && grep -E -i -q 'quota|bobcoin|insufficient|rate.?limit|(^|[^0-9])429([^0-9]|$)|unauthori' "$run_dir/bob.err" 2>/dev/null; then
    if [ "$acted" = 0 ]; then
      undo_attempt "$W_ISSUE" "$attempts"; NOWORK_FAILS=$((NOWORK_FAILS + 1))
      if [ "$NOWORK_FAILS" -ge 2 ]; then stop_no_work "$rc" "$runid" "$run_dir/bob.err"; fi
    fi
    warn "$CODE: Bob reported a quota or sign-in problem; pausing ${BACKOFF_SECONDS}s"
    gh issue comment "$W_ISSUE" --body "BLOCKED $CODE: IBM Bob stopped with a quota or sign-in error (exit $rc). The loop pauses, then retries. Run: $runid" >/dev/null
    nap "$BACKOFF_SECONDS" "retry after Bob's quota or sign-in error"; return 0
  fi

  # Bob's service failed before Bob changed a file. On 2026-11-25 four such runs used up all four attempts of
  # #78 in six minutes, and the issue went to needs-human although the brief was fine. Such a run gives its
  # attempt back and pauses. It still counts toward the loop's run and Bobcoin caps (an unknown cost counts
  # as the cap), so a long outage ends the loop through those caps and leaves the issue claimed, not parked:
  # the next start resumes it. The issue gets one comment per issue and start, not one per retry.
  if [ "$rc" != 0 ] && bob_service_error "$run_dir/bob.err" && [ -z "$(changed_files "$wt" | grep -v '^bob_log/')" ]; then
    counter_set "attempts-issue-$W_ISSUE" "$(( attempts - 1 ))" || true   # a failed write keeps the higher count
    warn "$CODE #$W_ISSUE: Bob's service failed (see $run_dir/bob.err); this run does not count as an attempt. Pausing ${BACKOFF_SECONDS}s"
    case " $SERVICE_ERROR_NOTED " in
      *" $W_ISSUE "*) ;;
      *) gh issue comment "$W_ISSUE" --body "BLOCKED $CODE: IBM Bob's service failed (exit $rc; the message is in \`bob.err\` of run $runid on the lane's machine). Bob changed no file, so the run does not count as an attempt. The loop retries every ${BACKOFF_SECONDS}s until its run and Bobcoin caps are used, then stops with the issue still claimed." >/dev/null
         SERVICE_ERROR_NOTED="$SERVICE_ERROR_NOTED $W_ISSUE" ;;
    esac
    nap "$BACKOFF_SECONDS" "retry after a failure of Bob's service"; return 0
  fi

  # Bob failed before it did anything, with a message none of the checks above knows: running out of
  # Bobcoins may look like this, since nobody has seen that message yet. Until 2026-12-08 such a run counted
  # as an attempt, so the loop parked one issue after another, as it did with the bad key. Now the run gives
  # its attempt back, the loop pauses and tries once more, and a second such run in a row stops the loop.
  if [ "$rc" != 0 ] && [ "$acted" = 0 ] && [ -z "$(changed_files "$wt" | grep -v '^bob_log/')" ]; then
    undo_attempt "$W_ISSUE" "$attempts"; NOWORK_FAILS=$((NOWORK_FAILS + 1))
    if [ "$NOWORK_FAILS" -ge 2 ]; then stop_no_work "$rc" "$runid" "$run_dir/bob.err"; fi
    warn "$CODE #$W_ISSUE: Bob failed before it did anything (exit $rc). Bob said: $(head -n 1 "$run_dir/bob.err" 2>/dev/null | cut -c1-160)  This run does not count as an attempt. Pausing ${BACKOFF_SECONDS}s, then one more try"
    nap "$BACKOFF_SECONDS" "one more try after Bob failed before it did anything"; return 0
  fi

  # Bob writes the run log; the loop adds the facts it measured itself.
  [ -f "$wt/$runlog" ] || printf 'STATUS: PARTIAL\nIssue: #%s\nWhat I did: (Bob wrote no run log)\n' "$W_ISSUE" > "$wt/$runlog"
  {
    printf '\n---\nRecorded by tools/agents/worker_loop.sh (not by Bob):\n'
    printf -- '- Tool: IBM Bob Shell %s, headless `bob run`, mode %s\n' "$(bob --version 2>/dev/null | head -1)" "$BOB_MODE"
    printf -- '- Lane %s, issue #%s, branch %s, kind %s, attempt %s\n' "$CODE" "$W_ISSUE" "$W_BRANCH" "$W_KIND" "$attempts"
    printf -- '- Exit code %s, %s s, cost %s Bobcoins (cap %s)\n' "$rc" "$(( $(date +%s) - started ))" "${cost:-unknown}" "$BOB_MAX_COST"
    printf -- '- Started by %s; no human reviewed this change before the push\n' "$ARMED_BY"
  } >> "$wt/$runlog"
  status="$(grep -m1 '^STATUS:' "$wt/$runlog" | sed 's/^STATUS:[[:space:]]*//' | cut -d' ' -f1)"
  say "Bob's run log ($runlog) says STATUS: ${status:-none}"
  sed -n '1,8p' "$wt/$runlog" | while IFS= read -r l; do say "  | $l"; done

  if [ "$status" = BLOCKED ]; then
    park_issue "$W_ISSUE" "Bob stopped with STATUS: BLOCKED. Its report: $(sed -n '1,25p' "$wt/$runlog" | cut -c1-1500)"
    git -C "$wt" stash push --include-untracked -m "blocked-$W_ISSUE-$runid" >/dev/null 2>&1
    return 0
  fi
  if [ -z "$(changed_files "$wt" | grep -v '^bob_log/')" ]; then
    warn "$CODE #$W_ISSUE: Bob changed no file in the lane"
    if [ "$attempts" -ge "$MAX_ATTEMPTS" ]; then
      park_issue "$W_ISSUE" "Bob produced no change in $attempts runs."
      stash_parked "$W_ISSUE" "$wt"   # the run logs this script wrote would block the next issue
    fi
    return 0
  fi

  # Gate 1, no model: the lane's tests must pass here before a PR is opened, so the reviewer (B2) is not
  # spent on work that does not even run. A failure goes back to Bob on the next pass.
  tcmd="$(lane_test_cmd "$CODE")"
  step "$CODE #$W_ISSUE: gate 1, the lane's tests: $tcmd"
  started="$(date +%s)"
  watch_step plain "tests" "$run_dir/tests" -- in_dir "$wt" clean_run "$TEST_TIMEOUT" bash -c "$tcmd"
  trc="$WATCH_RC"
  if [ "$trc" != 0 ]; then
    warn "$CODE #$W_ISSUE: local tests failed (exit $trc after $(( $(date +%s) - started ))s); the findings go back to Bob on the next pass"
    { echo "The lane's tests failed after your last run. Command: $tcmd (exit $trc). End of the output:"; tail -60 "$run_dir/tests.log"; } > "$pending"
    return 0
  fi
  good "$CODE #$W_ISSUE: tests passed in $(( $(date +%s) - started ))s"

  # Gate 2, the lane's own model, read-only: a pre-check against the issue. FAIL goes back to Bob.
  # No verdict (quota, sign-in, tool missing) does not block: B2's review is the real gate.
  pre="skipped"
  if [ "$PRECHECK" != none ]; then
    step "$CODE #$W_ISSUE: gate 2, read-only pre-check by $PRECHECK (advice only; B2's review decides)"
    mkdir -p "$wt/.review"
    grep -qx '.review/' "$(git -C "$wt" rev-parse --git-common-dir)/info/exclude" 2>/dev/null || echo '.review/' >> "$(git -C "$wt" rev-parse --git-common-dir)/info/exclude"
    git -C "$wt" add -A && git -C "$wt" diff --cached "$(git -C "$wt" merge-base HEAD "origin/$BASE_BRANCH")" > "$wt/.review/pr.diff"; git -C "$wt" reset -q
    gh issue view "$W_ISSUE" --json title,body --jq '"# \(.title)\n\n\(.body)"' > "$wt/.review/issue.md"
    { echo "Command: $tcmd"; echo "Exit code: $trc"; echo "--- last 120 lines ---"; tail -120 "$run_dir/tests.log"; } > "$wt/.review/tests.txt"
    { echo "Lane pre-check before the PR is opened. Issue #$W_ISSUE: $W_TITLE"; echo "Lane: $CODE ($(lane_human "$CODE")), paths: $(lane_paths "$CODE")"; echo "Tests exit code: $trc"; } > "$wt/.review/facts.txt"
    if readonly_model "$PRECHECK" "$wt" "$(cat "$AG_DIR/prompts/reviewer.md")" "$run_dir/precheck.txt" "$REVIEW_TIMEOUT"; then
      pre="$(grep -E '^VERDICT: ' "$run_dir/precheck.txt" | tail -1 | sed 's/^VERDICT: //')"
    else
      pre="no verdict"
    fi
    case "$pre" in PASS) good "$CODE #$W_ISSUE: lane pre-check by $PRECHECK: $pre" ;; *) warn "$CODE #$W_ISSUE: lane pre-check by $PRECHECK: $pre" ;; esac
    if [ "$pre" = FAIL ]; then
      { echo "The lane pre-check found problems before the PR was opened:"; grep -v '^VERDICT: ' "$run_dir/precheck.txt" | cut -c1-5000; } > "$pending"
      say "the findings go back to Bob on the next pass (no PR opened): $pending"
      return 0
    fi
  fi

  note="Written by IBM Bob (lane $CODE, headless run $runid, ${cost:-unknown} Bobcoins, status ${status:-unknown}). Local tests passed. Lane pre-check ($PRECHECK): $pre. Run log: $runlog. Not yet reviewed by a human."
  submit_work "$CODE" "$W_ISSUE" "$W_TITLE" "$W_BRANCH" "$wt" "$note"; rc=$?
  if [ "$rc" = 3 ]; then
    log "$CODE #$W_ISSUE: Bob changed nothing"
    if [ "$attempts" -ge "$MAX_ATTEMPTS" ]; then
      park_issue "$W_ISSUE" "Bob produced no change in $attempts runs."
      stash_parked "$W_ISSUE" "$wt"
    fi
  fi
  if [ "$rc" = 6 ]; then
    # The work passed the tests but could not be committed. Park it instead of running Bob again on the next pass.
    park_issue "$W_ISSUE" "Bob's work passed the lane's tests, but \`git commit\` failed on this laptop, so nothing was pushed. The work is staged in the lane's worktree (\`$(basename "$wt")\`, next to the repo folder). Fix the cause on this laptop (the loop's log and terminal say why; often git's user.name and user.email are not set), then run \`tools/agents/submit.sh $CODE $W_ISSUE\` from that folder and remove \`needs-human\`. Restarting the loop instead runs Bob again."
    [ -n "$W_PR" ] && pr_label_add "$W_PR" needs-human 2>/dev/null
  fi
  return 0
}

PASS_NO=0
budget_line() { printf 'runs %s/%s, %s/%s Bobcoins' "$(counter_get "runs-$NIGHT")" "$MAX_RUNS_PER_NIGHT" "$(counter_get "cost-$NIGHT")" "$NIGHT_BUDGET"; }
counters_broken() { # true when a night counter failed to write or does not hold a number
  local r c
  [ "$COUNTER_WRITE_FAILED" = 1 ] && return 0
  r="$(counter_get "runs-$NIGHT")" && c="$(counter_get "cost-$NIGHT")" || return 0
  case "$r" in ''|*[!0-9]*) return 0 ;; esac
  case "$c" in ''|*[!0-9.]*) return 0 ;; esac
  return 1
}
while :; do
  if counters_broken; then   # the caps fail closed
    warn "$CODE: a budget counter in $STATE_DIR/counters could not be written or read (is the disk full?), so this lane stops rather than count its caps again from 0. Free some disk space; if runs-$NIGHT or cost-$NIGHT is empty, put the right number in it. Then start the loop again"
    break
  fi
  if stop_requested; then log "$CODE: STOP file found ($STATE_DIR/STOP), leaving"; break; fi
  if [ "$(counter_get "runs-$NIGHT")" -ge "$MAX_RUNS_PER_NIGHT" ] || num_ge "$(counter_get "cost-$NIGHT")" "$NIGHT_BUDGET"; then
    warn "$CODE: nightly cap reached ($(budget_line)); stopping this lane"
    break
  fi
  PASS_NO=$((PASS_NO + 1))
  step "pass $PASS_NO: asking GitHub for work for lane $CODE ($(budget_line))"
  if pick_work; then
    do_work || { warn "$CODE: run failed, pausing ${BACKOFF_SECONDS}s"; [ "$ONCE" = 1 ] || nap "$BACKOFF_SECONDS" "retry after a failed run"; }
    [ "$ONCE" = 1 ] && break
    nap 30 "next GitHub check"
  else
    log "$CODE: no work ready"
    [ "$ONCE" = 1 ] && break
    nap "$POLL_SECONDS" "next GitHub check ($(budget_line))"
  fi
done
good "worker $CODE finished: $(counter_get "runs-$NIGHT") runs, $(counter_get "cost-$NIGHT") Bobcoins"
