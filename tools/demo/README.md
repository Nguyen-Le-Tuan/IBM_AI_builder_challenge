# tools/demo: browser end-to-end test and demo recording

Written by Claude (Anthropic). This is test and recording tooling, not product code. It drives the built extension in Playwright's Chromium on the MOCK fixture (`127.0.0.1:8100` and `:8200`) only. It never changes product files or what the extension draws.

It follows `prompts/demo/browser_e2e_demo_video_v2.md` and its delta, `browser_e2e_demo_video_v3.md`. The results are in `docs/demo/`:
- the run of 2026-12-01 on the frozen `dev` at `3f6084a` (`e2e_report_2026-12-01.md`, `shot_list_2026-12-01.md`): the re-test after the fixes, and the final video;
- the run of 2026-11-29 on `a029030`;
- the first run of 2026-11-26 on `2971026`.

| File | What it does |
|---|---|
| `iehl.py` | Shared helpers: browser session with `extension/dist`, real mouse drags and hovers, reading the highlights, the "Checking…" state and the card, backend log parsing, the check ledger, and what the card should show, computed from the `Annotation` |
| `e2e_check.py` | Functional tests E01–E28 (results go to `<out>/e2e/results.json`, screenshots to `<out>/screenshots/`) |
| `record_demo.py` | One-command walkthrough video (`demo_final_<date>.mp4`) and the stills for the slides (`<out>/stills/`), plus `--proof` (overlay on/off check) and `--rebuild` (re-cut a take without checks) |
| `overlay.js` | Cursor, captions, callouts, spotlight, step chips and the MOCK badge, in a closed shadow root with `pointer-events: none` |
| `capture.py` | Frame grabber, run by `record_demo.py` as a child process over a loopback CDP port. One process per tab: the feed, and the source tab that "Open evidence" opens |
| `glide_trace.py` | One post, one model check: which card shows as the pointer glides along the highlight, and when it arrives from outside (bug B-06) |
| `fragment_probe.py` | No model check: for every verified quote in the job's takes, opens the address that "Open evidence" builds and says whether Chromium highlighted the quote (bug B-08: a quote that crosses two paragraphs is not highlighted) |
| `replay_backend.py` | **Rehearsal only.** A stand-in for the backend that replays stored results, so the scripts can be tried without spending model checks |

## Setup (once)

```
python3 -m venv ~/iehl-demo/.venv-demo
~/iehl-demo/.venv-demo/bin/pip install playwright imageio-ffmpeg pillow
~/iehl-demo/.venv-demo/bin/python -m playwright install chromium
```

## Run

Use one `--out` folder per job. The job's start date (UTC) is written to `<out>/job.json` on the first run and names the video. The ledger `<out>/checks_ledger.jsonl` counts every `POST /checks`; `record_demo.py` refuses to start past the job's budget (`iehl.BUDGET`: 40 for prompt v3, 50 for v2). `<out>` holds videos, takes, screenshots and logs; never commit it.

Start the fixture and the backend as the prompt says, with the backend's output in `<out>/logs/backend.log`, then build the extension with `cd extension && npm run build`.

**Save the PID of the process that listens, not `$!`.** `$!` is often a wrapper. `ss -ltnp | grep -E ':(8000|8100|8200)\b'` shows the right ones. In the 2026-11-26 run, test E12 stopped a wrapper, the backend kept running, and one check was spent by mistake.

```
~/iehl-demo/.venv-demo/bin/python tools/demo/e2e_check.py --out ~/iehl-demo/out
```

```
~/iehl-demo/.venv-demo/bin/python tools/demo/record_demo.py --out ~/iehl-demo/out
```

- E12 needs the backend stopped, so run it on its own: stop the backend, run `e2e_check.py --only E12`, start the backend again. It also fills the second half of E15.
- Run `e2e_check.py` first. `record_demo.py` reads `<out>/e2e/results.json` and leaves out a scene whose test did not pass in this job: the lost-hop scene needs E22, the p12 scene and the result line in the p1 scene need E26.
- A p7 take whose card has no usable lost-hop sentence is retaken, up to `--max-retakes`; the last allowed take is kept without that scene. `--no-lost-hop` turns this off.
- `--skip` takes a comma list of `p12`, `p1`, `p13`, `p2` and `also`. `p2` is skipped by default: it is not in the final shot list. `--no-open-evidence` leaves the two "Open evidence" scenes out. The final cut must be 90–120 s.
- Stills are saved between scenes, from the same takes as the video, with the MOCK badge and without captions or callouts.
- Between p7 takes the recorder clears the dropped take's highlights with the extension's own controls and no model check: Check on the page banner, then Cancel in the link prompt. Without this, the dropped take's card can open in the next take.

## Tests

E01–E19 are the tests of prompt v2. One p7 check (E03) gives E04–E07 and E15–E19.

| ID | What it checks |
|---|---|
| E15 | "Checking…" shows below the checked text, never names a stage, and is gone at the first paint. E12 adds the backend-stopped half |
| E16 | "Open evidence": shown where the source address is `http(s)`, the link's attributes, the text fragment for a verified quote, and what a click opens. It compares the opened tab with the same page without the fragment, pixel by pixel on the quote, to say whether Chromium highlighted it |
| E17 | The verdict line against the claim's `verdict` and `relative_to` |
| E18 | "Also flagged here" at every sampled point under two or more findings |
| E19 | The strip when two steps share a host |

Two more tests are this tooling's own. They reuse the takes of the run, so they cost no check unless E21 finds no `lost_at_hop` finding and makes up to two more p7 checks.

| ID | What it checks |
|---|---|
| E20 | Every painted finding can be reached with the pointer, as a card or under "Also flagged here". It hovers in two passes: gliding along the text, and arriving from outside |
| E21 | The lost-hop sentence is shown for an omission finding, and the fixture text agrees with `lost_at_hop` |

The report of 2026-11-26 (prompt v1) called these two E15 and E16.

E22–E28 are the tests of prompt v3.

| ID | What it checks | Checks |
|---|---|---|
| E22 | B-01: in at least one take, a card's main finding is the omission finding and shows the lost-hop sentence | computed from the takes |
| E23 | B-02: right after a check paints, with no click, the page selection is gone and the highlight colour shows on the painted text (a pixel check) | computed |
| E24 | B-06: the E20 sweep on p2 | computed |
| E25 | B-07: every card is inside the window at 1440×900 and 1280×720; with the wheel, a capped card's body scrolls to its end, the card stays open and the page does not scroll | none (after the p7 check) |
| E26 | The result line on p12 (its source page does not exist), whether it stays with the text on scroll, that a new selection hides it, and the other lines seen in the run (p1, the banner) | 1 |
| E27 | p13: the colours and types the model returns | 1 |
| E28 | No console error and no `favicon.ico` request on the feed and five more fixture pages | none |

`check_selection` reads the page right after each check, before any click: the selection, the result line and a screenshot. It clicks an empty spot only when a selection still covers painted text.

## Rehearsal without model checks

`replay_backend.py` answers on port 8000 with results stored by an earlier job. Both scripts ask port 8000 what it is. When the stand-in answers, they switch to rehearsal by themselves:
- they write only under `<out>/rehearsal/`;
- every test result is stamped "not a test result";
- the video is named `rehearsal_<date>.mp4`, and its badge and end card say "Rehearsal: stored result replayed, not a live check".

A rehearsal proves that the scripts work. It proves nothing about the product, and nothing from it goes in a report or a video.

```
~/iehl-demo/.venv-demo/bin/python tools/demo/replay_backend.py --takes <old out>/takes --pidfile <out>/rehearsal/logs/backend.pid > <out>/rehearsal/logs/backend.log 2>&1 &
```

## What the run of 2026-11-29 found

The rehearsal's leads were tested on the frozen `dev`. The report has the details.

| Lead from the rehearsal | Result |
|---|---|
| The open card does not follow the pointer | Confirmed: bug B-06 |
| An omission finding under another finding shows no lost-hop sentence | Confirmed: bug B-01, in 9 of 9 findings |
| A tall card can leave the window | Confirmed: bug B-07 |
| `lost_at_hop` is compared case-sensitively | Seen in 1 take of 6: bug B-03 |
| Chromium highlights the quote in the tab that "Open evidence" opens | Confirmed: test E16 |

## What the run of 2026-12-01 found

The fixes for B-01, B-02, B-03, B-05, B-06 and B-07 hold on the frozen `dev` at `3f6084a`. The report has the details and the new bugs.

- **A failed check is usually Groq's rate limit.** The backend now logs one line per failed check (`check failed: ProviderError status=429`). Leave some seconds between checks; p8 (four paragraphs) is the heaviest.
- **The result line hides on any mouse release.** Read it before clicking anywhere. A drag that starts on text that is still selected moves the text and selects nothing, so select another post to make a new selection.
- **The wait after a check** keeps sampling for two seconds after the backend has answered: the paint, or the result line, follows the answer by a moment.

`iehl.selection_text` returns the text the extension sends (`range.toString()`), in which a finding's `post_span` counts. The rendered selection (`selection_shown_text`) has a blank line between paragraphs and must not be used for spans.

## Night branch of 2026-12-01 (`night/claude-2026-12-01`)

Written by Claude. The report is [`docs/demo/night_report_2026-12-01.md`](../../docs/demo/night_report_2026-12-01.md).

- **Tests E01–E29.** E29 is the "Time mismatch" case on fixture post p14. The check button now has two parts: Check and "Other source…".
- **The recorder makes a narrated video.** `narration.json` holds the spoken lines, `audio.py` speaks them with Piper (voice files under `~/iehl-demo/tts/`), generates the music from sine waves and mixes both. `--rebuild` re-cuts from the recorded takes without a new check; `--drop <scene ids>` leaves scenes out of the cut. `--only p14` records the named scenes alone, and `--rebuild … --splice <that take's meta> --splice-after <scene id>` adds them to a cut; the end card then names the later commit. A re-cut reads the branch name from the take, or works it out from the commit: it never falls back to `dev`.
- **Two model providers.** `record_demo.py` starts the product backend itself, with Groq or with local Granite through Ollama (`start_backend`). It stops only the backend it finds on port 8000 with this project's command line.
- **Count Groq tokens, not checks.** The free tier gives this model 200,000 tokens a day, over a rolling 24 hours. One check on p7 costs several thousand. `--check-gap` and `--retake-pause` space the checks; they do not help once the day's allowance is gone.
- **Other tools.** `consistency.py` repeats the checks on chosen posts through the API and counts what came back. `real_page_probe.py` checks one sentence of a real public page against a source the reader names; it never opens a social platform and stops at a bot check. `fragment_probe.py` tests "Open evidence" text fragments. `api_probe.py` sends one check.
- **`IEHL_BUDGET`** sets the ceiling on checks for one output folder (default 40).
