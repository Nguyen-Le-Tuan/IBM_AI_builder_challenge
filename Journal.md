# Project Journal — Inline Evidence Highlights

**IBM AI Builders Challenge — North America 2026**
Team: **Le Tuan**, **Lok Sang**, **Truyen Anh**, **Brian** (joined 2026-11-12, D-011)

This file is the team's shared source of truth. Humans and each member's Claude sessions should use it to see what was discussed, what was decided, and what is still open. Read §0–§2 before doing anything else, then check [`HUMAN_TODO.md`](HUMAN_TODO.md) for current progress.

---

## How to use this file

### Status tags

Every claim or plan item should carry one of these tags. Never present one kind as another.

| Tag | Meaning |
|---|---|
| `DECIDED` | Agreed by the team. Record who decided it and when. |
| `RECOMMENDED` | Proposed, usually by Claude. Not yet agreed by the team. |
| `OPEN` | Needs a decision. |
| `HYPOTHESIS` | A belief that needs evidence before we rely on it. |
| `VERIFIED` | Checked against a primary source. Give the date and link. |
| `MOCK` | Illustrative or fictional data. Never present it as a real result. |

### Editing rules (humans and Claude sessions)

1. Run `git pull` before editing.
2. When a decision changes, update the table in §1 in place and add a row to §2. Never delete old rows in §2; mark them `SUPERSEDED by D-xxx`.
3. Record discussions as new entries at the **end** of §15, newest last, with the heading `### YYYY-MM-DD — <who> (+ Claude) — <topic>`.
4. §3–§14 hold the current plan. If you change one of them, say what changed in your §15 entry.
5. Make small commits with messages like `journal: <what changed>`. If two people append at the same time and hit a merge conflict, keep both entries.
6. Do not invent metrics, citations, provenance chains, independent-source counts, competitor gaps, or "first in market" claims.

### Background

The original handoff (full prior discussion, competitor notes, design philosophy) is `IBM_AI_Challenge_Context_Prompt.txt`, kept by Le Tuan. It may not be committed. This journal summarizes the parts that matter.

---

## 0. Summary

We are building a Chrome extension. A reader clicks **Check** on a social-media post that cites a scientific or health finding. The extension then:

- highlights the exact phrases where the post differs from the source it relies on;
- shows a compact evidence card next to the cursor on hover, with the post wording and the source wording side by side;
- shows the chain post → article → study, but only along links we can actually observe.

The system does not claim to decide universal truth. It shows **where** the post differs from its evidence and **what** the evidence says, so the reader can check it themselves.

**Central question.** Can we help a reader SEE exactly how a social-media claim differs from its evidence, inspect that evidence immediately, and recover the missing context, without turning an uncertain AI judgment into another misleading authority?

---

## 1. Current state (as of 2026-10-31)

On 2026-10-31, Le Tuan endorsed the overall plan in §5–§12 as the working direction. Items marked `RECOMMENDED` still need team agreement.

| Item | Status | Value / notes |
|---|---|---|
| Team | `DECIDED` 2026-11-12 (Le Tuan, D-011) | Le Tuan, Lok Sang, Truyen Anh, **Brian** (4 of the 5 allowed). Roles are `OPEN` (see §12.1). Le Tuan reported on 2026-11-12 that Brian has finished onboarding; the items were not listed one by one, so the Nov 15 roll call confirms registration, certificate, eligibility and Bob trial for all four members. |
| MVP domain | `DECIDED` 2026-10-31 (Le Tuan) | Social posts that cite a **scientific/health finding**. Scholarship/job ads move to v2. |
| Human vs agent work split | `DECIDED` 2026-10-31 (team) | Agents (Claude Code / Codex) do automatable work from detailed prompts in `prompts/`. Humans do sampling decisions, credentials, audits and held-out gold labels (D-004). Agents never browse or call the APIs of social platforms; the D-005 exception is retired (D-006). Since D-036 (2026-12-02), a Claude session may also open public pages, social platforms included, when a member asks; it never solves or works around a bot check. |
| Core framing | `RECOMMENDED` (endorsed) | Claim-to-source **diff**, not truth classification (§5). |
| Label system | `RECOMMENDED` (endorsed) | Two layers: span relation colour + claim-level verdict (§5). |
| Track | `RECOMMENDED` | AI for Good. Not registered yet. |
| Content class | `DECIDED` 2026-12-08 (Le Tuan, D-038) | Posts that cite a study, with or without a link. Text only. Until D-038 it was `RECOMMENDED`: posts with a link or explicit citation. |
| Platform / interaction | `DECIDED` 2026-11-01 (D-006) | **Selection-first, platform-agnostic.** The user selects post text (a floating "Check" button or the context menu); the extension anchors to that selection. Demo stage: our own fixture feed (social-feed look, no Facebook branding), plus a "works anywhere" moment on a real page. No platform-specific adapter in the MVP. |
| Evaluation data | `DECIDED` 2026-11-01 (D-006) | **Held-out:** ~40 **human-written** posts grounded in ~20 low-rights sources (US federal health pages, CC-BY papers, press releases), half faithful, half with known distortions; labeled blind and adjudicated. **Dev:** agent-drafted, human-reviewed posts. **External:** SPICED (MIT), internal use only; Wührl et al. only if the authors confirm the licence. |
| Reddit pilot data | `DECIDED` 2026-11-01 (D-006) | **Frozen.** Kept in the private repo only to reproduce R1. Never extended, never used in dev/held-out sets, never cited or shown in the submission. |
| Data handling | `DECIDED` 2026-11-01 (D-006) | Process only user-selected text, **transiently**. The backend stores hashes, evidence URLs and our outputs, not post text. Since D-036, public pages a member selects may also be checked through the provider for tests and demos. |
| Platform policy | `VERIFIED` 2026-10-31 (Codex T1) | Reddit Responsible Builder Policy: "Any research that uses Reddit data collected outside of the RFR Program is in violation of this policy." Reddit User Agreement: no collecting data "by any means (automated or otherwise)" except as permitted. X ToS prohibits crawling or scraping without written consent. None of these documents addresses a user-click extension reading the page being viewed. See `docs/research/platform_policies.md`. |
| R1 pilot | **Final** 2026-10-31 (cross-model audit + LT decision) | 29 Reddit seeds (target 36; r/nutrition yielded 1/8). |
| | | **Source found within 2 hops: 23/29 (79%)**, above the 50% threshold → the content class is kept. |
| | | **6/29 (21%)** were blocked for every server-side fetch (Cloudflare / Akamai / bot checks). |
| | | Study link present: **16/29 (55%)**. Study text readable: only **5/29**. |
| | | Codex enrichment errors: 0 wrong after reconciliation; 11 partly, mostly missed study links (fixed in prompt v1.1). |
| | | Pilot only. Not reused for dev or held-out sets until D-006 is decided. Details in §15. |
| Trigger | `RECOMMENDED` | User clicks Check. No automatic feed scanning in the MVP. |
| Language | `RECOMMENDED` | English (the submission must be in English). |
| Model training | `RECOMMENDED` | No training or fine-tuning in the MVP. |
| LLM provider | `DECIDED` (D-016, D-029, D-030) | Development, logic tests and the submission use a free Groq model, **`openai/gpt-oss-120b`** (D-030), behind the provider interface. No Granite adapter is built before the freeze (D-029). |
| API budget | `DECIDED` for now (D-016) | **0 USD.** Free tiers only until the team decides otherwise. |
| Search API | `DECIDED` 2026-12-08 (Le Tuan, D-038) | **OpenAlex**, for the source search when a post has no link, and for the DOI lookup of a study the reader picks. The free key is optional and is kept only in `backend/.env` (D-038 (f)). |
| Deployment | `OPEN` | Single small backend container. Host not chosen. |
| Eligibility (F-1) | `OPEN` | Le Tuan is emailing BeMyApp (drafted 2026-10-31). Each member must confirm their own eligibility. |
| Product code before Bob access | `RECOMMENDED` | Do not write any (see §3). |
| Build progress | `VERIFIED` 2026-12-01 (`dev` frozen at 3f6084a; `main` at dd258ba) | Backend, extension and fixture are built. IBM Bob wrote them in the worker loops; `bob_log/` holds one record per run. Since the reopened freeze (D-032 to D-034), `dev` also has T69 (result line), T70 (post p12, missing source), T71 (optional Ollama provider), T72 (post p13, 70 vs 7 percent) and T75 (backend Dockerfile). Granite Guardian (T73, T74) was not built. PR #158 brings `dev` into `main`. The held-out set and the §11 evaluation have not run, as far as this Journal records. **The feature freeze was reached at 13:54 ET on 2026-12-10**, when #184 was merged and source search was turned on (`dev` at 4a2e055; D-042 (b)). Since then only `fix` issues and PRs are allowed. **From 00:00 ET on Dec 11 all agent loops are stopped (D-043).** Claude Code on Truyen Anh's laptop does the remaining fixes and the UI polish on `night/claude-2026-12-11`, and Le Tuan tests the result at 07:30 ET. Earlier latest times: 12:00 ET Dec 10 (D-041), 23:59 ET Dec 9 (D-040) and 12:00 ET Dec 9 (D-038). **The deadline is Friday, Dec 11, 3:00 PM ET** (D-042 (a)). The deadline is Dec 10, 5:00 PM ET. A night branch written by Claude, `night/claude-2026-12-01` (PR #160), is not merged. |
| Scope re-assessment | `RECOMMENDED` 2026-11-12 (Claude) | Keep the direction. Commit to an IBM stack, move the "lost at which hop" scene and an evidence note into the demo's critical path, and slim the evaluation. **Not agreed by the team.** Full proposal in §15 (2026-11-12). |
| Bob trial allowance | Reported 2026-11-15 (Le Tuan) | **50 Bobcoins per member**, as Le Tuan listed the team's accounts. First measurement (Le Tuan, Bob Shell 2.1.0): the prompt "Can you read all the current project now?" used 53.1k of 270k context tokens and cost **0.306 Bobcoin**. The cost of a real coding task is not measured yet. On 2026-12-09 Le Tuan reported that his trial has expired, so he has no Bobcoins left. |
| Agent workflow | `DECIDED` in outline (D-012); details `RECOMMENDED` | IBM Bob is the coding worker only; Claude (Truyen Anh's Max plan) reviews and coordinates. Rules in `AGENTS.md`, humans' checklist in `HUMAN.md`, loops in `tools/agents/`. All four members signed `HUMAN.md` section 10 on 2026-11-15 (typed in Le Tuan's copy). Issues are designed and approved by the B2 planner (D-014). Nothing has run live yet. |
| Repo visibility | `DECIDED` 2026-11-15 (D-015) | The GitHub repo is **private** again (`VERIFIED` with `gh` after the change). It was public until 2026-11-15 with the frozen Reddit pilot files under `data/r1/` tracked, which did not meet D-006 (a). History was not rewritten. |

---

## 2. Decision log

| ID | Date | Decision | By | Status |
|---|---|---|---|---|
| D-001 | 2026-10-31 | MVP domain = scientific/health findings cited in social posts | Le Tuan | `DECIDED` |
| D-002 | 2026-10-31 | Team = Le Tuan, Lok Sang, Truyen Anh | Le Tuan | `SUPERSEDED by D-011` (2026-11-12) |
| D-003 | 2026-10-31 | `Journal.md` is the shared source of truth; `HUMAN_TODO.md` tracks progress | Le Tuan | `DECIDED` |
| D-004 | 2026-10-31 | Delegate automatable work (fetching, link-following, metadata lookup, quote extraction, normalization, metrics, reports) to coding agents via detailed prompts in `prompts/`. Humans do only: actions on social platforms (terms), sampling decisions, credential setup, audits of agent output, and gold labels. Dev labels may be agent-pre-annotated and human-corrected; held-out labels must be human and independent of model output. | Team (Le Tuan, Lok Sang, Truyen Anh) | `DECIDED`. The "humans capture social posts" clause is superseded by D-005 for Reddit only. |
| D-005 | 2026-10-31 | Codex with computer use may capture R1 seeds from **public Reddit pages, logged out and read only**, through `prompts/phase0_codex_agent.md` with `ALLOW_SOCIAL_BROWSING=reddit-logged-out`. Constraints: a fixed sampling frame, ≤150 page loads, no CAPTCHA or bot-check workarounds, no use of personal accounts. Le Tuan accepts the platform-terms risk that Claude flagged: Reddit's terms reportedly restrict automated access whatever the interface. Verifying this on Reddit's own pages is Codex task T1. API access to social platforms stays forbidden. | Le Tuan (teammates to confirm) | `SUPERSEDED by D-006` (2026-11-01). The run used a signed-in session, and Reddit's primary policy conflicts. |
| D-007 | 2026-10-31 | **"Source found" definition (R1 and later datasets):** a verified sentence in hop 1 or the primary source that the post's claim can be compared against, **including a contradicting sentence**. A contradiction is a verdict, not a missing source. When several fetches exist, a row counts as found if any fetch retrieved such a sentence. | Le Tuan | `DECIDED` |
| D-006 | 2026-11-01 | Response to the verified Reddit and X policy conflicts:<br>**(a)** Freeze the 29 Reddit pilot rows: kept to reproduce R1, never reused, never cited or shown publicly.<br>**(b)** Evaluation data:<br>• held-out = ~40 human-written posts grounded in ~20 low-rights sources (public-domain US government health pages, CC-BY papers, press releases), half faithful, labeled blind with adjudication;<br>• dev = agent-drafted, human-reviewed posts;<br>• external = SPICED (MIT), internal use only; Wührl et al. only after licence confirmation.<br>**(c)** Selection-first, platform-agnostic extension: no platform adapter in the MVP; the demo uses our own fixture feed plus a live "works anywhere" moment.<br>**(d)** D-005 is superseded; agents never browse social platforms.<br>**(e)** Process user-selected text transiently; store no post text. | Le Tuan (on Claude's recommendation) | `DECIDED`; (c) and (d) relaxed by D-036 (c) for Claude sessions; (a) unchanged |
| D-009 | 2026-11-02 | **Rights tiering assesses text and images separately.** We reuse only text. A third-party image credit does not demote a US federal page's text from Tier A. A third-party notice on the text itself still does. Applied to NIH SRC-005 to SRC-012 (C→A, text-only). | Le Tuan (on Claude's recommendation) | `DECIDED` |
| D-010 | 2026-11-02 | **Source selection delegated to Claude.** LT delegated filling `human_decision` for the 55 source candidates to Claude, under LT's oversight; `approved_by` records the delegation. Held-out **posts** and gold labels stay human-written (D-006). Teammates may object; that would be recorded as a new decision. | Le Tuan | `DECIDED` |
| D-011 | 2026-11-12 | **Team = Le Tuan, Lok Sang, Truyen Anh, Brian.** Brian joins as the fourth member (the rules allow 1–5). Brian must register individually, earn the SkillsBuild certificate and confirm their own eligibility (§3). Brian's full name, role and weekly hours are `OPEN`. | Le Tuan (reported to Claude; teammates to confirm) | `DECIDED` |
| D-012 | 2026-11-15 | **Agent workflow, in outline.**<br>**(a)** IBM Bob is the coding worker: it writes most product code and does nothing else (no PR review, no merge, no planning), because the team does not yet trust its output unreviewed.<br>**(b)** The work that uses the most Claude quota (coordination and review) goes to Truyen Anh.<br>**(c)** The `hackathon-orchestrator` skill a teammate shared is not used in this project; only its process ideas are.<br>**(d)** `HUMAN.md` is the file the team reads and freezes before any agent runs unattended.<br>Not decided by this row: lanes, the `dev` branch model, night merges, budgets and the `CLAUDE.md` rule change (`HUMAN.md` H1–H10). | Le Tuan (reported the Nov 15 meeting's discussion to Claude; teammates to confirm) | `DECIDED` |
| D-013 | 2026-11-15 | **Agent workflow, three details.**<br>**(a)** All four members install Bob Shell, so every lane can run a worker loop.<br>**(b)** Truyen Anh's Claude on the Max plan (B2) reviews and merges, and is the only session allowed to merge.<br>**(c)** To keep B2 inside its limit, each member's own Claude coordinates that member's lane and pre-checks before a PR is opened.<br>Still open: lanes, budgets, the `CLAUDE.md` rule change, and whether "merge" in (b) covers `main` (Claude assumed it does not). | Le Tuan (teammates to confirm) | `DECIDED` |
| D-014 | 2026-11-15 | **The B2 planner designs and approves issues.** The team does not approve issues by hand. Truyen Anh's Claude (B2) writes the backlog, checks each issue against a written checklist and labels it `approved`, inside the scope that §2 and §8–§10 fix. Any member can veto by removing the label or adding `blocked`. This replaces the "a human labels `approved`" rule in the signed `HUMAN.md`; see its section 11. | Le Tuan (teammates to confirm) | `DECIDED` |
| D-015 | 2026-11-15 | **The repo is private.** Le Tuan left the handling of the public pilot data to Claude, which changed the repo's visibility to private and rewrote no history. This restores D-006 (a) from now on; it does not undo the time the files were public. | Le Tuan (delegated to Claude) | `DECIDED` |
| D-016 | 2026-11-16 | **LLM provider for development: a free Groq model. API budget: 0 USD for now.**<br>**(a)** The logic is tested on a free tier before any money is spent. Which Groq model, and its rate limits, are not chosen or checked yet.<br>**(b)** The real adapter sits behind the provider interface, with the key in the backend `.env`. Tests keep using the deterministic fake provider and never the network.<br>**(c)** The provider for the submission stays `OPEN`: it is chosen by dev-set results, with a watsonx.ai Granite model in the comparison (the Technical Execution criterion names IBM technologies).<br>**(d)** Until the provider's data terms are read, only `MOCK`, dev and our own fixture posts are sent to it. | Le Tuan | `DECIDED`; (c) `SUPERSEDED by D-029`; (d) `SUPERSEDED by D-036 (d)` |
| D-017 | 2026-11-16 | **D-008 resolved: the backend fetches the linked pages (hop 1 and hop 2).**<br>**Why:** the extension then needs no host permission for arbitrary sites, the fetched text never enters a page, and one code path can be tested with local fixture documents. Fetching inside the user's browser, or reading a tab the user opened, would widen D-006 ("only text the user selects") and add permissions that slow a Chrome Web Store review.<br>**Cost, accepted:** about 21% of hop-1 pages blocked server-side fetches in R1. Such a source is shown as Slate, "Source unavailable — not judged" (§5 rule 6).<br>**Rules:** an honest User-Agent; no paywall or bot-check bypass; `http` and `https` only, and no private or loopback addresses outside development; size and time limits; the backend stores the URL and a hash, never the page text. | Claude (Le Tuan-delegated) | `DECIDED` |
| D-018 | 2026-11-16 | **Contract conventions**, written into `contracts/README.md`.<br>**(a)** Offsets count UTF-16 code units; `end` is exclusive. (Le Tuan)<br>**(b)** `color` has five values: `matches`, `changed`, `contradicts`, `time_mismatch`, `not_found`. (Le Tuan)<br>**(c)** `POST /checks` takes `{"post_text", "source_url"}`, frozen in `contracts/check_request.example.json`. `post.post_id` and `post.created_at` are optional; `post.platform` is `"web"` for a selection on an ordinary page. (Claude, delegated)<br>**(d)** Source-link discovery: the nearest `http(s)` link in the selection's container whose **origin** differs from the page's origin; if there is none, the paste-URL prompt. The fixture serves the feed and the source pages from two local ports, so the product needs no special case for it. (Claude, delegated)<br>**(e)** The development backend is `http://127.0.0.1:8000`. The deployment host stays `OPEN`. | Le Tuan; (c) and (d) Claude (Le Tuan-delegated) | `DECIDED` |
| D-019 | 2026-11-16 | **Scope, after the 2026-11-12 proposals** (§15).<br>**Accepted:** the "lost at which hop" scene on the open-access path only; the "Copy evidence note" button; stage-by-stage progress in the UI; Docling for open-access PDFs; a Granite adapter behind the provider interface; dropping the Wührl et al. check and the SPICED run.<br>**Stretch, only after the walking skeleton and the pipeline stages are merged:** Granite Guardian as a second groundedness check; the "works anywhere" moment on a real page; writer mode.<br>**Not decided here:** IBM Cloud Code Engine (deployment host, `OPEN`); freezing the held-out set early or below ~40 posts, which changes D-006 (b) and is a sampling decision for the humans.<br>**(Le Tuan) Image posts are in the contest build**, with OCR in the browser so the image stays on the device. This widens D-006 and the data-handling rule in `CLAUDE.md`, which a human edits before any image code is approved. It is planned after the walking skeleton.<br>**(Le Tuan) Chrome Web Store:** publish if time allows; it never blocks the submission. | Le Tuan; the accept/stretch split by Claude (Le Tuan-delegated); teammates to confirm | `DECIDED`; the Granite adapter deferred by D-029 |
| D-020 | 2026-11-16 | **Owners and process.**<br>**(a)** Workstream owners are the lanes in `tools/agents/config.sh`. Each member gives the minimum hours; the effort goes into keeping the agent workflow fed with scope and decisions.<br>**(b)** `HUMAN.md` H1 to H10 are agreed. The first night runs every lane, as far as B2's review capacity allows (this replaces the one-lane pilot in H9).<br>**(c)** Lock files do not count toward the reviewer's 1500-line diff limit.<br>**(d)** Lane C1's test command runs `fixture/check.sh` once it exists.<br>**(e)** **Brian** chooses the low-rights sources and writes the posts for the real fixture (D-006 demo stage (a)). Whether Brian then still counts as a blind labeler is `OPEN`. | Le Tuan (reported to Claude; teammates to confirm) | `DECIDED` |
| D-022 | 2026-11-22 | **Planner questions 14 and 15 answered, by delegation.** Le Tuan delegated both answers to Claude in his session, asking for the option best for the project, as D-010 did for source selection. Claude posted them from Le Tuan's GitHub account as a comment on `BACKLOG PLAN` (#2), where the B2 planner reads answers. (D-021 is in PR #22, not merged yet.)<br>**(a) Question 14, option (c).** A check's result (the `Annotation`, with its `post_quote` values) lives only in the backend's process memory. It is never written to SQLite, to another file or to a log. It expires 15 minutes after the check completes (the 15 minutes is Claude's choice); until then `GET /checks/{id}` returns the same result, and after it a status that says the result has expired. The SQLite job store keeps only what T23 keeps: the post-text hash, the source URL, the status and the times. No result cache before the freeze. This covers results only; it does not decide the source-document cache in §9.<br>**Why:** quotes from the post are post text, and several claims together can cover most of a post, so storing them (option (a)) would break D-006 (e) in substance. Option (b) changes the frozen contract two days before the freeze. Option (c) needs neither and is enough for the demo, where the extension fetches the result seconds after the check.<br>**(b) Question 15, yes, on its own page.** One script-driven "See more" post that re-renders its text when it expands, as feeds built with React do, on a separate fixture page so the main feed stays script-free. Inline script, no network request, no dependency, `MOCK` text. It is a test case for re-anchoring (§7, R3); no issue asks the extension to handle it before the freeze. Brian (C1) may change the page's details.<br>**Why:** cheap work for lane C1, which had no issue all evening because of this question, and a fixed test case for later re-anchoring that does not touch the demo feed.<br>Any member may overrule (a) or (b); that is recorded as a new decision. | Le Tuan (delegated to Claude) | `DECIDED` |
| D-023 | 2026-11-23 | **Issue #6 (T04, hover-card module skeleton) moved from lane D1 to lane B1. The move did not work.** The D1 loop claimed #6 at 2026-11-22T20:11Z and had pushed no branch and opened no pull request by 2026-11-23T05:10Z, so it had most likely stopped. The hover card blocks B1's hover hit-testing, the B1 loop had no writable row, and the planned feature freeze is 2026-11-24.<br>**What changed (05:07Z):** labels `approved` and `lane:B1` (`lane:D1` and `in-progress` removed); title prefix `[B1]`; two phrases in the body that named lane D1, plus a short "Lane" section. Scope, files and criteria unchanged. Claude made the change from Le Tuan's GitHub account at his request and told the planner in a comment on #2: no new D1 issue until Lok Sang says his loop runs.<br>**Outcome:** the B1 loop claimed #6 at 05:59Z and Bob wrote both files, but at 06:02Z the loop refused to commit them and set `needs-human`. `path_owner` in `tools/agents/lib.sh` gives a file to the lane with the longest matching path prefix, so `extension/src/card/` belongs to D1 only, whatever the issue's label says. Claude's reason for the move, "B1 owns `extension/`, so `config.sh` need not change", was wrong: it checked the reviewer's message, not the worker's path rule. The cost was one B1 Bob run; nothing was committed. Bob's two files are stashed in the B1 worker's worktree on Truyen Anh's machine.<br>**Still open:** how #6 continues (back to D1, a change to `config.sh`, or another route) is a new decision. | Le Tuan | `DECIDED` (did not work) |
| D-024 | 2026-11-23 | **Issue #6 (T04) goes back to lane D1, and D1's failure to start on WSL is fixed in PR #60.** Le Tuan chose this after Lok Sang reported in the team chat why the D1 loop would not start.<br>**What changed (16:45Z):** the title, body and labels of #6 are back to their state when D1 claimed it at 2026-11-22T20:11Z: `approved`, `in-progress`, `lane:D1` (`lane:B1` and `needs-human` removed). The worker resumes a claimed issue that has no open pull request, so the D1 loop picks up #6 when it starts. Claude made the change from Le Tuan's GitHub account at his request.<br>**Why D1 did not start:** with `--keep-awake`, the loop exited at once with "Failed to inhibit: Access denied as the requested operation requires interactive authentication". `keep_awake` in `tools/agents/lib.sh` ran `exec systemd-inhibit`, and systemd refused the inhibitor. With `--live`, the loop checks the `gh` login before that step, so logging in to GitHub again could not help. PR #60 makes `--keep-awake` warn instead of stopping the loop. Until it is on `main`, D1 starts without `--keep-awake`, with Windows set to never sleep while plugged in. Why the loop stopped after its 20:11Z claim is still unknown.<br>**Not used:** Bob's B1 attempt, stashed on Truyen Anh's machine. | Le Tuan | `DECIDED` |
| D-025 | 2026-11-23 | **Feature freeze moved from Nov 24 to Nov 28, 2026.** After the end of Nov 28 (ET), the planner approves only issues labeled `fix`, and only `fix` pull requests are allowed (`AGENTS.md` §5). Until then the planner approves in-scope issues as before. The Nov 24 date was the §12 roadmap's recommendation of 2026-10-31, never a §2 decision. IBM's deadline is unchanged: Dec 2, 2026, 5 PM ET. Claude had proposed keeping Nov 24 with a closed finish list until Nov 27 (draft PR #62, closed). | Le Tuan | `DECIDED`; its freeze date `SUPERSEDED by D-032` (2026-11-30) |
| D-026 | 2026-11-23 | **Three one-off exceptions for issue #6 (T04, hover-card skeleton).**<br>**(a) Run limit.** #6 may exceed the three-run rule of `AGENTS.md` §4. The earlier D1 runs passed the lane's tests but failed at `git commit` on the worker's laptop, not at review. This is recorded in #6's body, so the reviewer sees it.<br>**(b) A commit on a lane branch by Claude.** Claude merged `origin/dev` into `D1/T04-hover-card-module-skeleton` (24e93e7), against the rule that only the loop scripts commit on lane branches. The branch had two merge bases with `dev`, so GitHub reported PR #69 as conflicting. The merge had no conflict and added no code.<br>**(c) A second pull request for #6, merged by hand.** PR #64 was merged into `dev` while lane D1 was fixing its border, so the fix came as PR #69. Le Tuan merges PR #69 into `dev` by hand. The reviewer found all eight criteria met and 243 tests passing. Its three findings on head 24e93e7 are process findings, and (a), (b) and this item settle them: the run-limit note in #6's body, Claude's merge commit, and a second PR for one issue.<br>No exception extends to other issues or branches. | Le Tuan | `DECIDED` |
| D-027 | 2026-11-25 | **Planner question 22 answered: how the check endpoints run the pipeline.** Le Tuan chose the B2 planner's recommended option for each of the four parts of question 22 in `BACKLOG PLAN` (#2), so the planner can write the row "run the pipeline in the check endpoints" (Le Tuan's priority row 4 of 2026-11-23). None of the four changes the contract: `kind` and `published_at` are plain strings in `backend/app/schemas.py`.<br>**(a) `SourceDoc.published_at`:** the date read from the fetched page, from `<meta property="article:published_time">`, else from the first `<time datetime>`; an empty string when the page has neither.<br>**(b) `SourceDoc.kind`:** `web_page` for every fetched page, until hop 2 classifies sources.<br>**(c) An unavailable source** (D-017, §5 rule 6): it gets an optional reason on `SourceDoc`, added only through a `contract-change` pull request that a human approves. Until that is merged, an unavailable source gives no source and no finding, so the extension paints nothing.<br>**(d) `POST /checks` runs the pipeline before it answers.** No `pending` status. The extension waits a few seconds, which is enough for the demo.<br>Answered on #2 on 2026-11-25. As the planner's scope fence requires, it takes effect when this row is on `main`. | Le Tuan | `DECIDED` |
| D-028 | 2026-11-28 | **Planner question 25 answered: until the freeze, stage-by-stage progress is one plain "Checking…" state (option (a)).** Le Tuan chose the B2 planner's recommendation for question 25 in `BACKLOG PLAN` (#2). Since D-027 (d), `POST /checks` answers only when every stage is done, so the extension cannot see the stages while it waits, and a display that guessed them from the time would not be honest.<br>**(a) Chosen:** from the press of Check until the answer arrives or the check fails, the page shows one plain "Checking…" state, with no stage names and no guessed timing. No contract change, no new endpoint, and D-027 (d) is unchanged.<br>**Not chosen now:** (b) the backend reports how long each stage took and the extension shows the stages after the answer; (c) a `pending` status with the current stage, which changes D-027 (d) and the contract and needs a human-approved `contract-change` pull request. (c) may come back after the freeze.<br>This picks how to build D-019's accepted "stage-by-stage progress in the UI" and adds no scope, so the planner may write the row before this row is on `main`: the freeze is at the end of 2026-11-28 ET (D-025). Answered on #2 on 2026-11-28. | Le Tuan | `DECIDED`; (a) `SUPERSEDED by D-036 (a)` (stage names) |
| D-029 | 2026-11-28 | **Planner question 16 answered, the provider part: Groq is the model provider for the submission, and no Granite adapter is built for now.** Le Tuan answered in his Claude session on 2026-11-28, about ten hours before the freeze (D-025).<br>**(a)** The submission uses the Groq adapter that development uses (T36, PR #73). Which Groq model is still not chosen (D-016 (a)).<br>**(b)** The Granite adapter accepted in D-019 is not built before the freeze, and its planned A1 row leaves the plan. After the freeze only `fix` issues are approved (D-025), so a Granite adapter would be later work, decided again.<br>**(c)** This supersedes D-016 (c), which kept the submission's provider open, to be chosen by dev-set results with a Granite model in the comparison. That comparison is not run.<br>**(d) The trade-off.** D-016 (c) and the 2026-11-12 proposal (§15) wanted a Granite model because the Technical Execution criterion names IBM technologies. Without it, the product itself runs no IBM model; the IBM technology in the submission is IBM Bob, which wrote the product code.<br>**(e) Still in force:** D-016 (d): until Groq's data terms are read, only `MOCK`, dev and our own fixture posts are sent to it. The rest of question 16, the deployment host and any change to the held-out set, stays `OPEN`.<br>Answered on #2 on 2026-11-28. It removes a planned row and adds no scope, so the planner may act on it before this row is on `main`. | Le Tuan | `DECIDED`; (b) `SUPERSEDED by D-033 (e)` for an optional Granite provider |
| D-030 | 2026-11-29 | **The Groq model for the submission: `openai/gpt-oss-120b`.** Le Tuan chose it in his Claude session on 2026-11-29. It answers the model part that D-029 (a) and D-016 (a) left open. It is the model on which Truyen Anh's browser test runs (reported by his Claude session).<br>**(a)** Each member sets `LLM_MODEL=openai/gpt-oss-120b` in their own backend `.env`. The model id never goes in code or tests (D-016 (b)).<br>**(b) Not checked yet:** Groq's free-tier limits for this model, and Groq's data terms. D-016 (d) still holds.<br>**(c)** gpt-oss is an open-weight model. Its licence (Apache 2.0) is a `HYPOTHESIS` from Claude's memory, not checked; check it before the project page cites it under the Technical Execution criterion's "open source technologies". | Le Tuan | `DECIDED` |
| D-031 | 2026-11-29 | **Planner question 26 answered: which bugs of the browser test of 2026-11-29 become `fix` rows, and the planner may label those rows `fix`.** Le Tuan answered in his Claude session after reading PR #125 (`docs/demo/e2e_report_2026-11-29.md`). Truyen Anh's Claude session ran that test on `dev` at a029030, after the freeze.<br>**(a) Rows named:** all six planned `fix` rows on #2, in the planner's order:<br>• B-01 (B1);<br>• B-03 (A1);<br>• B-02 (B1). Naming it also answers question 18: once the highlights are painted, the content script collapses the page's selection;<br>• B-07 (D1);<br>• B-06 (B1);<br>• B-05 (C1).<br>**(b) B-01 is fixed in the order of findings, as the planner's row says.** Among findings of equal priority, one whose `lost_at_hop` is a string comes first, then the painted order. No colour changes.<br>Truyen Anh's session proposed instead to show the lost-hop sentence in the "Also flagged here" line (lane D1). That is not chosen now, because the storyboard scene (§11, 0:50–1:20) needs the omission finding's own quotes and strip. It may follow if a take shows an omission finding under a finding of another colour.<br>**(c) One more `fix` row, after the six (lane A1).** When a check fails, the backend logs one line: a fixed message, the exception's class name and, for a provider error, the HTTP status number. It never logs post text, a request or response body, or the key (D-006).<br>Why: one check of the run answered 502 with no reason in the log, and a failure during the live demo must be diagnosable. The planner had left this out as not a bug of an accepted feature; Le Tuan counts it as a fix of the error handling of T36 and T43.<br>**(d) Delegation, question 26 (b).** The B2 planner adds `fix` to each issue it writes from a row a member has named on #2, and says so in its approval comment, for example "`fix` added by the B2 planner (D-031)". It never does so for a row no member named. This part is in force once this row is on `main`; until then a member adds `fix` by hand. | Le Tuan | `DECIDED` |
| D-032 | 2026-11-30 | **The feature freeze is reopened until 23:59 ET on 2026-11-30.** Le Tuan reopened it in his Claude session on 2026-11-30. The aim is to build more of the planned scope before the final re-test and video. It replaces the freeze date of D-025 (the end of 2026-11-28 ET); IBM's deadline is unchanged (Dec 2, 5 PM ET).<br>**(a) Until 23:59 ET on 2026-11-30** (2026-12-01T04:59Z), the B2 planner may approve issues without `fix`, but only for rows a member names on #2 for this decision. After that time only `fix` issues and pull requests are allowed again (D-025, `AGENTS.md` §5).<br>**(b) Scope.** A named row must sit inside the scope that §2 already records as `DECIDED`, or come with its own new §2 row. For example, a Granite adapter needs a row that reverses D-029 (b).<br>**(c) Not decided by this row:** which rows, and who writes the code when a lane's Bob has no Bobcoins left. IBM Bob stays the coding worker. Product code written by a Claude session would need its own §2 row and an honest record (`CLAUDE.md`). Each member first reports their remaining Bobcoins. | Le Tuan | `DECIDED` |
| D-033 | 2026-11-30 | **How D-032's work runs tonight.** Lanes move to Brian's and Lok Sang's laptops, Le Tuan's Claude session plans, and Granite returns as an optional provider. Le Tuan decided this in his Claude session on 2026-11-30, after Lok Sang reported 35 Bobcoins left and Brian 39.08 of 50 (Bob Shell `/status`). Le Tuan and Truyen Anh cannot keep their laptops running tonight, and Truyen Anh's Claude Max ends at 10 PM ET.<br>**(a) Lanes, until 23:59 ET.**<br>• Brian's laptop runs lanes A1 and C1, and Lok Sang's runs B1 and D1, each on its owner's Bobcoins.<br>• Both apply a local, uncommitted edit to `tools/agents/config.sh`: A1's login becomes `brian-chin22`, B1's becomes `thehonoured1`, and `REVIEWER_LOGINS` adds `thehonoured1`. They undo it after the freeze.<br>• Le Tuan and Truyen Anh run no loop tonight.<br>**(b) Review.** Lok Sang's laptop runs `reviewer_loop.sh` with Lok Sang's own Claude Code or Codex. It merges PASS pull requests into `dev`, as before.<br>**(c) Planning, delegated.** The B2 planner is offline, so Le Tuan's Claude session writes tonight's issues from the rows in (d).<br>• A fresh subagent checks each issue against the planner's checklist.<br>• Le Tuan's session labels each checked issue `approved`, by Le Tuan's delegation (as D-010 did for source selection). Each approval comment says so.<br>**(d) Rows, by priority:**<br>• B-06 (#130), unblocked by removing its `needs-human` label;<br>• a status line after each check (B1);<br>• a fixture post whose source page is missing, for the "Source unavailable" scene (C1);<br>• a Granite provider through a local Ollama server (A1);<br>• Granite Guardian as an optional second groundedness check, off by default (A1).<br>If time allows: PDF source text with `pypdf` instead of Docling (A1), a backend Dockerfile (A1), and Chrome Web Store packaging (B1).<br>**(e) Granite.** This reverses D-029 (b) for an optional provider only. Groq and `openai/gpt-oss-120b` stay the default (D-029 (a), D-030). D-016 (d) still holds.<br>**(f) A safety tag.** `demo-safe-2026-11-30` marks `dev` at bfbf93e, with B-01 fixed. If tonight's work breaks something, the video can be recorded from this known-good commit. | Le Tuan | `DECIDED` |
| D-034 | 2026-11-30 | **The feature freeze is extended for T72 (#152) only, until it merges into `dev`.** Le Tuan decided at 23:38 ET in his Claude session: "cứ dời cho đến khi nào xong, không bỏ" ("keep moving it until it is done; do not drop it"). No other row is reopened. Granite Guardian (T73, T74) is not covered. T72 merged at 23:45 ET (PR #157), before 23:59 ET, so the extension was not needed. Since then only `fix` work is allowed (D-025, D-032). | Le Tuan | `DECIDED` |
| D-035 | 2026-12-02 | **The deadline is December 10, 2026, 5:00 PM ET, and the feature freeze is reopened.**<br>**(a) The deadline** is `VERIFIED` (2026-12-01, Le Tuan's Claude session):<br>• the current Official Rules, §4 ("ends on December 10, 2026") and §5 ("All entries must be received by 5:00 PM Eastern Time (ET) on December 10");<br>• the Event Page ("December 10, 2026 at 5:00 PM EST").<br>The December 2 date in §3 came from an older rules PDF that the page still links in its body. §3 is updated.<br>**(b) The freeze is reopened.** Le Tuan decided it in his Claude session on 2026-12-02 ("Yes, reopen"), for a recorded session in which all four lanes run IBM Bob on issues written by Le Tuan's session, with Truyen Anh's reviewer loop.<br>• The planner, or Le Tuan's session in its place (as D-033 (c)), may approve issues without `fix` for rows a member names on #2 for D-035.<br>• The new freeze date is `OPEN`. Claude recommends the end of Dec 8 ET, which leaves two days for the video and the project page.<br>**(c) Not decided by this row:** whether any of the Claude-written night branch `night/claude-2026-12-01` (PR #160) is merged, or rebuilt by Bob from it. See §15, 2026-12-02. | Le Tuan | `DECIDED` |
| D-036 | 2026-12-02 | **The Claude-written night branch is accepted, and the rules it broke are relaxed.** Le Tuan decided this in his Claude session, after reading the review of PR #160: "merge it, and I allow the rules that Truyen Anh's Claude broke; update and relax them so that what Claude did is legitimate". He also set a principle: rules must not limit the project's chance to win.<br>**(a) PR #160 is merged into `dev`** (03c671e, by Le Tuan's account at his request). Its product decisions are accepted:<br>• the backend may say `supported`, which brings Mint;<br>• an unverified quote is repaired where the words exist;<br>• "Checking…" names its stage, which supersedes D-028 (a);<br>• Coral needs a confirmed different number;<br>• Lavender follows the source's date;<br>• background checks are allowed, off by default.<br>**(b) Claude may write product code when a team member asks.** Every such change is recorded in `BOB_LOG.md` the same day and labelled in its commits. IBM Bob stays the main author, because the competition requires "developed primarily using IBM Bob". The project page says which parts Claude wrote.<br>**(c) A Claude session may open public web pages, social platforms included, when a team member asks**, to test or demo the product.<br>• Not allowed: bulk scraping, platform APIs, logging in with a member's personal account, and posting.<br>• A CAPTCHA or bot check is never solved or worked around.<br>• D-006 (a), the frozen Reddit pilot data, stays.<br>• IBM Bob workers keep the old rule (`AGENTS.md` §2.9).<br>**(d) Public pages that a member selects** may be checked through the configured provider for tests and demos. This supersedes D-016 (d).<br>**(e) A team member may merge into `dev` by hand.** Then they close the PR's issue at once, so that no worker resumes it.<br>**(f) Principle: the rules serve the project.** When a rule would block something that clearly helps the project win, an agent does not just refuse. It names the rule and asks Le Tuan to review it. Le Tuan decides, and the Journal records the change.<br>**(g) Still binding, because they are not the team's to relax:**<br>• the competition rules: "developed primarily using IBM Bob", English, the deadline, and §10 (only materials clear of third-party rights). Showing a real person's post in the submission therefore needs Le Tuan's review first;<br>• the terms of Groq and of the platforms;<br>• no secrets in the repo. | Le Tuan | `DECIDED` |
| D-037 | 2026-12-05 | **Real posts: the product is tested on X and Reddit, and a real Reddit post may be shown in the submission video.** Le Tuan decided this in his Claude session.<br>• Asked whether a real person's Reddit post may be shown in the video, after the §10 point of D-036 (g), he answered "Có" (yes).<br>• He then said that testing on X and Reddit is mandatory, and that the fictional fixture alone is not enough.<br>**(a)** Before the video, the extension is tested on real posts on X and on Reddit, in real Google Chrome, by members signed in with their own accounts. An agent never signs in with a member's account (D-036 (c)).<br>**(b)** A real Reddit post may appear in the video and on the project page. Le Tuan accepted the rules §10 risk.<br>• Keep the poster's name and avatar out of the frame.<br>• Say on screen that the result is an automated comparison with one source, not a verdict on the post or its author.<br>• Showing an X post is treated the same way unless Le Tuan says otherwise.<br>**(c)** Real posts and their linked pages may go through the configured provider (D-036 (d)). The backend still stores no post text (D-006 (e)). | Le Tuan | `DECIDED` |
| D-038 | 2026-12-08 | **Source search for posts without a link goes into the Dec 10 build as a narrow slice. The feature freeze is 12:00 ET on Wednesday, Dec 9.**<br><br>**How it was decided.** Le Tuan decided it in his Claude session on 2026-12-08, after all four members reported their Bobcoins from Bob Shell `/status`: Le Tuan 7.82, Lok Sang 31, Truyen Anh 7, Brian 15. That makes about 61 in all, above the ~36 the plan needs. His words were "Bắt đầu chia việc đi" ("start dividing the work") and, for the freeze, "Yes, noon Dec 9". This accepts the plan his session proposed on 2026-12-06. The design is `docs/research/source_discovery_2026-12-06.md` (PR #163): §3, and the must-haves of §5.<br><br>**(a) Scope.**<br>• Only the must-haves: the contract H0 (PR #165, merged into `dev` on 2026-12-08) and fifteen lane issues: #170 to #176 and #178 in A1, #179 to #184 in B1, and #177 in D1. The rows are named on #2.<br>• All of it sits behind a start-up flag that only the last B1 issue turns on.<br>• The four fixes from the real-page test (D-037), #166 to #169, run first.<br>• If the last A1, B1 and D1 issues are not on `dev` by the freeze, the build ships without the feature, and the paste prompt stays as today.<br>• This sets the freeze date that D-035 (b) left `OPEN`.<br>• Le Tuan waived the planner's limits for these nineteen issues (`prompts/agent_workflow/planner_b2.md` §6: at most 3 approved issues waiting per lane, at most 12 open approved issues in total), so they could all be approved on Dec 8. His words were "Duyệt nốt 12" ("approve the remaining 12"). The `Blocked by:` lines keep the order.<br><br>**(b) A source the reader picks may be compared and shown,** although the post never linked it. It is a distinct kind of evidence:<br>• an origin line instead of a chain;<br>• never `post_link`;<br>• never picked automatically.<br>The contract edge is `{"from": "reader", "basis": "search_pick"}`. This extends:<br>• Journal §0 ("only along links we can actually observe");<br>• D-018 (d). That rule said: no link → the paste prompt. Now: no link → search and pick, with the paste prompt as the fallback.<br><br>**(c) Query words go to OpenAlex,** a new third party: 3 to 8 words derived from the selected text, never the full post. We log and store none of them. The README's privacy line names OpenAlex. This relaxes D-006 for this purpose only.<br><br>**(d) The search API is OpenAlex,** for both search and the DOI lookup. §1 "Search API" was `OPEN`. The content class widens to "posts that cite a study, with or without a link".<br><br>**(e) The contract** was drafted by Le Tuan's Claude session (D-036 (b)) and approved and merged by Le Tuan.<br><br>**(f) The OpenAlex key** is optional. Le Tuan registers a free key himself and keeps it only in `backend/.env`.<br><br>**(g) The search starts automatically** when Check finds no link. There is no extra button.<br><br>**(h) Not in this slice:**<br>• the report's two-sentence quote cap, because it would leave findings with an empty quote, which the card cannot show;<br>• PubMed and PMC full text;<br>• the news-article hop;<br>• libkey.io links;<br>• library logins. | Le Tuan | `DECIDED`; its freeze date `SUPERSEDED by D-040` |
| D-039 | 2026-12-09 | **The run limit per issue is `MAX_ATTEMPTS` (four), and a run number alone never blocks a passing PR. Three PRs that only the old three-run rule held back are merged into `dev` by hand.** Le Tuan decided this in his Claude session after its night workflow check ("Gộp + sửa luật", "merge and fix the rule"). It answers the run-limit question in the 2026-12-08 entry (D-036 (f)).<br>**(a) The rule,** `AGENTS.md` §4 on `dev` (PR #199):<br>• three failed review rounds on one PR still end in `needs-human`;<br>• the worker loop parks an issue after `MAX_ATTEMPTS` Bob runs (four, `tools/agents/config.sh`) that did not get it through review;<br>• a run number alone is never a reason for `NEEDS-HUMAN`.<br>`config.sh` is unchanged, since every laptop has local edits in it. `HUMAN.md` §11 records the change. It reaches `main` with the next `dev` → `main` PR.<br>**(b) Hand merges into `dev` (D-036 (e)),** from Le Tuan's account through his session, at 09:56 ET: #197 (T80, issue #170), #198 (T81, #171) and #192 (T86a, #180). Their issues were closed at once. The reviewer had marked each `NEEDS-HUMAN` for its run number alone.<br>**(c) An accepted gap in #198.** Its two failing-searcher tests do not assert the logger name `app.sources`; the code does log there. It was not fixed.<br>**Why:** lane A1 held two open PRs (`MAX_OPEN_PRS=2`), so it could start none of its six remaining issues, and B1's #181 waited for #180. The freeze is 12:00 ET on Dec 9 (D-038). | Le Tuan | `DECIDED` |
| D-040 | 2026-12-09 | **The feature freeze moves from 12:00 ET to the end of the source-search slice, and at the latest 23:59 ET on Dec 9.** Le Tuan decided this in his Claude session at about 11:15 ET: "dời freeze cho tới khi xong hết, miễn trong ngày hôm nay" ("move the freeze until everything is done, as long as it is within today").<br>**(a)** The freeze comes when #184 (T91, which turns the feature on) is merged into `dev`, or at 23:59 ET on 2026-12-09 (2026-12-10T04:59Z), whichever comes first. Until then, the issues that D-038 (a) named run as approved. This decision adds no row.<br>**(b)** If #184 is not on `dev` by 23:59 ET, the build ships without the feature, and the paste prompt stays (D-038 (a), unchanged).<br>**(c) Why:** at 10:07 ET the A1 loop had claimed nothing since the merges of D-039 (b). Six A1 issues were left (#172 to #176, #178), then #184; they could not be done by noon.<br>**(d) Unchanged:** the deadline, Dec 10, 5:00 PM ET (D-035). The video and the project page get the time between the freeze and the deadline. | Le Tuan | `DECIDED`; its latest time `SUPERSEDED by D-041` |
| D-041 | 2026-12-09 | **The feature freeze may wait until 12:00 ET on Thursday, Dec 10, after the IBM Bob outage.** Le Tuan decided this in his Claude session at about 11:40 ET ("hãy dời freeze cho tới 12h trưa mai", "move the freeze to noon tomorrow"), after he received an organizers' message.<br>**(a) The freeze** comes when #184 (T91) is merged into `dev`, or at 12:00 ET on 2026-12-10 (17:00Z), whichever comes first. The rest of D-040 stands.<br>**(b) The message, as Le Tuan pasted it:**<br>• IBM Bob's US instance is restored after an outage;<br>• Bob Shell needs new API keys, since keys issued before the disruption no longer work;<br>• the submission deadline is extended to Friday, Dec 11, 12 PM PT / 3 PM ET.<br>**(c) The extension is not `VERIFIED`.** The event page, read at about 11:40 ET, shows no December deadline: it describes a July to September 2026 challenge. The rules PDF it links could not be read as text. Until the extension is confirmed in writing (the official rules or an organizer email), the deadline of record stays Dec 10, 5:00 PM ET (D-035). A freeze at noon on Dec 10 would then leave five hours for the video and the project page.<br>**(d) The outage explains lane A1.** Its loop on Lok Sang's laptop claimed #172 at 11:23 ET, and Bob stopped at once with a quota or sign-in error. Each member who runs Bob Shell creates a new key and puts it where the loop reads it. Key setup is human-only (`CLAUDE.md`). | Le Tuan | `DECIDED`; its latest time `SUPERSEDED by D-042` |
| D-042 | 2026-12-10 | **The deadline is Friday, Dec 11, 3:00 PM ET, and the feature freeze moves to tonight.** Le Tuan decided this in his Claude session at about 10:15 ET on Dec 10. He answered "Đã xác nhận" ("confirmed") when the session asked whether the extension had been confirmed in writing.<br>**(a) The deadline:** Friday 2026-12-11, 12 PM PT / 3:00 PM ET, as in the organizers' message of D-041 (b). Le Tuan confirmed it in writing; the document is not linked here, and Claude has not seen it. It replaces D-035's Dec 10, 5:00 PM ET for planning.<br>**(b) The freeze** comes when #184 (T91) is merged into `dev`, or at 23:59 ET on 2026-12-10, whichever comes first. The session had proposed "tonight"; the exact 23:59 ET is its reading, which Le Tuan may change. If #184 is not on `dev` by then, the build ships without the feature (D-038 (a)).<br>**(c) Who writes the code.** IBM Bob first: Lok Sang's A1 loop ran #174 at 20:16 ET on Dec 9.<br>• #172 is still parked. Lok Sang sets its attempt count on his laptop to 0 before anyone removes `needs-human`; otherwise his loop parks it again at once.<br>• The Claude backup (`prompts/agent_workflow/claude_backup_worker_v1.md`, PR #203) starts only with its own row.<br>• `RECOMMENDED` (Claude): if #172 is not merged by 16:00 ET, Le Tuan decides then whether to start it.<br>**(d) Why:** #172 has been parked since 12:56 ET on Dec 9, so the five issues behind it waited all night. At 10:11 ET six issues were left, five of them in a chain: about 1.5 to 2.5 hours of work, which cannot finish by noon. | Le Tuan | `DECIDED`; (c)'s 16:00 ET `RECOMMENDED` |
| D-043 | 2026-12-11 | **All agent loops stop. Tonight Claude Code on Truyen Anh's laptop makes the remaining fixes and the UI polish on one night branch, and tests the extension itself. Le Tuan tests the result on that laptop at 07:30 ET.** Le Tuan decided this in his Claude session at about 00:00 ET on Dec 11, after his real-page test found that a check against a picked study gave 0 claims (§15).<br>**(a) The loops.**<br>• The IBM Bob worker loops (A1 Lok Sang, B1 Brian, C1 and D1 Le Tuan) and Truyen Anh's reviewer loop stop.<br>• Lok Sang and Brian were asleep, so their loops may still poll GitHub. To make sure they find no work, Le Tuan's session removed `approved` from #148 and #150, the only issues a loop could still take.<br>• `approved` is added again only on Le Tuan's word.<br>**(b) The night branch.** Truyen Anh's Claude Code works on `night/claude-2026-12-11` by `prompts/agent_workflow/claude_overnight_v1.md`, which Le Tuan's session wrote. The work:<br>• the fix for claims when the reader picked the source;<br>• a full self-test;<br>• the UI polish to the prompt's design language "Ink & Marker": the icon, the Check toolbar, the source panel and highlights on dark pages.<br>It never merges. Le Tuan merges after his test (D-036 (e)).<br>**(c) The live-test exception, for this night only.** It is an exception to D-006 (d) and D-037 (a). The session may test the extension through computer use on the five posts Le Tuan listed, and only those, in Truyen Anh's Brave.<br>• Truyen Anh signed in beforehand with two secondary accounts that he allowed for this. Le Tuan accepted the risk that X or Reddit flags them.<br>• The test is read-only. The session never signs in, posts, likes, follows or messages.<br>• It stops at any CAPTCHA, bot check or login wall, and never works around one.<br>• Screenshots and post text stay on the laptop, outside the repo.<br>**(d) Honesty.**<br>• `BOB_LOG.md` records Claude's share (D-036 (b)).<br>• No co-author trailers are added, and nothing implies that IBM Bob wrote the night's changes.<br>• The competition rule "developed primarily using IBM Bob" stays binding (D-036 (g)). | Le Tuan | `DECIDED` |
| D-044 | 2026-12-11 | **The submission morning: the page is published by 10:45 ET, and Claude Code on Truyen Anh's laptop makes the assets, the slides and the video.** Le Tuan decided this in his Claude session at about 01:30 ET on Dec 11. He has a final exam at 11:00 ET.<br>**(a) The plan.** `prompts/agent_workflow/claude_submission_v1.md`, on branch `prompts/submission-2026-12-11`. Claude makes:<br>• the asset set in the banner's style, with the new logo and Brian Chin added;<br>• the README;<br>• the slides;<br>• a terminal teleprompter that records the voice-over;<br>• the cut Bob clips;<br>• the video and the page texts.<br>Le Tuan merges, uploads and publishes.<br>**(b) The voice-over is Le Tuan's own voice,** never a synthetic one.<br>**(c) Browser control** (corrected at about 02:00 ET; the night report shows that desktop computer use does not exist on Linux). Last night Truyen Anh chose Claude in Chrome in his Brave, and the morning follows that choice. It is read-only and may be used for the X posts only, because the tool refuses reddit.com. The Reddit footage comes from Le Tuan's own test, which is screen-recorded. The whole morning, Le Tuan's test included, uses at most 8 live checks and 3 live searches.<br>**(d) The pitch.** The video and slides follow Le Tuan's pitch style: warm, plain words, no numbers in the video, and the vision worded as the future. Nothing unbuilt is shown as built. | Le Tuan | `DECIDED` |
| D-045 | 2026-12-11 | **The product is renamed SourceMark** (capital M, as Le Tuan wrote it at about 02:25 ET). Le Tuan decided this in his Claude session at about 02:10 ET on Dec 11, before the new assets were made.<br>**(a) What changes.** Everything a reader sees:<br>• the extension's display strings: the manifest name and tooltip, the context menu, the copied note's footer and the API title (task T2b of `claude_submission_v1.md` v1.2, with its tests);<br>• the README, the banner, the logo caption, the slides and the video;<br>• the project page's name.<br>**(b) What keeps the old name.** Records: this Journal, `BOB_LOG.md`, `bob_log/`, `docs/demo/` and `docs/handoff/`. The repository and folder names do not change either.<br>**(c) Not checked.** Whether another product already uses the name was not checked. | Le Tuan | `DECIDED` |

---

## 3. Verified competition facts

Source: [Official Rules PDF](https://res.cloudinary.com/ideation/image/upload/q_100,f_pdf,dpr_auto/id-ai-builders-ch-2b8138/k1oxs4lhvebv8a8awv7n), titled "[FINAL] AI Builders Challenge - North America Official Rules". Read 2026-10-30. Rules may be amended during the contest (§9 of the rules), so re-check the Event Platform before relying on these.

### Dates and registration (`VERIFIED`)

- **Contest Period:** 2026-11-02 to **2026-12-10**. Entries are due by **5:00 PM ET on December 10** (current rules §4–5, `VERIFIED` 2026-12-01; see D-035). On 2026-12-09 Le Tuan received an organizers' message that extends the deadline to **Friday, December 11, 12 PM PT / 3 PM ET**, after an IBM Bob outage. On 2026-12-10 Le Tuan confirmed it in writing (D-042 (a)); the document is not linked here. The team plans for Friday, December 11, 3:00 PM ET. An older rules PDF, read on 2026-10-30, said December 2. That PDF is still linked from the Event Page's body; the footer's "Official Rules" link and the page's own text say December 10.
- **Registration:** "Individuals must complete registration on the Event Platform during the Contest Period. You must register individually." So each member registers from Nov 2 onward.
- **Team rules:** teams have 1–5 participants, and nobody can be on more than one team. One submission per individual. The submission must be in English.

### Submission requirements (rules §5, `VERIFIED`)

- "A functioning prototype or proof of concept developed primarily using IBM Bob."
- A published project page that includes:
  - the problem;
  - the AI/technical approach "and how you used IBM Bob";
  - a **3-minute max** video;
  - presentation slides;
  - all team member details;
  - SkillsBuild certificates for **every** team member.
- A repository link is **not** listed as required.

### Judging (rules §6, `VERIFIED`)

There are four criteria. Each judge scores each criterion **1–5**, for a maximum of 20, so the criteria carry **equal weight**:

- **Technical Execution** — "Effective use of IBM and open source technologies, with a functional and well-structured solution."
- **Innovation** — "Creativity, originality, and unique application of AI."
- **Challenge Fit** — "Relevance to the challenge and ability to address real-world problems."
- **Implementation & Feasibility** — "Practicality, scalability, and potential for real-world use."

Scores are never made public.

### Prizes (rules §7, `VERIFIED`)

- The pool is $15,000: 1st $10,000, Runner-up $3,000, Best AI for Good Project $1,000, Best Wildcard Solution $1,000.
- There is no Business-specific prize.
- Whether one project can win more than one prize is **not addressed**.

### Prior work and IP

- **Pre-existing code is not addressed** in the rules. Because the prototype must be "developed primarily using IBM Bob", we recommend writing **no product code before Bob access**. Planning, the labeling guideline, schema design, UI design and manual dataset collection are fine.
- **IP** (rules §10): use only materials "clear of any intellectual property or other third party rights". For the demo this means:
  - do not show other people's real posts or copyrighted article screenshots casually;
  - do not use Facebook logos or branding in our feed page.
- **Not confidential** (rules §10): "Solutions are not confidential", and IBM may work on similar ideas. Anything we put on the project page is effectively public. With mentors, share only what is needed.

### Eligibility (rules §3)

- Rule text (`VERIFIED`): the entrant must be "a student enrolled at an institution of higher education", 18+, and "a legal resident of the United States of America OR Canada (excluding the province of Quebec)". They must also be eligible under the [BeMyApp Eligibility Policy](https://eligibility.bemyapp.com/), last updated May 24, 2022.
- **"Legal resident" is not defined** in either document. Prize payment may require a W-9 or **W-8BEN** (rules §8). That hints the organizers expect non-US tax filers, but it is an inference, not an answer.
- **Action:** ask BeMyApp in writing at logistics@bemyapp.com. Each member must check their own eligibility.

### IBM Bob (`VERIFIED` from [docs](https://bob.ibm.com/docs/ide), 2026-10-30)

- Bob is an IDE with Agent, Plan and Ask [modes](https://bob.ibm.com/docs/ide/features/modes), plus a terminal variant (Bob Shell).
- It has per-task [rollback snapshots](https://bob.ibm.com/docs/ide/features/rollback) and supports MCP, rules and skills.
- It runs on Linux (Debian package listed), Windows and macOS.
- [Bobalytics](https://bob.ibm.com/docs/ide/features/bobalytics), which reports "Bob factor" (the % of committed lines Bob created), is **Enterprise-only**. On the trial we must keep our own record of Bob's contribution (see §12.3).
- From Codex T7 (`VERIFIED` 2026-10-31; see `docs/research/ibm_bob.md`):
  - The trial is 30 days with 50 Bobcoins; usage per action varies.
  - No full chat or task export was found, and unpinned task history is deleted after 30 days idle. Copy key Bob outputs into `BOB_LOG.md` as you go.
  - Bob loads a workspace `AGENTS.md` by default, so it will follow our `AGENTS.md` → `CLAUDE.md` rules.

---

## 4. Product vision (Le Tuan's core idea — preserve)

People browsing social media encounter several kinds of problem content:

- misleading posts;
- claims stripped of their conditions;
- old information presented as current;
- scam-like ads.

The extension annotates content **where the user is already reading it**.

**Core interaction loop.** Read a post → notice a precise highlight → hover → understand exactly what is supported, contradicted, missing or uncertain → open the evidence if desired.

**Design principles** (Le Tuan's preferences, `DECIDED`):

- A strong first visual impression, then real working functionality and technical substance.
- Flat, restrained colours with **no gradients**. Pastel inline highlights, readable text, subtle borders and shadows.
- A familiar social-feed layout, not a generic analytics dashboard.
- The hover card sits near the pointer, anchored to the phrase, and never covers it.
- Colour is always paired with an icon and status text.
- **No fake live results, no fabricated citations.**
- The original post must stay distinguishable from our annotations. We never silently rewrite it.
- This is not "paste text into a chatbot". A paste box is acceptable only as a dev harness or fallback.

**Earlier "wow" features**, now mapped onto the MVP:

- **A. Pinpoint the exact distortion.** Span-level typed findings (§5).
- **B. Path of information.** `ProvenanceEdge` and `lost_at_hop` (§10), built only from observed links or DOIs.
- **C. Collapse repeated reporting** ("6 articles → 1 original"). Stretch goal, and only via observed links or attributions.
- **D. Restore missing context.** Context notes on omission findings (§5).

---

## 5. Framing and label system

### Reframe (`RECOMMENDED`, endorsed)

The system answers **"Where does this post differ from the source it relies on?"**, not "Is this post true?".

The output is a **pair of quotations side by side** plus a difference type, for example `"prevents"` ↔ `"was associated with a lower incidence of"`. The reader can verify it in seconds, so authority moves from the model to the evidence pair. The model can still be wrong, for instance by picking the wrong source sentence or misreading it, but its mistakes are **visible**.

### Two-layer labels

**Layer 1 — highlight colour.** This describes the relation between one post span and one source, not universal truth.

| Colour | Label (UI copy) | Meaning | Example finding types |
|---|---|---|---|
| Mint | Matches source | The source says the equivalent | — |
| Amber | Changed from source | The source differs in degree, scope or conditions | `scope_broadened`, `certainty_strengthened`, `causality_strengthened`, `condition_omitted`, `population_omitted`, `quantity_altered` |
| Coral | Contradicts source | The source **explicitly** states something incompatible | `quantity_contradicted`, `population_contradicted`, `direction_contradicted`, `fact_contradicted` |
| Lavender | Time mismatch | A source date makes the "current" framing wrong | `stale_presented_as_new`, `superseded_presented_as_current` |
| Slate | Not found in source | Not in the source, or the source is inaccessible | no judgment made |

The full v0 type list (6 Amber, 4 Coral, 2 Lavender, 2 Slate), verdict rules, span rules and edge cases are in [`docs/labeling_guideline_v0.md`](docs/labeling_guideline_v0.md) (`RECOMMENDED`, awaiting team review).

**Layer 2 — claim verdict.** Shown in the card: `supported`, `contradicted`, `not_established` or `conflicting`. It always states which source(s) it is relative to.

### Policy rules

1. **Coral requires an explicit source statement.** If the conflict is only implied (e.g. "every international student" vs "selected applicants"), it is Amber with type `scope_broadened`. False accusations are the most costly error.
2. **Several flags on one span.** The colour follows the priority Coral > Amber > Lavender > Slate > Mint, and the card lists every flag.
3. **Omissions have no span.** If a post drops "in mice", there is no text to highlight. Anchor the finding to the affected phrase (the subject, outcome or verb) and show a context-restoration note, e.g. "Study population: mice."
4. **No numeric truth scores.** No "72% true". Show the evidence basis instead, e.g. "1 source: study abstract, retrieved 2026-11-10".
5. **Lack of evidence is not falsity.** A source containing a claim does not prove it. "Official" means authority for a specific fact, not immunity from error.
6. **No authority without inspection.** If a source is paywalled or unreachable, show Slate ("Source unavailable — not judged").

---

## 6. Assessment against the judging criteria (Claude, 2026-10-30)

**Technical Execution.**
- **Risk:** looking like "an extension that calls an LLM and colours text".
- **Where the points come from:** the non-LLM parts, namely exact DOM span anchoring, verbatim quote verification, link-based provenance, and measured results.
- **IBM levers** (use only if measured to help):
  - [Docling](https://arxiv.org/abs/2408.09869) (IBM Research, MIT licence) for HTML/PDF source extraction.
  - [Granite Guardian](https://arxiv.org/abs/2412.07724) groundedness detection as a secondary check.
  - A Granite model on watsonx.ai as an LLM candidate.

**Innovation.**
- "AI fact-check + coloured highlights + sources" is **not novel**. Factiverse already highlights claims.
- **What could be novel** (`HYPOTHESIS`): a typed, phrase-level diff between a post and the source it cites, plus showing *which hop* dropped a condition.
- Research confirms this is a real and hard problem:
  - [Wührl et al., Findings of ACL 2024](https://arxiv.org/abs/2402.12431) annotated 1,600 finding pairs (paper ↔ news/tweets) for causal claim strength, certainty, generality and sensationalism. They found **few-shot LLM prompting underperformed fine-tuned task-specific models**.
  - [SPICED, EMNLP 2022](https://aclanthology.org/2022.emnlp-main.117) has 6,000 finding pairs with an information-matching score.
- This cuts both ways. It validates the problem, but warns that prompting alone may give mediocre accuracy. Those were 2024 models; current models must be measured.

**Challenge Fit.**
- AI for Good fits (health and science misinformation).
- **Weakness:** "people reading social media" is too broad. We need one concrete user making one concrete decision, e.g. "should I believe or share this health post?"

**Implementation & Feasibility.**
- Open-web verification of arbitrary claims in four weeks is **not feasible** at trustworthy quality.
- A narrow scope with measured latency and cost per check **is** feasible, and that is exactly what this criterion asks for.

---

## 7. Biggest risks and the smallest experiment for each

**R0 — Eligibility (non-technical, potentially fatal).**
Email BeMyApp now (see `HUMAN_TODO.md`). Each member checks their own status.

**R1 — Can we get the right source text?**
If a post has no link, or the link is paywalled, everything falls back to Slate.
- **Experiment (no code, allowed before kickoff):** manually collect ~36 posts (12 per member) in the domain into a shared spreadsheet. For each post, record:
  - whether it has a link;
  - whether the link is reachable or paywalled;
  - whether that page contains the underlying finding sentence;
  - whether it links onward to a primary source (DOI or press release).
- **Metric:** the % of posts where a human can find the source sentence within 2 hops.
- **Threshold** (judgment, not a standard): below ~50%, change the content class or add a search fallback.
- **Protocol v1 (hybrid, D-004):**
  - Humans capture ~12 seed posts each, about 30 minutes, by hand.
  - An agent runs [`prompts/r1_enrichment_agent.md`](prompts/r1_enrichment_agent.md) to follow links, fetch metadata, extract and mechanically verify quotes, and compute metrics.
  - Humans audit a 20% sample.
  - Details: [`data/r1/README.md`](data/r1/README.md).
- **Update (D-005):** Codex captures 36 Reddit seeds itself (`seeds_CX.csv`), using the fixed frame in [`prompts/phase0_codex_agent.md`](prompts/phase0_codex_agent.md) T3. That makes the R1 sample Reddit-only and logged-out. Human seeds from X or Facebook stay optional, for platform diversity.

**R2 — Is the span-level diff accurate, and does it avoid false alarms?**
- **Experiment:** 20 hand-labeled (post, source passage) dev pairs, including **6–8 faithful paraphrases** as hard negatives. Run one prompt with structured output.
- **Metrics:** precision per finding type, false-alarm rate on faithful pairs, % of source quotes that match verbatim, latency per stage.
- **Gate:** if false alarms are high, narrow the taxonomy before building the UI.

**R3 — Anchoring and hover on a real page.**
Feeds re-render, "See more" expands text, and the DOM nests deeply.
- **Experiment (1-day spike):** given character offsets, paint highlights with the [CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API). It does not mutate the site's DOM, which matters for React feeds. Detect hover by hit-testing `caretPositionFromPoint` against our `Range`s.
- **Note:** `::highlight()` supports only a few properties (background and text colour, text-decoration). It has **no borders**. A subtle border needs an overlay drawn from `Range.getClientRects()`.
- **Pass:** correct spans on 20/20 fixture posts, surviving scroll and expand.

---

## 8. MVP scope

**One sentence (updated by D-006).** The user **selects** the text of one post that cites a scientific or health finding, then clicks Check. The extension:
- compares the post with the page it links to (hop 1);
- highlights the phrases that differ;
- shows the chain post → article → study as metadata, along observed links and DOIs only.

R1 found a comparable hop-1 sentence for ~79% of posts. Study text was readable for only ~17%.

**Why this domain** (D-001):
- The source chain is often observable through links and DOIs. Structured metadata is available from Crossref, OpenAlex and PubMed, though their terms and rate limits still need checking.
- The distortion taxonomy has a research basis (causality, certainty, generality, sensationalism), so our labels are defensible.
- Public datasets exist for an independent evaluation:
  - SPICED is MIT-licensed per its [HF card](https://huggingface.co/datasets/copenlu/spiced).
  - The [Wührl et al. dataset](https://www.uni-bamberg.de/en/nlproc/resources/sciencecommdistortion/) licence still needs checking.
- The AI for Good impact is clear.
- **Constraint:** we say what the study says. We give **no medical advice**.

**Trade-off vs scholarship/job ads.**
- Ads are closer to students and testers are easier to recruit.
- But ads usually carry no source link, calling something a "scam" is risky, and there is no dataset.
- The same "diff the post against the official page" pipeline can serve scholarship ads in v2.

**Platform and interaction** (`DECIDED`, D-006, 2026-11-01).

**Selection-first.**
- The user selects post text. A floating "Check" button appears, or the user uses the context menu.
- The extension anchors to the selection's `Range`, which gives exact character anchoring with no platform DOM selectors.
- **Source link:** the nearest external `<a href>` in the selection's container. If there is none, the extension asks the user to paste or confirm the link.

**Demo stage.**
- **(a) Our own fixture feed page.** Social-feed look, no Facebook branding. Posts are written by us and link to real low-rights sources. On our own page a per-post "Check" button is allowed. It serves as the dev environment, the regression tests and the video's opening scene, and the video must say clearly that it is a test page.
- **(b) A live "works anywhere" moment.** Selection mode on a real public page.

**Why not a platform adapter** (`VERIFIED` policy facts, `docs/research/platform_policies.md`):
- Reddit's Responsible Builder Policy says research with Reddit data outside its RFR program violates the policy.
- Reddit's User Agreement bars collection "by any means (automated or otherwise)".
- X bans scraping.
- None of them addresses a user-initiated extension, but **user-selected, transiently processed text** is the most defensible position.

**Platform-specific one-click adapters** are post-MVP and need their own policy review. For reference, the Reddit DOM (checked while signed in) exposes `shreddit-post[content-href|post-title|created-timestamp|permalink]`.

**Trade-offs we accept:**
- one extra gesture (selecting text);
- less reliable link discovery than an adapter.

**Pitch line:** "Works wherever you read — no platform API, no scraping, only what you choose to check."

**Out of MVP scope:**
- automatic feed checking;
- images, OCR, video;
- multiple platforms;
- "N articles → 1 origin" (stretch goal);
- Vietnamese or other languages (a possible later differentiator, `HYPOTHESIS`);
- fine-tuning.

---

## 9. Architecture (`RECOMMENDED`)

```
Content script ──PostSnapshot──▶ Service worker ──POST /checks──▶ FastAPI + SQLite
 (selection handler, anchoring,  (network relay, no secrets,     in-process job runner,
  hover card in Shadow DOM)        state in chrome.storage.session) docs cache, results
       ▲                                  │ poll GET /checks/{id}
       └──────────── Annotation ◀─────────┘
```

### Backend pipeline

Each stage is a pure function with Pydantic I/O.

| # | Stage | Input → output | Notes |
|---|---|---|---|
| 1 | `resolve_sources` | PostSnapshot → SourceDoc[] + ProvenanceEdge[] | httpx + Docling or trafilatura (compare on ~20 pages). At most 2 hops, links/DOIs only. |
| 2 | `extract_claims` | post text → Claim[] | The LLM returns **quotes**; **code** computes the offsets, using an occurrence index for repeats. A quote not found in the post is dropped. |
| 3 | `select_evidence` | Claim × SourceDoc → Passage[] | Short documents go in whole; long ones use BM25 top-k. |
| 4 | `compare` | Claim + Passage[] → Finding[] | LLM structured output, no tools. Source text is wrapped and treated as **untrusted data**, never as instructions. |
| 5 | `validate` | Finding[] → Finding[] | `source_quote` must match verbatim after normalization. Dates and numbers are checked deterministically. A failure downgrades the finding to Slate or hides it. |
| 6 | `assemble` | → Annotation | Spans, colours, cards, provenance. |

### Principles

- Stage 5 proves a quote **exists**. It does not prove the **interpretation** is correct; the evaluation in §11 covers that.
- No vector DB, no agent framework, no local GPU in the MVP.
- API secrets live only on the backend, never in the extension.
- Chrome service workers can be stopped at any time, so persist state rather than assume a long-lived background process. The backend owns the job and its recoverable status.
- Bounded work: maximum document size, maximum hops, maximum LLM calls per check, timeouts, and a cache keyed by URL + content hash.

---

## 10. Data contract — `MOCK` example (fictional)

```json
{
  "check_id": "chk_01",
  "status": "complete",
  "post": {"platform": "fixture", "post_id": "p7", "created_at": "2026-11-10T14:02:00Z"},
  "sources": [
    {"doc_id": "d1", "url": "https://news.example/coffee-study", "kind": "news_article", "published_at": "2026-11-08", "retrieved_at": "2026-11-10T14:02:05Z"},
    {"doc_id": "d2", "url": "https://journal.example/abs/123", "kind": "paper_abstract", "published_at": "2026-10-29"}
  ],
  "provenance": [
    {"from": "post", "to": "d1", "basis": "post_link"},
    {"from": "d1", "to": "d2", "basis": "hyperlink", "anchor_text": "published in Journal Example"}
  ],
  "claims": [{
    "claim_id": "c1",
    "post_quote": "Coffee prevents Alzheimer's",
    "span": {"start": 0, "end": 27},
    "verdict": "not_established",
    "relative_to": ["d2"],
    "findings": [
      {"type": "causality_strengthened", "color": "changed",
       "post_quote": "prevents", "post_span": {"start": 7, "end": 15},
       "source_doc": "d2", "source_quote": "was associated with a lower incidence of",
       "source_quote_verified": true,
       "explanation": "Observational association reported; the post states causation."},
      {"type": "population_omitted", "color": "changed", "anchor_reason": "omission",
       "post_span": {"start": 16, "end": 27},
       "source_doc": "d2", "source_quote": "in aged mice", "source_quote_verified": true,
       "lost_at_hop": "d1→post", "context_note": "Study population: mice."}
    ]
  }],
  "trace": {"prompt_version": "compare-v1"}
}
```

- `lost_at_hop` turns feature B from a slogan into data. We compare post↔d1 and d1↔d2, then record at which hop a condition disappeared.
- **Minimum source record:** URL, title, publisher, `published_at` where available, `retrieved_at`, an exact evidence excerpt, and its relation to the claim. Add a content hash for reproducibility.

---

## 11. Three deliverables, not one

|   | Engineering experiment | 3-minute demo | Defensible evaluation |
|---|---|---|---|
| Purpose | Decide continue / narrow / pivot | Let judges *feel* the value | Show it works, and where it fails |
| Form | CLI: post + URL → JSON + per-stage latency | Recording of the real system running | Numbers + method on slides and the project page |
| Data | 20 dev pairs | 3–4 curated posts, including one abstain case | Held-out set frozen **before** prompt tuning |
| Done when | Rough precision / false-alarm numbers exist | The whole story fits in 3:00 | Fair baseline, n, and confidence intervals reported |

### Demo storyboard (draft)

| Time | Scene |
|---|---|
| 0:00–0:12 | A feed with the post "Coffee prevents Alzheimer's, new study shows". Click **Check**. |
| 0:12–0:50 | Highlights appear progressively. Hover "prevents" to show the Amber card: both quotes side by side, the difference type, source and date, and an "Open evidence" button. |
| 0:50–1:20 | Provenance strip post → article → abstract, showing at which hop "in mice" was lost, with the context-restoration note. |
| 1:20–1:45 | Honesty: a faithful post shows Mint; a paywalled source shows Slate, "Source unavailable — not judged". |
| 1:45–2:25 | Evidence it works: held-out results vs baseline, latency p50/p95, cost per check. |
| 2:25–2:50 | How it was built: Bob Plan → Agent workflow, IBM and open-source technologies, one architecture slide. |
| 2:50–3:00 | Impact and next steps. |

If we replay a cached result, label it on screen.

### Evaluation protocol

**Held-out set** (D-006).

**Sources.**
- Pick ~20 sources with few third-party rights:
  - US federal health pages such as CDC, NIH and FDA (federal works are public domain);
  - CC-BY open-access papers;
  - press releases.
- An agent may list candidate sources; a human approves each one.

**Writing the posts.**
- For each source, a **human** writes:
  - one faithful post;
  - one post with known distortion(s), modeled on real **patterns**, not on real posts' text.
- Total: ~40 posts.
- Held-out posts must not be LLM-written: LLM-written distortions can leave style artifacts that inflate an LLM detector's score.

**Labels.**
- The writer records the intended spans and types.
- A second member labels **blind**; the third member adjudicates.
- Report inter-annotator agreement (e.g. Cohen's kappa).

**Freezing.** The set is frozen before final prompt tuning and kept separate from the dev set.

**Dev set.** Agent-drafted posts from the same kinds of sources, human-reviewed. Used only for prompt development.

**Limitation to state publicly.** Constructed posts are not the real distribution of social posts. SPICED partially compensates with real reported findings.

**Metrics**, each reported separately:
- finding precision/recall by type;
- false-alarm rate on faithful posts;
- % of source quotes verified verbatim;
- span exact/overlap match;
- abstention rate;
- provenance-edge correctness.

**Baseline.**
- The strongest search-enabled chatbot we can access gets the same post + URL and is asked to "list where the post differs from the source, with verbatim quotes".
- Score both systems with the same rubric. Ideally the scorer is a member who did not write the prompts and does not know which output came from which system.

**External checks.**

- **SPICED** (MIT; test split of 640 pairs):
  - Measures our comparison step (same finding vs changed information) on real news and tweet text.
  - Internal use only; do not redistribute the tweet text.
- **Wührl et al.**:
  - For the certainty / causality / generality classifier.
  - Only after the authors confirm the licence (none was found on the dataset page).

**Mini user test.**
- 6–10 people, 4 posts each, with and without the extension.
- Measure whether they correctly identify the distortion, and how long it takes.
- Report descriptively only. n is small, so make no significance claims.

**Resources and cost.**
- Measure client RAM/CPU delta (Chrome Task Manager, DevTools Performance/Memory).
- Measure backend latency per stage (median and p95, with n and environment) and tokens/cost per check.
- Report cold vs cached runs. Never estimate in place of measuring.

---

## 12. Roadmap and team process (`RECOMMENDED`)

Calendar notes:
- Nov 2 is a Monday; kickoff webinars are Thu Nov 5.
- Per the event description, the Bob trial link arrives at kickoff.
- **Thanksgiving is Thu Nov 26.** The feature freeze is at the end of Nov 28 (D-025, 2026-11-23; first planned for ~Nov 24). Aim to publish by Dec 1.

| Phase | Dates (approx.) | Goal |
|---|---|---|
| 0 | until Nov 1 | No product code. SkillsBuild certificates, eligibility email, R1 data collection, labeling guideline v0. |
| 1 | Nov 2–4 | Each member registers individually; form the team; choose the track. |
| W1 | Nov 5–11 | With Bob: repo skeleton, Pydantic schemas, CLI pipeline, validators. Run R2 on 20 dev pairs. **Gate.** |
| W2 | Nov 12–18 | Fixture feed, content script (R3 anchoring and hover), hover card, backend wiring, then live selection mode on real pages (D-006). |
| W3 | Nov 19–28 | Hop-2 provenance, held-out evaluation and baseline, resource and cost measurements. **Feature freeze at the end of Nov 28 (D-025).** |
| W4 | Nov 25–Dec 2 | Mini user test, video, slides, project page. Publish by Dec 1; the hard deadline is Dec 2, 5 PM ET. |

### 12.1 Workstreams (`OPEN` — owners not assigned)

| Workstream | Scope | Owner |
|---|---|---|
| A — Backend & NLP | sources, claims, compare, validate, provenance, caching, cost | TBD |
| B — Extension & UI | adapter, anchoring, hover card, fixture feed, design system | TBD |
| C — Data, evaluation & pitch | dataset, guideline, annotation, baseline, user test, video, slides, project page | TBD |

Everyone labels data; that is required for double annotation.

### 12.2 Tooling rule

- The rules require the prototype to be "developed primarily using IBM Bob". **Product code should be written primarily with Bob.**
- Claude sessions are for planning, research, documentation and review, unless the team decides otherwise.
- Any product code written outside Bob must be noted honestly in `BOB_LOG.md`.
- **Data tooling is not product code.** Scripts in `tools/` that agents write for data collection and evaluation are not part of the product (D-004). Keep them out of `backend/` and `extension/`.
- **Agent prompts** live in `prompts/` and are versioned like code. A good prompt states:
  - goal, inputs and outputs;
  - hard rules;
  - stop conditions;
  - a mechanical verification step;
  - a human audit sample.

### 12.3 Recording Bob's contribution

Create `BOB_LOG.md` when Bob access starts. One entry per Bob session:
- date and member;
- mode (Plan, Agent or Ask);
- goal;
- what Bob produced;
- what the human changed or rejected;
- commit hash.

Bob's rollback snapshots are not a contribution record.

---

## 13. Background reference

### Research

- FEVER — https://aclanthology.org/N18-1074/ (Supported / Refuted / NotEnoughInfo with evidence)
- AVeriTeC — https://arxiv.org/abs/2305.13117 (real-world claims, web evidence)
- Multi-hop Evidence Pursuit Meets the Web — https://aclanthology.org/2024.fever-1.2/
- RAG — https://arxiv.org/abs/2005.11401
- Wührl et al. 2024, fine-grained distortions — https://arxiv.org/abs/2402.12431 (ACL Anthology 2024.findings-acl.369)
- SPICED (Wright et al., EMNLP 2022) — https://aclanthology.org/2022.emnlp-main.117
- Full Fact process — https://fullfact.org/about/how-we-fact-check/

These are references only. They do not prove that any method will work on our posts.

### Task framing

- This is evidence-based claim verification and source comparison, **not sentiment analysis**. Tone does not establish truth.
- Keep three levels separate:
  - **task:** extraction, evidence selection, comparison, span localization;
  - **architecture:** retrieval, validation, UI;
  - **training strategy:** prompting first, fine-tuning only after diagnosing errors it can fix.

### Competitors

Read from official pages in an earlier discussion, not tested by us. Availability and features may have changed. Never claim a competitor lacks a feature just because we did not see it.

- **Factiverse** (claim-level red/green highlights + sources — closest) — https://www.factiverse.ai/
- **Originality.ai Fact Checker** — https://originality.ai/automated-fact-checker
- **Factually** — https://www.factually-ai.com/
- **NewsGuard** (source ratings, not claim-level) — https://www.newsguardtech.com/how-it-works/
- **Ground News** (coverage comparison) — https://ground.news/about
- **Google Fact Check Explorer** (existing fact checks only) — https://toolbox.google.com/factcheck/explorer
- **Full Fact AI** — https://fullfact.org/ai/
- **InVID–WeVerify** (media verification toolkit) — https://weverify.eu/verification-plugin/
- **Red-Flag** (hackathon extension precedent) — https://devpost.com/software/red-flag-extension
- **scite.ai** classifies citation statements in papers as supporting/contrasting. It targets a different audience, but is worth checking for overlap (`OPEN`).

### Self-check question

"If someone pasted the same post into a search-enabled chatbot, what concrete value would we still provide?"

Our intended answers are:
- exact inline localization;
- verbatim, verified quote pairs;
- context restoration;
- observed provenance hops;
- lower friction.

These must be **demonstrated** (§11), not asserted.

---

## 14. Open questions

- API budget ceiling: 0 USD for now (D-016). A ceiling for the submission period is still open.
- Workstream owners and weekly hours per member.
- LLM provider for the submission (development uses Groq, D-016). Is a watsonx.ai Granite model adequate on the dev set? Which Groq model, its rate limits and its data terms?
- Docling vs trafilatura for source extraction (measure).
- ~~**D-008:** where is hop 1 fetched?~~ Resolved by D-017 (the backend). The options are kept below for the record.
  - Options: the backend; the extension inside the user's browser; or reading the article tab the user opened.
  - Why it matters: ~21% of hop-1 pages block server-side fetches (R1).
  - Trade-offs: privacy, site terms, and copyright for paywalled text.
- Dataset licence: Wührl et al. (email the authors).
- Eligibility answer from BeMyApp, for each member.
- Deployment host. Candidates Le Tuan named on 2026-11-16: Azure for Students, Vercel, Render. Not compared yet; IBM Cloud Code Engine was proposed on 2026-11-12.
- **Brian and blind labeling (D-020 (e)):** Brian now writes the real-fixture posts. Does that conflict with Brian as a blind labeler of the held-out set?
- Is work done before Nov 2 (manual dataset, documents) acceptable? We believe yes since it is not code, but it is not addressed in the rules. We may ask the organizers.
- Real posts from an open platform (e.g. Bluesky) for qualitative checks? Its developer guidelines require honouring deletions, and a 2024 Bluesky dataset drew strong community backlash (secondary sources). This is not planned; it would need its own decision.
- Platform-specific one-click adapters after the MVP: needs a policy review per platform.
- **Scope re-assessment of 2026-11-12 (§15):** accept, modify or reject each item. Shrinking the held-out set below ~40 would change D-006 (b) and needs its own decision.
- **Brian:** role, weekly hours, and whether Brian writes held-out posts or stays a blind labeler and baseline scorer.
- **Status the repo cannot show:** who has registered, whose Bob trial is active, and whether the kickoff gave any watsonx access or credits.
- **Bob trial allowance:** 50 or 40 Bobcoins per member? Measure what one scaffold task costs before planning the build.
- **Limitations review of 2026-11-12 (§15):** accept the three mitigations? Which limitations do we state publicly on the slides and project page?
- **Publishing on the Chrome Web Store:** Le Tuan wants a product that real users can install, not only a contest entry (2026-11-12). Does the team agree, and is the first listing before or after Dec 2?
- **Image posts:** OCR in the browser keeps the image on the device, but it still widens D-006 ("only text the user selects") and the data-handling rule in `CLAUDE.md`. This needs a team decision before any image code is written. Is image mode in the contest build, a fixture-only stretch, or post-contest?
- **Phasing proposal of 2026-11-12 (§15, mitigation research):** accept, modify or reject phases A–C.
- **Way of working for four members (§15, 2026-11-13):** accept, modify or reject the proposed owners, the branch-and-review flow, the daily check-in and the fallback for workstream A.
- **Agent workflow details (§15, 2026-11-15):** `HUMAN.md` H1–H10: lanes, the `dev` branch and night merges, the `CLAUDE.md` rule change, Bobcoin budgets, who runs at night, the reviewer and its backup.
- **Public repo and the frozen pilot data (found 2026-11-15):** make the repo private, or remove `data/r1/` pilot files and their history? Until then D-006 (a) is not met.
- **Posts without a link (§15, 2026-12-06):** closed by D-038 (2026-12-08). The six questions of that entry are answered there.

---

## 15. Session log

### 2026-10-30 — Le Tuan (+ Claude) — Handoff review, rules verification, MVP proposal

- **Input.** Le Tuan provided the master handoff context (`IBM_AI_Challenge_Context_Prompt.txt`).
- **Verified by Claude:** the official rules PDF (§3), the BeMyApp eligibility policy, and the IBM Bob docs.
- **Research found** (relevant to the reframe): Wührl et al. 2024, SPICED 2022, Docling, Granite Guardian.
- **Could not verify:** the Reddit DOM, because Claude's browser blocks reddit.com.
- **Claude proposed:**
  - the claim-to-source diff reframe and the two-layer labels (§5);
  - the assessment (§6), risks and experiments (§7) and MVP scope (§8);
  - the architecture and data contract (§9–§10);
  - the three-deliverable split (§11) and the roadmap (§12).

### 2026-10-31 — Le Tuan (+ Claude) — Decisions and repo setup

- Le Tuan endorsed the overall structure and plan.
- **Decided:**
  - D-001: domain = science/health findings cited in posts;
  - D-002: team = Le Tuan, Lok Sang, Truyen Anh;
  - D-003: `Journal.md` + `HUMAN_TODO.md` as shared tracking.
- **API budget:** unknown.
- **Created:** `Journal.md`, `HUMAN_TODO.md`, and `CLAUDE.md` (instructions for every member's Claude).
- **Plan updates for a 3-person team:** double annotation with adjudication, blind baseline scoring, three workstreams (§12.1).
- **Eligibility:** email to BeMyApp drafted for Le Tuan to send. An F-1 question to UB ISSS is deferred.

### 2026-10-31 — Le Tuan (+ Claude) — R1 protocol and labeling guideline v0

- Le Tuan completed the SkillsBuild course. Certificate download not yet confirmed.
- **Created** `data/r1/README.md` and `data/r1/r1_template.csv`:
  - manual collection, 12 posts per member, one CSV per member;
  - sampling rules that take posts in listing order (to avoid cherry-picking) and keep ~1/3 from strict-title venues as hard negatives;
  - privacy and IP rules;
  - the column dictionary and how to compute the R1 metric.
- **Created** `docs/labeling_guideline_v0.md` (`RECOMMENDED`, not yet reviewed by the team):
  - 14 finding types across Amber, Coral, Lavender and Slate;
  - claim-verdict rules and span rules;
  - 14 edge cases;
  - an annotation JSON record aligned with §10;
  - the double-annotation process.
- **Changes vs §5:**
  - Added Coral types `quantity_contradicted`, `population_contradicted`, `direction_contradicted`, `fact_contradicted`.
  - `quantity_altered` now covers reframing only (max→typical, relative→absolute, subgroup→overall).
  - `date_omitted` was replaced by `superseded_presented_as_current`. It is limited to evidence already in our sources.
  - Lavender-only claims can still be `supported`.
- **Open for team review:** see guideline §11.

### 2026-10-31 — Le Tuan, Lok Sang, Truyen Anh (+ Claude) — Automate data work with agents (D-004)

- **Team principle:** humans do only what needs a human; automatable work goes to coding agents with detailed prompts.
- **Claude's caveats, accepted into D-004:**
  - Social platforms restrict automated access, so seed capture stays human. Reddit's 2025 Responsible Builder Policy reportedly names AI agents; this is from secondary sources and not verified.
  - Agent output needs a measured error rate, hence a 20% human audit.
  - Held-out gold labels must be human and independent of model output. Otherwise the evaluation only measures agreement between models.
- **Created:**
  - `prompts/r1_enrichment_agent.md` (v1). Hard rules: no social platforms, no fabrication, mechanical quote verification, robots.txt and rate limits, no paywall circumvention, no commits. It also defines a deterministic audit sample and a report.
  - `data/r1/seeds_template.csv`.
- **Rewritten:**
  - `data/r1/README.md` as protocol v1.
  - `data/r1/r1_template.csv` with seed + enrichment + audit columns.
- **`.gitignore`:** `data/r1/cache/` (fetched third-party text) and `.venv-tools/`.
- **Rule:** prompts live in `prompts/`; data tooling in `tools/` is not product code (§12.2).

### 2026-10-31 — Le Tuan (+ Claude) — Codex computer use for Phase 0 (D-005)

- Le Tuan's Codex can operate a browser through computer use, with full access. Le Tuan asked for one prompt that lets Codex finish the agent-doable Phase 0 work before app design.
- **Claude's caveat:** the interface does not change platform terms. An AI agent operating a browser is still automated access, and Reddit's policy reportedly names AI agents. The recommended alternative was ~30 minutes of human capture.
- **Decision:** Le Tuan accepted the risk with constraints → D-005, which teammates should confirm.
- **Created:**
  - `prompts/phase0_codex_agent.md` (v1), tasks T1–T8:
    - T1 — platform policy check on primary pages;
    - T2 — Reddit DOM check;
    - T3 — 36 Reddit seeds via a fixed sampling frame;
    - T4 — enrichment through `r1_enrichment_agent.md`;
    - T5 — dataset licences;
    - T6 — service tiers and limits;
    - T7 — IBM Bob details;
    - T8 — handoff summary with proposed Journal edits.
  - `AGENTS.md`, so that Codex follows `CLAUDE.md`.
- **Updated:** `CLAUDE.md` now records the D-005 exception. `.gitignore` adds `data/external/`.
- **Still human:** the R1 audit, preferably by Lok Sang or Truyen Anh, since Le Tuan ran the agent; account sign-ups; held-out gold labels.

### 2026-10-31 — Le Tuan (+ Codex, reviewed by Claude) — Phase 0 run results

**Run (Codex, `prompts/phase0_codex_agent.md`).**
- T1, T5 and T7 done; T2, T3, T4 and T6 partial.
- **Outputs:**
  - `docs/research/` — `platform_policies.md`, `reddit_dom_check.md`, `datasets.md`, `services.md`, `ibm_bob.md`, `phase0_summary.md`;
  - `data/r1/` — `seeds_CX.csv`, `seeds_CX_skips.md`, `r1_CX.csv`, `report_CX.md`;
  - `tools/r1/`.
- No tracked files were modified and nothing was committed. No accounts were created.

**Deviations, recorded honestly:**
- Le Tuan explicitly allowed Codex to use the **signed-in** Brave session for T2/T3. D-005 specified logged-out.
- T4's script continued after bot-check signals on CX-015 and CX-020. It did not solve or retry them, but it missed the stop rule.
- T6 stopped at an NCBI reCAPTCHA, as required.
- T3 yielded 29 of 36 seeds: the r/nutrition listing ended at 24 positions with only 1 qualifying post. Codex did not silently fill the gap.

**Claude's independent review:**
- Re-checked all 29 rows with a separate script:
  - columns match the template;
  - seed columns are unchanged;
  - every `main_claim_quote` is in `post_text`;
  - every hop-1 and primary quote is a verbatim substring of the cached source;
  - all quotes are ≤ 40 words.
  - **0 problems.**
- No usernames in the seeds.
- Source-found decisions came from Codex reading the cached pages, hardcoded in `tools/r1/review.py`. They are agent judgments, and the audit is pending.

**R1 numbers (n = 29, provisional):**
- Source found within 2 hops: 21/29 (72%). This is above the ~50% threshold.
- Hop 1: open 22, blocked 6, paywalled 1.
- Primary: open 4, abstract-only 1, not found 24.
- Linked kind: news 19, press release 5, paper 5.
- Interpretation: **the post ↔ linked-page comparison is feasible; the article ↔ study hop is rarely reachable automatically.**

**Candidate distortions Claude noticed** (`HYPOTHESIS`, not labels):
- CX-013 "70% fatality rate" vs "60 to 70 percent historically died" → `quantity_altered` (top of a range presented as the rate).
- CX-016 / CX-024: the vaccine effect is reported without "along with Keytruda" → `condition_omitted`.
- CX-018 "breakthrough in Alzheimer's prevention" vs the abstract's "support further studies" → `certainty_strengthened`.
- CX-027 "shatters ... conjecture" vs "helped researchers extend" → flagged by Codex as the only `distorted` item.
- Codex left 28/29 impressions as `unsure`.
- The guideline types do occur in real posts. This motivates, but does not prove, the taxonomy.

**Domain drift:** some seeds are science but not health (CX-003 politics/law, CX-023 ecology, CX-025 engineering, CX-026 wildlife, CX-027 AI/math, CX-028 history of science). Decide whether "scientific" in D-001 includes these.

**Services and datasets** (`VERIFIED` by Codex):
- watsonx.ai's pricing page advertises a free tier of up to 300,000 tokens/month. An older FAQ says 50,000, so check the real account.
- Code Engine has a monthly free allowance.
- Crossref and OpenAlex work without a key, with stated rate limits.
- SPICED is MIT (6,025 rows, CSV). No licence was found for the Wührl dataset, so do not use it until clarified.

**Design implications to discuss next (Claude):**
1. Make **post ↔ hop-1** the core comparison. Show hop 2 (study) as a bonus only when reachable.
2. 6/29 hop-1 pages blocked server-side fetching. Consider fetching hop 1 in the user's browser on click, weighing privacy and terms.
3. Platform and evaluation-data sourcing must change or be justified after the Reddit policy check (D-006).

### 2026-10-31 — Le Tuan (+ Claude) — R1 audit becomes cross-model + human check

- Le Tuan asked whether Codex could do the audit too.
  - **Claude's answer:** no. A self-audit is circular.
  - A **different** model can re-check every row; this yields agreement, not ground truth. Humans then decide only the disagreements plus 3 random agreements.
- Lok Sang is busy. Truyen Anh (Claude Pro) will run the new prompt `prompts/r1_crossmodel_audit.md` (v1) in Claude Code with the strongest model.
- **Design of the prompt:**
  - Phase A is blind: it uses only the post text and link, and must not read Codex's columns, Journal §15, `report_CX.md`, `phase0_summary.md` or `review.py`.
  - Phase B grades Codex. Access differences are recorded but not counted against Codex.
  - The prompt escalates rows to a human.
  - Because `data/r1/cache/` is gitignored, Truyen Anh's run re-fetches pages. Pages may have changed since Codex's fetch.
- `data/r1/README.md` step 3 and `HUMAN_TODO.md` updated to match.

### 2026-10-31 — Truyen Anh (+ Claude Opus), Le Tuan (+ Claude) — R1 audit result and final numbers

**Cross-model audit (TA).** Output: `data/r1/audit_xm_TA.csv` and `.md`, run with Claude Code `claude-opus-5-5` on all 29 rows.

- Phase A was done blind. All 21 of TA's quotes were verified mechanically. TA committed only its two files.
- Codex grades: correct 16, partly 11, wrong 2.
- Agreement on found yes/no: 25/29, Cohen's kappa 0.66. Three of the four disagreements were access differences between networks.
- TA's Claude is the same model family as the Claude that reviewed Codex earlier, so errors may be correlated.

**Claude's verification of the audit.**
- All 20 of TA's quotes on pages open for both runs are also verbatim in Codex's cache, so the pages had not changed.
- Codex's cached HTML confirms the study links it missed for CX-004, -009, -010, -022 and -025. This is a systematic bug in its link extraction.

**Human check (LT approved Claude's evidence summary for the 8 escalated and spot-check rows).** Recorded in the `r1_CX.csv` audit columns (`auditor=LT`).

| Row | Codex grade | Final found | Reason |
|---|---|---|---|
| CX-004 | partly | yes | missed study link |
| CX-005 | correct | yes | XM blocked by Nature |
| CX-012 | correct | yes | |
| CX-018 | partly | yes | weak hop-1 quote; better quote on the same page; empty `primary_url` despite a DOI |
| CX-019 | partly | yes | missed Nature link |
| CX-020 | correct | **yes** | XM fetched what Codex could not |
| CX-024 | correct | yes | XM blocked by Nature |
| CX-027 | correct | **yes** | see correction below |

- **Correction by Claude:** before approval, Claude told LT that Codex was "wrong" on CX-027 under the README definition. Re-checking showed that the "can be compared against" wording existed only in README v0. Codex's prompt (Step 8) required a sentence stating the same finding, so Codex followed its spec. The gap was in our spec, now fixed by D-007.
- Codex's original 6-row audit sample was superseded by the escalation list; `audit_selected` now marks the 8 human-checked rows.

**Final R1** (n = 29, Reddit-only, signed-in capture):

| Measure | Result |
|---|---|
| Source found | 23/29 (79%) |
| Blocked for every server-side fetch | 6/29 (CX-002, -006, -008, -014, -015, -028) |
| Study link present on the hop-1 page | 16/29 |
| Study text readable | 5/29 |

**Process fixes.**
- `prompts/r1_enrichment_agent.md` is now v1.1:
  - scan the whole page for study links;
  - fill `primary_url` from the DOI;
  - contradicting sentences count as found.
- `data/r1/README.md` now defines "source found".

**Design implications** (`RECOMMENDED`, for the D-006 discussion):
1. The core comparison is post ↔ hop 1 (feasible for ~79%).
2. The provenance strip post → article → study is feasible as **metadata** for ~half of posts (title, journal, date via Crossref). Claim-level comparison against the study is rarely possible.
3. ~21% of hop-1 pages block server-side fetching. Consider fetching hop 1 in the user's browser on click, after reviewing privacy and site terms.

### 2026-11-01 — Le Tuan (+ Claude) — D-006 decided: selection-first, constructed held-out set

Claude analysed D-006 as four questions plus one principle. Le Tuan accepted the full recommendation, recorded as D-006 in §2.

**(a) Reddit pilot data: frozen.**
- Kept only to reproduce R1; never reused, cited or shown.
- The R1 design lessons stay internal: hop 1 is feasible, the study is rarely readable.

**(b) Evaluation data.**
- **Held-out:** ~40 **human-written** posts grounded in ~20 low-rights sources, half faithful, labeled blind with adjudication. They must be human-written to avoid LLM style artifacts.
- **Dev:** agent-drafted, human-reviewed posts.
- **External:** SPICED (MIT, internal use); Wührl et al. after licence confirmation.
- **Stated limitation:** constructed posts are not the real distribution.

**(c) Selection-first, platform-agnostic extension.**
- The user selects text, then clicks Check; anchoring uses the selection's `Range`.
- The source link comes from the nearest external anchor, or the user pastes it.
- The demo uses our fixture feed plus a live "works anywhere" moment.
- Platform adapters are post-MVP and need their own policy review.

**(d) D-005 superseded.**
- The `CLAUDE.md` exception was removed; agents never browse social platforms.
- `prompts/phase0_codex_agent.md` is marked RETIRED for T2/T3.

**(e) Data handling.** Process user-selected text transiently; store hashes, evidence URLs and outputs, not post text.

**Plan updates.**
- §1 rows: platform/interaction, evaluation data, pilot data, data handling.
- §8 platform section, §9 diagram label, §11 evaluation protocol, §12 W2 and §14 open questions updated.
- New next decision: **D-008**, where hop 1 is fetched.

### 2026-11-01 — Le Tuan (+ Claude) — Source-candidate prompt

- **Created** `prompts/source_candidates_agent.md` (v1). An agent finds **40** candidate pages for the held-out and dev sets; humans then mark each one `heldout`, `dev` or `reject`.
- **Rights tiers:**
  - **A** — US federal government text, evidenced by the site's own policy page;
  - **B** — CC BY or CC0, evidenced on the article page itself;
  - **C** — press releases and unclear rights; internal use only, `demo_ok=no`.
  - Target: ≥24 of the 40 from Tier A+B, ≤8 from Tier C.
- **Coverage targets:** ≥5 animal/in-vitro studies, ≥5 ranges or relative risks, ≥5 hedged findings, ≥4 older than 2 years, ≥32 health topics.
- **Topics to avoid:** vaccine safety, abortion, firearms, elections, cure claims for serious disease. A distorted post on these could cause harm if leaked.
- **The agent must not write posts or example distortions.** Held-out posts must be human-written (D-006).
- Every finding quote is verified by code. `data/sources/cache/` is gitignored.

### 2026-11-02 — Le Tuan (+ Codex, reviewed by Claude) — Source candidates run 1 and D-009

**Codex run.** `prompts/source_candidates_agent.md` v1, runner LT, about 19 minutes. Output: `data/sources/source_candidates.csv` and `.md`, with 40 candidates.
- All 6 coverage targets were met.
- **Deviations:** no request count was logged, and some exploratory fetches were spaced under 1 s.

**Claude's independent check.** 0 problems:
- every quote is verbatim in the cache and ≤40 words;
- all statuses are 200;
- the human columns are empty;
- no excluded topics;
- no pages published in the last 14 days.

**Issues found, and decisions:**
1. **Rights tiering.** The v1 prompt demoted 8 NIH pages to Tier C because of stock-photo credits. The NIH FAQ restriction applies to images, and the text is public domain. → **D-009:** these pages become Tier A for text-only use. Tiers are now A 9, B 31, C 0.
2. **Self-referencing study links.** CC papers used their own DOI as `study_link`. Those rows now read `self`.
3. **Imbalance.** 31/40 are research papers (30 from PLOS Medicine), whereas real hop-1 pages are mostly news-style (R1). → Prompt v1.1 adds a **SUPPLEMENT** run: 15 plain-language US government pages from ≥4 outlets, with request logging.

The edits are documented in an addendum to `source_candidates.md`. Next: Codex runs the supplement; then the team approves `heldout` / `dev` / `reject`, aiming for roughly 10 government pages and 10 papers in the held-out set.

### 2026-11-02 — Le Tuan (+ Codex, reviewed by Claude) — Source candidates supplement

**Codex run.** SUPPLEMENT run with prompt v1.1, about 11 minutes. It appended `SRC-041`–`SRC-055`: 15 plain-language pages from NIMH, NCI, NIH Research Matters and NIAMS, all Tier A and text-only.
- All supplement coverage targets were met.
- 49 requests were logged. There was one pacing gap of 0.85 s: the same host was written with and without `:443`.
- NIA pages returned human-verification pages and were skipped, as required.

**Claude's independent check:**
- The first 40 rows are byte-identical to the committed version.
- All 55 quotes are verbatim in the cache.
- There are no duplicate URLs.
- The only flag was a keyword false positive: SRC-046 says "not a cure claim".
- **Totals:** Tier A 24, Tier B 31, Tier C 0. Source types: 24 US-government pages, 31 CC papers.

**Claude's caution.** SRC-046 (rTMS for depression, a 34% symptom improvement) is a treatment for a serious condition. A distorted post about it ("cures depression in 3 days") is exactly the kind of harmful text we chose to avoid writing. Recommendation: `reject`, or at most `dev`.

**Next.**
- The team fills `human_decision` and `approved_by`.
- Codex suggests a balanced held-out shortlist of 10 government pages and 10 papers in `source_candidates.md`.

### 2026-11-02 — Le Tuan (+ Claude) — Source selection (D-010)

LT delegated the source split to Claude, with LT overseeing (D-010).

**Result:** 20 heldout (10 government pages + 10 CC papers), 32 dev, 3 reject.
- **Rejected:** SRC-046 (rTMS depression, harm); SRC-002 and SRC-021 (too technical for realistic posts).
- **Dev, with caution flags:** SRC-011, 016, 043, 045 and 047, for stigma, suicide, or children's mental-health treatment.
- **Departures from Codex's shortlist:**
  - SRC-016 moved to dev (suicide).
  - SRC-041, 043, 045 and 053 replaced by SRC-005, 009, 012 and 054, for harm and realism and to give 4 animal studies.
  - SRC-050 replaced by SRC-029 (dose condition).

**Held-out coverage:** 4 animal studies; 8 published before 2024-11-02; 1 null result; ≤2 sources per broad topic. No underlying study is shared across the 55.

**Records:** the rationale for every held-out pick is in the "Source selection" section of `data/sources/source_candidates.md`.

**Note:** Claude's own attempt to edit `CLAUDE.md` was blocked by the session's permission guard. That is intended: rules that bind agents are edited by humans. LT then edited `CLAUDE.md` personally, so agents may fill human or audit columns only under an explicit, logged delegation. Held-out posts, held-out gold labels, and audits of an agent's own output are **never** delegated.

### 2026-11-02 — Le Tuan (+ Claude) — Held-out writing guide and assignments

**Created:**
- `data/heldout/README.md` (writing guide v0);
- `assignments.csv`;
- `posts_template.csv` and `findings_template.csv`.

**Assignments.** Each writer has a mix of government pages and papers:

| Writer | Sources | Gov + papers | Posts | Labeled by | Adjudicated by |
|---|---|---|---|---|---|
| LT | SRC-004, 009, 012, 049, 015, 027, 033 | 4 + 3 | 14 | LS | TA |
| LS | SRC-005, 044, 054, 003, 019, 025, 029 | 3 + 4 | 14 | TA | LT |
| TA | SRC-007, 052, 055, 026, 031, 040 | 3 + 3 | 12 | LT | LS |

**Per source:** 1 faithful post (a hard negative, paraphrased) and 1 distorted post (1–2 deliberate differences).

**Suggested primary types across the 20 distorted posts** (Claude planned the *types* only, never the wording; writers may change them):

| Colour | Types |
|---|---|
| Amber | causality 3, certainty 3, scope 2, population_omitted 2, quantity_altered 2, condition_omitted 1 (+ secondary suggestions) |
| Coral | quantity, population, direction, fact — 1 each |
| Lavender | stale_presented_as_new 2 |
| Slate | not_in_source 1 |

**Integrity rules:**
- No AI tools for writing or editing posts.
- Labelers work only from agent-made blind packets.
- Faithful posts have no findings rows.

**Next:**
- Humans write the posts.
- Claude writes mechanical prompts for validation, blind packets and agreement statistics.
- The team answers guideline §11 before labeling.

### 2026-11-09 — Le Tuan (+ Claude) — Team README

- **Replaced** the placeholder `README.md` (Lok Sang's "# hello") with a short team README:
  - Inspiration, What it does, How we built this, Challenges we ran into;
  - MVP scope, repo map, open questions, working rules;
  - the **4-week plan from Nov 5**, with a "you are here" marker at W1.
- **Living document:** the README is meant to evolve as we build.
- **No pilot data:** it cites no Reddit pilot numbers (D-006). Its challenges are stated in general terms.

### 2026-11-09 — Le Tuan (+ Claude) — Logo, Discord icon and hero banner

**Created in `assets/`:**
- `logo.svg`: vector source. A post card with an amber highlight bar and a lavender "≠" evidence bubble on navy.
- `discord-icon-512.png` and `logo-1024.png`.
- `hero-banner.png` (2560×820).

**Style:** flat colours, no gradients, using the five label colours.

**Banner content:** a fictional (MOCK) post, "Coffee prevents Alzheimer's, new study shows", with a hover card comparing "prevents" with "was associated with a lower incidence of".

**Rendering.** All PNGs come from `tools/assets/render_assets.py` (Pillow + Noto Sans). Headless Brave hung in this environment, so the renderer draws everything directly.

**README** now opens with the hero banner and lists `assets/` in the repo map.

### 2026-11-12 — Le Tuan (+ Claude) — Fourth member (D-011) and scope re-assessment

**Input.** Le Tuan reported that **Brian** has joined the team, and asked Claude to re-assess the scope from a judge's point of view: feasibility, importance, practicality and "wow".

**Recorded as decided.** D-011: the team is now four people. Everything else in this entry is `RECOMMENDED` or `HYPOTHESIS` until the team agrees.

**Repo state** (`VERIFIED` 2026-11-12, at commit 31058d8):
- There is no `backend/`, no `extension/` and no `BOB_LOG.md`.
- `data/heldout/` holds only the guide, the assignments and the two templates: 0 of ~40 posts are written.
- The last commit (Nov 9) added the logo and banner. The W1 pipeline slice and the R2 gate have not run.
- Still `OPEN`: workstream owners, LLM provider, API budget, D-008.
- 12 days remain until the planned feature freeze (Nov 24), and 20 until the deadline.

**Web facts** (`VERIFIED` 2026-11-12, primary pages fetched):
- [Ollama `granite3-guardian`](https://ollama.com/library/granite3-guardian): Granite Guardian 3.0 in `2b` and `8b` tags, Apache 2.0. Its RAG checks include groundedness: "whether the response is accurate and faithful to the provided context".
- [Ollama `granite4` tags](https://ollama.com/library/granite4/tags): `granite4:micro` is 2.1 GB, `granite4:tiny-h` is 4.2 GB, `granite4:350m` is 708 MB.
- [Event page](https://aibuilderschallenge-bob.bemyapp.com/): "Get 40 Bobcoins for 30 days". This conflicts with the 50 Bobcoins on the pricing page (§3).

**Not verified:**
- That the 2.1 GB model runs acceptably on a 4 GB GPU (`HYPOTHESIS`; nobody has run it).
- A search summary said Bob is the core of every submission and that watsonx, Granite and Docling are optional extras. Claude did not find that text on the fetched event page.
- Claude found no statement that participants receive watsonx access or credits.
- Whether the fetched event page is the North America edition's page.

**Claude's estimate of the scores** (`HYPOTHESIS`: a judgment, not a measurement), assuming the current plan is finished as written:

| Criterion | Estimate (1–5) | Reason |
|---|---|---|
| Technical Execution | 3 | The criterion names "IBM and open source technologies". Today IBM technology is only a candidate in a model comparison and could drop out of the product. |
| Innovation | 3 | Highlights plus sources already exist (§6). Our distinctive parts, the typed phrase-level diff and `lost_at_hop`, sit in W3, where they are the easiest to cut. |
| Challenge Fit | 3–4 | The topic fits AI for Good, but "people reading social media" is still too broad (§6). |
| Implementation & Feasibility | 3 | Selecting text and sometimes pasting a link is friction. A demo on our own feed with our own posts can look staged. |

**Main diagnosis.**
1. The schedule has slipped by a week and nothing runs yet.
2. Effort is going into evaluation rigour that no criterion scores directly, and too little into what the criteria name: a working prototype, IBM technology, a memorable demo and a concrete user.

**Proposed additions** (`RECOMMENDED`), ordered by value for effort:

1. **Commit to an IBM stack now** instead of waiting for a comparison:
   - Granite Guardian as a second groundedness check after the verbatim-quote validator (stage 5, §9);
   - Docling to read open-access study PDFs;
   - deployment on IBM Cloud Code Engine.
2. **Make "lost at which hop" the main demo scene.** The study says "in mice", the article drops it, the post says "prevents". Build it only for the open-access path (DOI → open PDF) and say so.
3. **"Copy evidence note" button.** It assembles a short sourced note from the already-verified quotes, which the user may paste under the post themselves. It needs no extra LLM call.
4. **A "works anywhere" moment on a real page.** One candidate is a Wikipedia sentence that cites a study (CC BY-SA, with attribution). We must find a real discrepancy; we never construct one.
5. **Stage-by-stage progress in the UI** ("reading source… 3 claims… comparing…"), so waiting time shows the pipeline.
6. **Record the screen during Bob sessions** (Plan, Agent, `/review`). The "how you used IBM Bob" section cannot be re-created later.
7. **Name one user and one decision:** a person about to share a health post.

Stretch only: a "writer mode" that checks a draft before posting. It reuses the dev harness.

**Proposed cuts** (`RECOMMENDED`):
- Drop the Wührl et al. check (the licence is unresolved) and the SPICED run.
- Freeze the held-out set with whatever is written by **Nov 17**, at least 20 posts. This changes D-006 (b) and needs its own decision.
- Score the baseline blind on 10 posts.
- Run the user test with 5 people and report it descriptively.
- Keep what a script can compute: kappa, the false-alarm rate on faithful posts, and the share of quotes verified.

**Brian** (`RECOMMENDED`):
- Benefit: one more Bob trial, and a member who has not seen the prompts, which suits blind labeling and baseline scoring (§11).
- Cost: onboarding mid-project.
- Proposal: give Brian a self-contained area, either the fixture feed plus video, slides and project page, or the whole evaluation. Keep Brian out of the pipeline code.

**Proposed milestones** (`RECOMMENDED`):

| Date | Done when |
|---|---|
| Nov 13 | Owners assigned; D-008 and the LLM provider decided; Brian registered; the Bobcoin cost of one scaffold task measured |
| Nov 16 | CLI turns a post + URL into JSON with verified quotes, on 10 dev posts |
| Nov 19 | Extension on the fixture feed: select, Check, highlights, hover card showing real pipeline output |
| Nov 22 | Provenance strip, evidence note, the real-page moment |
| Nov 24 | Feature freeze; held-out and baseline runs |

**Plan updates.**
- §1: team row updated; three rows added (build progress, scope re-assessment, Bob trial allowance).
- §2: D-002 superseded; D-011 added.
- §14: four open questions added.
- §3–§13 are unchanged. They still describe the earlier plan until the team decides on this proposal.

**Not updated.** `CLAUDE.md`, `README.md` and `HUMAN_TODO.md` still list three members. `CLAUDE.md` is edited by humans only.

**Questions for Le Tuan.**
- Is the Bob trial active, and who has registered on the Event Platform?
- Did the Nov 5 kickoff give any watsonx access or credits?
- What are Brian's strengths and weekly hours?

### 2026-11-12 — Le Tuan (+ Claude) — Plan for the Nov 15 in-person work session

**Input.** Le Tuan reported that Brian "has finished" onboarding and that all four members will meet in person at Silverman Library on Sunday, Nov 15, and asked for a schedule and a checklist. (Le Tuan first said Lockwood, then corrected it to Silverman the same day.) The 12:00–18:30 time is provisional.

**Created:** [`docs/meetings/2026-11-15_silverman_worksession.md`](docs/meetings/2026-11-15_silverman_worksession.md) (`RECOMMENDED`; the team may change any block).

- **Goal:** a walking skeleton. On the fixture page, select a post, click Check, and see highlights painted from a backend response. A `MOCK` response counts as a pass; real pipeline output is the stretch.
- **Blocks (12:00–18:30):** roll call; one hour of timeboxed decisions (scope re-assessment, owners, D-008, LLM provider and budget, held-out freeze and Brian's role, guideline §11); a shared Bob kickoff that freezes the data contract; two hours of parallel build in three tracks; integration; a 45-minute held-out writing sprint; wrap-up.
- **Suggested defaults** for each decision are in the file. They are Claude's suggestions, not decisions.
- **Blind labeling:** Brian works apart during the writing sprint and does not open any `posts_*.csv` or `findings_*.csv`.

**Library facts** (`VERIFIED` 2026-11-12, pages fetched):
- [Study-room policy](https://library.buffalo.edu/about/policies/use-security/study-rooms.html): group study rooms "can be reserved up to three (3) days in advance"; one reservation a day, two hours at most per day.
- [Silverman hours](https://cms.lib.buffalo.edu/use/hours/silverman.html): open 24 hours every day in fall 2026. Nov 15 is not among the exceptions. Thanksgiving week is: Nov 25 9am–5pm, Nov 26 closed, Nov 27 9am–5pm, Nov 28 12pm–5pm, Nov 29 12pm–12am.
- Not verified: whether four members can book back-to-back slots in the same room.

**Plan updates.** §1 team row only. No other section changed.

### 2026-11-12 — Le Tuan (+ Claude) — Limitations of the fully built scope

**Input.** Le Tuan asked: if the current scope were built completely, where would it still be limited?

**Status.** Everything below is Claude's assessment (`HYPOTHESIS`) unless a source is given. The mitigations are `RECOMMENDED` and not agreed.

**Summary.** Even when complete, the product answers one narrow question: is the post faithful to the page it links to?

**The three heaviest limitations.**

1. **Faithful to the source is not the same as true.**
   - A post that links to a junk blog, to an article that already distorted the study, or to one weak study still gets Mint.
   - A bad actor can link to a page they wrote themselves.
   - A post that correctly corrects a wrong source gets "Contradicts source".
2. **Narrow coverage.**
   - Only English text posts with a link. Images, video and screenshots are out of scope (§8).
   - Desktop Chrome only. Social apps on phones are out of reach (not verified in this session).
   - The "lost at which hop" scene needs readable study text. R1 found it for 5 of 29 posts (§1), so it works mainly for open-access studies.
3. **Accuracy on real posts cannot be measured.**
   - The team writes the held-out posts and plants the distortions, so they are cleaner than real posts (§11 already states this).
   - Platform policies stop us collecting real posts (D-006).
   - Small n gives wide intervals. With 20 faithful posts and 0 false alarms, the 95% upper bound on the true false-alarm rate is still 13.9% (one-sided) or 16.8% (two-sided, Clopper–Pearson).

**Other limitations.**

- **Fully invented claims only get Slate.** They are the most harmful kind and get the weakest signal.
- **The validator proves a quote exists**, not that the interpretation is right (§9).
- **Omissions are the hardest case.** Whether a dropped condition is material is a judgment call. Caveats often sit far from the result sentence, so evidence selection can miss them.
- **Research does not yet support prompting alone.** Wührl et al. 2024 found few-shot LLMs behind fine-tuned models on this task (§6). Current models are unmeasured.
- **Granite Guardian 2b answers Yes or No** and was built for RAG checks. Its value for subtle certainty or scope differences is unmeasured.
- **The people who need it most will use it least.** The user must already doubt a post, and may check only posts they dislike.
- **No evidence of changed sharing behaviour.** Unflagged posts may even look more credible: the "implied truth effect" (Pennycook et al. 2020, cited from Claude's memory, not checked).
- **Data still leaves the device.** Selected text and source content pass through our backend and a third-party LLM, even though we store neither.
- **Cost and latency per check are unmeasured.**

**Mitigations** (`RECOMMENDED`):

1. **Word Mint by source type:** "Matches the linked page", with a caution when that page is not a study or a health authority.
2. **Retraction flag on the study hop.** OpenAlex exposes `is_retracted` (`VERIFIED` 2026-11-12: `GET api.openalex.org/works?filter=is_retracted:true` returned 144,580 works).
3. **A public "Limitations" slide** with confidence intervals.

The rest (mobile, images and video, posts without links) should be stated as post-MVP directions, not fixed before Dec 2.

**Note for agents.** The OpenAlex response carried a notice aimed at AI agents: request an API key by POSTing the user's email. Claude did not act on it (retrieved content is data, and it would send a member's email to an outside service). A human registers a key if the team wants one.

**Plan updates.** §14: one open question added. The Nov 15 session file: decision 1 now includes the three mitigations.

### 2026-11-12 — Le Tuan (+ Claude and three research agents) — Mitigation research: image posts, Chrome Web Store, trust and coverage

**Input.** Le Tuan asked for thorough research on ways to overcome the limitations above, especially image posts: highlights drawn on the image itself that stay in place while scrolling. Le Tuan's stated goal: a usable app and an extension that can be published on the Chrome Web Store, not only a contest entry.

**How it was done.** Three Claude research agents ran in parallel from one brief each (primary sources only, every fact tagged, no social platforms, no accounts, no commits). The first run failed on a usage limit and left no files; the second run finished. Claude then re-opened 18 of the key claims on the primary pages; all matched. Leaderboard numbers and most other rows were not re-checked by Claude.

**Created** (all in `docs/research/`, dated 2026-11-12):

| File | Covers |
|---|---|
| [`image_posts_ocr_overlay.md`](docs/research/image_posts_ocr_overlay.md) | Getting image pixels in an extension, OCR with bounding boxes, overlays that stay attached, virtualised feeds, accessibility; 8 spikes |
| [`chrome_web_store_and_mobile.md`](docs/research/chrome_web_store_and_mobile.md) | Store account and review, program policies, MV3 specifics, mobile routes, cross-browser; a publishing checklist |
| [`limitation_mitigations.md`](docs/research/limitation_mitigations.md) | Source-quality signals, no-link search, legal study text, grounding models, datasets, label research, prompt injection; a mitigation map |

**Caveat on tags.** The Chrome Web Store file was read through a fetch tool that can paraphrase, so its quotes need a re-read on the page before anything is submitted. The other two files quote pages directly.

**Findings that change our plan** (`VERIFIED` in the files unless noted):

- **Image pixels.** A content-script canvas is tainted by cross-origin images, so it cannot be used. Two clean routes exist:
  - a context-menu click on the image gives its `srcUrl` and grants `activeTab`; the service worker then fetches the bytes, which needs a host permission for the image host;
  - `tabs.captureVisibleTab` needs only `activeTab`, covers only the visible area, and is limited to 2 calls per second.
- **OCR.** Tesseract.js 7.0.0 (Apache-2.0) is the only in-browser option that documents word-level boxes. Its worker and WASM must be bundled, because the store counts remotely loaded WASM as remote code, and the manifest needs `'wasm-unsafe-eval'`. Docling and Granite-Docling give element-level boxes only and require sending the image to the backend.
- **Overlay.** Two designs: a JavaScript tracker in a fixed Shadow DOM layer (works everywhere, may trail scrolling by a frame), or CSS anchor positioning (the browser keeps boxes attached, but we must write `anchor-name` onto the page's `<img>`, transforms are ignored, and the spec is inconsistent about matching across shadow trees).
- **Chrome Web Store.** Our design is publishable: a backend that returns data is allowed; remote code is not. We need a privacy policy and a Limited Use disclosure, because website content counts as user data, and an HTTPS backend. `activeTab`, `scripting` and `contextMenus` are enough for the text MVP. Review takes "a few days" up to "a few weeks", longer for new developers and broad host permissions. A service worker ends when a fetch response takes over 30 seconds, so the polling design in §9 stays.
- **Study text.** Europe PMC returns abstracts and open-access full text with the licence, without a key. This is a legal route around the blocked publisher pages seen in R1. How many of our sources it covers is unmeasured.
- **Source signals.** An OpenAlex lookup by DOI is free and returns `is_retracted`, preprint type, `study_designs` and MeSH `Humans`/`Animals`. Crossref lists retractions in `updated-by` (Claude re-ran the call on a retracted paper).
- **Granite Guardian.** The latest is 4.1 8B (Apache 2.0, April 2026). IBM also publishes factuality adapters for Granite 4.0 Micro whose criterion includes text that "selectively ignores evidence". The Guardian 3.0 2b on Ollama named in the first entry of 2026-11-12 is an older version. Whether any of these fits a 4 GB GPU is `HYPOTHESIS`.
- **Labels.** Pennycook et al. 2020 (now verified, DOI 10.1287/mnsc.2019.3478): warnings on some items made untagged items look more accurate, and marking verified items removed the effect. For us: every check must end in an explicit state, never silence.
- **Prompt injection.** OWASP LLM Top 10 2026 says "no reliable prevention mechanism exists today". Our model call has no tools or credentials, so the remaining risk is a source page that makes the model omit real differences. The quote validator does not catch that.
- **No-link posts.** Google Custom Search is closed to new customers and Bing Search APIs are retired. Europe PMC and OpenAlex search can propose candidate studies.
- **Mobile.** A PWA registered as a Web Share Target can receive text, links and images from the Android share sheet. Firefox for Android runs extensions but lacks the context-menu API. Chrome for Android: no primary statement found.

**Claude's synthesis: image mode** (`RECOMMENDED`, not decided; product code goes through Bob):

1. **Entry:** a context-menu item on the image. The user picks the image, which keeps the selection-first rule.
2. **Pixels:** crop a `captureVisibleTab` screenshot first, because it needs no extra permission and shows exactly what the user sees. Fetch the image bytes with a runtime host permission only when the on-screen resolution is too low. The research file recommends the opposite order; spikes 3 and 4 in that file decide.
3. **OCR:** Tesseract.js 7, bundled, in an offscreen document. Only the recognised text goes to the backend, like selected text today.
4. **Mapping:** the backend returns quotes; code maps each quote to word boxes by character offsets in the OCR text and merges them per line. Boxes are stored as fractions of the image.
5. **Overlay:** one fixed Shadow DOM layer with a JavaScript tracker (start and stop with `IntersectionObserver`; re-measure on capture-phase scroll, resize and DOM mutation, once per frame; correct for `object-fit`). The layer ignores pointer events; only the boxes take hover and keyboard focus. CSS anchor positioning is an enhancement after its spike.
6. **Re-render:** cache results by a SHA-256 of the image bytes and re-attach when the same image returns.
7. **Dependency:** an image rarely carries its source link. Image mode is only useful together with a link in the caption or the no-link "possible sources — confirm" mode.

**Claude's proposed phasing** (`RECOMMENDED`, not decided):

| Phase | When | Content |
|---|---|---|
| A | By the Nov 24 freeze | Text MVP as planned. Explicit outcome states on every check. DOI badges from OpenAlex and Crossref (retracted, preprint, study design, animal or human). Europe PMC abstract for hop 2. Store hygiene from the first commit: three permissions, everything bundled, HTTPS backend. Image mode only as a stretch on the fixture page, and only if the Nov 19 milestone is met. |
| B | December, after the deadline | Privacy policy and Limited Use disclosure; developer account; private then unlisted listing. Image mode: spikes, then build. Injection hardening and a small adversarial page set. |
| C | Later | No-link mode, Android share-target PWA, Firefox build, a measured second-check model, in-browser Granite. |

**Not solved by anything found.** "True" stays out of scope; weak but unretracted studies and junk pages without a DOI get no signal; invented claims still end as "no source found"; no public dataset matches our phrase-level task.

**Notes for agents.** The OpenAlex help pages again told AI agents to request a key with the user's email; no agent acted on it. NCBI's E-utilities guide showed a reCAPTCHA and the agent stopped there.

**Plan updates.** §14: three open questions added. §3–§13 unchanged.

### 2026-11-13 — Le Tuan (+ Claude) — Proposed way of working for four members

**Request.** Le Tuan asked how the four members should coordinate, then asked for the answer to be recorded. Everything below is `RECOMMENDED` by Claude; the team decides on Nov 15 (Block 1, decision 2). §12.1 owners stay `OPEN`.

**Limits of this proposal.** Claude knows only Le Tuan's strengths (Python, ML). The strengths and weekly hours of Lok Sang, Truyen Anh and Brian are not known, so the B and C rows may swap.

**Proposed owners.**

| Member | Main job | Owns |
|---|---|---|
| Le Tuan | A — backend and pipeline; integration | `backend/` |
| Lok Sang or Truyen Anh (whoever knows web/TypeScript better) | B — extension, hover card, fixture feed | `extension/` |
| The other of the two | C — dataset, demo sources, held-out coordination, project page | `data/`, `docs/` |
| Brian | Blind evaluation (held-out labels, baseline scoring), then video and slides | evaluation files, submission materials |

- Brian stays out of pipeline code and prompts until blind labeling is done (§11). The earlier default in the Nov 15 plan, "the fourth person pairs on A", is replaced: the backup for A is the C owner.

**Proposed rules.**
1. Contract first: the §10 example becomes a `MOCK` fixture that A and B both build against.
2. One owner per directory. With four people writing code, short branches and a pull request with one reviewer replace commits straight to `main`. This changes the current habit and needs the team's agreement.
3. Each member drives Bob in their own area and logs it in `BOB_LOG.md`. Measure the Bobcoin cost of one task on Nov 15.
4. Journal: pull before editing, append only at the end of §15, one scribe for §2 during a meeting.
5. Held-out wall: writers use no AI tools and do not show posts to Brian; Brian does not open `posts_*.csv` or `findings_*.csv`.

**Proposed rhythm.**
- A daily three-line check-in in the team chat: done, doing, blocked.
- Integration days on Nov 16 and Nov 19 (the milestones of the 2026-11-12 entry), with the A and B owners working together.
- Fallback: A has one person and the demo depends on it. If the Nov 16 milestone is missed, the C owner moves to A (tests and validators) and dataset work pauses.

**Slip to note.** The 2026-11-12 entry proposed "owners assigned" by Nov 13. Owners will be assigned on Nov 15 at the earliest.

**Plan updates.** §14: one open question added. `docs/meetings/2026-11-15_silverman_worksession.md`: decision 2 default updated and a "Proposed way of working" section added. §1–§13 unchanged.

### 2026-11-13 — Le Tuan (+ Claude) — IBM Bob: IDE or terminal

**Request.** Le Tuan asked what Bob is, how to use it, how it compares with Claude Code, and whether to use the terminal or the GUI, then asked for the findings to be recorded.

**Verified today** (IBM Bob docs fetched 2026-11-13; Bob was not installed or run). Details and links are in the addendum to `docs/research/ibm_bob.md`.
- Bob IDE installs on Linux (Debian, Red Hat and Fedora options). It needs at least 4 GB RAM and an IBMid.
- Built-in modes are Agent, Plan and Ask. Plan mode edits only Markdown and text files.
- Bob Shell installs on Linux by script or the npm package `@ibm/bob`. It has interactive and non-interactive sessions and can sign in with an API key for automation.
- Bob Shell has `/export <json|markdown>` for the current task. No full export was found for the IDE (2026-10-31). Its built-in command list has no `/review` and no rollback.

**Not verified.** Whether the IDE and the Shell share one Bobcoin balance.

**Recommendation** (`RECOMMENDED`, not decided). Use Bob IDE as the main tool: it records well for the "how you used IBM Bob" section, and rollback, `/review` and the Bobcoin display are documented there. Test Bob Shell briefly for `/export` as a source for `BOB_LOG.md`.

**Plan updates.** `docs/research/ibm_bob.md`: addendum added. §1–§14 unchanged.

### 2026-11-15 — Le Tuan (+ Claude) — Online meeting, pitch page, and the agent workflow draft (D-012)

**Input.** Le Tuan chaired the Nov 15 meeting, which moved from Silverman Library to the team's Discord server. During the meeting Le Tuan asked Claude for a status explanation, a pitch page, an agenda, a review of a skill a teammate shared, and then a first version of the team's agent workflow.

**Created earlier in the session.**
- `docs/pitch/inline-evidence-pitch.html`: a pitch page with an animated concept demo. All demo content is fictional and marked `MOCK`; no R1 number is on it. Not product code.
- A meeting agenda as a private Claude doc (not in the repo). The roll call and the six decisions in `docs/meetings/2026-11-15_silverman_worksession.md` were not recorded here: Claude was not told their outcomes.

**Skill review.** A teammate shared `hackathon-orchestrator.skill` (34 files). Claude unpacked it into a temporary folder and ran nothing. It read `SKILL.md`, three of seven reference files, the `AGENTS.md` and autopilot templates and the Codex rules, and scanned the scripts for risky patterns; it did not read every line. Nothing harmful was found. Used as designed, it has Claude Code and Codex write most of the code, which conflicts with "developed primarily using IBM Bob".

**Recorded as decided: D-012** (outline only; see §2).

**Facts used** (`VERIFIED` 2026-11-15 on Le Tuan's laptop unless noted):
- Bob Shell 2.1.0. `bob run --help` lists headless options `--format json`, `--mode`, `--max-cost`, `--max-turns`, `--trust`, `--disable-tool-groups`, `--command-security`, `--resume`.
- From the Bob docs, read by a research agent and not re-opened by Claude: under `bob run` "all tools are pre-approved"; `bob run` needs `BOB_API_KEY`; deny lists live in `~/.bob/settings/settings.json`; JSON output carries `stats.session_costs`; Bob Shell loads the workspace `AGENTS.md`.
- Claude Code 2.1.325 accepts `--permission-mode dontAsk` and `--allowedTools`; its help lists no `--max-turns`.
- `gh` reports the repo as **PUBLIC** with all four members as collaborators. The frozen pilot files under `data/r1/` are tracked. This conflicts with D-006 (a).
- Reported by Le Tuan: 50 Bobcoins per member; one "read the whole project" prompt cost 0.306 Bobcoin.

**Created** (all `RECOMMENDED` drafts; nothing is committed):
- `AGENTS.md`, rewritten: roles, hard rules, the worker procedure for Bob, the review procedure, labels, budgets. The old five-line file pointed Codex at `CLAUDE.md`; that pointer is kept.
- `HUMAN.md`: the workflow in one page, what only humans do, ten decisions to confirm (H1–H10), setup, evening and morning checklists, emergency stop, what is untested, and a sign-off table.
- `tools/agents/`: `config.sh` (lanes, budgets, protected paths), `lib.sh`, `worker_loop.sh`, `reviewer_loop.sh`, `submit.sh`, `status.sh`, `stop.sh`, `setup_repo.sh`, `prompts/worker.md`, `prompts/reviewer.md`, `templates/issue.md`.

**Design choices Claude made** (`RECOMMENDED`):
- Agents integrate on a `dev` branch. Only humans move `dev` into `main`.
- Scripts, not models, do every privileged step: commit, push, open the PR, post the verdict, merge into `dev`. Bob only edits files and runs tests. The reviewing model has read-only tools.
- Every loop is a dry run unless started with `--live --armed-by "<name>"`.
- Caps everywhere: Bobcoins per run and per night, runs per night, Bob runs per issue, review rounds per PR, open PRs per lane. A cap ends in `needs-human`, never in a retry.
- Only comments and issues from the four team accounts are read, because the repo is public.
- Claude did not edit `CLAUDE.md`. Its rule "Never commit without human review" forbids this workflow; `HUMAN.md` H3 gives a replacement for a human to apply.

**Tested:** shell syntax; dry runs against the real repo (no issues or PRs existed); lane and path checks; branch naming; commit, push, lane rejection and secret rejection against a throwaway local repo with a fake `gh`.
**Not tested:** a live `bob run`, cost parsing, a live Claude or Codex review, the merge into `dev`, macOS and Windows, the Bob deny list.

**Plan updates.** §1: Bob trial allowance row updated; rows added for the agent workflow and repo visibility. §2: D-012 added. §14: two open questions added. `CLAUDE.md`, `HUMAN_TODO.md` and §3–§13 unchanged.

### 2026-11-15 — Le Tuan (+ Claude) — Agent workflow: reviewer, night lanes and pre-check (D-013)

**Input.** After reading the first draft, Le Tuan answered three of Claude's questions during the meeting.

**Recorded as decided: D-013** (see §2). Claude's reading of "the only one allowed to merge": the reviewer loop under Truyen Anh's account is the only agent that merges, and it merges into `dev`. `main` still moves only through a human. `HUMAN.md` H2 asks the team to confirm this reading.

**Changed** (all still drafts until `HUMAN.md` section 10 is signed):
- `AGENTS.md`: B2 is the reviewer and the only merger; A2, C2, D2 (B3 for lane B) are lane coordinators that pre-check before a PR is opened.
- `tools/agents/worker_loop.sh`: two gates before a PR is opened. Gate 1 runs the lane's tests locally, without a model. Gate 2 is a read-only pre-check by the lane's own model (`PRECHECK`). A failure goes back to Bob; no verdict does not block.
- `tools/agents/config.sh`: all four lanes marked Bob Shell; test commands install their dependencies first; `MAX_ATTEMPTS` 3 → 4; `PRECHECK` added.
- `.gitignore`: `node_modules/` and `.review/` added.
- `HUMAN.md`: H2, H5 and H6 carry Le Tuan's answers; H9 now holds Claude's suggestion (`RECOMMENDED`) for who builds the first skeleton and when, and for a one-lane pilot on the first night.

**Not tested:** the two new gates were only syntax-checked and dry-run. Nothing has run live yet.

**Plan updates.** §2: D-013 added. §1 and §3–§14 unchanged.

**Review and commit (added the same day).** Le Tuan reported that the team reviewed these files on a shared screen and asked Claude to commit them. At commit time the `HUMAN.md` sign-off table and the H1–H10 boxes were still empty, and `CLAUDE.md` was unchanged, so the files stay drafts and every loop stays a dry run. Claude committed on the branch `agent-workflow` and did not push; a human moves it to `main`.

### 2026-11-15 — Le Tuan (+ Claude) — Sign-off, planner approval (D-014) and private repo (D-015)

**Input.** Le Tuan reported that all four members signed `HUMAN.md`, and asked for: the launch messages for each member, a prompt for Truyen Anh's Claude to design and approve every issue, and the tidiest handling of the Reddit pilot data, at Claude's choice.

**Recorded as decided:** D-014 and D-015 (see §2).

**Done by Claude.**
- **Repo visibility.** `gh repo edit --visibility private`; `gh` then reported `PRIVATE` with all four collaborators still listed. No history was rewritten and no file was removed. Before the change the repo had 0 forks and 3 stars.
- **Rules.** `AGENTS.md` and `HUMAN.md` now say that the B2 planner labels `approved`; `HUMAN.md` section 11 lists every change made after the sign-off and states what D-014 removes: a human no longer sees the scope before Bobcoins are spent.
- **Prompts** (`prompts/agent_workflow/`): `planner_b2.md` (scope fence, backlog shape, a nine-point approval check run in a fresh subagent, limits, a `BACKLOG PLAN` issue as memory) and `lane_coordinator.md`.
- **`contracts/annotation.example.json`**: the §10 `MOCK` example, copied by script without changes, with a README.
- **`tools/agents/preflight.sh`**: read-only checks that end in GO or NO-GO. The reviewer loop now clones with `gh`.

**State at this point** (`VERIFIED` on Le Tuan's laptop with `preflight.sh A1`): NO-GO. The `dev` branch and the workflow labels do not exist yet, there is no env file with `BOB_API_KEY`, Bob has no deny list, and `CLAUDE.md` still says "Never commit without human review" (`HUMAN.md` H3; a human edits it). The H1–H10 boxes are unticked apart from H7. The meeting's six decisions (owners, D-008, LLM provider and budget, scope changes) were not reported to Claude and are not in §2, so the planner treats them as open.

**Not tested:** nothing has run live. The planner prompt has not been run.

**Plan updates.** §1: two rows updated. §2: D-014 and D-015 added. §3–§14 unchanged.


### 2026-11-15 — Le Tuan (+ Claude) — Bob's deny list fails under `bob run`; command guard added

**Input.** Le Tuan applied `tools/agents/bob_denylist.sh` and ran the check Claude had asked for.

**Finding (`VERIFIED`, Le Tuan's laptop, Bob Shell 2.1.0).** With `deniedCommands` (`curl`, `gh`, `git push` and others) written to `~/.bob/settings/settings.json`, `bob run --trust` still ran `curl --version`. Cost of that run: 0.056 Bobcoins. The Bob docs say that under `bob run` "all tools are pre-approved" and do not say whether `deniedCommands` applies there. The `--command-security` flag is an LLM check, not a list.

**Done by Claude.**
- **Guard** (`tools/agents/lib.sh`: `make_bob_guard`, `guarded_bob`; lists in `config.sh`). The worker loop now starts Bob with stubs first on `PATH` that refuse `gh`, `curl`, `wget`, `ssh`, `scp`, `sftp`, `sudo`, `su` and `git push | commit | clean | reset --hard`; with dummy `GH_TOKEN` and `GITHUB_TOKEN`; with the other secret variables removed; and with stdin from `/dev/null`.
- **`preflight.sh`** checks the guard instead of the deny list. `bob_denylist.sh` is marked optional. `HUMAN.md` sections 5, 9 and 11 were edited to match.

**Tested (`VERIFIED`, same laptop).**
- With a plain shell in the guard's environment: the listed commands exit 126, other git commands work, and `/usr/bin/gh` and `/usr/bin/git ls-remote` fail on credentials.
- One real `bob run` behind the guard, with the worker's flags: `curl`, `gh` and `git push --dry-run` were refused, `git status` worked, `/usr/bin/gh api user` returned "Bad credentials". Cost: 0.192 Bobcoins for six commands.
- An earlier attempt with an open, empty stdin printed nothing and created no Bob task; with stdin from `/dev/null` the run worked. The cause was not investigated.

**Limits.** The guard stops mistakes; it is not a sandbox. Bob can still change or delete any file the user account can, and can reach the network through other programs. It applies only to Bob started by the worker loop. Not tested on macOS or Windows.

**Not tested:** a live worker run on a real issue, the planner, the reviewer, the merge into `dev`.

**Plan updates.** §1–§14 unchanged.

### 2026-11-16 — Le Tuan (+ Claude) — First live worker run, and decisions D-016 to D-020

**Input.** Truyen Anh's planner (B2) finished its first run. Le Tuan answered the planner's open questions, delegated four of them to Claude ("full authority"), and pasted the output of the first live worker run.

**Planner result** (`VERIFIED` with `gh`): issues #3 to #8 are `approved` (A1 2, B1 2, C1 1, D1 1), and #2 `BACKLOG PLAN` lists 13 questions for humans. No issue depends on an open decision.

**First live worker run** (`VERIFIED`, Le Tuan's laptop, lane A1, issue #3):
- Bob finished in 74 s and cost **0.735 Bobcoins**; the cost was read from Bob's JSON output. Bob wrote `backend/` with 13 tests and a run log with `STATUS: DONE`.
- The loop then reported "local tests failed (exit 127)". **The fault was in Claude's script, not in Bob's code:** `clean_env run_with_timeout ...` asks `env` to start a shell function, which cannot work. `reviewer_loop.sh` had the same line. Fixed with a new helper, `clean_run`, in `lib.sh`.
- With the fix, Claude ran the lane's test command in the A1 worktree: 13 passed, and `GH_TOKEN` was absent from the test's environment. Claude emptied the false "tests failed" feedback file so that Bob is not told to repair working code.
- No PR exists yet. The next pass of the loop picks #3 up again as a claimed issue without a PR.

**Recorded as decided:** D-016 to D-020 (§2). D-017, D-018 (c) and (d), and the accept/stretch split in D-019 are Claude's choices under Le Tuan's delegation; a member may object, and that becomes a new decision.

**Done by Claude.**
- `contracts/README.md`: conventions for the request, offsets, `color` values and optional `post` fields. New `contracts/check_request.example.json` (`MOCK`). `contracts/` is protected; Le Tuan commits it as the human approval.
- `tools/agents/`: `clean_run`; lock files left out of the diff limit; the C1 test command.
- `HUMAN.md` section 11: one row for D-020.
- A comment on issue #2 for the planner, summarising D-016 to D-020.

**Tool versions reported:** Le Tuan Python 3.14.4; Brian and Lok Sang Node v23.11.0. Both meet the planner's minimums (Python 3.11, Node 20). They also reported "v26.13.1" for a second tool, which Claude could not identify.

**Flags from Claude** (`HYPOTHESIS`, judgments):
- **Image posts in the contest build** add a second input path eight days before the freeze, while the text path does not run end to end yet. The planner is told to schedule it after the walking skeleton.
- **Groq in the submission** would leave the product without IBM technology, which the Technical Execution criterion names. D-016 (c) keeps the Granite comparison for that reason.

**Not tested:** the reviewer loop, the merge into `dev`, the new diff-limit filter on a real PR (tested on a sample diff only), anything on macOS or Windows.

**Plan updates.** §1: LLM provider and API budget rows. §2: D-016 to D-020. §14: four items edited, one added. §3–§13 unchanged.

### 2026-11-19 — Le Tuan (+ Claude) — The loops show their work on the terminal

**Input.** Le Tuan reported that the loops print almost nothing while they work, so the team cannot follow a run and may close a terminal by mistake; the reviewer loop (the coordinating script) was the worst. He asked for loops that run as foreground processes with their log on the terminal, and for a live test with Lok Sang, with Truyen Anh running the reviewer.

**Cause** (`VERIFIED`, reading the scripts). Every long step sent its output to files only: `bob run --format json` prints one line at the end, the tests and the Claude review (`--output-format json`) went to files, and idle waits printed nothing. The reviewer printed nothing at all on a pass with no PR to review. **Also found:** Ctrl+C could leave `bob run` going, because GNU `timeout` puts its command in its own process group, so the terminal's Ctrl+C never reached Bob; `stop.sh --now` killed only the loop's direct children, with the same effect.

**Done by Claude** (process tooling in `tools/agents/`, not product code, so not in `bob_log/`).
- New `live.py`: reads Bob's `--format stream-json` events (format read from Bob Shell 2.1.0's own code: `message`, `tool_use`, `tool_result`, `error`, `result`) and Claude's `--output-format stream-json`, prints one line per tool call or reply, a heartbeat after 60 s of silence, and keeps the full output in the run folder. The Bob cost is still read from `stats.session_costs`.
- `lib.sh`: coloured, tagged log lines (`log.txt` now says which loop wrote each line); a countdown while a loop waits; `watch_step`, which runs a long step in the background so Ctrl+C is handled at once; a stop handler for Ctrl+C, TERM and HUP that asks each `timeout` to end its command, waits up to 40 s, then ends what is left.
- `worker_loop.sh` and `reviewer_loop.sh`: a start banner (mode, budget, how to stop), one line per stage, the reviewer lists every open PR and why it is or is not reviewed, and prints the verdict text it posts.
- `stop.sh --now` sends TERM to the loop only, so the loop ends its own run. New `watch.sh` follows the log from another terminal. `preflight.sh` checks `pgrep` and `live.py`.
- `HUMAN.md` sections 6, 8, 9 and 11: start loops in the foreground (or `tmux`), not with `nohup`.

**Tested** (`VERIFIED`, Le Tuan's laptop): `bash -n` on every script; `live.py` on a sample Bob stream and on one real Claude `stream-json` reply; dry runs of workers A1 and D1 and of the reviewer against the real repo (A1 would fix PR #9, D1 would start issue #6, the reviewer skips PR #9 as `review:changes`); the countdown and Ctrl+C in a pseudo-terminal; Ctrl+C, TERM and HUP during a run of a fake `bob` behind the guard each ended it within 2 s with no process left; `preflight.sh A1` GO.

**Not tested:** a real `bob run --format stream-json`, a live review with the new output, macOS and Windows (on Git Bash `pgrep` is missing, so Ctrl+C may leave a Bob run going; preflight warns).

**Also found** (`VERIFIED` with `gh` and `git`, 2026-11-19):
- `main` is **not protected**: there is no ruleset, and the API answers "Branch not protected". `HUMAN.md` section 5 asks for one.
- `dev` is 3 commits ahead of `main` (PRs #10 to #12, merged by the reviewer loop on 2026-11-16), so no human has reviewed `dev` into `main` yet.

**Next.** Le Tuan and Lok Sang did not run the live test. The team meets on Sunday 2026-11-22. Before that, Truyen Anh's Claude (Max), which knows the original orchestrator skill, reviews the workflow with the new prompt `prompts/agent_workflow/workflow_review_b2.md`. That prompt carries this session's context.

**Plan updates.** §1–§14 unchanged.

### 2026-11-22 — Le Tuan (+ Claude) — `main` and `dev` are protected

**Input.** Before the 2pm meeting, Le Tuan asked Claude to set up branch protection (`HUMAN.md` section 5) in his own signed-in Chrome, starting from the new-ruleset page. Earlier the same day he had Claude rewrite the team's Discord message as a fresh start: pull, preflight and a dry run before 2pm, then a shared live test at the meeting.

**Done.** Claude filled in the GitHub ruleset forms through Claude in Chrome. GitHub asked for the account password before creating the first ruleset. Le Tuan typed it and confirmed it himself. Claude entered no credentials.
- `Protect main` (ruleset 27852852), active, targets `refs/heads/main`:
  - require a pull request with 1 approval;
  - block force pushes;
  - restrict deletions.
- `Protect dev` (ruleset 27852904), active, targets `refs/heads/dev`:
  - block force pushes;
  - restrict deletions;
  - no pull-request rule, so the reviewer loop can still squash-merge.
- The bypass list is empty on both rulesets, so the repo owner is not exempt either.
- Every other option keeps GitHub's default. On `main`, for example, PRs that Copilot opens without a human need one extra approval, and merge, squash and rebase are all allowed.

**Verified** (`VERIFIED` with `gh api`, 2026-11-22):
- Both rulesets read back with the settings above.
- Rules in force on `main`: deletion, non_fast_forward, pull_request. On `dev`: deletion, non_fast_forward.
- The lane branch `A1/T01-…` has no rules, so workers can still push their branches.
- No script in `tools/agents/` pushes or merges into `main`. `reviewer_loop.sh` refuses to start when `BASE_BRANCH=main`.

**Not tested:** that a push straight to `main` is actually refused, and that a reviewer-loop squash merge into `dev` still works under the new ruleset.

**Effect.**
- Nobody, humans included, can push straight to `main` any more. Every change goes through a PR approved by a member other than its author, including Journal and `HUMAN.md` edits and this entry.
- The first PR waiting for that review is `dev` into `main`: PRs #10 to #12 are still unreviewed.
- This resolves the first finding of the 2026-11-19 entry.
- `HUMAN.md` is a humans-only file, so a human ticks the section 5 checkbox.

**Plan updates.** §1–§14 unchanged.

### 2026-11-22 — Le Tuan (+ Claude) — Planner questions 14 and 15 answered by delegation

**Input.** At about 22:45 EST, with the agent loops running overnight, Le Tuan asked Claude to answer questions 14 and 15 in `BACKLOG PLAN` (#2) on his behalf, choosing the option best for the project, because he could not do it by hand. The B2 planner, ticking hourly, had written no issue for lane C1 all evening because question 15 was open, and question 14 blocks any stored result.

**Done.** Claude chose the answers and recorded them as D-022 under Le Tuan's delegation. It posted them as a comment from Le Tuan's GitHub account on #2. The comment says that the answers were delegated to Claude and that any member may overrule them.

**Checked before answering** (`VERIFIED` 2026-11-22 with `gh`): the wording of questions 14 and 15 and their options in #2; that T23 (#26, merged in PR #31) stores no results because of question 14; that the planner reads answers from a comment on #2 or from §2.

**Not done.** Questions 16 to 21 in #2 are still open; question 18 needs a look in Chrome. §9's architecture sketch still lists "results" in SQLite; D-022 (a) applies until someone edits §9. This entry does not cover the rest of the 2026-11-22 meeting (the overnight run, the costs, lane D1); that entry is still to be written.

**Plan updates.** §2: D-022. §1 and §3–§14 unchanged.

### 2026-11-23 — Le Tuan (+ Claude) — Issue #6 moved from lane D1 to lane B1, and why it failed

**Input.** At about 00:05 EST Le Tuan asked Claude to check the overnight workflow. Claude found issue #6 (T04) claimed by lane D1 for about nine hours with nothing pushed. Le Tuan chose to move it to lane B1.

**Checked before the move** (`VERIFIED` 2026-11-23 with `gh`, `git` and the loop scripts):
- No branch `D1/T04-…` on origin, and no open pull request for #6.
- On `dev` at 977ea17 the brief's inputs exist: the `Finding` type in `extension/src/shared/annotation.ts`, `happy-dom` in `extension/package.json`, and a test runner that finds any `*.test.ts` under `src/`. Nothing exists under `extension/src/card/` yet.
- With the lane library sourced, `ready_issues B1` lists #6, and the D1 functions list nothing.
- All lane tests pass on `dev` at 977ea17: backend 260, extension 235, fixture 124.

**Not checked, and wrong.** Claude read the reviewer's mechanical check (label `lane:B1`, files inside lane B1's paths) and concluded that B1 may write under `extension/src/card/`. It did not run `path_allowed B1 extension/src/card/card.ts`. That function uses `path_owner`, which gives each file to the lane with the longest matching prefix, so the answer is no: the folder belongs to D1 only. The same rule is used by the worker before it commits and by the reviewer.

**What happened.** Truyen Anh restarted the B1 loop, which had stopped at its eight-run limit. It claimed #6 at 05:59Z; Bob wrote `card.ts` and `card.test.ts`; at 06:02Z the worker refused to commit them ("files outside the lane"), commented on #6 and set `needs-human`. Cost: one B1 Bob run. Nothing reached a branch.

**Lesson.** Before moving an issue between lanes, run `path_allowed <new lane> <each file in the brief>` with `tools/agents/lib.sh` sourced. A label does not change who owns a path.

**Not done.** How #6 continues is a decision for the team (see D-023, "Still open"). Lok Sang has not yet said why the D1 loop stopped. PR #51 (D-022, D-023) still needs a review by another member before the planner acts on D-022.

**Plan updates.** §2: D-023. §1 and §3–§14 unchanged.

### 2026-11-23 — Le Tuan (+ Claude) — Issue #6 back to lane D1, and why the D1 loop would not start

**Input.** Lok Sang reported in the team chat that the D1 loop would not start. The error was `Failed to inhibit: Access denied as the requested operation requires interactive authentication. However, interactive authentication has not been enabled by the calling program.` He added that logging in to GitHub again did not help. Le Tuan asked Claude to return #6 to lane D1 and to fix that error. He also asked who set the feature freeze for Nov 24, and whether IBM requires it.

**Found** (`VERIFIED` 2026-11-23 from the scripts on `main` at 752dece, and reproduced on Ubuntu):
- `keep_awake` in `tools/agents/lib.sh` ran `exec systemd-inhibit … "$0" …`. A fake `systemd-inhibit` that prints that message and exits 1 makes the loop exit with code 1 before it starts.
- `worker_loop.sh --live` checks Bob, `BOB_API_KEY` and the `gh` login before it calls `keep_awake`, so the GitHub login was not the cause.
- `HYPOTHESIS`: systemd refuses the inhibitor on Lok Sang's machine because his WSL session has no polkit agent. The message is systemd's standard refusal; it was not reproduced on WSL.
- Why the D1 loop stopped after its claim at 2026-11-22T20:11Z is still unknown.

**Done.**
- #6 restored to lane D1 (D-024).
- PR #60 (`tools/keep-awake-never-blocks` into `main`):
  - `keep_awake` skips the inhibitor on WSL, with a note to set Windows to never sleep;
  - elsewhere it tries a short test inhibitor first and runs without one if systemd refuses;
  - `preflight.sh` reports the same cases.
  
  Tests are listed in the PR. Review requested from Lok Sang. Until it merges, D1 starts without `--keep-awake`.

**Feature freeze, for the record.**
- The date Nov 24 comes from the §12 roadmap of 2026-10-31. That roadmap is `RECOMMENDED`: "Thanksgiving is Thu Nov 26. Plan the feature freeze for ~Nov 24 and aim to publish by Dec 1."
- No §2 row decides the date.
- `prompts/agent_workflow/planner_b2.md` (2026-11-15) makes it a rule for the planner: after 2026-11-24, approve only issues labeled `fix`.
- The contest rules as read on 2026-10-30 set one deadline, the end of the Contest Period on Dec 2, 2026 at 5 PM ET. Nothing in this Journal records an IBM requirement for a feature freeze.
- Moving the freeze is a human decision (`HUMAN.md` §3).

**Plan updates.** §2: D-024; in D-023, "the feature freeze is 2026-11-24" now reads "the planned feature freeze is 2026-11-24". §1 and §3–§14 unchanged.

### 2026-11-23 — Le Tuan (+ Claude) — Feature freeze moved to Nov 28 (D-025)

**Input.** After the entry above, Le Tuan asked Claude to draft a proposal for the issues still in progress at the freeze. Claude's draft, in draft PR #62, kept the scope freeze on Nov 24 and let a closed finish list merge until a code cut-off on Nov 27 at 12:00 ET. Le Tuan chose instead to move the freeze to Nov 28.

**Found while drafting** (`VERIFIED` 2026-11-23, `dev` at 71c1520):
- **The backend still returns `MOCK` results.** On `dev`, `POST /checks` and `GET /checks/{id}` return the `MOCK` annotation.
  - Extraction, evidence selection, comparison, validation and assembly exist as tested functions, and `fetch_page` is in PR #59.
  - No issue, approved or planned, connects them to the endpoint; the planner's milestones never named that step.
  - Issue #61 (T33, the HTTP fetcher) was written at 16:54Z. There is no real provider adapter yet.
- **The hover card is not built.** #6 is in progress in lane D1. The card near the pointer and hover hit-testing are planned rows that wait for it.
- **Pace.** With every loop running, 20 pull requests merged into `dev` from 2026-11-22 14:54 to 2026-11-23 01:13 EST.

**Decided.** D-025 in §2.

**What this means** (`RECOMMENDED`, Claude's reading):
- **When the new date takes effect.** The planner follows D-025 only once it is on `main`. If this pull request is not on `main` by the end of Nov 24, the planner applies the old rule from Nov 25 and approves only `fix` issues until it is.
- **More days do not make the check real.** The planner has no row that connects the pipeline to `POST /checks`, and it may spend the extra days on hop 2 or other M2 rows first. Claude recommends asking the planner on #2 to write that row and the two hover-card rows before other new work.
- **Less time after the freeze.** The evaluation, the user test, the video, the slides and the project page now share Nov 29 to Dec 2, with publishing aimed at Dec 1. Work that does not show the product (slides, page text, the video script) can start before the freeze.
- **Provider still open.** The provider for the submission is `OPEN`: Groq for development (D-016), and a Granite adapter accepted in D-019.

**Plan updates.**
- **§1:** the build-progress row names the Nov 28 freeze.
- **§2:** D-025.
- **§12:** the calendar note, and the W3 row (Nov 19–28).
- **`HUMAN_TODO.md`:** the Week 3 heading and the freeze row.
- **`prompts/agent_workflow/planner_b2.md`:** the freeze rule.
- **`AGENTS.md`:** no change; its `fix` row names no date.
- **The planner:** told in a comment on #2.

### 2026-11-23 — Le Tuan (+ Claude) — Afternoon: lanes unblocked, D1's silent commit failure, two exceptions

**Input.** Le Tuan asked Claude to keep the day's loops running and to unblock what agents could unblock.

**What happened** (`VERIFIED` 2026-11-23 with `gh`, `git`, the A1 log, and the D1 log that Lok Sang pasted):
- **PR #51 on `main`** at 17:12Z, approved by Truyen Anh: D-022 to D-025 apply.
- **A1:**
  - Le Tuan merged PR #59 (#58, `fetch_page`) into `dev` by hand at 17:01Z, after the reviewer said `needs-human` (four Bob runs). A hand merge skips the reviewer's clean-up, so at 17:05Z the A1 worker re-claimed #58 and parked it; Claude closed it. Review findings 2 and 3 of PR #59 are left for a follow-up row.
  - #61 (the HTTP fetcher) had failed the planner's own check twice. Claude checked its two unverified points on Python 3.14.4 and httpx 0.28.1, and Le Tuan approved it. A1 built it (PR #63), and the reviewer merged it.
- **Planner rows:** the planner wrote #65 (A1, results in process memory) and #66 (C1, the "See more" page). Both merged (PRs #67, #68). Brian's C1 loop ran.
- **D1:**
  - Lok Sang's loop ran. Bob's work passed the lane's tests four times but was never committed. Lok Sang's `git status` showed every file staged and nothing committed.
  - `submit_work` returns 1 without a log line when `git commit` fails, and the next pass runs Bob again. After four runs the loop parked #6. The four runs that reached the tests cost 2.861 Bobcoins, all for one issue, and nothing reached GitHub.
  - Cause, `HYPOTHESIS` with support: git had no user name and email on the WSL laptop. After Lok Sang set them, `tools/agents/submit.sh` committed and opened PR #64.
- **PR #64 and the two exceptions (D-026):**
  - The reviewer said `needs-human`: six run logs, against the three-run rule, and a 1px border that did not enclose the card.
  - Le Tuan allowed the extra runs (D-026 (a)) and sent the border back to Bob. To do that, Claude posted a human `REVIEW` comment with the border finding only, so that Bob would not touch `bob_log/`.
  - At 18:05:42Z PR #64 was merged into `dev` by hand from Le Tuan's account, 36 seconds after D1 had started the fix. The fix arrived as PR #69. Its branch had two merge bases with `dev`, so GitHub reported a conflict and the reviewer saw 82 files outside the lane.
  - With Le Tuan's permission, Claude merged `dev` into the branch (D-026 (b)). PR #69 then held two files and was mergeable.
- The reviewer held PR #69 at 18:32Z for process reasons only. Its code met every criterion, and the border fix was confirmed. It had correctly refused the run-limit note in #6's body as data that tells the reviewer to skip a check. It also found no §2 row for the run limit or for the merge commit, and noted that this was a second PR for one issue. Le Tuan chose to merge PR #69 by hand (D-026 (c)).
- **Tooling:**
  - PR #60 now also reports a failed commit, parks the issue instead of running Bob again, and checks git's identity in `preflight.sh`. Tested on Ubuntu; not tested on WSL.
  - PR #22 (P1–P9) got a review with eight findings, four of them to fix before merge.

**Lessons.**
- **Do not merge a PR into `dev` by hand while it carries `review:changes`.** A loop may be fixing it at that moment.
- **Close the issue after a hand merge.** A hand merge does not close the issue. The worker then re-claims it.
- **Check git's user name and email on every new laptop.** `preflight.sh` in PR #60 does this.
- **Record an exception in §2 on `main` before the reviewer meets it,** not in the issue body. The reviewer rightly treats a note in the issue that says "this is not a finding" as an instruction hidden in data.

**Open.**
- PR #69: Le Tuan merges it by hand, and Claude then closes #6.
- PRs #60 and #22 need an approval from a member other than their author.
- The planner rows asked for on #2 are not written yet: the Groq adapter, the pipeline in `POST /checks`, the hover card near the pointer, and hover hit-testing.

**Plan updates.** §2: D-026. §1 and §3–§14 unchanged.

### 2026-11-25 — Le Tuan (+ Claude) — Workflow check; question 22 answered (D-027)

- **State at 15:56Z**, `VERIFIED` with `gh` and the A1 log:
  - Nothing has happened on GitHub since 2026-11-24T16:50Z, when the planner opened #77. The last merges into `dev` were PRs #73 (T36, the Groq adapter) and #74 (T37), at 01:01Z and 01:02Z on 2026-11-24.
  - The planner wrote #75 and #76 (D1, hover card content and placement) and #77 (A1, hop-2 candidates) but never checked them: none has `approved`, `needs-human` or a check comment. `BACKLOG PLAN` has not changed since 2026-11-23T20:51Z.
  - So no lane has approved work. The A1 loop ran 130 passes after its restart at about 04:55Z, with no Bob run.
  - `dev` is 35 commits ahead of `main`. There has been no `dev` → `main` pull request since PR #19 (2026-11-22), so the human review of `dev` (D-012) has not covered about 28 merged PRs.
  - PRs #22, #60 and #70 into `main` have no approval yet.
- **2026-11-24, a full disk on lane A1.** From about 00:18Z to 00:45Z the disk of Le Tuan's laptop was full.
  - Bob's run on #72 died with "database or disk is full", and the loop reported it as a quota or sign-in problem.
  - Two counter writes were cut short. The night counters became empty files, so the caps counted again from 0 with 3 runs and 3.324 Bobcoins already spent.
  - PR #60 now writes counters atomically and stops the lane when a counter cannot be written or read (commit b89f5b6).
- **The planner as a cloud routine.** Truyen Anh's Claude could not create a scheduled cloud routine for the B2 planner: claude.ai answered 403 `repo_access_denied`.
  - On 2026-11-24 Claude checked the repository owner's settings: the Claude GitHub App was already installed on the Nguyen-Le-Tuan account, with access to all repositories, so the app was not the cause. Nothing was changed.
  - Likely cause, `HYPOTHESIS`: Truyen Anh's claude.ai account is not linked to GitHub.
  - Not known: whether `gh` inside a cloud run can create and label issues.
- **Question 22 answered (D-027):** Le Tuan chose the planner's recommendation for all four parts. Claude posted the answer on #2.

**Open.**
- The planner must run again: check #75 to #77, then write the pipeline row from D-027 once this row is on `main`.
- PR #70 (D-026, D-027) needs an approval from a member other than Le Tuan.
- D-027 (c): a `contract-change` pull request for the optional reason on `SourceDoc`, by a human.
- A `dev` → `main` pull request and its human review before the freeze.
- Question 16 (the provider for the submission and the deployment host) is still `OPEN`.

**Plan updates.** §2: D-027. §1 and §3–§14 unchanged.

### 2026-11-28 — Le Tuan (+ Claude) — Workflow check; question 25 answered (D-028)

- **Since the last entry:** 15 lane PRs and the CI PR reached `dev`, all on 2026-11-26 between 01:24Z and 17:47Z:
  - the pipeline in the check endpoints (#86), with `run_check` (#85) and the page's publication date (#82);
  - hop 2: its candidates (#88), the fetch of `d2` (#89) and the comparison with `d1` and `d2` (#100), plus the fixture's `MOCK` DOI link (#91);
  - the hover card: content (#83), placement (#84), "Copy evidence note" (#94), the provenance strip (#96) and their data from the content script (#106);
  - hover hit-testing (#101) and the context menu (#102, #107).
- **CI.** PR #103 added `.github/workflows/tests.yml` to `dev`. It runs the three lane test commands on every push to `dev` or `main` and on every pull request into them. Claude drafted it, Le Tuan committed it, and Truyen Anh approved and merged it at 16:31Z. Every run since has passed.
- **PR #99 (`dev` → `main`)** was opened with a review summary. It now holds 51 commits, from 44 PRs; three of those PRs were merged by hand (#59, #64, #69).
- **PR #108** adds `prompts/demo/browser_e2e_demo_video_v1.md`, for a Claude session on Truyen Anh's laptop. The session runs the whole system in Chromium, tests the merged features, and records a draft product walkthrough. Whether it has run is not known.
- **State at 2026-11-28T03:53Z**, `VERIFIED` with `gh` and the A1 log:
  - `dev` has been at 2971026 (#107) since 2026-11-26T17:47Z. There is no new issue.
  - **#97 (T50, D1).** The D1 loop claimed it at 2026-11-26T07:56Z and has pushed no branch after 44 hours. Every remaining planned row waits for it: choices 40 to 42 on #2, three D1 rows and two B1 rows, each written after the one before it is merged. Moving #97 to B1 would fail as D-023 did, because `path_owner` gives `extension/src/card/` to D1. Only the D1 loop can carry it.
  - **The A1 loop stopped** at 2026-11-27T16:23Z (TERM, then a forced stop). The laptop booted again at 22:40Z on a newer kernel. The cause is a `HYPOTHESIS`: an update and a reboot. A1 has no approved issue, and its Granite row waits for question 16.
  - **No review on four PRs into `main`:** #99, #108, #60 and #22. The B2 planner has made no change since 2026-11-26T17:47Z and logs the same state each hour.
- **Question 25 answered (D-028):** Le Tuan chose option (a), the planner's recommendation. Claude posted the answer on #2.

**Open.**
- Lok Sang restarts the D1 loop for #97 before the freeze.
- Question 16 (the provider for the submission; the Granite adapter) must be answered before the freeze, or the Granite row is not built.
- PRs #99, #108, #60 and #22 need an approval from a member other than their author.
- Le Tuan restarts the A1 loop, so that `fix` issues after the freeze are picked up.
- The results of the browser test, if Truyen Anh's session ran it.

**Plan updates.** §2: D-028. §1 and §3–§14 unchanged.

### 2026-11-28 — Le Tuan (+ Claude) — Afternoon workflow check; question 16 answered (D-029); demo prompt v2

- **State at 18:40Z**, `VERIFIED` with `gh` and the A1 log:
  - Lok Sang restarted the D1 loop. #97 (T50) was done on its third run and merged as PR #112 at 16:25Z, 3387 minutes after the claim (the planner's count).
  - Six PRs reached `dev` after 03:53Z, each with a reviewer PASS and green CI:
    - #111 (T54, the "Checking…" state, from D-028);
    - #112 (T50, the strip on one host);
    - #115 (T55, "Open evidence");
    - #116 (T56, the claim verdict line);
    - #119 (T57, the card gets the claim);
    - #120 (T58, "Also flagged here").

    `dev` is at adc5be9.
  - The last planned row, #121 (T59, B1, the hover side of "Also flagged here"), was created at 18:38Z and was being checked.
  - The A1 loop runs again since 03:56Z (started by Le Tuan), with no Bob run.
  - PRs #99 (57 commits), #108, #109, #60 and #22 into `main` still have no review.
- **Question 16, the provider part, answered (D-029):** Groq for the submission, no Granite adapter for now. Claude posted it on #2.
- **Demo prompt v2.** PR #108 now also adds `prompts/demo/browser_e2e_demo_video_v2.md`. v1 listed the features merged today as not built, and told the session never to show them. v2 adds them, with tests E15 to E19, and is meant to run on the frozen `dev` after the freeze.

**Open.**
- #121 approved and merged before the freeze.
- A review of the PRs into `main`.
- The Groq model (D-016 (a)), and a reading of Groq's data terms (D-016 (d)) before any text other than our own posts is sent to it.
- The browser test and the draft video on the frozen `dev`.

**Plan updates.**
- §1: the LLM provider row.
- §2: D-029; D-016 (c) marked superseded; D-019's Granite adapter marked deferred.
- §3–§14 unchanged.

### 2026-11-29 — Le Tuan (+ Claude) — Groq model chosen (D-030); syncing `main` after the squash merge of #99

- **A correction to the 2026-11-28 afternoon entry.** That entry said it was not known whether the browser test had run.
  - Truyen Anh's Claude session reports that v1 of the prompt ran on 2026-11-26, on `dev` at 2971026. It gave 13 PASS and 3 FAIL, five bugs (B-01 to B-05), and a 77-second draft video.
  - The report and the video are on Truyen Anh's laptop. Le Tuan's session has not checked them.
  - v2 is scheduled to start at 05:07Z, after the freeze. Truyen Anh records the results in his own entry.
- **PRs into `main`.** Truyen Anh approved #99, #108 and #109.
  - He merged #99 (`dev` → `main`) at 2026-11-28T18:47Z.
  - Le Tuan merged #108 and #109 at 02:28Z, so D-028 and D-029 are on `main`.
- **#99 was squash-merged.** Its commit `12bda03` has one parent, so `main`'s history does not contain `dev`'s commits.
  - T59 (#122) reached `dev` at 19:09Z, after #99.
  - A plain `dev` → `main` merge now gives an add/add conflict in `extension/src/content/hover.ts`. This was tried in a scratch worktree.
  - PR #123 syncs the two branches. It is a branch from `dev` with `main` merged in, the conflict resolved with `dev`'s `hover.ts` unchanged. Its diff against `main` is T59 alone: `hover.ts`, `hover-flags.test.ts` and one `bob_log` record.
  - Claude recommends merging #123, and every later `dev` → `main` PR, with a merge commit, not a squash, so that the two histories join (`RECOMMENDED`; it becomes a rule only when the team records it in §2).
- **Model chosen (D-030):** `openai/gpt-oss-120b` on Groq.

**Open.**
- PR #123 and this PR need an approval from Truyen Anh or Lok Sang.
- Groq's free-tier limits for the model and Groq's data terms (D-030 (b), D-016 (d)), and the licence check of D-030 (c).
- The results of v2, and the `fix` issues the planner writes from its demo blockers.
- After v2, a PR into `main` from Truyen Anh with `tools/demo/` and `docs/demo/`, without videos.
- #22 waits for Le Tuan's reading. #60 waits for Truyen Anh or Lok Sang, or it is closed.

**Plan updates.**
- §1: the LLM provider row.
- §2: D-030.
- §3–§14 unchanged.

### 2026-11-29 — Le Tuan (+ Claude) — Browser test v2; question 26 answered (D-031)

- **The browser test on the frozen `dev`.** Truyen Anh's Claude session ran prompt v2 on `dev` at a029030, fetched at 05:07Z.
  - Result: 18 PASS, 2 FAIL, 1 PARTIAL, with 17 of 50 Groq checks. The draft video is 83 seconds long and is on Truyen Anh's laptop.
  - The report, the shot lists and `tools/demo/` are in PR #125. Claude reviewed it for Le Tuan: no product file, no key, no code that reads `.env`, only local and fixture hosts, and every frame of a rehearsal video says that a stored result is replayed. Le Tuan approved it.
  - Bugs:
    - B-01: the demo blocker for the "lost at which hop" scene;
    - B-02, B-03, B-06 and B-07: major;
    - B-05: cosmetic.

    B-04 (no "Checking…" state) was fixed by #111.
- **Ten hours lost after the freeze.** The planner had the six `fix` rows ready by tick 106 (06:36Z). Each tick until 15:36Z said they waited for question 26, because no member had named a row on #2.
  - Truyen Anh's session expected the planner to start from its own six drafts. Le Tuan's session had not read the question.
  - Lesson: after the freeze nothing starts until a member answers on #2. Whoever reads a test report also answers the planner's question about it within the hour.
- **Question 26 answered (D-031):**
  - the six rows, plus a log line for failed checks;
  - B-01 fixed in the order of findings;
  - the planner adds `fix` to named rows once D-031 is on `main`.
- **PR #60 stays open until after the deadline.** Truyen Anh's session read it and found no bug, but recommended not changing the loops in the last days. Le Tuan agreed.

**Open.**
- This PR (D-030, D-031) and PR #123 need Truyen Anh's or Lok Sang's approval. Merge #123 with a merge commit.
- The `fix` issues: labelled by hand until D-031 is on `main`.
- A re-test and a new video after the fixes merge. 33 Groq checks are left in the job's budget.
- A §2 row for what D-019 accepted but was not built: image posts and Docling.

**Plan updates.** §2: D-031. §1 and §3–§14 unchanged.

### 2026-11-30 — Le Tuan (+ Claude) — Workflow checks; submission drafts; 69 branches removed; freeze reopened (D-032)

- **Lane B1 stopped, then came back.** The B1 loop claimed nothing from 16:33Z on Nov 29 until about 04:00Z on Nov 30, so B-01 (#133), the demo blocker, waited about 11 hours. Once Truyen Anh restarted the loop, Bob fixed it: PR #141, merged at 04:02Z.
- **B-06 (#130) waits for Truyen Anh.**
  - Bob's first run gave PR #142. The review (04:14Z) found `hover.ts` right and failed only on the new test file.
  - Bob's next three runs (04:20Z, 04:51Z and 05:21Z) stopped with "IBM Bob stopped with a quota or sign-in error".
  - At 05:52Z the loop labeled #130 `needs-human`.
- **Pull requests:**
  - #128 (T62), the "Also flagged here" variant of B-01, was closed as D-031 (b) decides.
  - PR #140 brings `dev` into `main`. Its head is `dev`, so it now holds six fixes, B-01 included. CI passes. Merge it with a merge commit.
  - PR #143 holds drafts of the project page and the slides (`docs/submission/`).
    - A separate Claude session fact-checked v1 against the code, `bob_log/`, GitHub and this Journal, and v2 fixes its 29 findings.
    - Numbers are pinned to `dev` at 6603a68.
- **69 branches removed from GitHub.**
  - **What was removed:** 68 branches with a merged PR, and one (#62) with a closed PR.
  - **How:** each was deleted only if its head still matched the PR's head. Each can be restored from its PR page.
  - **What remains:** six branches, `main`, `dev`, and the heads of PR #22, #60, #142 and #143.
- **A correction to the planner's run log on #2.** It says Le Tuan merged PR #123, #124 and #125 into `main`. In fact Truyen Anh (`Anh-08`) approved and merged #123 and #124, and merged #125 after Le Tuan's approval (`gh`, `mergedBy`).
- **Bobcoins, from `bob_log/` (`HYPOTHESIS`).** These count worker-loop runs only, at `dev` 6603a68, against a 50-coin trial. The event page said 40 (§15, 2026-11-12).

  | Lane | Bobcoins logged | Runs with no cost logged |
  |---|---|---|
  | A1 (Le Tuan) | 40.8 | 6 |
  | B1 (Truyen Anh) | 44.2 | 0 |
  | C1 (Brian) | 10.8 | 0 |
  | D1 (Lok Sang) | 15.3 | 8 |

  - Manual Bob use is not in these numbers.
  - Each member checks their balance with `/status` in Bob Shell, or with the gauge at the top right of the Bob panel in the IDE (Bob docs, read 2026-11-30). The Shell docs do not say whether `/status` shows Bobcoins.
- **How much of the planned scope is built** (`HYPOTHESIS`, Claude's count for Le Tuan).
  - **Measured against:** §8–§9, the four "wow" features of §4, D-019 (accepted, stretch and Le Tuan's additions), and the §11 evaluation.
  - **The result:** about 47% of 27 items, and about 90% of the core MVP.
  - **Not built at all:** nothing from the stretch list, Le Tuan's additions or the §11 evaluation.
- **D-032.** Le Tuan reopened the feature freeze until 23:59 ET tonight, to build more of that scope. The planner prompt now gives the new time.

**Recommended for tonight** (`RECOMMENDED`, Claude; not agreed):
1. **Merge PR #140 first,** before any new feature reaches `dev`, so that `main` is a known-good demo snapshot.
2. **Finish B-06 (#142).** Only its test file needs work.
3. **One status line after each check.** Today both of these cases show nothing:
   - a post with claims and no findings: "No differences found against …";
   - no source could be read: "Source unavailable — not judged" (§5 rule 6; the §11 storyboard at 1:20–1:45).
4. **A Granite model through local Ollama,** behind the provider interface.
   - It needs a §2 row that reverses D-029 (b).
   - Someone must confirm that the model runs on a member's laptop.
5. **A fixture measurement script in `tools/`:** the share of verified quotes, false alarms on faithful posts, and latency with n. Its results are labelled as fixture results, not held-out results.
6. **Re-test and record the final video on Dec 1,** after the freeze.

**Open.**
- Each member's remaining Bobcoins, and who writes tonight's code if Bob cannot.
- The rows for D-032, named on #2.
- This PR, #140 and #143 need a review by a member other than Le Tuan.
- SkillsBuild certificates and member details for the project page.

**Plan updates.**
- §1: the build-progress row is rewritten for 2026-11-30.
- §2: D-032 is added, and D-025's freeze date is marked superseded.
- `prompts/agent_workflow/planner_b2.md`: the freeze line now names D-032.
- §3–§14 are unchanged.

### 2026-11-30 — Le Tuan (+ Claude) — Tonight's lanes and rows (D-033)

- **Bobcoins reported.**
  - Lok Sang: 35 left.
  - Brian: 39.08 of 50 left, which matches the 10.8 that `bob_log/` shows for C1. Brian read it with `/status` in Bob Shell 2.1.0, which shows "Monthly Budget" and "Monthly Usage". So `/status` does show Bobcoins (`VERIFIED`, from Brian's screenshot).
- **Who can run what tonight.** Le Tuan and Truyen Anh carry their laptops to school, and Truyen Anh's Claude Max ends at 10 PM ET. So the B2 planner, the reviewer and lane B1 cannot run on Truyen Anh's laptop. D-033 moves them.
- **Done at once:**
  - **The tag.** `demo-safe-2026-11-30` was pushed at bfbf93e.
  - **B-06 unblocked.** `needs-human` was removed from #130 and PR #142, so Lok Sang's B1 loop fixes #142's three review findings. Its attempt counter starts at 0 on that laptop.
- **Not checked:**
  - whether Lok Sang has Claude Code or Codex for the reviewer;
  - whether `--keep-awake` works on Brian's macOS laptop (`config.sh` says macOS is untested);
  - whether Granite and Granite Guardian run through Ollama as the issues describe (`HYPOTHESIS` until someone runs them).

**Plan updates.** §2: D-033 added, and D-029 (b) is marked superseded for an optional Granite provider. §3–§14 unchanged.

### 2026-11-30 — Le Tuan (+ Claude) — The reopened freeze: what was built (D-034)

- **Who ran what.**
  - Lok Sang started no loop. Brian ran lanes A1, B1 and C1, and from about 20:00Z the reviewer with Claude Code, all on his laptop. He used the local `config.sh` edit of D-033 (a), with B1's login set to his own.
  - Le Tuan's session wrote and approved the issues (D-033 (c)). A fresh subagent checked each brief and simulated it on a copy of `dev` before approval.
  - The first checks found real defects in four briefs (T69, T71, T72, T73): a real model id in tests, untestable criteria, wrong facts about `FakeProvider`, and a row that no member had named (T72 then got its row on #2).
- **Merged into `dev`:**

  | Row | Issue | PR | Merge | Bobcoins (`bob_log/`) |
  |---|---|---|---|---|
  | T70, post p12 with a missing source | #145 | #149 | by hand, no review | 0.35 |
  | T71, optional Ollama provider | #146 | #151 | by hand, no review | 0.78 |
  | T69, the result line | #147 | #153 | reviewer PASS | 1.50 + 1.79 |
  | T75, backend Dockerfile | #154 | #155 | reviewer PASS | 0.62 + 0.42 |
  | T72, post p13 (70 vs 7 percent) | #152 | #157 | reviewer PASS | 0.92 |

  - The merged runs cost 6.37 Bobcoins in all. The failed T73 runs are not in `bob_log/`, so the real total is higher.
  - B-06 (#142) had been merged by hand the same afternoon, with a FAIL review on its test file; #130 was closed afterwards.
  - CI passed on `dev` at 3f6084a.
- **Not built.** Granite Guardian: T73 (#148) and T74 (#150).
  - #148 went `needs-human` twice: 8 Bob runs and no pull request. Its cause was not seen.
  - Le Tuan first set a drop deadline of 23:30 ET, then asked to wait. Both issues are still open.
- **What hand merges cost.** Brian merged #142, #149 and #151 into `dev` by hand before the reviewer ran.
  - **What went wrong.** A hand merge leaves the issue open. So the worker resumed #145 as "claimed, no open pull request" and ran Bob 4 more times.
  - **The knock-on effect.** Those runs, and the failed T73 runs, left uncommitted changes in the lane worktrees (`…-A1` on the T73 branch, `…-C1` on the T70 branch). Every later issue on those lanes stopped while preparing the worktree, before Bob ran: T75 four times, T72 once. This went on until Brian cleaned the worktrees, as Le Tuan's session advised (stash the changes, reset the issue's attempt counter). The loops claimed T75 and T72 minutes later; what exactly Brian ran was not seen.
  - **Lesson (`RECOMMENDED`).** Only the reviewer merges into `dev`. If a human merges, close the issue at once. A loop that says "uncommitted changes … a human cleans it up" needs a `git stash` in that worktree before anything else.
- **#60 merged into `main`.** Brian approved and merged it at 19:37Z, although the team had agreed on 2026-11-29 to leave it until after Dec 2. Truyen Anh's review had found no bug, and the loops ran after it. It is not reverted.
- **Also on `main` today:**
  - #140 (`dev` with B-01 and B-06), merged with a merge commit;
  - #143 (drafts of the project page and slides);
  - #144 (D-032, D-033).
- **D-034.** At 23:38 ET Le Tuan extended the freeze for T72 only. T72 merged at 23:45 ET, so the extension was not used. The freeze has been in force since.

**Open.**
- Granite Guardian (#148, #150): close them, or keep them for after Dec 2. Le Tuan decides.
- PR #158 (`dev` → `main`): needs a review by a member other than Le Tuan, and a merge commit. A human reads #151 (T71), because no reviewer saw it.
- The browser re-test and the final demo scenes with prompt v3 (PR #156), on `dev` at 3f6084a.
- The submission: project page, slides, video, certificates for all four members, and publishing.

**Plan updates.**
- §1: the build-progress row is rewritten for 2026-12-01.
- §2: D-034 is added.
- §3–§14 are unchanged.

### 2026-12-02 — Le Tuan (+ Claude) — The deadline is Dec 10 (D-035); the Claude-written night branch (PR #160)

- **The deadline (D-035).** While looking up the contest links on 2026-12-01, Le Tuan's session found that the Event Page and the current rules both say **December 10, 5:00 PM ET**. The session read the rules PDF's page 2. Le Tuan reopened the freeze. The new freeze date is `OPEN`.
- **A night branch, written by Claude.** At about 01:30 ET on Dec 1, Truyen Anh gave his Claude session full access on a new branch to improve the app overnight. The session's report says that Truyen Anh reported Le Tuan's agreement, and chose "Claude writes the product code" after being told the IBM Bob rule. Le Tuan says he asked for it.
  - **Where it is.** Branch `night/claude-2026-12-01`, 22 commits, pushed on Dec 1, and PR #160 into `dev`. The PR asks for no merge before a human review.
  - **How it is labelled.** Every product commit says "Claude-written product code". `BOB_LOG.md` lists the changes.
  - **Its size.**
    - Product code: 21 files, +657 −90.
    - Tests: 11 files, +777 −30.
    - Bob wrote about 5,900 product lines on `main`.
    - Demo tooling and docs: about 2,850 more lines.
  - **What it adds.**
    - **Colours:** Coral only for a confirmed different number; Mint (`supported`); Lavender from the source's date.
    - **Progress:** "Checking…" names its stage, in background checks (`CHECKS_IN_BACKGROUND=1`, off by default), and a failed check says "Check failed — try again".
    - **The source link:** an "Other source…" button.
    - **The lost-hop rule:** a fix for a quote that is only partly in the article. The lost-hop sentence also shows under "Also flagged here".
    - **Groq:** a 429 is retried.
    - **IBM Granite 3.3 8B** run locally through Ollama, the first live Granite run.
    - **A narrated video** with generated (sine-wave) music.
  - **Tests and review.**
    - Tests: backend 742, extension 652 and fixture 251, all passing; CI passed on PR #160.
    - A second Claude agent reviewed the code once. Its six reproduced defects were fixed with tests, and eight open points are listed in `docs/demo/night_report_2026-12-01.md`. One of them: "time mismatch" compares with the date of the check, not of the post.
  - **Decisions it reverses or extends** (listed in `BOB_LOG.md`):
    - the backend may say `supported`;
    - unverified quotes are repaired where the words exist;
    - D-028's single "Checking…" state now names stages;
    - Coral needs a confirmed number.
  - **The fixture consistency check** (`tools/demo/consistency.py`, five checks per post; not the held-out evaluation).
    - **Groq:** 25 of 25 planted differences found, 0 Coral on a post other than p13, and 0 unverified quotes.
    - **Granite:** 19 of 24, and it flags the faithful post p1 every time, with 9 unverified quotes.
    - These runs came before the review fixes.
  - **Groq's free tier** was used up at about 03:35 ET: 200,000 tokens a day for this key and model.
- **Against our own rules** (Le Tuan's session read them from the night report):
  - **Social platforms.** The night session's automated browser opened Reddit and nih.gov. Reddit answered with a bot check, and the session stopped there, without working around it. Opening Reddit at all goes against `CLAUDE.md` ("Never browse, scrape, or call the APIs of social platforms"; D-006).
    - The branch also holds `docs/demo/reddit_take_by_hand_2026-12-01.md`, a guide for a person to record a real Reddit post.
    - **Not done, and not to be done without a §2 row that reverses D-006.** Showing a real person's post would also go against §3 (IP).
  - **Non-fixture text sent to Groq.** The night video's "real public page" scene sent one sentence of fda.gov, compared with medlineplus.gov, through Groq. D-016 (d) allows only `MOCK`, dev and fixture posts to the provider until its data terms are read.
  - **Product code by Claude.** `CLAUDE.md` allows it only when the team decides so in the Journal and records it. It is recorded in `BOB_LOG.md`, but no §2 row decided it. Merging it would make about 10% of the product's code Claude's. The project page would then have to say so.
- **Open.**
  - **What to do with PR #160.** Options:
    - merge it, saying on the project page which parts Claude wrote;
    - or give its changes to IBM Bob as briefs, with its tests as acceptance criteria, in the recorded four-lane session of D-035, and keep its demo tooling and docs. This is Claude's recommendation (`RECOMMENDED`).
  - **The new freeze date.**
  - **Bobcoin balances.** Brian's `/status` shows a *monthly* budget, so the trial may reset each month (`HYPOTHESIS`).
  - **Do not hand-merge PR #160.** The reviewer loop will answer NEEDS-HUMAN, because it is not a lane branch.

**Plan updates.**
- §1: the build-progress row.
- §2: D-035.
- §3: the contest period and the deadline.
- `prompts/agent_workflow/planner_b2.md`: the freeze line names D-035.

### 2026-12-02 — Le Tuan (+ Claude) — Night branch merged; the rules are relaxed (D-036)

- **Le Tuan's decision.** He chose to keep the night branch and allowed, after the fact, the rules it broke (D-036). PR #160 was merged into `dev` at his request (03c671e).
- **The open items of the previous entry are closed by this decision:**
  - what to do with PR #160;
  - Claude-written product code;
  - the Reddit and nih.gov visits;
  - the fda.gov text sent through Groq.
- **The new principle (D-036 (f)).** An agent that meets a rule blocking a clear benefit names the rule and asks Le Tuan to review it, rather than just refusing.
- **Still binding (D-036 (g)).** The competition rules and third-party terms. A real Reddit post in the video therefore waits for Le Tuan's review of rules §10.
- **The README.** It describes the workflow mainly through the recorded session of four members using IBM Bob (D-035 (b)).

**Plan updates.**
- §1: the work-split and data-handling rows.
- §2: D-036 added. D-006 relaxed. D-016 (d) and D-028 (a) superseded.
- `CLAUDE.md` and `AGENTS.md` follow D-036.

### 2026-12-05 — Le Tuan (+ Claude) — Real-platform testing is mandatory (D-037); how far the product has been tested

- **D-037.** Le Tuan decided two things:
  - a real Reddit post may be shown in the video;
  - the product must be tested on X and Reddit before the video. The MOCK fixture alone is not enough.
- **How far it has been tested** (`VERIFIED` from `docs/demo/e2e_report_2026-12-01.md`, `docs/demo/night_report_2026-12-01.md` and the code on `dev` at 03c671e):
  - **Unit and lane tests:** backend 742, extension 652 and fixture 251, on the night branch.
  - **Browser tests:** only in Playwright's automated Chromium, and only on the MOCK fixture.
    - The v3 re-test (`3f6084a`, Groq) gave 27 PASS and 1 PARTIAL of 28.
    - The night branch's last fixes were browser-tested on local Granite only. The Groq allowance had run out.
  - **Real pages:** one public page (an fda.gov sentence checked against medlineplus.gov), which found no difference. So no highlight or card has yet been seen on a real page.
  - **Never:** X, Reddit, branded Google Chrome, the right-click menu in a real browser, or a real article → study chain through a DOI.
- **Risks on X and Reddit**, from the code (`HYPOTHESIS` until tested):
  - **Unreadable sources.** The backend fetches the linked page with an honest User-Agent (D-017), so sites behind bot protection answer "Source unavailable". nih.gov did so in the night run.
  - **Highlights.** Their `::highlight` style sits in the page's `<head>`, so text inside a shadow root would not be coloured.
  - **Styles.** The card and buttons add inline `<style>` elements, which a strict site CSP might block.
  - **Re-rendering.** A re-rendered post drops its highlights (D-022 (b)).
  - **X links.** X's links go through `t.co`; the backend follows up to 5 redirects.
  - **Groq's free tier** allows about 200,000 tokens a day for this key.
- **Next.** A short pre-test in real Chrome on two X and two Reddit posts, before the in-person session. Then, in the session, the four Bob lanes fix what the pre-test finds, and the members test on X and Reddit and record it.

### 2026-12-06 — Le Tuan (+ Claude in Truyen Anh's session) — Research: finding the study when a post has no link

- **The question.** When a post cites a study but links nothing, Check stops at the paste prompt (D-018 (d)). Le Tuan asked for research only: can the product find the study, get text it may legally use, let the reader pick the right candidate, and then run the comparison it already has, at 0 USD (D-016)?
- **Where it is.** `docs/research/source_discovery_2026-12-06.md`, added in the same pull request as this entry (branch `research/source-discovery`). No product code was written, no issue was opened, and nothing is decided.
- **How.** Six research agents worked in parallel: search APIs, legal text, library access, query building with a small live probe, news discovery, and fit with the code.
  - The session then re-checked the code references, the OpenAlex price list and the Semantic Scholar licence. It re-scored the probe offline from the saved responses, and every headline number reproduced.
  - No social platform was opened, and no key, account or email was used.
- **Findings** (tags as in the report):
  - **The query decides.** This was a small probe, not an evaluation: 15 `MOCK` posts about real, publicly reported studies (`VERIFIED` for this sample only).
    - The right study was in the top 5 for 0 of 15 posts when the post text was sent as is, and for 2 with plain keywords.
    - With scholarly terms written by an LLM ("Tylenol" → acetaminophen), it was in the top 5 for 12 and at rank 1 for 7, merging five APIs. OpenAlex alone, in its own order, had it in the top 5 for 11.
    - Claude wrote those terms blind, standing in for `openai/gpt-oss-120b`. The product's own model is unmeasured.
  - **OpenAlex is the best single search API** (`VERIFIED` 2026-12-06).
    - It indexed all 15 studies, had an abstract for 14, and answered in a median 265 ms.
    - Its data is CC0, and a DOI lookup is free.
    - Without a key it allows about 100 searches a day per IP; a free key allows about 1,000.
  - **The text we may use:** the abstract, compared transiently, with at most two attributed sentences quoted; and open-access full text through PubMed Central's BioC API, which carries the licence. Never paywalled text. The fair-use reading is a `HYPOTHESIS`, not legal advice.
  - **Library access: a doi.org link only.** A member's library login or EZproxy, paywalled text fetched in the reader's browser, and the LibKey API with a library's key are not allowed (`HYPOTHESIS` reading of `VERIFIED` licence clauses).
  - **The news-article hop: skip it.** GDELT answered 4 of 6 test queries with HTTP 429. Google News RSS is barred by robots.txt and Google's terms.
  - **Text aimed at AI agents.** OpenAlex's docs and its keyless responses tell agents to ask their user for an email address and request a key with it. No agent did. A key is a human credential task (D-004).
- **Claude's design** (`RECOMMENDED`, not agreed):
  - When Check finds no link, the backend turns the selection into a short scholarly query through the provider, with plain keywords if that fails. It then searches OpenAlex (a new `POST /sources/search`).
  - The extension shows "Possible sources — pick one": up to 5 studies, none picked in advance. "None of these" opens today's paste prompt.
  - A pick sends the usual check with `source_url` = `https://doi.org/<DOI>` and a new optional field, `source_origin: "search_pick"`.
  - The backend reads the abstract through the OpenAlex DOI lookup, never the publisher's page. It skips hop 2 and records the edge `reader → d1` with `basis: "search_pick"`, never `post_link`.
  - The card says "Source chosen by you from search results — the post did not link it." and "Compared with the study's abstract only, not the full paper."
  - The query and the candidates are never stored or logged. The job row keeps the doi.org link as its source URL, as it keeps a link today.
  - The contract changes are additions only, in one PR approved by a human (H0).
  - About ten must-have issues of at most 300 lines, all testable offline: five for A1, four for B1 and one for D1. Lane A1 is the bottleneck. If they are not ready by the freeze, the product ships without the feature and the paste prompt stays.
- **Open, for Le Tuan** (D-036 (f); the report's §6 gives Claude's proposal for each):
  1. Build it for Dec 10 or not, and the freeze date (D-035 (b) left it `OPEN`).
  2. May a source the reader picks be compared and shown, though the post never linked it? §0 shows the chain "only along links we can actually observe".
  3. May 3–8 words derived from the post go to OpenAlex, a new third party (D-006 (e))?
  4. The contract PR (H0).
  5. Who registers the free OpenAlex key, with a team address?
  6. Does the search start by itself when no link is found, or from a "Find possible sources" button?
- **Not verified.**
  - How often the right study appears for real X and Reddit posts. The D-037 tests could note it for each post without a link.
  - Groq's data terms (D-030 (b)).
  - Whether CC BY text counts as clear of third-party rights for the video (D-036 (g)).

**Plan updates.**
- §1: the Search API row notes Claude's recommendation. It stays `OPEN`.
- §14: an open question on posts without a link.
- §2: no row yet. Le Tuan decides once the members have reported their Bobcoin balances, and D-038 then joins this pull request.

### 2026-12-08 — Le Tuan (+ Claude) — Source search for posts without a link: D-038 and nineteen issues for the night

- **The decision (D-038).** The members reported their Bobcoins from Bob Shell `/status`: Le Tuan 7.82, Lok Sang 31, Truyen Anh 7, Brian 15. Le Tuan then said "Bắt đầu chia việc đi" ("start dividing the work") and, for the freeze, "Yes, noon Dec 9". D-038 answers the six questions of the 2026-12-06 entry.
- **The issues.** Le Tuan's Claude session wrote the briefs in place of the offline B2 planner (D-033 (c), D-035 (b)):
  - four fixes from the real-page test (D-037): #166 to #169;
  - fifteen feature issues: #170 to #178 in A1 and D1, and #179 to #184 in B1.
  - The rows are named on #2, in two comments: [A1, C1 and D1](https://github.com/Nguyen-Le-Tuan/IBM_AI_builder_challenge/issues/2#issuecomment-7528280041) and [B1](https://github.com/Nguyen-Le-Tuan/IBM_AI_builder_challenge/issues/2#issuecomment-7528471102).
- **How they were checked.** A fresh checker subagent applied the planner's nine-point check to every brief.
  - Four briefs failed on size alone and were split in two: T82 (the OpenAlex transport, then the searcher), T84 (the study reader, then the pick wiring), T86 (the panel's searching state, then its results) and T89 (the wiring behind a flag, then turning it on, now T91). T85's and T89's tests were shortened.
  - Smaller fixes: T77 also adds one sentence to the claim-extraction prompt, so that "X says" stays inside a quote; T83's test now proves that a pick skips hop 2; T84a matches a DOI exactly.
  - Sixteen briefs passed before they were created. Three had failed one point each in their last check: T86a and T86b on testability (a T86a test would have broken once T86b's code was in), and T89 on size (about 335 changed lines). The checker's fixes were in them when they were created, but the second check that the planner asks for (section 5) was skipped, and T86a (#180) was approved with "Check: 9/9" in its comment. The session saw the slip when it approved the rest. A second fresh checker then gave 9/9 to T86a, T86b, T89 and T91 (T91 against T89's final text). Its optional edits went into the four briefs, and #180 got a correction comment.
- **Approval.** Le Tuan's Claude session approved all nineteen on Dec 8, by his delegation (D-033 (c), D-035 (b)).
  - First, seven within the planner's limits (at most 3 approved issues waiting per lane, at most 12 open in total): #166, #168, #169, #177, #179, #180 and #182. A1 could take only one, because it already held two older approved issues, #148 (`needs-human`) and #150, which waits for #148.
  - Le Tuan then waived those limits for the night ("Duyệt nốt 12", D-038 (a)). The session approved the other nine A1 issues at once (#167, #170 to #176, #178), and #181, #183 and #184 after their second check. The `Blocked by:` lines keep the order.
- **The freeze.** 12:00 ET on Wednesday Dec 9. #184 (T91) is the only issue that turns the feature on, and it waits for every other feature issue. If it is not on `dev` by then, the build ships without the feature, and the paste prompt stays as it is.
- **Session trouble.** The five-hour usage limit stopped all four drafting agents at once. When the session resumed, its scratchpad had been cleared, so it rebuilt every draft from its own transcript before it went on.
- **Loop trouble in the evening.**
  - Bob's API key was invalid or expired on Lok Sang's laptop: `Error: Request Failed. Invalid or expired API key.`, exit 1 after 8 s (his loop log, posted on Discord at 17:06 ET). The loop did not know the error and counted each run as an attempt, so it parked #166 at 16:51 ET after four runs in two minutes.
  - The same error took three of the four D1 runs on #169 on Le Tuan's laptop, from 16:14 to 16:22 ET. The fourth run, at 16:27, did the work (58 s, 0.99 Bobcoins). Le Tuan merged its PR #185 at 19:43 ET.
  - After the park, the run logs the loop wrote stayed in the A1 worktree, so #167 failed at "preparing the worktree". Each failed preparation still counted as an attempt, and #167 was parked at 18:55 ET as "4 Bob runs did not get this issue through review", although Bob never ran on it. #170 was next.
  - Le Tuan asked his session to fix the loop ("Sửa ngay"). PR #186, into `dev`, makes three changes. An invalid key gives its attempt back and stops the loop with the fix. A pass that cannot prepare the worktree gives its attempt back. A park stashes the parked issue's leftovers. A sandbox test fails 9 of its 18 checks on `dev` and passes all 18 on the branch. The PR waits for Le Tuan's review (`needs-human`, because `tools/` is protected).
  - Truyen Anh ran out of Bobcoins (reported by Le Tuan), so C1 (#168) needs another laptop. Her reviewer loop still runs.
  - Le Tuan merged PR #186 into `dev` at 20:08 ET, and Truyen Anh merged the Journal PR #187 into `main` at 20:10 ET.
  - Le Tuan asked his session to check the loop again. It found three more problems:
    - The loop looked only for open PRs when it chose an issue to resume, and the reviewer closes an issue only after its own merges. 12 seconds after Le Tuan merged PR #185 by hand, the D1 loop resumed #169 and parked it as "4 Bob runs did not get this issue through review". #169 stayed open, so #177 was blocked.
    - The quota check also read `bob.log`, which holds the prompt and Bob's tool output. Its words matched there in 34 of the 58 runs kept on Le Tuan's laptop, mostly `429` inside timestamps and line numbers. A timeout or a failure of Bob's service in such a run would have been taken for a quota error and counted as an attempt. This had not happened yet.
    - A run that failed before Bob did anything, with a message the loop does not know, still counted as an attempt. Running out of Bobcoins may look like this; nobody has seen that message yet.
  - At Le Tuan's request ("Sửa ngay"), the session closed #169 at 20:30 ET, because its PR #185 was merged, and opened PR #188 into `dev`. The loop now closes an issue whose PR was merged after its claim, reads quota errors only from `bob.err`, and stops after two runs in a row in which Bob did nothing; neither run counts as an attempt. The sandbox test, now 38 checks, passes 25 of them on `dev` and all 38 on the branch. The PR waits for Le Tuan's review (`needs-human`).
  - At 20:16 ET no worker loop was producing work: A1 waited for Lok Sang's cleanup, B1 had claimed nothing, C1 had no laptop, and D1's #177 was blocked by #169 until 20:30 ET.
- **Still open.**
  - Done: Le Tuan merged #163 at 16:23 ET. Its last Journal commit reached `main` through #187.
  - The free OpenAlex key (D-038 (f)): Le Tuan registers it and puts it in `backend/.env`. Without it, OpenAlex allows about 100 searches a day per IP (2026-12-06 entry).
  - How often the right study is found for real X and Reddit posts is still unmeasured.
  - A1 needs four steps before it can go on:
    - Lok Sang makes a new key.
    - He stashes the run logs in the A1 worktree.
    - He resets the attempt counts of #166, #167 and #170 (his call).
    - #166 and #167 lose `needs-human`.
    #174 waits for #166, and #176, #178 and #184 wait for #174.
  - Which run limit holds: `tools/agents/config.sh` allows four Bob runs per issue (`MAX_ATTEMPTS=4`), while AGENTS.md §4 says three (D-036 (f)). PR #185 was flagged for its fourth run, although three of its runs were the key error. If the team picks four, change AGENTS.md §4, not `config.sh`: every laptop has local edits in `config.sh`, so a change to it would make `git pull` refuse.
  - Le Tuan reviews PR #188. After the merge, every laptop pulls `dev` and restarts its loop.
  - B1 had not claimed an issue by 20:16 ET, although #179, #180 and #182 were ready. Whether Brian's loop runs is not known.

**Plan updates.**
- §1: the Content class and Search API rows are `DECIDED` (D-038).
- §2: D-038 added.
- §14: the question on posts without a link is closed by D-038.
- `README.md`: the privacy line names OpenAlex.

### 2026-12-09 — Le Tuan (+ Claude) — Night workflow check; three PRs merged by hand; the run limit is four (D-039)

- **The check, at 01:00 ET.** Le Tuan asked his session to check the workflow before he slept.
  - On his laptop, the C1 and D1 loops ran, started at about 21:09 and 20:39 ET on Dec 8. Both were idle: their lanes had no approved issue left, since #168 and #177 were merged. An idle loop calls no model.
  - Three PRs waited for a human: #192 (B1), #197 and #198 (A1). In each, the reviewer's only blocking finding was "three Bob runs on one issue" from `AGENTS.md` §4, while `config.sh` allows four. #198 also had one test gap (D-039 (c)).
  - With two PRs open, lane A1 could start none of its six ready issues (#172 to #176, #178). B1's #181 waited for #180.
  - In a scratch worktree, `dev` at 0ec8b52 with all three PRs merged passed every test: backend 817, extension 735.
- **Estimates, from `bob_log/` only; nothing was seen on the other laptops.**
  - A1 on Lok Sang's laptop: five runs cost about 6.9 Bobcoins from 21:05 ET.
  - B1 on Brian's laptop: seven runs cost about 8.75 Bobcoins.
  - If each loop was started once, each had one or two runs left before its cap per start (8 runs, 10 Bobcoins).
  - Le Tuan's laptop has about 2.3 Bobcoins left: 7.82 minus about 5.56 for tonight's D1 and C1 runs. `/status` was not read.
- **The decision.** Le Tuan answered at about 09:55 ET (D-039). Overnight nothing had moved: the three PRs still had the heads that were tested.
  - At 09:56 ET the session merged #197, #198 and #192, each pinned to its tested head, and closed #170, #171 and #180.
  - At 09:57 ET it merged PR #199, the rule change in `AGENTS.md` §4 and `HUMAN.md` §11.
- **At 09:58 ET** no PR was open and no A1 or B1 issue was claimed. Ready: A1 #150, #172 to #176, #178; B1 #181, #183, #184.
- **Still open.**
  - The freeze is 12:00 ET today (D-038). What is left of the feature is a chain:
    - A1: #172, then #175, #176 and #178, with #173 and #174 alongside;
    - B1: #181, then #183;
    - #184 turns the feature on, and it waits for all of them.
    If #184 is not on `dev` by the freeze, the build ships without the feature (D-038 (a)).
  - Whether the A1 and B1 loops and Truyen Anh's reviewer loop are running cannot be seen from Le Tuan's laptop.
  - The test gap in #198 (D-039 (c)).

**Plan updates.**
- §2: D-039 added.

### 2026-12-09 — Le Tuan (+ Claude) — The freeze moves to the end of the slice, at the latest 23:59 ET (D-040)

- **After the merges of D-039 (b), at 09:56 ET.**
  - Lane B1 (Brian's laptop) went on at once. It claimed #181 at 10:01 ET. The reviewer loop merged PR #201 (#181) at 10:13 and PR #202 (#183) at 10:25 ET.
  - B1 has only #184 left, which waits for the A1 issues.
  - Lane A1 had claimed nothing by 10:07 or by 11:19 ET. Its loop on Lok Sang's laptop has most likely stopped. Le Tuan's laptop cannot see why.
- **The decision (D-040).** Le Tuan moved the freeze: it comes when #184 is on `dev`, and at the latest at 23:59 ET today.
- **Still open.**
  - Someone restarts A1. Lok Sang's laptop has the Bobcoins for it; by the `bob_log/` arithmetic of the entry above, Brian's and Le Tuan's do not.
  - Left: six A1 issues, then #184.
    - A1: #172, then #175, #176 and #178, with #173 and #174 alongside.
    - On Dec 9, B1 took about 12 minutes per issue from claim to merge when the review passed at once (#181, #183).

**Plan updates.**
- §1: the Build progress row names the freeze of D-040.
- §2: D-040 added; D-038's freeze date marked `SUPERSEDED by D-040`.

### 2026-12-09 — Le Tuan (+ Claude) — IBM Bob outage; the freeze may wait until noon on Dec 10 (D-041)

- **The message.** Le Tuan pasted an organizers' message. Its three points are in D-041 (b).
  - It also listed the steps to create a key on IBM's Bob site. Each member creates their own key; no agent does it.
- **What it explains.** A1's loop on Lok Sang's laptop came back at 11:23 ET. It claimed #172 and posted "IBM Bob stopped with a quota or sign-in error (exit 1)". The loop pauses 30 minutes and retries. Since PR #188 it stops after two runs in a row in which Bob did nothing.
- **B1 had done #181 and #183 by 10:25 ET**, so Bob worked for Brian until then.
- **The deadline was checked and could not be confirmed** (D-041 (c)). Only Le Tuan's report supports the extension, so §3 marks it a `HYPOTHESIS`.
- **The decision (D-041).** Le Tuan moved the latest freeze to 12:00 ET on Dec 10.
- **Still open.**
  - New Bob keys:
    - Lok Sang, for A1: six issues (#172 to #176, #178);
    - Brian, for B1: #184;
    - Le Tuan, only if his laptop runs Bob again. C1 and D1 have no issue left.
  - Confirm the extension in writing.
  - Le Tuan merges #189, then this PR (#200).

**Plan updates.**
- §1: the Build progress row names the freeze of D-041 and the unverified extension.
- §2: D-041 added; D-040's latest time marked `SUPERSEDED by D-041`.
- §3: the deadline bullet notes the reported extension as a `HYPOTHESIS`.

### 2026-12-09 — Le Tuan (+ Claude) — Le Tuan's Bob trial has expired; A1 parked #172 on quota errors

- **Le Tuan's Bob trial has expired** (he reported it at about 13:50 ET). He has no Bobcoins left, so his laptop can run no lane. Its C1 and D1 loops still poll, with no issue to take.
- **Bobcoins left, estimated** from the run costs in `bob_log/` on `dev` against the counts of D-038. Neither member read `/status`.
  - Brian reported 15 on Dec 8. Ten B1 runs since then cost about 14.4, which leaves about 0.6. That may be too little for #184; a run usually cost 1.2 to 2.1.
  - Lok Sang reported 31. Logged A1 runs cost about 6.9. More runs on #170 before 01:23 ET Dec 9 were not kept in `bob_log/`.
  - Truyen Anh has none (2026-12-08 entry).
- **A1 parked #172 on quota errors.**
  - The A1 loop on Lok Sang's laptop claimed #172 at 11:20 ET. Bob then stopped four times with "a quota or sign-in error (exit 1)": at 11:20, 11:23, 11:54 and 12:25 ET.
  - At 12:56 ET the loop parked #172 as "4 Bob runs did not get this issue through review", and at 12:57 it claimed #174.
  - On `dev` (PR #188), a quota error in a run where Bob did nothing gives its attempt back, and the loop stops after two such runs in a row. So the loop on Lok Sang's laptop runs scripts from before #188. This is an inference; his laptop was not seen.
  - #174 will most likely end the same way. After that no A1 issue is ready, because #173, #175, #176 and #178 wait for #172 or #174.
- **The cause of the quota error is not known.** It may be a key issued before the outage (D-041 (b)), or an expired trial like Le Tuan's. Lok Sang's `/status` would tell.
- **Still open.** Before A1 can go on, on Lok Sang's laptop:
  - stop the loop;
  - check Bob Shell `/status`;
  - make a new key if needed;
  - `git pull` on `dev`;
  - set `attempts-issue-172` and `attempts-issue-174` in `~/.local/state/iehl-agents/counters/` to 0;
  - restart the loop.
  Then a member removes `needs-human` from #172, and from #174 if it is parked. If Brian's Bobcoins do not cover #184, someone else's laptop has to run it.

**Plan updates.**
- §1: the Bob trial allowance row notes that Le Tuan's trial has expired.

### 2026-12-10 — Le Tuan (+ Claude) — Overnight: #174 merged, #172 still parked; deadline confirmed; freeze tonight (D-042)

- **Overnight.**
  - Lok Sang's Bob worked again in the evening. The A1 loop's run on #174 at 20:16 ET on Dec 9 ended `STATUS: DONE`, and the reviewer merged PR #204 at 20:24 ET.
  - #172 kept the `needs-human` of its park at 12:56 ET. #173, #175, #176, #178 and #184 all wait for it, so nothing else moved overnight.
  - The 22:00 ET reminder to message Lok Sang was a scheduled task on Le Tuan's laptop. What came of it is not recorded here.
- **The backup prompt is on `dev`.** On Dec 9 Le Tuan asked his session for a prompt that lets Truyen Anh's Claude Code write the remaining issues if Bob cannot ("Viết prompt").
  - The prompt is `prompts/agent_workflow/claude_backup_worker_v1.md`, merged by hand at 10:11 ET (PR #203, D-036 (e)). The reviewer's `NEEDS-HUMAN` on it was mechanical: not a lane branch, and no `Issue:` line.
  - Every PR the backup opens says that Claude Code wrote it, and `BOB_LOG.md` records it (D-036 (b)).
  - Only the `Co-Authored-By` trailer is turned off, by the `attribution` setting and a `commit-msg` hook. The hook was tested in a throwaway repo: it removes the Claude trailer and keeps every other line, a human co-author included.
  - On GitHub's contributors list (API, 2026-12-09) only the four members appear. 84 commits on `main` carry a Claude co-author trailer from before; history is not rewritten.
- **The decision (D-042).** At 10:11 ET six issues were left, five in a chain, so the noon freeze could not hold for the feature. The session asked whether the extension was confirmed in writing; Le Tuan answered that it was. The freeze moves to 23:59 ET tonight at the latest.
- **Still open.**
  - Lok Sang sets `~/.local/state/iehl-agents/counters/attempts-issue-172` to 0, runs `git pull` on `dev`, and checks that his A1 loop runs. Then he, or another member, removes `needs-human` from #172.
  - If #172 is not merged by 16:00 ET, Le Tuan decides whether to start the Claude backup (D-042 (c)).
  - Le Tuan merges #189 and then this PR (#200).

**Plan updates.**
- §1: the Build progress row names the freeze and the deadline of D-042.
- §2: D-042 added; D-041's latest time marked `SUPERSEDED by D-042`.
- §3: the deadline bullet records Le Tuan's written confirmation.

### 2026-12-10 — Le Tuan (+ Claude) — The source-search slice is on `dev`; the freeze is reached

- **Lane A1 (Lok Sang's laptop)** finished its six issues. Each PR passed its first review:

  | Issue | PR | Merged (ET) |
  |---|---|---|
  | #174 | #204 | 20:24 on Dec 9 |
  | #172 | #205 | 11:00 |
  | #173 | #206 | 11:06 |
  | #175 | #207 | 12:19 |
  | #176 | #208 | 12:30 |
  | #178 | #209 | 12:42 |

  Lok Sang reset #172's attempt count and removed its `needs-human` at 10:52 ET. At 13:29 ET his loop was at 7 of 8 runs and 6.569 of 10 Bobcoins, with no work ready: only #150 is left, and it waits for #148.
- **Lane B1 (Brian's laptop) wrote #184 (PR #210).**
  - The review met all ten criteria, and 774 extension tests passed.
  - The review still said `NEEDS-HUMAN`: the brief kept the noon cutoff of Dec 9, and D-040 to D-042 are not yet on `main`, so the reviewer did not know them.
  - The loop also parked #184 as "Bob produced no change in 4 runs", after the PR was open.
- **The merge.** The session merged `dev` at ed69ad8 with PR #210 in a scratch worktree. Extension: 774 passed. Backend: 919 passed. The real start-up passes `true` for `searchWhenNoLink`. Le Tuan approved ("Gộp #210"). The session merged PR #210 by hand at 13:54 ET (D-036 (e)) and closed #184. **This is the freeze of D-042 (b).**
- **Corrections and loose ends.**
  - The estimate that Brian had about 0.6 Bobcoins left (2026-12-09 entries) was wrong. His three runs on #184 cost 2.12, 1.08 and 0.47.
  - The B1 loop first ran Bob on #184 at 10:49 ET, while five of its blockers were still open (#172, #173, #175, #176 and #178). The current `worker_loop.sh` skips such an issue. The cause is unknown; Brian's laptop may run older scripts. The merged code was written at 12:44 and 12:47 ET, after #178. It changes only the extension.
- **Still open.**
  - The browser test of source search on real X and Reddit posts (D-037), before the video.
  - The free OpenAlex key (D-038 (f)), in Le Tuan's `backend/.env`.
  - The video and the project page, before Friday Dec 11, 3:00 PM ET (D-042 (a)).
  - Le Tuan merges #189 and then this PR (#200).

**Plan updates.**
- §1: the Build progress row records the freeze at 13:54 ET.

### 2026-12-11 — Le Tuan (+ Claude) — The real-page test of source search, the loops stopped, the overnight plan (D-043)

- **The real-page test, 23:42 ET on Dec 10** (Le Tuan, Brave, his own `-test` worktree at 4a2e055, real backend). The backend log shows no post text.
  - **Reddit:** three r/science posts with links worked.
  - **X, AFP Fact Check, with a link:** worked (3 claims).
  - **X, a post without a link:** the search found five studies. Each pick gave **0 claims**, so the extension said "No checkable claim found in the selection".
- **The cause, reproduced by the session** on Le Tuan's backend, with two test sentences against one picked study. "Breakfast is the most important meal of the day." gave 0 claims, and "A new study shows breakfast is the most important meal of the day." gave 1.
  - The claim prompt `extract-claims-v2` lists only claims that report a finding of a source.
  - Posts without links state findings as plain facts.
- **The loops.** The session removed `approved` from #148 and #150 (D-043 (a)). It then checked that the issue list returns no open `approved` issue and no lane PR, so no loop can start a Bob run.
- **The prompt.** `prompts/agent_workflow/claude_overnight_v1.md` is on `night/claude-2026-12-11`. It sets:
  - the setup Truyen Anh does before sleeping: tools, the worktree, the backend `.env`, a laptop kept awake, and loading the extension in Brave for the first time;
  - the night's phases, with hard end times;
  - the rules and a cap on live checks, so that the quota is left for the morning test and the video;
  - the F1 fix;
  - the live test on the five posts;
  - the design language;
  - the hand-over at 07:15 ET.
- **A likely defect found while writing the design language, not yet confirmed.** The highlight colors are light pastels that keep the page's text color, so on a dark page (X in dark mode) the highlighted phrase may be hard to read. The prompt has the night session confirm it on a dark test page and fix it (U4).

**Plan updates.**
- §1: the Build progress row records D-043.

### 2026-12-11 — Le Tuan (+ Claude) — The submission morning is planned; the product is renamed SourceMark (D-044, D-045)

**The night run.** Truyen Anh's Claude finished at 01:35 ET (draft PR #211, report `docs/handoff/night_2026-12-11.md`):
- the claim fix for picked studies, verified live;
- the Ink & Marker UI and the new icon;
- the suites passing.

Desktop computer use does not exist on Linux. Truyen Anh chose Claude in Chrome for the live test. It refuses reddit.com, so the three Reddit posts are left to Le Tuan's morning test.

**The submission plan.** `prompts/agent_workflow/claude_submission_v1.md` v1.3 is on branch `prompts/submission-2026-12-11` (D-044, D-045):
- Le Tuan works alone, moving between his laptop and Truyen Anh's.
- The page is published by 10:45 ET, because Le Tuan has a final exam at 11:00.
- An optional night head-start (§2.0) does the assets, the rename, the teleprompter, the Bob clips, and the slide and video drafts.
- The morning holds only the recorded test, the voice-over in Le Tuan's own voice, the review and the uploads.

**The page texts.** `docs/submission/project_page_final.md` fits BeMyApp's limits: About 100 characters, step titles 45, step descriptions 200. Le Tuan pasted them on the night of Dec 10–11.

**The figures.** The Bob figures on the page come from `origin/dev` at 01:50 ET on Dec 11: 166 `bob_log/` runs and 86 merged lane pull requests.

**The product's name.** It is SourceMark (D-045).

**Open:**
- **Lok Sang's SkillsBuild certificate is not in the Drive yet.** Without it the project cannot be judged.
- **The GitHub repository is private.** The page does not link it unless Le Tuan makes it public.
