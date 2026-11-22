# tools/agents/config.sh — the single source of truth for the agent loops.
# Sourced by lib.sh. No secrets here. Only humans edit this file (AGENTS.md section 2.4).
# Values marked PROPOSED are Claude's defaults from 2026-11-15; the team confirms them in HUMAN.md.

REPO_SLUG="Nguyen-Le-Tuan/IBM_AI_builder_challenge"
BASE_BRANCH="dev"            # agents integrate here; only humans move dev into main
TEAM_LOGINS="Nguyen-Le-Tuan Anh-08 brian-chin22 thehonoured1"
REVIEWER_LOGINS="Anh-08"     # the only account that runs reviewer_loop.sh, so the only one whose agent merges (D-013)
BOARD_ISSUE="1"               # number of the pinned AGENT BOARD issue; setup_repo.sh prints it

# Lanes: CODE|human|GitHub login|tool|comma-separated path prefixes   (PROPOSED)
# A path belongs to the lane with the longest matching prefix, so D1 owns extension/src/card/
# and B1 owns the rest of extension/. All four lanes use Bob Shell (D-013); macOS and Windows are untested.
LANES="
A1|Le Tuan|Nguyen-Le-Tuan|bob-shell|backend/
B1|Truyen Anh|Anh-08|bob-shell|extension/
C1|Brian|brian-chin22|bob-shell|fixture/
D1|Lok Sang|thehonoured1|bob-shell|extension/src/card/
"

# Humans only. Checked by the worker before commit and by the reviewer on every PR.
PROTECTED_PATHS="AGENTS.md CLAUDE.md HUMAN.md HUMAN_TODO.md Journal.md README.md BOB_LOG.md .gitignore contracts/ tools/ prompts/ .github/ .bob/ .claude/ .codex/ data/ docs/ assets/"

# Test command per lane, run from the repo root, in the worker's worktree and in the reviewer's clone.
# Each installs what it needs first (.venv and node_modules are git-ignored). Adjust once the skeleton exists.
lane_test_cmd() {
  case "$1" in
    A1)    echo "cd backend && { test -d .venv || python3 -m venv .venv; } && .venv/bin/pip install -q -r requirements.txt && .venv/bin/python -m pytest -q" ;;
    B1|D1) echo "cd extension && npm ci --silent && npm test --silent" ;;
    C1)    echo "test -d fixture && { test ! -f fixture/check.sh || sh fixture/check.sh; }" ;;   # check.sh arrives with T03 (D-020)
    *)     echo "false" ;;
  esac
}

# Environment variables that hold secrets. Removed before any PR code or test runs.
SECRET_ENV_VARS="BOB_API_KEY ANTHROPIC_API_KEY OPENAI_API_KEY GEMINI_API_KEY WATSONX_API_KEY WATSONX_APIKEY GH_TOKEN GITHUB_TOKEN"

# --- Worker loop (IBM Bob) ---
POLL_SECONDS=300             # how often an idle loop checks GitHub (no model is called while idle)
BOB_MODE="agent"
BOB_MAX_COST="2"             # Bobcoins per run (PROPOSED; one "read the whole project" cost 0.306 on 2026-11-15)
BOB_MAX_TURNS="60"
BOB_TIMEOUT=2700             # seconds per run
BOB_EXTRA_FLAGS="--disable-tool-groups subagent,mcp --command-security"
# Commands the Bob worker can never run: lib.sh (make_bob_guard) shadows them on PATH with stubs that refuse.
BOB_BLOCKED_COMMANDS="gh curl wget ssh scp sftp sudo su"
BOB_BLOCKED_GIT="push commit clean"   # git subcommands refused for Bob; `git reset --hard` is refused too
NIGHT_BUDGET="10"            # Bobcoins per lane per loop start (PROPOSED: a fifth of the 50-coin trial)
MAX_RUNS_PER_NIGHT=8
MAX_ATTEMPTS=4               # Bob runs on one issue before it goes to needs-human
# Lane pre-check before a PR is opened, by the lane's own model, read-only: claude | codex | none.
# It keeps weak PRs away from B2. Override per laptop in the env file (for example PRECHECK=codex on B's laptop).
PRECHECK="${PRECHECK:-claude}"
MAX_OPEN_PRS=2               # a lane starts no new issue while this many of its PRs are open
BACKOFF_SECONDS=1800         # pause after a failed or quota-limited run

# --- Reviewer loop (Claude Code; Codex as backup) ---
AUTO_MERGE_TO_DEV=1          # 1: squash-merge PASS PRs into dev. 0: label only, a human merges.
REVIEW_TIMEOUT=1200          # seconds for the model review
TEST_TIMEOUT=900             # seconds for the lane's tests
MAX_REVIEW_ROUNDS=3          # FAIL verdicts on one PR before it goes to needs-human
MAX_DIFF_LINES=1500          # larger diffs go to needs-human instead of the model
REVIEW_FALLBACK="codex"      # "codex" or "" (none)
