#!/usr/bin/env bash
# Sandbox test for do_work() and pick_work() in tools/agents/worker_loop.sh. Fake gh and fake Bob, a throwaway
# git origin, HOME and the loop's state and env paths all inside a temp dir: no network, no real key, no GitHub
# call. Written on 2026-12-08 for the fixes to the ways the loop burned attempts, jammed a lane or resumed
# merged work (see the comments that mention 2026-12-08 in worker_loop.sh). S1-S5 cover PR #186; S6-S12 the
# fixes after it.
#
#   bash tools/agents/tests/do_work_sandbox.sh [tools/agents dir]     # default: the dir above this file
#   KEEP_SANDBOX=1 bash tools/agents/tests/do_work_sandbox.sh         # keep the temp dir to look at
set -u
AG="$(cd "${1:-$(dirname "$0")/..}" && pwd)"
SB="$(mktemp -d "${TMPDIR:-/tmp}/loopfix.XXXXXX")"
[ "${KEEP_SANDBOX:-0}" = 1 ] || trap 'rm -rf "$SB"' EXIT
export HOME="$SB/home"; mkdir -p "$HOME"
export AGENTS_STATE_DIR="$SB/state" AGENTS_ENV_FILE="$SB/env"
git config --global user.name Test; git config --global user.email test@example.invalid

. "$AG/lib.sh"

# The functions under test, taken from the script as they are.
extract() { awk -v name="$1" '$0 ~ "^" name "\\(\\) *\\{" {on=1} on {print} on && /^}/ {exit}' "$AG/worker_loop.sh"; }
for f in pick_work park_issue undo_attempt close_if_merged stop_no_work stash_parked prepare_branch bob_service_error do_work; do
  src="$(extract "$f")"; [ -n "$src" ] && eval "$src"
done

# Stubs for everything that would leave the machine. gh logs each call and prints the answer of the first line
# of $SB/gh.answers ("TEXT<TAB>ANSWER") whose TEXT the call contains.
gh() {
  printf 'gh %s\n' "$*" >> "$SB/gh.calls"
  [ -f "$SB/gh.answers" ] || return 0
  local p a
  while IFS="$(printf '\t')" read -r p a; do
    case "$*" in *"$p"*) printf '%s\n' "$a"; return 0 ;; esac
  done < "$SB/gh.answers"
  return 0
}
pr_label_add() { printf 'pr_label_add %s\n' "$*" >> "$SB/gh.calls"; }
bob() { echo "fake-bob 0.0"; }
build_prompt() { echo "fake prompt"; }
last_review_comment() { :; }
bob_cost() { echo ""; }
nap() { :; }
watch_step() { # MODE LABEL BASE -- cmd...  -> one fake Bob run, chosen by $FAKE_BOB
  local base="$3"; : > "$base.err"; : > "$base.log"; : > "$base.out"
  case "$FAKE_BOB" in
    badkey)   echo "Error: Request Failed. Invalid or expired API key." > "$base.err"; WATCH_RC=1 ;;
    othererr) echo "Error: something else went wrong." > "$base.err"; WATCH_RC=1 ;;
    nochange) WATCH_RC=0 ;;
    othererr-acted) # Bob made a tool call, then failed with a message the loop does not know
      echo "Error: something else went wrong." > "$base.err"
      printf '%s\n' '{"type":"tool_use","name":"read_file"}' > "$base.log"; WATCH_RC=1 ;;
    acted-timeout) # Bob worked until the time limit; "429" is only inside a timestamp in bob.log
      printf '%s\n' '{"type":"message","timestamp":"2026-11-23T01:16:56.429Z"}' '{"type":"tool_use","name":"read_file"}' > "$base.log"; WATCH_RC=124 ;;
    service-429) # Bob's service fails at once; the prompt in bob.log mentions HTTP 429
      echo "Error: Server Error. Bob's backend service is experiencing issues. Please try again." > "$base.err"
      printf '%s\n' '{"type":"message","role":"user","content":"Back off when OpenAlex answers HTTP 429."}' > "$base.log"; WATCH_RC=1 ;;
    quota-start) # a quota message before Bob does anything (test text: Bob's real wording is not known)
      echo "Error: quota exceeded (test text)" > "$base.err"; WATCH_RC=1 ;;
  esac
}

CODE=A1; DRY_RUN=0; MAX_ATTEMPTS=4; BASE_BRANCH=dev; NIGHT=test-A1; NIGHT_BUDGET=25; MAX_RUNS_PER_NIGHT=20
BOB_MODE=agent; BOB_MAX_COST=2; BOB_MAX_TURNS=50; BOB_TIMEOUT=60; BOB_EXTRA_FLAGS=""; BACKOFF_SECONDS=1
ARMED_BY=Test; W_KIND=new; W_RESUMED=0; W_PR=""; W_TITLE=t; COUNTER_WRITE_FAILED=0; SERVICE_ERROR_NOTED=""; NOWORK_FAILS=0
PRECHECK=none; REPO_SLUG=test/test
counter_set "runs-$NIGHT" 0; counter_set "cost-$NIGHT" 0

# A throwaway origin with a dev branch, and the repo the loop works from.
git init -q --bare "$SB/origin.git"
git init -q "$SB/repo"; git -C "$SB/repo" checkout -q -b dev
echo hi > "$SB/repo/README.md"; git -C "$SB/repo" add -A; git -C "$SB/repo" commit -qm init
git -C "$SB/repo" remote add origin "$SB/origin.git"; git -C "$SB/repo" push -q origin dev
REPO_ROOT="$SB/repo"
WT="$(worktree_dir A1)"
git -C "$REPO_ROOT" fetch -q origin; git -C "$REPO_ROOT" worktree add -q --detach "$WT" origin/dev

fresh_wt() { # BRANCH [UNTRACKED_FILE] -> the lane worktree on BRANCH, optionally with one leftover file
  git -C "$WT" reset -q --hard; git -C "$WT" clean -qfd; git -C "$WT" checkout -q -B "$1" origin/dev
  if [ -n "${2:-}" ]; then mkdir -p "$WT/$(dirname "$2")"; echo leftover > "$WT/$2"; fi
}
run() { # NAME -> runs do_work in a subshell; sets RC
  ( do_work ) > "$SB/out.$1" 2>&1; RC=$?
}
PASS=0; FAIL=0
check() { # TEXT CONDITION...
  local text="$1"; shift
  if "$@"; then PASS=$((PASS+1)); printf '  PASS  %s\n' "$text"; else FAIL=$((FAIL+1)); printf '  FAIL  %s\n' "$text"; fi
}
count() { counter_get "attempts-issue-$1"; }
clean_wt() { [ -z "$(git -C "$WT" status --porcelain)" ]; }
stashed() { git -C "$WT" stash list | grep -q "parked-$1-"; }
called() { grep -q -- "$1" "$SB/gh.calls" 2>/dev/null; }
not_called() { ! called "$1"; }

echo "S1: Bob says the API key is invalid (first attempt on #166)"
fresh_wt dev; W_ISSUE=166; W_BRANCH=A1/T76-x; FAKE_BOB=badkey; run S1
check "the loop stops (exit 1)" [ "$RC" = 1 ]
check "the run does not count as an attempt" [ "$(count 166)" = 0 ]
check "a BLOCKED comment says the key is invalid" called "issue comment 166 --body BLOCKED A1: IBM Bob's API key"
check "the worktree is left clean for the next start" clean_wt

echo "S2: the worktree holds a parked issue's run log on another branch (#167)"
fresh_wt A1/T76-x bob_log/20261208T215117Z-A1-166.md; W_ISSUE=167; W_BRANCH=A1/T77-y; FAKE_BOB=nochange; run S2
check "the pass fails (returns 1) and Bob does not run" [ "$RC" = 1 ]
check "the pass does not count as an attempt" [ "$(count 167)" = 0 ]

echo "S3: fourth run on #170 and Bob changes nothing"
fresh_wt dev; W_ISSUE=170; W_BRANCH=A1/T80-z; FAKE_BOB=nochange; counter_set attempts-issue-170 3; run S3
check "the issue is parked" called "issue edit 170 --add-label needs-human"
check "the worktree is clean afterwards" clean_wt
check "the run log is kept in a stash" stashed 170

echo "S4: #171 is over its attempts, with leftovers on its own branch"
fresh_wt A1/T81-w backend/x.py; W_ISSUE=171; W_BRANCH=A1/T81-w; FAKE_BOB=nochange; counter_set attempts-issue-171 4; run S4
check "the issue is parked" called "issue edit 171 --add-label needs-human"
check "the worktree is clean afterwards" clean_wt
check "the leftovers are kept in a stash" stashed 171

echo "S5: #172 is over its attempts while the worktree holds another issue's work"
fresh_wt A1/T81-w backend/y.py; W_ISSUE=172; W_BRANCH=A1/T82a-v; FAKE_BOB=nochange; counter_set attempts-issue-172 4; run S5
check "the issue is parked" called "issue edit 172 --add-label needs-human"
check "the other issue's work stays in place" [ -f "$WT/backend/y.py" ]
check "nothing is stashed for #172" bash -c "! git -C '$WT' stash list | grep -q 'parked-172-'"

echo "S6: Bob fails before doing anything, with a message the loop does not know (#173)"
fresh_wt dev; W_ISSUE=173; W_BRANCH=A1/T82b-u; FAKE_BOB=othererr; NOWORK_FAILS=0; run S6
check "it is not taken for a bad key: the loop goes on (no exit 1)" [ "$RC" = 0 ]
check "the run does not count as an attempt" [ "$(count 173)" = 0 ]
check "no BLOCKED comment yet" not_called "issue comment 173 --body BLOCKED"
echo "S6b: the same failure again, right after (#173)"
fresh_wt dev; FAKE_BOB=othererr; NOWORK_FAILS=1; W_RESUMED=1; run S6b; W_RESUMED=0
check "the loop stops (exit 1)" [ "$RC" = 1 ]
check "the run does not count as an attempt" [ "$(count 173)" = 0 ]
check "a BLOCKED comment says Bob failed twice before doing anything" called "issue comment 173 --body BLOCKED A1: IBM Bob failed twice in a row"
echo "S6c: Bob makes a tool call, then fails with a message the loop does not know (#174)"
fresh_wt dev; W_ISSUE=174; W_BRANCH=A1/T83-t; FAKE_BOB=othererr-acted; NOWORK_FAILS=1; run S6c
check "the loop goes on (no exit 1)" [ "$RC" = 0 ]
check "the run counts as an attempt, as before" [ "$(count 174)" = 1 ]

echo "S7: Bob works until the time limit; '429' is only inside a timestamp in bob.log (#175)"
fresh_wt dev; W_ISSUE=175; W_BRANCH=A1/T84a-s; FAKE_BOB=acted-timeout; NOWORK_FAILS=0; run S7
check "it is not reported as a quota error" not_called "issue comment 175 --body BLOCKED A1: IBM Bob stopped with a quota"
check "the run counts as an attempt (Bob worked)" [ "$(count 175)" = 1 ]

echo "S8: Bob's service fails at once, and the prompt in bob.log mentions HTTP 429 (#176)"
fresh_wt dev; W_ISSUE=176; W_BRANCH=A1/T84b-r; FAKE_BOB=service-429; NOWORK_FAILS=0; run S8
check "the run does not count as an attempt" [ "$(count 176)" = 0 ]
check "the comment names a failure of Bob's service, not a quota error" called "issue comment 176 --body BLOCKED A1: IBM Bob's service failed"

echo "S9: a quota error before Bob does anything (#178)"
fresh_wt dev; W_ISSUE=178; W_BRANCH=A1/T90-q; FAKE_BOB=quota-start; NOWORK_FAILS=0; run S9
check "the loop pauses and goes on (no exit 1)" [ "$RC" = 0 ]
check "the run does not count as an attempt" [ "$(count 178)" = 0 ]
fresh_wt dev; NOWORK_FAILS=1; W_RESUMED=1; run S9b; W_RESUMED=0
check "a second one right after stops the loop" [ "$RC" = 1 ]
check "that run does not count either" [ "$(count 178)" = 0 ]

# pick_work: what the lane does with an issue it claimed that has no open PR.
MAX_OPEN_PRS=3
lane_open_prs() { :; }
ready_issues() { :; }
blockers_closed() { BLOCKERS_OPEN=""; return 0; }
branch_for() { echo "$1/T-$3"; }                  # CODE TITLE NUMBER
stalled_issues() { printf '%s\t%s\n' "$STALLED" "a claimed issue"; }
pick() { # NAME -> runs pick_work in a subshell; sets PICK to "rc=N issue=N resumed=N"
  ( pick_work; echo "rc=$? issue=$W_ISSUE resumed=$W_RESUMED" > "$SB/pick.$1" ) > "$SB/out.$1" 2>&1
  PICK="$(cat "$SB/pick.$1" 2>/dev/null)"
}

echo "S10: #169 is claimed, and its PR was merged by hand after the claim"
printf '%s\t%s\n' "--state merged --head A1/T-169" "185 2026-12-09T00:43:32Z" \
  "issue view 169 --json comments" "2026-12-08T21:14:44Z" > "$SB/gh.answers"
STALLED=169; pick S10
check "the issue is not resumed" [ "$PICK" = "rc=1 issue= resumed=0" ]
check "the issue is closed" called "issue close 169"
check "in-progress is removed" called "issue edit 169 --remove-label in-progress"

echo "S11: #170 was opened again and claimed after its PR was merged"
printf '%s\t%s\n' "--state merged --head A1/T-170" "190 2026-12-09T00:43:32Z" \
  "issue view 170 --json comments" "2026-12-09T02:00:00Z" > "$SB/gh.answers"
STALLED=170; pick S11
check "it is resumed" [ "$PICK" = "rc=0 issue=170 resumed=1" ]
check "it is not closed" not_called "issue close 170"

echo "S12: #171 is claimed and has no PR at all (a run was cut off)"
: > "$SB/gh.answers"
STALLED=171; pick S12
check "it is resumed, as before" [ "$PICK" = "rc=0 issue=171 resumed=1" ]
check "it is not closed" not_called "issue close 171"

echo "RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
