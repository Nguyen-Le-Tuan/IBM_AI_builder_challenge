#!/usr/bin/env bash
# Sandbox test for do_work() in tools/agents/worker_loop.sh. Fake gh and fake Bob, a throwaway git origin,
# HOME and the loop's state and env paths all inside a temp dir: no network, no real key, no GitHub call.
# Written on 2026-12-08 for the fixes to three ways the loop burned attempts or jammed a lane (see the comments
# that mention 2026-12-08 in worker_loop.sh).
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
for f in park_issue undo_attempt stash_parked prepare_branch bob_service_error do_work; do
  src="$(extract "$f")"; [ -n "$src" ] && eval "$src"
done

# Stubs for everything that would leave the machine.
gh() { printf 'gh %s\n' "$*" >> "$SB/gh.calls"; }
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
  esac
}

CODE=A1; DRY_RUN=0; MAX_ATTEMPTS=4; BASE_BRANCH=dev; NIGHT=test-A1; NIGHT_BUDGET=25; MAX_RUNS_PER_NIGHT=20
BOB_MODE=agent; BOB_MAX_COST=2; BOB_MAX_TURNS=50; BOB_TIMEOUT=60; BOB_EXTRA_FLAGS=""; BACKOFF_SECONDS=1
ARMED_BY=Test; W_KIND=new; W_RESUMED=0; W_PR=""; W_TITLE=t; COUNTER_WRITE_FAILED=0; SERVICE_ERROR_NOTED=""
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

echo "S6: another Bob error (exit 1) is not taken for a bad key (#173)"
fresh_wt dev; W_ISSUE=173; W_BRANCH=A1/T82b-u; FAKE_BOB=othererr; run S6
check "the loop goes on (no exit 1)" [ "$RC" = 0 ]
check "the run counts as an attempt, as before" [ "$(count 173)" = 1 ]
check "no BLOCKED key comment" bash -c "! grep -q 'issue comment 173 --body BLOCKED' '$SB/gh.calls'"

echo "RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
