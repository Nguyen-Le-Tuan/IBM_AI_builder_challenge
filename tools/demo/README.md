# tools/demo: browser end-to-end test and demo recording

Written by Claude (Anthropic). This is test and recording tooling, not product code. It drives the built extension in Playwright's Chromium on the MOCK fixture (`127.0.0.1:8100` and `:8200`) only. It never changes product files or what the extension draws.

It follows `prompts/demo/browser_e2e_demo_video_v2.md`. The results are in `docs/demo/`: the run of 2026-11-29 on the frozen `dev` at `a029030` (`e2e_report_2026-11-29.md`, `shot_list_2026-11-29.md`), and the first run of 2026-11-26 on `2971026`.

| File | What it does |
|---|---|
| `iehl.py` | Shared helpers: browser session with `extension/dist`, real mouse drags and hovers, reading the highlights, the "Checking…" state and the card, backend log parsing, the check ledger, and what the card should show, computed from the `Annotation` |
| `e2e_check.py` | Functional tests E01–E21 (results go to `<out>/e2e/results.json`, screenshots to `<out>/screenshots/`) |
| `record_demo.py` | One-command draft walkthrough video, plus `--proof` (overlay on/off check) and `--rebuild` (re-cut a take without checks) |
| `overlay.js` | Cursor, captions, callouts, spotlight, step chips and the MOCK badge, in a closed shadow root with `pointer-events: none` |
| `capture.py` | Frame grabber, run by `record_demo.py` as a child process over a loopback CDP port. One process per tab: the feed, and the source tab that "Open evidence" opens |
| `glide_trace.py` | One post, one model check: which card shows as the pointer glides along the highlight, and when it arrives from outside (bug B-06) |
| `replay_backend.py` | **Rehearsal only.** A stand-in for the backend that replays stored results, so the scripts can be tried without spending model checks |

## Setup (once)

```
python3 -m venv ~/iehl-demo/.venv-demo
~/iehl-demo/.venv-demo/bin/pip install playwright imageio-ffmpeg pillow
~/iehl-demo/.venv-demo/bin/python -m playwright install chromium
```

## Run

Use one `--out` folder per job. The job's start date (UTC) is written to `<out>/job.json` on the first run and names the video. The ledger `<out>/checks_ledger.jsonl` counts every `POST /checks`; `record_demo.py` refuses to start past 50. `<out>` holds videos, takes, screenshots and logs; never commit it.

Start the fixture and the backend as the prompt says, with the backend's output in `<out>/logs/backend.log`, then build the extension with `cd extension && npm run build`.

**Save the PID of the process that listens, not `$!`.** `$!` is often a wrapper. `ss -ltnp | grep -E ':(8000|8100|8200)\b'` shows the right ones. In the 2026-11-26 run, test E12 stopped a wrapper, the backend kept running, and one check was spent by mistake.

```
~/iehl-demo/.venv-demo/bin/python tools/demo/e2e_check.py --out ~/iehl-demo/out
```

```
~/iehl-demo/.venv-demo/bin/python tools/demo/record_demo.py --out ~/iehl-demo/out
```

- E12 needs the backend stopped, so run it on its own: stop the backend, run `e2e_check.py --only E12`, start the backend again. It also fills the second half of E15.
- Pass `--lost-hop-caption` to `record_demo.py` only when E21 passed on the same commit.
- `--skip p2`, `--skip p1` and `--no-open-evidence` leave scenes out. The draft must be 60–120 s.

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

`iehl.selection_text` returns the text the extension sends (`range.toString()`), in which a finding's `post_span` counts. The rendered selection (`selection_shown_text`) has a blank line between paragraphs and must not be used for spans.
