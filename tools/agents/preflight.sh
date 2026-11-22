#!/usr/bin/env bash
# tools/agents/preflight.sh — read-only checks before a laptop runs a live loop. Changes nothing.
#   tools/agents/preflight.sh <CODE>              for a worker lane (A1, B1, C1, D1)
#   tools/agents/preflight.sh <CODE> --reviewer   also checks what the reviewer loop needs
# Prints one line per check and ends with GO or NO-GO. Fix every FAIL before starting a loop with --live.
. "$(dirname "$0")/lib.sh"
CODE="${1:-}"; REVIEWER=0; [ "${2:-}" = "--reviewer" ] && REVIEWER=1
lane_exists "$CODE" || die "usage: preflight.sh <CODE> [--reviewer]; lanes: $(lanes | cut -d'|' -f1 | tr '\n' ' ')"
FAILS=0; WARNS=0
ok()   { printf '  ok    %s\n' "$*"; }
fail() { printf '  FAIL  %s\n' "$*"; FAILS=$((FAILS + 1)); }
warn() { printf '  warn  %s\n' "$*"; WARNS=$((WARNS + 1)); }
have() { command -v "$1" >/dev/null 2>&1; }

echo "Preflight for lane $CODE ($(lane_human "$CODE")), base branch $BASE_BRANCH"
for c in git gh python3 bob; do if have "$c"; then ok "$c is installed"; else fail "$c is not installed"; fi; done
have bob && ok "Bob Shell version $(bob --version 2>/dev/null | head -1)"
# Git Bash, MSYS and Cygwin on Windows: Bob Shell runs its commands through PowerShell there (read in Bob Shell
# 2.1.0's code), so the guard's stubs, which are shell scripts first on PATH, do not stand in front of git.exe, gh.exe
# or curl.exe. The guard check below runs the stubs with sh and would say "ok" all the same (workflow review P7).
WINDOWS_SHELL=0
case "$(uname -s 2>/dev/null)" in MINGW*|MSYS*|CYGWIN*) WINDOWS_SHELL=1 ;; esac
[ "$WINDOWS_SHELL" = 1 ] && fail "this shell is $(uname -s) (Git Bash, MSYS or Cygwin on Windows): Bob runs its commands through PowerShell there, so the Bob guard does not apply. Run the loops inside WSL (Ubuntu), or use Bob IDE with tools/agents/submit.sh while you watch"
if have timeout || have gtimeout; then ok "a timeout command exists"; else warn "no timeout command (on macOS: brew install coreutils); runs have no time limit"; fi
if have systemd-inhibit || have caffeinate; then ok "a keep-awake tool exists"; else warn "no keep-awake tool; set the power settings by hand"; fi
if have pgrep && ps -o comm= -p $$ >/dev/null 2>&1; then ok "pgrep and ps work, so Ctrl+C also ends a running Bob or Claude call"
else warn "no pgrep or ps -o (Git Bash on Windows?): Ctrl+C stops the loop but may leave a Bob run going; use WSL, or check with your task manager"; fi
if python3 "$AG_DIR/live.py" --mode plain </dev/null 2>/dev/null; then ok "the live view (tools/agents/live.py) runs"; else fail "python3 cannot run tools/agents/live.py"; fi

me="$(gh_login)"
if [ -z "$me" ]; then fail "gh is not signed in (gh auth login)"
elif [ "$me" = "$(lane_login "$CODE")" ]; then ok "gh is signed in as $me, the owner of lane $CODE"
else fail "gh is signed in as $me, but lane $CODE belongs to $(lane_login "$CODE")"; fi
vis="$(gh repo view --json visibility --jq .visibility 2>/dev/null)"
if [ -n "$vis" ]; then ok "repo $REPO_SLUG is reachable ($vis)"; else fail "cannot reach $REPO_SLUG with this account"; fi
if git -C "$REPO_ROOT" fetch --quiet origin 2>/dev/null; then ok "git can fetch from origin"; else fail "git cannot fetch from origin (run: gh auth setup-git)"; fi

if git -C "$REPO_ROOT" rev-parse -q --verify "origin/$BASE_BRANCH" >/dev/null 2>&1; then
  ok "branch $BASE_BRANCH exists on origin"
  if git -C "$REPO_ROOT" cat-file -e "origin/$BASE_BRANCH:AGENTS.md" 2>/dev/null; then ok "AGENTS.md is on $BASE_BRANCH"; else fail "AGENTS.md is not on $BASE_BRANCH; Bob would run without rules"; fi
  if git -C "$REPO_ROOT" cat-file -e "origin/$BASE_BRANCH:contracts/annotation.example.json" 2>/dev/null; then ok "the contract is on $BASE_BRANCH"; else warn "contracts/annotation.example.json is not on $BASE_BRANCH"; fi
else
  fail "branch $BASE_BRANCH does not exist on origin (the repo owner runs tools/agents/setup_repo.sh --apply)"
fi
labels="$(gh label list --limit 100 --json name --jq '.[].name' 2>/dev/null)"
for l in approved in-progress needs-human blocked "review:pass" "review:changes" "lane:$CODE"; do
  if printf '%s\n' "$labels" | grep -qx "$l"; then :; else fail "label '$l' does not exist (setup_repo.sh --apply)"; fi
done
printf '%s\n' "$labels" | grep -qx approved && ok "the workflow labels exist"
if printf '%s\n' "$labels" | grep -qx "$PAUSE_LABEL"; then ok "the label '$PAUSE_LABEL' exists: on issue #$BOARD_ISSUE it pauses every loop on every laptop"
else warn "label '$PAUSE_LABEL' does not exist, so the loops cannot be paused from GitHub (the repo owner runs setup_repo.sh --apply)"; fi
[ "$(pause_state)" = on ] && warn "issue #$BOARD_ISSUE carries the label '$PAUSE_LABEL' now: a loop started here waits until it is removed"

if [ -f "$ENV_FILE" ]; then
  if grep -q '^BOB_API_KEY=..*' "$ENV_FILE"; then ok "BOB_API_KEY is set in $ENV_FILE (value not shown)"; else fail "$ENV_FILE has no BOB_API_KEY line"; fi
  case "$(ls -l "$ENV_FILE" | cut -c5-10)" in ------) ok "the env file is readable only by you" ;; *) warn "run: chmod 600 $ENV_FILE" ;; esac
else
  fail "$ENV_FILE does not exist; create it with one line, BOB_API_KEY=<your key>"
fi
# Bob's own deniedCommands setting is not enforced under `bob run`, so the worker relies on the guard in lib.sh.
gd="$(make_bob_guard 2>/dev/null)"
if [ "$WINDOWS_SHELL" = 1 ]; then warn "the Bob guard was not checked: under PowerShell a pass here would mean nothing (see the FAIL above)"
elif [ -n "$gd" ] && [ "$(PATH="$gd:$PATH" sh -c 'curl --version >/dev/null 2>&1; echo $?')" = 126 ] \
   && [ "$(PATH="$gd:$PATH" sh -c 'git push --dry-run >/dev/null 2>&1; echo $?')" = 126 ] \
   && PATH="$gd:$PATH" git -C "$REPO_ROOT" rev-parse --git-dir >/dev/null 2>&1; then
  ok "the Bob guard refuses curl and git push, and lets other git commands through"
else fail "the Bob guard does not work on this machine; do not start a live worker (post this output to the team)"; fi

case "$CODE" in
  A1) if python3 -c 'import venv, ensurepip' 2>/dev/null; then ok "python3 can create a virtual environment"; else fail "python3 cannot create a venv (on Ubuntu: sudo apt install python3-venv)"; fi ;;
  B1|D1) if have npm; then ok "npm is installed ($(npm --version 2>/dev/null))"; else fail "npm is not installed"; fi ;;
esac
load_env
case "${PRECHECK:-claude}" in
  none) warn "PRECHECK=none: no lane pre-check before a PR is opened" ;;
  *) if have "${PRECHECK:-claude}"; then ok "lane pre-check uses ${PRECHECK:-claude}"; else warn "${PRECHECK:-claude} is not installed; the pre-check is skipped"; fi ;;
esac
if [ "$REVIEWER" = 1 ]; then
  if is_reviewer_login "$me"; then ok "$me may run the reviewer loop"; else fail "$me is not in REVIEWER_LOGINS ($REVIEWER_LOGINS)"; fi
  if have claude; then ok "claude is installed ($(claude --version 2>/dev/null | head -1))"; else fail "claude is not installed"; fi
  [ "$REVIEW_FALLBACK" = codex ] && { if have codex; then ok "codex is installed as the backup reviewer"; else warn "codex is not installed; there is no backup reviewer"; fi; }
fi
if grep -q 'Never commit without human review\.' "$REPO_ROOT/CLAUDE.md" 2>/dev/null; then warn "CLAUDE.md still says 'Never commit without human review.' (HUMAN.md H3: a human replaces it)"; fi
stop_requested && warn "a STOP file is present; run tools/agents/stop.sh --clear before starting a loop"

echo
if [ "$FAILS" = 0 ]; then echo "GO: no failures, $WARNS warning(s). Dry run next: tools/agents/worker_loop.sh $CODE --once"; exit 0; fi
echo "NO-GO: $FAILS failure(s), $WARNS warning(s). Fix the FAIL lines first."; exit 1
