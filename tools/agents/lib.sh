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

# --- Output -----------------------------------------------------------------------------------------------
# Every loop runs in the foreground and shows what it does on the terminal (2026-11-19, Le Tuan's request).
# log.txt keeps the event lines (UTC, tagged with the loop's name, shared by every loop on this machine);
# the terminal also gets the live output of Bob, Claude, Codex and the tests (tools/agents/live.py),
# a countdown while the loop waits, and colours when it is a terminal.
LOG_TAG="${LOG_TAG:-$(basename "$0" .sh)}"
if [ -t 2 ] && [ -z "${NO_COLOR:-}" ]; then TTY_COLOR=1; else TTY_COLOR=0; fi
_out() { # COLOR TEXT -> terminal only
  if [ "$TTY_COLOR" = 1 ]; then printf '\033[%sm%s %s\033[0m\n' "$1" "$(date +%H:%M:%S)" "$2" >&2
  else printf '%s %s\n' "$(date +%H:%M:%S)" "$2" >&2; fi
}
_file() { printf '%s [%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$LOG_TAG" "$*" >> "$STATE_DIR/log.txt"; }
log()  { _file "$*"; _out 0 "$*"; }
step() { _file "$*"; _out '1;36' "==> $*"; }           # a new stage of the work
good() { _file "$*"; _out 32 "OK  $*"; }
warn() { _file "WARNING: $*"; _out 33 "!!  $*"; }
say()  { _out 2 "    $*"; }                              # detail for the terminal only
die()  { _file "FATAL: $*"; _out '1;31' "FATAL: $*"; exit 1; }
banner() { # LINE... ; the box a loop prints when it starts
  local l
  printf '\n' >&2
  _out '1;35' "=================================================================================="
  for l in "$@"; do _out '1;35' "  $l"; done
  _out '1;35' "=================================================================================="
}
need() { local c; for c in "$@"; do command -v "$c" >/dev/null 2>&1 || die "missing command: $c"; done; }
act() { if [ "$DRY_RUN" = 1 ]; then log "DRY-RUN would run: $*"; return 0; fi; "$@"; }
stop_requested() { [ -e "$STATE_DIR/STOP" ]; }
nap() { # SECONDS [WHAT] ; waits, with a countdown on a terminal; returns early when a STOP file appears
  local left="$1" what="${2:-next check}"
  [ "$left" -gt 0 ] 2>/dev/null || return 0
  if [ -t 2 ]; then
    while [ "$left" -gt 0 ]; do
      stop_requested && break
      printf '\r\033[K%s     waiting: %s in %d:%02d   (Ctrl+C stops the loop)' "$(date +%H:%M:%S)" "$what" $(( left / 60 )) $(( left % 60 )) >&2
      sleep 1; left=$(( left - 1 ))
    done
    printf '\r\033[K' >&2
  else
    say "waiting ${left}s: $what"
    while [ "$left" -gt 0 ]; do
      stop_requested && return 0
      sleep $(( left < 30 ? left : 30 )); left=$(( left - 30 ))
    done
  fi
}

# --- Remote pause ---------------------------------------------------------------------------------------------
# While the AGENT BOARD issue carries the label `pause`, every loop on every laptop starts nothing new: no Bob run,
# no review, no merge (workflow review P6, 2026-11-22). Any team member sets or removes the label, from a phone too:
#   gh issue edit <BOARD_ISSUE> --add-label pause        gh issue edit <BOARD_ISSUE> --remove-label pause
# A step that is already running finishes; stop.sh --now on the laptop still cuts it off. The loops keep running and
# look again at every check, so removing the label is enough to resume. When the label cannot be read, the loops
# wait as well: a switch that may be on counts as on.
PAUSE_LABEL="${PAUSE_LABEL:-pause}"
pause_state() { # -> on | off | unknown
  local labels
  [ -n "${BOARD_ISSUE:-}" ] || { echo off; return 0; }
  if ! labels="$(gh issue view "$BOARD_ISSUE" --json labels --jq '[.labels[].name] | join(",")' 2>/dev/null)"; then echo unknown; return 0; fi
  case ",$labels," in *,"$PAUSE_LABEL",*) echo on ;; *) echo off ;; esac
}
paused() { # WHO -> 0 when the loop must start nothing now (and says why); 1 when it may go on
  case "$(pause_state)" in
    on) warn "$1: PAUSED by the label '$PAUSE_LABEL' on issue #$BOARD_ISSUE. Nothing new starts until a team member removes the label."; return 0 ;;
    unknown) warn "$1: the label '$PAUSE_LABEL' on issue #$BOARD_ISSUE cannot be read (GitHub error), so nothing new starts until it can."; return 0 ;;
  esac
  return 1
}

# --- Long steps, shown live -------------------------------------------------------------------------------
# watch_step MODE LABEL BASE -- CMD...
#   Runs CMD with stdout and stderr shown live through live.py (MODE: bob | claude | plain) and kept in files:
#   BASE.log (everything), BASE.err (non-JSON lines, bob/claude), BASE.out (result), BASE.view (what was shown).
#   Sets WATCH_RC to CMD's exit code. CMD runs in the background and the loop waits for it, so Ctrl+C reaches the
#   loop's stop handler at once instead of after the step. CMD's stdin is /dev/null.
WATCH_PID=""; WATCH_RC=0
watch_step() {
  local mode="$1" label="$2" base="$3"; shift 3; [ "${1:-}" = -- ] && shift
  rm -f "$base.rc"
  ( "$@" 2>&1 | python3 -u "$AG_DIR/live.py" --mode "$mode" --label "$label" --prefix "$label " \
        --raw "$base.log" --err "$base.err" --result "$base.out" --view "$base.view"
    echo "${PIPESTATUS[0]}" > "$base.rc" ) < /dev/null &
  WATCH_PID=$!
  wait "$WATCH_PID" 2>/dev/null
  WATCH_PID=""
  WATCH_RC="$(cat "$base.rc" 2>/dev/null)"; [ -n "$WATCH_RC" ] || WATCH_RC=1
}
in_dir() { cd "$1" || return 1; shift; "$@"; }   # DIR CMD... ; for watch_step, which runs CMD in a subshell

# --- Stopping -----------------------------------------------------------------------------------------------
# Ctrl+C, closing the terminal (HUP) and `stop.sh --now` (TERM) all end the loop AND what it started.
# Before 2026-11-19 a Ctrl+C could leave `bob run` going: GNU timeout puts its command in its own process group,
# so the terminal's Ctrl+C never reached Bob. Now the handler asks each `timeout` to end its command (Bob, Claude
# and Codex then stop their task), waits up to 40 s, then ends whatever is left. A second Ctrl+C forces it.
_tree() { local c; for c in $(pgrep -P "$1" 2>/dev/null); do _tree "$c"; echo "$c"; done; }   # descendants, leaves first
end_children() { local p; for p in $(_tree $$); do kill -"$1" "$p" 2>/dev/null; done; }   # SIGNAL
on_signal() { # NAME
  local p n=0
  trap 'force_stop' INT TERM HUP
  [ -t 2 ] && printf '\r\033[K' >&2
  warn "stop requested ($1): ending the running step first. Press Ctrl+C again to force."
  for p in $(_tree $$); do
    case "$(ps -o comm= -p "$p" 2>/dev/null)" in *timeout) kill -TERM "$p" 2>/dev/null ;; esac
  done
  while [ -n "$WATCH_PID" ] && kill -0 "$WATCH_PID" 2>/dev/null && [ "$n" -lt 40 ]; do sleep 1; n=$(( n + 1 )); done
  end_children TERM; sleep 1; end_children KILL
  [ -n "$STOP_HOOK" ] && "$STOP_HOOK"
  log "stopped ($1).${STOP_NOTE:+ $STOP_NOTE}"
  exit 130
}
STOP_NOTE=""   # one line a loop adds to its "stopped" message
STOP_HOOK=""   # a function a loop wants run once its step has ended, before it exits (the reviewer posts its digest)
force_stop() { trap - INT TERM HUP; end_children KILL; log "forced stop"; exit 130; }
install_stop_handler() { trap 'on_signal INT' INT; trap 'on_signal TERM' TERM; trap 'on_signal HUP' HUP; }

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
#
# PR code and tests also lose this laptop's GitHub login (workflow review P1, 2026-11-22). Removing the variables
# was not enough: gh still read its token from the keyring and git still asked `gh auth git-credential`, so
# `env -u GH_TOKEN -u GITHUB_TOKEN gh api user` answered as the laptop's owner, push rights included. Now:
#   - gh gets dummy tokens (it uses a token from the environment before the keyring) and an empty config folder;
#   - git ignores ~/.gitconfig, which is where `gh auth setup-git` puts the credential helper.
# Like the Bob guard, this stops mistakes; it is not a sandbox. Code that resets these variables on purpose, or that
# uses an SSH key or a credential helper from the system git config, still reaches GitHub as you. The rulesets on
# main and dev (HUMAN.md section 5) are the guarantee.
clean_run() { # SECONDS CMD...
  local s="$1" args=() v nogh="$STATE_DIR/no-gh-config"; shift
  for v in $SECRET_ENV_VARS; do args+=(-u "$v"); done
  mkdir -p "$nogh" && rm -f "$nogh/hosts.yml"
  # PYTHONPATH and PYTHONHOME are dropped too: on a laptop with ROS, PYTHONPATH made pytest load a ROS plugin
  # inside the lane's venv and abort with exit 3 before any test ran (reviewer's laptop, PR #9, 2026-11-16).
  run_with_timeout "$s" env "${args[@]}" -u PYTHONPATH -u PYTHONHOME \
    GH_TOKEN=blocked-for-tests GITHUB_TOKEN=blocked-for-tests GH_CONFIG_DIR="$nogh" GIT_CONFIG_GLOBAL=/dev/null "$@"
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
# Its progress (files read, searches, its reply) is shown live; the raw output stays next to OUTFILE.
readonly_model() {
  local tool="$1" dir="$2" prompt="$3" out="$4" secs="$5" base="${4%.txt}" started
  : > "$out"
  started="$(date +%s)"
  case "$tool" in
    claude)
      command -v claude >/dev/null 2>&1 || { warn "claude is not installed"; return 1; }
      say "Claude Code, read-only tools (Read, Grep, Glob), time limit ${secs}s"
      watch_step claude "Claude" "$base-claude" -- in_dir "$dir" run_with_timeout "$secs" claude -p "$prompt" \
          --permission-mode dontAsk --allowedTools "Read" "Grep" "Glob" --output-format stream-json --verbose
      cp "$base-claude.out" "$out" 2>/dev/null ;;
    codex)
      command -v codex >/dev/null 2>&1 || { warn "codex is not installed"; return 1; }
      say "Codex, read-only sandbox, time limit ${secs}s"
      watch_step plain "Codex" "$base-codex" -- run_with_timeout "$secs" codex exec --sandbox read-only -C "$dir" -o "$out" "$prompt" ;;
    *) return 1 ;;
  esac
  say "$tool exit $WATCH_RC after $(( $(date +%s) - started ))s"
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
# A human parks an issue with `blocked` or `needs-human` (HUMAN.md section 8). Lists of new work already leave such
# issues out. The worker's "fix" path and the reviewer ask here, so the park also holds a PR that is already open
# (workflow review P3, 2026-11-22). When the labels cannot be read, the issue counts as held: nothing is fixed or
# merged on a guess.
ISSUE_HOLD=""
issue_hold() { # ISSUE [approved] -> 0 when the issue must be left alone now; ISSUE_HOLD says why ("is labeled blocked").
               # With "approved" as the second argument, a missing `approved` label holds it too.
  local labels
  ISSUE_HOLD=""
  if ! labels="$(gh issue view "$1" --json labels --jq '[.labels[].name] | join(",")' 2>/dev/null)"; then
    ISSUE_HOLD="has labels that cannot be read (GitHub error)"; return 0
  fi
  case ",$labels," in
    *,blocked,*) ISSUE_HOLD="is labeled blocked" ;;
    *,needs-human,*) ISSUE_HOLD="is labeled needs-human" ;;
    *) if [ "${2:-}" = approved ]; then case ",$labels," in *,approved,*) ;; *) ISSUE_HOLD="is not labeled approved" ;; esac; fi ;;
  esac
  [ -n "$ISSUE_HOLD" ]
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
BLOCKERS_OPEN=""
blockers_closed() { # ISSUE -> 0 when every "Blocked by: #n" issue is closed; BLOCKERS_OPEN lists the open ones
  local nums n st
  BLOCKERS_OPEN=""
  nums="$(gh issue view "$1" --json body --jq .body 2>/dev/null | grep -i '^blocked by:' | grep -o '#[0-9][0-9]*' | tr -d '#')"
  for n in $nums; do
    st="$(gh issue view "$n" --json state --jq .state 2>/dev/null)"
    [ "$st" = "CLOSED" ] || BLOCKERS_OPEN="$BLOCKERS_OPEN #$n"
  done
  [ -z "$BLOCKERS_OPEN" ]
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
# What looks like a secret in an added line. The worker checks it before a commit, and the reviewer on every PR,
# because a PR opened by hand never passed the worker's check (workflow review P4, 2026-11-22).
SECRET_REGEX="BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|(api[_-]?key|secret|token|passw(or)?d)[\"' ]*[:=][\"' ]*[A-Za-z0-9_/+-]{20,}"
secret_hits() { # DIR -> 0 when the staged diff adds something that looks like a secret
  git -C "$1" diff --cached -U0 | grep -E '^\+' | grep -E -i -q "$SECRET_REGEX"
}
diff_secret_files() { # a unified diff on stdin -> the files whose added lines look like a secret; never the lines themselves
  awk '/^diff --git /{f = $0; sub(/^diff --git a\/.* b\//, "", f); hdr = 1; next}
       /^@@/{hdr = 0; next}
       !hdr && /^\+/{print f "\t" $0}' | grep -E -i "$SECRET_REGEX" | cut -f1 | sort -u
}

# Commit, push and open the PR for work that is sitting in a working tree.
# Bob never does these steps; this function does, and only for files the lane owns.
# Args: CODE ISSUE TITLE BRANCH DIR NOTE [EXTRA_FILE]
#   NOTE is one line about who wrote the change. EXTRA_FILE holds text that is added to the pull request: to its
#   body when the PR is opened, to the UPDATED comment when it already exists (the lane pre-check, P9).
submit_work() {
  local code="$1" issue="$2" title="$3" branch="$4" dir="$5" note="$6" extra=""
  local files bad tid body pr sha url
  [ -n "${7:-}" ] && [ -s "$7" ] && extra="$(cat "$7")"
  step "$code #$issue: submitting the work (commit, push, pull request)"
  files="$(changed_files "$dir")"
  if [ -z "$files" ]; then log "$code #$issue: nothing to submit"; return 3; fi
  say "files changed ($(printf '%s\n' "$files" | wc -l | tr -d ' ')):"
  printf '%s\n' "$files" | head -40 | while IFS= read -r f; do say "  $f"; done
  bad="$(printf '%s\n' "$files" | path_violations "$code")"
  if [ -n "$bad" ]; then
    warn "$code #$issue: files outside the lane, not committed: $(printf '%s' "$bad" | tr '\n' ' ')"
    act gh issue comment "$issue" --body "NEEDS-HUMAN from $code: the run changed files outside the lane, so nothing was committed. Files: $(printf '%s' "$bad" | tr '\n' ' ') The changes are stashed in the worker's worktree."
    act gh issue edit "$issue" --add-label needs-human
    act git -C "$dir" stash push --include-untracked -m "rejected-$issue-$(date +%s)" >/dev/null
    return 4
  fi
  act git -C "$dir" add -A || return 1
  if [ "$DRY_RUN" != 1 ] && secret_hits "$dir"; then
    warn "$code #$issue: the diff looks like it contains a secret; not committed"
    git -C "$dir" reset -q
    gh issue comment "$issue" --body "NEEDS-HUMAN from $code: the diff matched a secret pattern, so nothing was committed or pushed."
    gh issue edit "$issue" --add-label needs-human
    return 5
  fi
  tid="$(printf '%s' "$title" | grep -o 'T[0-9][0-9]*' | head -1)"
  act git -C "$dir" commit -q -m "${tid:-#$issue}: $(printf '%s' "$title" | sed 's/^\[[A-Z][0-9]*\][[:space:]]*//; s/^T[0-9][0-9]*[[:space:]]*//')" \
      -m "Issue: #$issue" -m "$note" || return 1
  sha="$(git -C "$dir" rev-parse --short HEAD 2>/dev/null)"
  say "committed $sha; pushing $branch"
  act git -C "$dir" push -q -u origin "$branch" || { warn "$code #$issue: git push failed"; return 1; }
  pr="$(gh pr list --state open --head "$branch" --json number --jq '.[0].number' 2>/dev/null)"
  if [ -z "$pr" ]; then
    body="Issue: #$issue

$note

Lane $code. Reviewed by tools/agents/reviewer_loop.sh before it can merge into $BASE_BRANCH.${extra:+

$extra}"
    say "opening a pull request into $BASE_BRANCH"
    url="$(act gh pr create --base "$BASE_BRANCH" --head "$branch" --title "$title" --body "$body")" || { warn "$code #$issue: gh pr create failed"; return 1; }
  else
    say "PR #$pr already exists; adding an UPDATED comment and removing review:changes"
    act gh pr comment "$pr" --body "UPDATED by $code at $sha. $note${extra:+

$extra}" >/dev/null || { warn "$code #$issue: gh pr comment failed"; return 1; }
    act pr_label_remove "$pr" "review:changes"
    url="PR #$pr"
  fi
  good "$code #$issue: submitted $branch at $sha ${url:+-> $url}"
  return 0
}
