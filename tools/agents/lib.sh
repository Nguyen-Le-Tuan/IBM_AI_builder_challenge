#!/usr/bin/env bash
# tools/agents/lib.sh — shared helpers for the agent loops. Source it; do not run it.
# Process tooling, not product code. Written by Claude on 2026-11-15, reviewed by humans before use.
# Works with bash 3.2 (macOS) and bash 5 (Ubuntu). Needs git, gh and python3.
#
# Safety model: every command that changes GitHub, pushes, or starts a model goes through `act`,
# which only prints the command unless the loop was started with --live.

AG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$AG_DIR/../.." && pwd)"
# shellcheck source=config.sh
. "$AG_DIR/config.sh"

STATE_DIR="${AGENTS_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/iehl-agents}"
ENV_FILE="${AGENTS_ENV_FILE:-$HOME/.config/iehl-agents/env}"
mkdir -p "$STATE_DIR/runs" "$STATE_DIR/locks" "$STATE_DIR/counters"
export GH_REPO="$REPO_SLUG" GH_PROMPT_DISABLED=1 GIT_TERMINAL_PROMPT=0
DRY_RUN="${DRY_RUN:-1}"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$STATE_DIR/log.txt" >&2; }
die() { log "FATAL: $*"; exit 1; }
need() { local c; for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing command: $c"; done; }
act() { if [ "$DRY_RUN" = 1 ]; then log "DRY-RUN would run: $*"; return 0; fi; "$@"; }
stop_requested() { [ -e "$STATE_DIR/STOP" ]; }
nap() { # SECONDS ; sleeps in short steps so a STOP file is noticed within half a minute
  local left="$1"
  while [ "$left" -gt 0 ]; do
    stop_requested && return 0
    sleep $(( left < 30 ? left : 30 )); left=$(( left - 30 ))
  done
}

# Secrets live outside the repo and are never echoed.
load_env() { if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi; }

# Run a command with every secret removed from its environment (for PR code and tests).
clean_env() {
  local args=() v
  for v in $SECRET_ENV_VARS; do args+=(-u "$v"); done
  env "${args[@]}" "$@"
}
# The same with a time limit. `env` and `timeout` can only start programs, not shell functions,
# so `clean_env run_with_timeout ...` fails with exit 127 (seen on the first live run, 2026-11-16).
clean_run() { # SECONDS CMD...
  local s="$1" args=() v; shift
  for v in $SECRET_ENV_VARS; do args+=(-u "$v"); done
  # PYTHONPATH and PYTHONHOME are dropped too: on a laptop with ROS, PYTHONPATH made pytest load a ROS plugin
  # inside the lane's venv and abort with exit 3 before any test ran (reviewer's laptop, PR #9, 2026-11-16).
  run_with_timeout "$s" env "${args[@]}" -u PYTHONPATH -u PYTHONHOME "$@"
}

# Guard for the Bob worker. Under `bob run` every tool call is pre-approved, and the deniedCommands list in Bob's
# settings is not enforced there (tested 2026-11-15 with Bob Shell 2.1.0: `curl --version` ran). So Bob is started with:
#   - a folder of stubs first on PATH, which refuse the commands in BOB_BLOCKED_COMMANDS and the git subcommands in
#     BOB_BLOCKED_GIT (plus `git reset --hard`);
#   - dummy GitHub tokens, so gh and git-over-https cannot use this laptop's GitHub login;
#   - every other secret in SECRET_ENV_VARS removed, except BOB_API_KEY, which `bob run` needs.
# It stops mistakes, it is not a sandbox: a command called by its full path (/usr/bin/curl) still runs.
make_bob_guard() { # prints the stub folder
  local d="$STATE_DIR/bob-guard" c real
  mkdir -p "$d" || return 1
  for c in $BOB_BLOCKED_COMMANDS; do
    printf '#!/bin/sh\necho "BLOCKED by the team rules (AGENTS.md): the Bob worker may not run %s." >&2\nexit 126\n' "$c" > "$d/$c"
    chmod +x "$d/$c"
  done
  real="$(PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -vx "$d" | paste -sd: -)" command -v git)" || return 1
  cat > "$d/git" <<GITSTUB
#!/bin/sh
# Written by tools/agents/lib.sh (make_bob_guard). Passes git through, except what the Bob worker may never run.
sub=""; skip=0; hard=0
for a in "\$@"; do
  if [ "\$skip" = 1 ]; then skip=0; continue; fi
  if [ -z "\$sub" ]; then
    case "\$a" in
      -C|-c|--git-dir|--work-tree|--namespace) skip=1 ;;
      -*) ;;
      *) sub="\$a" ;;
    esac
  elif [ "\$a" = "--hard" ]; then hard=1
  fi
done
deny() { echo "BLOCKED by the team rules (AGENTS.md): the Bob worker may not run git \$1. The worker script commits and pushes." >&2; exit 126; }
for b in $BOB_BLOCKED_GIT; do [ "\$sub" = "\$b" ] && deny "\$sub"; done
[ "\$sub" = reset ] && [ "\$hard" = 1 ] && deny "reset --hard"
exec "$real" "\$@"
GITSTUB
  chmod +x "$d/git"
  printf '%s\n' "$d"
}

guarded_bob() { # SECONDS BOB-ARGS... ; runs `bob` behind the guard, with a time limit
  local secs="$1" d v args=(); shift
  d="$(make_bob_guard)" || { log "cannot build the Bob guard"; return 1; }
  for v in $SECRET_ENV_VARS; do [ "$v" = BOB_API_KEY ] || args+=(-u "$v"); done
  # stdin comes from /dev/null: with an open, empty stdin `bob run` printed nothing and started no task (seen 2026-11-15).
  run_with_timeout "$secs" env "${args[@]}" PATH="$d:$PATH" GH_TOKEN=blocked-for-bob GITHUB_TOKEN=blocked-for-bob bob "$@" < /dev/null
}

# Labels on a pull request go through the REST API. `gh pr edit` fails on gh 2.46 with
# "Projects (classic) is being deprecated" before it changes anything (seen 2026-11-16).
pr_label_add() { gh api -X POST "repos/$REPO_SLUG/issues/$1/labels" -f "labels[]=$2" >/dev/null; }      # PR LABEL
pr_label_remove() { gh api -X DELETE "repos/$REPO_SLUG/issues/$1/labels/$(printf '%s' "$2" | sed 's/:/%3A/g; s/ /%20/g')" >/dev/null 2>&1; }

run_with_timeout() { # SECONDS CMD...
  local s="$1"; shift
  if command -v timeout >/dev/null 2>&1; then timeout --signal=TERM --kill-after=30 "$s" "$@"
  elif command -v gtimeout >/dev/null 2>&1; then gtimeout --signal=TERM --kill-after=30 "$s" "$@"
  else log "warning: no timeout command on this machine; running without a time limit"; "$@"; fi
}

# Re-run the calling script under an idle/sleep inhibitor. Closing the lid can still suspend the laptop.
keep_awake() { # SCRIPT ARGS...
  [ "${AGENTS_AWAKE:-}" = 1 ] && return 0
  export AGENTS_AWAKE=1
  if command -v systemd-inhibit >/dev/null 2>&1; then
    exec systemd-inhibit --what=idle:sleep --who=iehl-agents --why="agent loop" "$@"
  elif command -v caffeinate >/dev/null 2>&1; then
    exec caffeinate -i "$@"
  fi
  log "warning: no systemd-inhibit or caffeinate; set the power settings by hand"
}

# One loop per name per machine. Returns 1 when a live process already holds the lock.
acquire_lock() {
  local d="$STATE_DIR/locks/$1" pid
  if ! mkdir "$d" 2>/dev/null; then
    pid="$(cat "$d/pid" 2>/dev/null)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then return 1; fi
    rm -f "$d/pid"
  fi
  echo $$ > "$d/pid"
  LOCK_DIR="$d"
  trap 'rm -f "$LOCK_DIR/pid"; rmdir "$LOCK_DIR" 2>/dev/null' EXIT
  return 0
}

# Ask a model for a verdict with read-only tools. It cannot edit files, run commands or post anything.
# Args: TOOL(claude|codex) DIR PROMPT OUTFILE SECONDS ; returns 0 when OUTFILE holds a VERDICT line.
readonly_model() {
  local tool="$1" dir="$2" prompt="$3" out="$4" secs="$5"
  : > "$out"
  case "$tool" in
    claude)
      command -v claude >/dev/null 2>&1 || return 1
      ( cd "$dir" && run_with_timeout "$secs" claude -p "$prompt" --permission-mode dontAsk \
          --allowedTools "Read" "Grep" "Glob" --output-format json ) > "$out.json" 2> "$out.err"
      python3 -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8", errors="replace")).get("result") or "")' \
        "$out.json" > "$out" 2>/dev/null ;;
    codex)
      command -v codex >/dev/null 2>&1 || return 1
      run_with_timeout "$secs" codex exec --sandbox read-only -C "$dir" -o "$out" "$prompt" > "$out.log" 2>&1 ;;
    *) return 1 ;;
  esac
  grep -E -q '^VERDICT: (PASS|FAIL|NEEDS-HUMAN)' "$out" 2>/dev/null
}

# --- Counters and budgets (plain files under the state dir) ---
counter_get() { cat "$STATE_DIR/counters/$1" 2>/dev/null || echo 0; }
counter_set() { printf '%s\n' "$2" > "$STATE_DIR/counters/$1"; }
counter_inc() { local n; n=$(( $(counter_get "$1") + 1 )); counter_set "$1" "$n"; echo "$n"; }
num_add() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%.3f", a + b }'; }
num_ge() { awk -v a="$1" -v b="$2" 'BEGIN { exit !(a + 0 >= b + 0) }'; }

# --- Lanes and path ownership ---
lanes() { printf '%s\n' "$LANES" | sed '/^[[:space:]]*$/d; /^#/d'; }
lane_field() { lanes | awk -F'|' -v c="$1" -v n="$2" '$1 == c { print $n; exit }'; }
lane_exists() { [ -n "$(lane_field "$1" 1)" ]; }
lane_human() { lane_field "$1" 2; }
lane_login() { lane_field "$1" 3; }
lane_paths() { lane_field "$1" 5 | tr ',' ' '; }
is_team_login() { case " $TEAM_LOGINS " in *" $1 "*) return 0 ;; esac; return 1; }
is_reviewer_login() { case " $REVIEWER_LOGINS " in *" $1 "*) return 0 ;; esac; return 1; }
team_jq() { # the team logins as a jq array literal
  local out="" l
  for l in $TEAM_LOGINS; do out="$out\"$l\","; done
  printf '[%s]' "${out%,}"
}

path_owner() { # FILE -> lane code whose prefix is the longest match, or nothing
  local f="$1" best="" bestlen=0 code human login tool paths p
  while IFS='|' read -r code human login tool paths; do
    for p in $(printf '%s' "$paths" | tr ',' ' '); do
      case "$f" in
        "$p"*) if [ "${#p}" -gt "$bestlen" ]; then best="$code"; bestlen="${#p}"; fi ;;
      esac
    done
  done <<EOF
$(lanes)
EOF
  printf '%s' "$best"
}
is_protected() { local p; for p in $PROTECTED_PATHS; do case "$1" in "$p"*) return 0 ;; esac; done; return 1; }
path_allowed() { # CODE FILE
  case "$2" in /*|../*|*/../*|*/..) return 1 ;; esac
  case "$2" in bob_log/*) return 0 ;; esac
  is_protected "$2" && return 1
  [ "$(path_owner "$2")" = "$1" ]
}
path_violations() { # CODE ; file names on stdin ; prints the files the lane may not touch
  local f
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    path_allowed "$1" "$f" || printf '%s\n' "$f"
  done
}

# --- GitHub reads ---
gh_login() { gh api user --jq .login 2>/dev/null; }
has_label() { # issue|pr NUMBER LABEL
  gh "$1" view "$2" --json labels --jq '.labels[].name' 2>/dev/null | grep -qx "$3"
}
ready_issues() { # CODE -> "number<TAB>title", lowest number first; team-authored, approved, not parked
  gh issue list --state open --label approved --label "lane:$1" --limit 100 \
    --json number,title,labels,author \
    --jq "[.[] | select(.author.login as \$a | $(team_jq) | index(\$a))
           | select([.labels[].name] | any(. == \"in-progress\" or . == \"needs-human\" or . == \"blocked\") | not)]
          | sort_by(.number) | .[] | \"\(.number)\t\(.title)\""
}
stalled_issues() { # CODE -> "number<TAB>title" of issues the lane claimed (in-progress) that are not parked
  gh issue list --state open --label approved --label "lane:$1" --label in-progress --limit 100 \
    --json number,title,labels,author \
    --jq "[.[] | select(.author.login as \$a | $(team_jq) | index(\$a))
           | select([.labels[].name] | any(. == \"needs-human\" or . == \"blocked\") | not)]
          | sort_by(.number) | .[] | \"\(.number)\t\(.title)\""
}
blockers_closed() { # ISSUE -> 0 when every "Blocked by: #n" issue is closed
  local nums n st
  nums="$(gh issue view "$1" --json body --jq .body 2>/dev/null | grep -i '^blocked by:' | grep -o '#[0-9][0-9]*' | tr -d '#')"
  for n in $nums; do
    st="$(gh issue view "$n" --json state --jq .state 2>/dev/null)"
    [ "$st" = "CLOSED" ] || return 1
  done
  return 0
}
lane_open_prs() { # CODE -> "number<TAB>branch<TAB>labels" for the lane's open PRs into the base branch
  gh pr list --state open --base "$BASE_BRANCH" --limit 100 --json number,headRefName,labels,author \
    --jq "[.[] | select(.author.login as \$a | $(team_jq) | index(\$a)) | select(.headRefName | startswith(\"$1/\"))]
          | sort_by(.number) | .[] | \"\(.number)\t\(.headRefName)\t\([.labels[].name] | join(\",\"))\""
}
pr_issue_number() { # PR -> the issue named on the "Issue: #n" line of the PR body
  gh pr view "$1" --json body --jq .body 2>/dev/null | grep -i '^issue: #[0-9]' | head -1 | grep -o '[0-9][0-9]*' | head -1
}
last_review_comment() { # PR -> body of the newest team-authored comment that starts with REVIEW
  gh pr view "$1" --json comments \
    --jq "[.comments[] | select(.author.login as \$a | $(team_jq) | index(\$a)) | select(.body | startswith(\"REVIEW\"))] | last | .body // \"\""
}

# --- Naming ---
branch_for() { # CODE TITLE NUMBER -> CODE/T03-short-slug
  local tid slug
  tid="$(printf '%s' "$2" | grep -o 'T[0-9][0-9]*' | head -1)"
  [ -n "$tid" ] || tid="I$3"
  slug="$(printf '%s' "$2" | sed 's/^\[[A-Z][0-9]*\][[:space:]]*//; s/T[0-9][0-9]*[[:space:]]*//' \
          | tr 'A-Z' 'a-z' | tr -c 'a-z0-9' '-' | sed 's/--*/-/g; s/^-//; s/-$//' | cut -c1-40 | sed 's/-$//')"
  printf '%s/%s-%s' "$1" "$tid" "${slug:-task}"
}
worktree_dir() { printf '%s/%s-%s' "$(dirname "$REPO_ROOT")" "$(basename "$REPO_ROOT")" "$1"; }

# --- Checks on a working tree ---
changed_files() { # DIR -> every modified, added, deleted or untracked path
  git -C "$1" status --porcelain --untracked-files=all | sed 's/^...//; s/^.* -> //; s/^"//; s/"$//'
}
secret_hits() { # DIR -> 0 when the staged diff adds something that looks like a secret
  git -C "$1" diff --cached -U0 | grep -E '^\+' | grep -E -i -q \
    "BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|(api[_-]?key|secret|token|passw(or)?d)[\"' ]*[:=][\"' ]*[A-Za-z0-9_/+-]{20,}"
}

# Commit, push and open the PR for work that is sitting in a working tree.
# Bob never does these steps; this function does, and only for files the lane owns.
# Args: CODE ISSUE TITLE BRANCH DIR NOTE   (NOTE is one line about who wrote the change)
submit_work() {
  local code="$1" issue="$2" title="$3" branch="$4" dir="$5" note="$6"
  local files bad tid body pr sha
  files="$(changed_files "$dir")"
  if [ -z "$files" ]; then log "$code #$issue: nothing to submit"; return 3; fi
  bad="$(printf '%s\n' "$files" | path_violations "$code")"
  if [ -n "$bad" ]; then
    log "$code #$issue: files outside the lane, not committed: $(printf '%s' "$bad" | tr '\n' ' ')"
    act gh issue comment "$issue" --body "NEEDS-HUMAN from $code: the run changed files outside the lane, so nothing was committed. Files: $(printf '%s' "$bad" | tr '\n' ' ') The changes are stashed in the worker's worktree."
    act gh issue edit "$issue" --add-label needs-human
    act git -C "$dir" stash push --include-untracked -m "rejected-$issue-$(date +%s)" >/dev/null
    return 4
  fi
  act git -C "$dir" add -A || return 1
  if [ "$DRY_RUN" != 1 ] && secret_hits "$dir"; then
    log "$code #$issue: the diff looks like it contains a secret; not committed"
    git -C "$dir" reset -q
    gh issue comment "$issue" --body "NEEDS-HUMAN from $code: the diff matched a secret pattern, so nothing was committed or pushed."
    gh issue edit "$issue" --add-label needs-human
    return 5
  fi
  tid="$(printf '%s' "$title" | grep -o 'T[0-9][0-9]*' | head -1)"
  act git -C "$dir" commit -q -m "${tid:-#$issue}: $(printf '%s' "$title" | sed 's/^\[[A-Z][0-9]*\][[:space:]]*//; s/^T[0-9][0-9]*[[:space:]]*//')" \
      -m "Issue: #$issue" -m "$note" || return 1
  act git -C "$dir" push -q -u origin "$branch" || return 1
  sha="$(git -C "$dir" rev-parse --short HEAD 2>/dev/null)"
  pr="$(gh pr list --state open --head "$branch" --json number --jq '.[0].number' 2>/dev/null)"
  if [ -z "$pr" ]; then
    body="Issue: #$issue

$note

Lane $code. Reviewed by tools/agents/reviewer_loop.sh before it can merge into $BASE_BRANCH."
    act gh pr create --base "$BASE_BRANCH" --head "$branch" --title "$title" --body "$body" || return 1
  else
    act gh pr comment "$pr" --body "UPDATED by $code at $sha. $note" || return 1
    act pr_label_remove "$pr" "review:changes"
  fi
  log "$code #$issue: submitted $branch at $sha"
  return 0
}
