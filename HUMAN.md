# HUMAN.md — what the humans decide, do and check

**Status: in force since 2026-11-15.** Written by Claude at Le Tuan's request during the Nov 15 meeting and signed by all four members (section 10). Changes made after the sign-off are listed in section 11.

This is the file to read line by line before any agent runs unattended. [`AGENTS.md`](AGENTS.md) holds the rules the agents follow. [`HUMAN_TODO.md`](HUMAN_TODO.md) stays the task tracker and [`Journal.md`](Journal.md) stays the source of truth for decisions.

## 1. The workflow in one page

```
 the B2 planner writes an issue, checks it, and labels it `approved` (D-014); a human can veto with `blocked`
        |
        v
 worker loop (the lane's laptop) --> headless `bob run`: Bob edits files and runs tests, nothing else
        |                            gate 1: the lane's tests pass locally (no model)
        |                            gate 2: read-only pre-check by the lane's own Claude
        |                            then the script commits, pushes and opens a PR into `dev`
        v
 reviewer loop (Truyen Anh's laptop): lane and path checks -> tests in its own clone -> read-only Claude review
        |
        +-- PASS        -> squash-merge into `dev`, close the issue, the next issue unblocks
        +-- FAIL        -> label `review:changes`; the worker loop gives the findings to Bob (3 rounds at most)
        +-- NEEDS-HUMAN -> label `needs-human`; every agent leaves it alone
        v
 in the morning a human reads the digest, reviews `dev`, and merges `dev` into `main`
```

- **IBM Bob is the coding worker and nothing more.** It writes product code and tests for one approved issue inside one lane. It does not review, merge, commit, push or plan.
- **Claude reviews and coordinates. It writes no product code.** Truyen Anh's Claude on the Max plan (B2) is the only reviewer whose verdict counts and the only session that merges (D-013). To keep B2 inside its limit, each member's own Claude coordinates its lane: it helps draft the briefs and pre-checks Bob's work before a PR is opened.
- **`main` moves only when a human moves it.** Agents integrate on `dev`, so a wrong automated PASS never reaches `main` by itself.
- **Idle loops cost nothing.** They ask GitHub for work every 5 minutes without calling a model. A model starts only when there is an issue to build, a PR to review or findings to fix.

## 2. People, sessions and lanes

Resources as Le Tuan listed them on 2026-11-15. Each Bob trial has 50 Bobcoins.

| Human | GitHub | OS | Bob (worker) | Claude | Other |
|---|---|---|---|---|---|
| A Le Tuan | `Nguyen-Le-Tuan` | Ubuntu | A1 Bob Shell | A2 Claude Pro | A3 Codex Plus |
| B Truyen Anh | `Anh-08` | Ubuntu | B1 Bob Shell | B2 Claude Max | B3 Codex Plus |
| C Brian | `brian-chin22` | macOS | C1 Bob IDE | C2 Claude Pro (limited) | C3 Codex Plus |
| D Lok Sang | `thehonoured1` | Windows | D1 Bob IDE | D2 Claude Pro | D3 Gemini Pro (Antigravity) |

**Lanes (PROPOSED by Claude, not decided).** They live in `tools/agents/config.sh`; change them there and nowhere else.

| Lane | Paths | Runs at night? | Why |
|---|---|---|---|
| A1 | `backend/` | Yes (Bob Shell, Ubuntu) | Le Tuan's strength is Python and ML |
| B1 | `extension/` except the card | Yes (Bob Shell, Ubuntu) | The two largest lanes sit on the two laptops where the scripts were written and can be tested first |
| C1 | `fixture/` (our test feed page) | Yes, once Bob Shell is installed (macOS, untested) | Keeps Brian away from the pipeline and its prompts, so he can still label blind |
| D1 | `extension/src/card/` (hover card UI) | Yes, once Bob Shell is installed (Windows, untested; the scripts need Git Bash or WSL) | A small, visual lane that is easy to check by eye |

Claude does not know Lok Sang's, Truyen Anh's or Brian's strengths, so rows may swap.

## 3. Only humans do these

No agent does any of these, in any mode:

- change scope, move the freeze or a deadline (labeling an issue `approved` inside the decided scope is delegated to the B2 planner, D-014; any member can veto by removing the label or adding `blocked`);
- merge anything into `main`; edit `AGENTS.md`, `CLAUDE.md`, `HUMAN.md`, `tools/agents/config.sh`, `contracts/` or `.github/`;
- create, store or type credentials and API keys; spend money or buy Bobcoins;
- act on social platforms; make sampling decisions;
- write held-out posts and gold labels (no AI tools), and audit agent output;
- start a live loop (`--live --armed-by "<name>"`) and stop it;
- publish the project page and anything else that is submitted.

## 4. Decisions to confirm before the freeze

Each has Claude's suggested default. Tick the box when the team agrees, and record the outcome in Journal section 2.

- [ ] **H1. Lanes** as in section 2, or changed.
- [ ] **H2. Branch model.** Agents open PRs into `dev`; the reviewer loop may squash-merge a PASS into `dev` while we sleep (`AUTO_MERGE_TO_DEV=1`). Humans merge `dev` into `main`. Without the night merge, every issue that depends on another one waits until morning.
  **Le Tuan, 2026-11-15 (D-013):** yes. B2 reviews and merges, and it is the only session allowed to merge. Claude reads this as merging into `dev`; `main` still moves only through a human. Say so if the team wants B2 to merge into `main` as well.
- [ ] **H3. Rule change in `CLAUDE.md`** (a human edits it; agents may not). It now says "Never commit without human review", which forbids this whole workflow. Suggested replacement:
  > Never commit to `main` without human review. On lane branches, only `tools/agents/worker_loop.sh` and `tools/agents/submit.sh` commit and push, under the rules in `AGENTS.md`. Only `tools/agents/reviewer_loop.sh` merges into `dev`. `dev` reaches `main` only through a pull request that a human reviewed (D-012).

  Also add to "Before doing anything": "Read `AGENTS.md`; humans also read `HUMAN.md`."
- [ ] **H4. Budgets** in `tools/agents/config.sh`. *Defaults:* 2 Bobcoins per run, 10 Bobcoins and 8 runs per lane per night, 3 Bob runs per issue, 3 review rounds per PR. These are guesses. The only measurement so far: asking Bob to read the whole project cost 0.306 Bobcoin (53.1k tokens). Measure one real task before the first night and adjust.
- [ ] **H5. Who runs at night.** **Le Tuan, 2026-11-15 (D-013):** all four members install Bob Shell, so every lane can run a worker loop. The scripts are tested only on Ubuntu. Brian (macOS) and Lok Sang (Windows, in Git Bash or WSL) do a dry run and one watched live run before trusting a night run. `tools/agents/submit.sh` remains for work done by hand in the IDE.
- [ ] **H6. Reviewer.** **Le Tuan, 2026-11-15 (D-013):** Truyen Anh's Claude (B2) only. *Still a default:* Codex (B3) on the same laptop steps in when Claude gives no verdict; if both are out of quota, PRs wait and workers stop at 2 open PRs per lane. Each lane's own Claude pre-checks before a PR is opened (`PRECHECK` in `config.sh`); on Truyen Anh's laptop set `PRECHECK=codex` in the env file so lane B's pre-check does not use B2's quota.
- [x] **H7. Resolved 2026-11-15 (D-015): the repo is now private.** Le Tuan delegated the choice to Claude, which changed the visibility and rewrote no history. Rulesets on a private repo may need a paid GitHub plan; if GitHub refuses the ruleset in section 5, `main` is protected only by these rules. Before the change: the repo was public, and the frozen Reddit pilot data is in it. `gh` reports the repository as PUBLIC, and `data/r1/r1_CX.csv`, `seeds_CX.csv`, `report_CX.md` and the audit files are tracked. D-006 (a) says this data is never shown publicly and is kept in a private repo. Decide today: make the repo private, or remove the files and their history. A public repo also lets anyone comment on issues and PRs; the loops ignore every account outside the team.
- [ ] **H8. Blind labeling.** Brian never opens `data/heldout/`. If the repo stays public, the writers keep their `posts_*.csv` and `findings_*.csv` off GitHub until Brian has finished labeling.
- [ ] **H9. First skeleton by hand.** A worker needs a contract and a passing test command to build against, so night runs start only after this. *Claude's suggestion for who and when:*
  1. **Tonight, Le Tuan:** push the frozen rule files to `main`, run `setup_repo.sh --apply` (creates `dev`), which copies `main` including `contracts/annotation.example.json` (the `MOCK` example of Journal section 10, added on 2026-11-15).
  2. **Tonight, each lane owner, with Bob in Plan then Agent mode and a human watching:** the smallest skeleton whose test command passes. A1: FastAPI app, schemas from the contract, `POST /checks` and `GET /checks/{id}` returning the `MOCK` fixture, `requirements.txt`, one passing pytest. B1: MV3 manifest, TypeScript build, `package.json` with one passing test. C1: `fixture/index.html` with three `MOCK` posts. D1: an empty card module with one passing test.
  3. Each owner hands in with `tools/agents/submit.sh`. Truyen Anh runs `reviewer_loop.sh --live --once` on these four PRs while everyone watches. This is also the first real test of the reviewer loop.
  4. **First night: a pilot, not the full system.** Two or three small issues in one lane (A1), with `NIGHT_BUDGET=5`. Add the other lanes after a morning in which the pilot's output was read.
- [ ] **H10. No "full access".** The loops need: git, `gh` signed in as the lane's human, Python, the lane's test tools and one Bob API key. They do not need sudo, passwords, the browser, cloud consoles or other API keys. Do not run any agent with permission checks switched off.

## 5. One-time setup

**Repo owner (Le Tuan), once:**

- [ ] Settle H7 first.
- [ ] After the sign-off, commit `AGENTS.md`, `HUMAN.md`, `.gitignore`, `Journal.md` and `tools/agents/` to `main` and push. `dev` is created from `main`, and every worker reads `AGENTS.md` from `dev`, so this comes before the next step.
- [ ] `tools/agents/setup_repo.sh` prints the plan (labels, the `dev` branch, the AGENT BOARD issue). Read it, then run it with `--apply`. Put the issue number into `BOARD_ISSUE` in `tools/agents/config.sh` and pin the issue.
- [ ] Protect `main` in GitHub: Settings → Rules → Rulesets → new branch ruleset for `main`: require a pull request with 1 approval, block force pushes, restrict deletions. For `dev`: block force pushes and restrict deletions only, so the reviewer loop can merge.
- [ ] After H3 is agreed, a human edits `CLAUDE.md`.

**Every laptop that runs a loop:**

- [ ] `git`, `gh`, `python3` and `bob` are installed; `claude` too on the reviewer's laptop. `gh auth status` shows your own account.
- [ ] Create a Bob API key at bob.ibm.com (the docs say `bob run` needs `BOB_API_KEY`; the "Inference" key type needs no team ID). Save it outside the repo and never paste it into a chat, an issue or a file in the repo:

  ```bash
  mkdir -p ~/.config/iehl-agents && chmod 700 ~/.config/iehl-agents
  ```

  Then create `~/.config/iehl-agents/env` with one line, `BOB_API_KEY=<your key>`, and run `chmod 600 ~/.config/iehl-agents/env`.
- [ ] **Command guard for Bob (no setup; check it in preflight).** The docs say that under `bob run` "all tools are pre-approved". Bob's own deny list (`deniedCommands` in `~/.bob/settings/settings.json`) does **not** stop this: on 2026-11-15, with the list in place, `bob run --trust` still ran `curl --version` (Bob Shell 2.1.0). So the worker loop starts Bob behind a guard in `tools/agents/lib.sh`:
  - `gh`, `curl`, `wget`, `ssh`, `scp`, `sftp`, `sudo`, `su` and `git push`, `git commit`, `git clean`, `git reset --hard` are refused;
  - Bob gets dummy GitHub tokens, so it cannot use your GitHub login even when it calls `gh` or `git` by full path.

  The guard stops mistakes; it is not a sandbox. Bob can still delete or change any file your user account can, and can reach the network with other tools (`python3`, `node`, `/usr/bin/curl`). This applies only to Bob started by the worker loop. Bob in the IDE, or `bob` started by hand, has no guard. `tools/agents/bob_denylist.sh` is optional.
- [ ] `tools/agents/preflight.sh A1` (your own lane code; add `--reviewer` on Truyen Anh's laptop) ends with GO.
- [ ] Dry run, which changes nothing: `tools/agents/worker_loop.sh A1 --once` (your own lane code), and on the reviewer's laptop `tools/agents/reviewer_loop.sh --once`.
- [ ] First live run with you watching, one pass only:

  ```bash
  tools/agents/worker_loop.sh A1 --live --once --armed-by "Le Tuan"
  ```

  Write the Bobcoin cost it logs into the Journal, then adjust H4.

## 6. Every evening, before sleeping

- [ ] Skim the issues the B2 planner approved for tonight (`gh issue list --label approved`). Add `blocked` to any you do not want built. A vague brief wastes Bobcoins.
- [ ] `tools/agents/status.sh` shows nothing unexpected. Clear or accept every `needs-human` item.
- [ ] Bobcoin balance noted (`/status` in Bob Shell). Tonight's cap per lane is `NIGHT_BUDGET`.
- [ ] Laptop plugged in, lid open, Wi-Fi stable. On Ubuntu a closed lid still suspends the laptop.
- [ ] `tools/agents/stop.sh --clear`, then start each loop **in the foreground, in a terminal you keep open** (or inside `tmux`; not with `nohup`, which hides the output). Since 2026-11-19 the loop prints every step on that terminal: what it found on GitHub, Bob's tool calls and replies as they happen, the tests, the pre-check or review, the PR, and a countdown while it waits. **Closing that terminal or pressing Ctrl+C stops the loop and the Bob or Claude run it started.** From a second terminal, `tools/agents/watch.sh` follows the log without touching the loop:

  ```bash
  tools/agents/worker_loop.sh A1 --live --armed-by "Le Tuan" --keep-awake
  ```

  ```bash
  tools/agents/reviewer_loop.sh --live --armed-by "Truyen Anh" --keep-awake
  ```

- [ ] One line in the team chat: who armed what, and until when.

## 7. Every morning

- [ ] `tools/agents/stop.sh` on every laptop that ran a loop.
- [ ] Read the digest on the AGENT BOARD issue, or run `tools/agents/status.sh`.
- [ ] Handle every `needs-human` issue and PR first: decide, fix the brief, or close it.
- [ ] Review what was merged into `dev` overnight. Read the diffs, run the app, run the tests. Then open a PR from `dev` into `main` and merge it yourself, or revert what is wrong on `dev`.
- [ ] Check `bob_log/`: each run file states what Bob did, the cost and that no human had reviewed it. Add a line when a human or another tool changed product code.
- [ ] Note the Bobcoins spent, and update `HUMAN_TODO.md`.

## 8. Emergency stop and recovery

- **Stop one laptop:** `tools/agents/stop.sh` (loops end at their next check; a run in progress finishes first). **Ctrl+C in the loop's terminal**, or `tools/agents/stop.sh --now` from another terminal, stops at once: the loop asks the running Bob, Claude, Codex or test run to end (up to about 40 seconds), then exits; a second Ctrl+C forces it. On Git Bash for Windows, where `pgrep` is missing, a Bob run may keep going: check with `pgrep -fl "bob run"` or the task manager.
- **Stop everything from anywhere:** label the issues `blocked` or remove `approved`. Loops skip them at the next check. Each laptop still needs its own `stop.sh`.
- **Bad code on `dev`:** revert the merge commit on `dev`. `main` is untouched.
- **A loop died:** start it again. An issue it had claimed with no PR is resumed; after 3 runs it goes to `needs-human`.
- **Logs:** the loop's own terminal; `tools/agents/watch.sh` (the event log) and `tools/agents/watch.sh --run` (the newest Bob, test or review output) from another terminal; the files `~/.local/state/iehl-agents/log.txt` and `runs/` on each laptop. They stay local.

## 9. What is not tested, and known risks

- **Tested on 2026-11-15 (Le Tuan's Ubuntu laptop):** shell syntax of every script; dry runs against the real repo (no issues or PRs existed, so they found no work); lane and path checks; branch naming; and commit, push, lane rejection and secret rejection against a throwaway local repo with a fake `gh`.
- **Tested on 2026-11-19 (Le Tuan's Ubuntu laptop, by Claude), the live terminal output:** the live view on a sample Bob event stream and on a real `claude -p --output-format stream-json` reply; dry runs of the worker (A1, D1) and the reviewer against the real repo; the countdown and Ctrl+C in a pseudo-terminal; Ctrl+C, `stop.sh --now` (TERM) and a closed terminal (HUP) during a run of a fake `bob` behind the guard, each of which ended the fake Bob within 2 seconds with no process left. **Not tested:** a real `bob run --format stream-json` (the event format was read from Bob Shell 2.1.0's own code), a live review with the new output, macOS and Windows.
- **Not tested at all:** a live worker run on a real issue, reading the cost from Bob's JSON output, a live Claude or Codex review, the merge into `dev`, and anything on macOS or Windows (the Bob guard included).
- **Tested once, on Le Tuan's Ubuntu laptop (2026-11-15):** one `bob run` behind the guard with the worker's flags. `curl`, `gh` and `git push` were refused, `git status` worked, and `/usr/bin/gh` failed with "Bad credentials". Cost: 0.192 Bobcoins for six commands.
- **Bob's own flags** (`--max-cost`, `--max-turns`, `--trust`, `--disable-tool-groups`, `--command-security`) were read from `bob run --help` in Bob Shell 2.1.0; `--command-security` might block a harmless test command.
- **Tests run PR code on the reviewer's laptop** as that user. Secrets are removed from the environment, but there is no sandbox.
- **An automated PASS can be wrong.** It only reaches `dev`. The morning review is the real gate.
- **Agents act under our GitHub accounts.** Nothing technical stops a misbehaving agent from running `gh pr merge` on `main` if `main` is not protected. Do the ruleset step in section 5.
- **Quota.** If Claude and Codex both run out, reviews stop and workers stall at 2 open PRs per lane. That is intended: unreviewed work should not pile up.
- **"Primarily using IBM Bob".** The loops write a `bob_log/` file per run and a note in each commit. That record is only honest if humans add every change made outside Bob.

## 10. Sign-off

By signing, I confirm that I read this file and `AGENTS.md`, that the boxes in sections 4 and 5 that apply to me are ticked, and that I accept what the agents may do under my GitHub account.

| Member | Date | Signature (name typed by the member) |
|---|---|---|
| Le Tuan | Nov 15| Le Tuan|
| Truyen Anh |Nov 15 | Truyen Anh|
| Brian | Nov 15| Brian|
| Lok Sang | Nov 15| Lok Sang|

## 11. Changes after the sign-off

The members signed the text as it stood during the Nov 15 meeting. These changes came afterwards, at Le Tuan's request. A member who disagrees says so in the team chat, and the outcome goes into Journal section 2.

| Date | Change | Decision |
|---|---|---|
| 2026-11-15 | **Issues are designed and approved by the B2 planner, not by hand.** Sections 1, 3 and 6 were edited to match. The planner's check and limits are in `prompts/agent_workflow/planner_b2.md`. What is left to the humans on scope: Journal section 2, the veto (`blocked`), and the morning review of `dev`. | D-014 |
| 2026-11-15 | The repo was made private (H7). | D-015 |
| 2026-11-15 | Added `tools/agents/preflight.sh`, `contracts/` with the `MOCK` contract, and `prompts/agent_workflow/`. The reviewer loop now clones with `gh`, because the repo is private. | — |
| 2026-11-15 | **Bob's deny list does not work under `bob run`** (tested). The worker loop now starts Bob behind a command guard (`tools/agents/lib.sh`), and `preflight.sh` checks the guard instead of the deny list. Section 5 was edited to match. `tools/agents/bob_denylist.sh` is optional. | — |
| 2026-11-16 | **H1 to H10 are agreed** (Le Tuan, for the team). H9 changes: the first night runs **every lane**, not a one-lane pilot, as far as B2's review capacity allows. Lock files no longer count toward the reviewer's diff limit, and lane C1's test command runs `fixture/check.sh` once it exists. | D-020 |
| 2026-11-19 | **The loops show their work on the terminal** (Le Tuan's request). Bob runs with `--format stream-json` and `tools/agents/live.py` prints its tool calls and replies as they happen; the tests, the pre-check and the Claude review (`stream-json`) are shown live too; idle loops show a countdown; the reviewer lists every open PR and why it is or is not reviewed. Ctrl+C, a closed terminal and `stop.sh --now` now also end the Bob or Claude run the loop started (before, `timeout` kept Bob in its own process group, so it could keep running). New `tools/agents/watch.sh`. Sections 6, 8 and 9 were edited to match. | — |
| 2026-12-09 | **The run limit per issue is the one in `config.sh`** (Le Tuan; edited by his Claude session at his request). Section 4 of `AGENTS.md` said that three Bob runs on one issue end in `needs-human`, while `MAX_ATTEMPTS=4` in `tools/agents/config.sh`. On the night of Dec 8 the reviewer marked three passing PRs (#192, #197, #198) `NEEDS-HUMAN` for their run number alone, which stopped lanes A1 and B1. Section 4 now names `MAX_ATTEMPTS` (four) and says that a run number alone never blocks a passing PR. The defaults in H4 above are left as they were signed. | D-039 |

**What D-014 removes.** Until now a human approved every issue, so a human saw the scope before any Bobcoin was spent. With D-014 the first time a human sees the work is the morning review of `dev`. The caps in `config.sh` and the planner's limits bound the cost of a bad plan; they do not make the plan good.

