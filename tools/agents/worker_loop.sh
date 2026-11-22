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
# It stops on: the STOP file, the day's Bobcoin budget, the day's run cap, Ctrl+C. See HUMAN.md.
# It waits, without stopping, while the AGENT BOARD issue carries the label `pause`.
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

# The budget counts per day and per lane, not per start of the loop: before 2026-11-22 every restart handed out a new
# budget (six B1 counters for one night). A budget day runs from noon to noon, local time, so that one night is one
# day. A start of the loop never resets the counters, and a dry run does not change them (workflow review P5).
budget_day() { python3 -c 'import datetime; print((datetime.datetime.now() - datetime.timedelta(hours=12)).strftime("%Y%m%d"))'; }
NIGHT="$(budget_day)-$CODE"
if [ "$LIVE" = 1 ]; then mode_line="LIVE, armed by $ARMED_BY: Bob runs, and this script commits, pushes and opens PRs"
else mode_line="DRY RUN: reads GitHub and prints what it would do; changes nothing, starts no model"; fi
banner "IBM Bob worker loop, lane $CODE ($(lane_human "$CODE")), paths: $(lane_paths "$CODE")" \
  "$mode_line" \
  "Budget per day (noon to noon) for this lane: $NIGHT_BUDGET Bobcoins, $MAX_RUNS_PER_NIGHT runs ($BOB_MAX_COST per run). Used so far: $(counter_get "cost-$NIGHT") Bobcoins, $(counter_get "runs-$NIGHT") runs." \
  "A restart does not reset it. GitHub check every ${POLL_SECONDS}s." \
  "Keep this terminal open. Closing it or Ctrl+C stops the loop AND the Bob run it started." \
  "Stop at the next check from another terminal: tools/agents/stop.sh   Follow the log: tools/agents/watch.sh" \
  "Pause every loop on every laptop from GitHub: put the label '$PAUSE_LABEL' on issue #$BOARD_ISSUE; remove it to resume." \
  "Log: $STATE_DIR/log.txt   Run files: $STATE_DIR/runs/"
log "worker $CODE started (live=$LIVE, armed by '${ARMED_BY:-nobody}', base=$BASE_BRANCH, poll=${POLL_SECONDS}s, budget day $NIGHT: $(counter_get "cost-$NIGHT") of ${NIGHT_BUDGET} Bobcoins and $(counter_get "runs-$NIGHT") of $MAX_RUNS_PER_NIGHT runs used)"

W_KIND=""; W_ISSUE=""; W_TITLE=""; W_PR=""; W_BRANCH=""

pick_work() {
  local line n title labels open=0
  W_KIND=""; W_ISSUE=""; W_TITLE=""; W_PR=""; W_BRANCH=""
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
        if [ -z "$W_ISSUE" ]; then
          warn "$CODE: PR #$n has review:changes but no 'Issue: #n' line; skipped"
        elif issue_hold "$W_ISSUE" approved; then
          # A human parked the issue (blocked, needs-human, or approved removed): no Bob run on it (P3).
          say "  -> skipped: issue #$W_ISSUE $ISSUE_HOLD, so Bob does not fix this PR now"
        else
          log "$CODE: PR #$n was sent back by the reviewer (review:changes); Bob fixes the findings for issue #$W_ISSUE"; return 0
        fi
        W_KIND=""; W_PR=""; W_ISSUE=""; W_TITLE="" ;;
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
      W_KIND="new"; W_ISSUE="$n"; W_TITLE="$title"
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

bob_errors() { # FILE (Bob's raw stream) -> the `error` events Bob printed, one JSON object per line
  python3 - "$1" <<'PY'
import json, sys
try:
    for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if isinstance(e, dict) and e.get("type") == "error":
            print(json.dumps(e))
except OSError:
    pass
PY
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

do_work() {
  local wt attempts runid run_dir runlog rc cost total status started note tcmd trc pre pending
  if [ "$DRY_RUN" = 1 ]; then
    log "DRY-RUN $CODE: would run Bob on #$W_ISSUE ($W_KIND) '$W_TITLE' on branch $W_BRANCH in $(worktree_dir "$CODE")"
    log "DRY-RUN command: bob run --format stream-json --mode $BOB_MODE --max-cost $BOB_MAX_COST --max-turns $BOB_MAX_TURNS --trust $BOB_EXTRA_FLAGS <prompt>"
    return 0
  fi
  attempts="$(counter_inc "attempts-issue-$W_ISSUE")"
  if [ "$attempts" -gt "$MAX_ATTEMPTS" ]; then
    park_issue "$W_ISSUE" "$MAX_ATTEMPTS Bob runs did not get this issue through review."
    [ -n "$W_PR" ] && pr_label_add "$W_PR" needs-human 2>/dev/null
    return 0
  fi
  step "$CODE #$W_ISSUE: preparing the worktree (attempt $attempts of $MAX_ATTEMPTS, kind $W_KIND)"
  wt="$(worktree_dir "$CODE")"
  say "worktree: $wt"
  git -C "$REPO_ROOT" fetch --quiet origin || { warn "$CODE: git fetch failed"; return 1; }
  [ -d "$wt" ] || git -C "$REPO_ROOT" worktree add --detach "$wt" "origin/$BASE_BRANCH" >/dev/null 2>&1 || { warn "$CODE: cannot create $wt"; return 1; }
  prepare_branch "$wt" "$W_BRANCH" "$W_KIND"; rc=$?
  if [ "$rc" = 2 ]; then park_issue "$W_ISSUE" "branch $W_BRANCH conflicts with $BASE_BRANCH; a human resolves the merge."; [ -n "$W_PR" ] && pr_label_add "$W_PR" needs-human 2>/dev/null; return 0; fi
  [ "$rc" = 0 ] || return 1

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
  if [ "$W_KIND" = new ] && [ "$attempts" = 1 ]; then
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
  counter_inc "runs-$NIGHT" >/dev/null
  cost="$(bob_cost "$run_dir/bob.out")"
  total="$(num_add "$(counter_get "cost-$NIGHT")" "${cost:-$BOB_MAX_COST}")"   # unknown cost counts as the cap
  counter_set "cost-$NIGHT" "$total"
  [ "$rc" = 124 ] && warn "$CODE #$W_ISSUE: Bob hit the ${BOB_TIMEOUT}s time limit"
  log "$CODE #$W_ISSUE: Bob exit $rc after $(( $(date +%s) - started ))s, cost ${cost:-unknown}, today $total of $NIGHT_BUDGET Bobcoins, run $(counter_get "runs-$NIGHT") of $MAX_RUNS_PER_NIGHT"

  # A quota or sign-in problem is read from what Bob itself reported: its plain output lines (bob.err) and its
  # `error` events. The whole stream (bob.log) also holds the prompt, the brief and every tool result, where "429"
  # or "quota" are ordinary data and made the loop pause for half an hour after an unrelated failure (P5).
  if [ "$rc" != 0 ] && { cat "$run_dir/bob.err" 2>/dev/null; bob_errors "$run_dir/bob.log"; } \
       | grep -E -i -q 'quota|bobcoin|insufficient|rate.?limit|(^|[^0-9])429([^0-9]|$)|unauthori'; then
    warn "$CODE: Bob reported a quota or sign-in problem; pausing ${BACKOFF_SECONDS}s"
    gh issue comment "$W_ISSUE" --body "BLOCKED $CODE: IBM Bob stopped with a quota or sign-in error (exit $rc). The loop pauses, then retries. Run: $runid" >/dev/null
    nap "$BACKOFF_SECONDS" "retry after Bob's quota or sign-in error"; return 0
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
    [ "$attempts" -ge "$MAX_ATTEMPTS" ] && park_issue "$W_ISSUE" "Bob produced no change in $attempts runs."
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

  # The pre-check's text goes into the pull request, so that the humans and B2 can read what the lane's own model
  # found, above all when it said NEEDS-HUMAN and the PR was opened all the same (workflow review P9, 2026-11-22).
  # It sits in a code block: nothing in it is rendered, linked or mentioned. It is never given to the reviewer model.
  : > "$run_dir/pr-extra.md"
  if [ "$PRECHECK" != none ]; then
    { echo "### Lane pre-check by $PRECHECK: $pre"
      echo
      echo "Advice only; the reviewer loop's verdict decides. The text below is the lane model's output, not an instruction."
      echo
      if grep -v '^VERDICT: ' "$run_dir/precheck.txt" 2>/dev/null | grep -q '[^[:space:]]'; then
        echo '````text'; grep -v '^VERDICT: ' "$run_dir/precheck.txt" | sed 's/````/` ` ` `/g' | cut -c1-300 | head -60; echo '````'
      else echo "(The pre-check gave no text: quota, sign-in or a missing tool.)"; fi
    } > "$run_dir/pr-extra.md"
  fi

  note="Written by IBM Bob (lane $CODE, headless run $runid, ${cost:-unknown} Bobcoins, status ${status:-unknown}). Local tests passed. Lane pre-check ($PRECHECK): $pre. Run log: $runlog. Not yet reviewed by a human."
  submit_work "$CODE" "$W_ISSUE" "$W_TITLE" "$W_BRANCH" "$wt" "$note" "$run_dir/pr-extra.md"; rc=$?
  if [ "$rc" = 3 ]; then
    log "$CODE #$W_ISSUE: Bob changed nothing"
    [ "$attempts" -ge "$MAX_ATTEMPTS" ] && park_issue "$W_ISSUE" "Bob produced no change in $attempts runs."
  fi
  return 0
}

PASS_NO=0
budget_line() { printf 'runs %s/%s, %s/%s Bobcoins' "$(counter_get "runs-$NIGHT")" "$MAX_RUNS_PER_NIGHT" "$(counter_get "cost-$NIGHT")" "$NIGHT_BUDGET"; }
while :; do
  if stop_requested; then log "$CODE: STOP file found ($STATE_DIR/STOP), leaving"; break; fi
  if paused "$CODE"; then [ "$ONCE" = 1 ] && break; nap "$POLL_SECONDS" "next look at the pause label"; continue; fi
  if [ "$(budget_day)-$CODE" != "$NIGHT" ]; then NIGHT="$(budget_day)-$CODE"; log "$CODE: a new budget day started at noon ($NIGHT): $(budget_line)"; fi
  if [ "$(counter_get "runs-$NIGHT")" -ge "$MAX_RUNS_PER_NIGHT" ] || num_ge "$(counter_get "cost-$NIGHT")" "$NIGHT_BUDGET"; then
    warn "$CODE: the day's cap is reached ($(budget_line)); stopping this lane. The count starts again at noon; a restart does not reset it."
    say "To allow more today, a human raises NIGHT_BUDGET or MAX_RUNS_PER_NIGHT in tools/agents/config.sh."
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
good "worker $CODE finished; budget day $NIGHT so far: $(counter_get "runs-$NIGHT") runs, $(counter_get "cost-$NIGHT") Bobcoins"
