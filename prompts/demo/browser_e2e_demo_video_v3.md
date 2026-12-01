# Browser re-test and final demo video — prompt v3 (2026-11-30)

Le Tuan's Claude wrote this for Truyen Anh's Claude (Claude Code, Max plan).
- **When to run it.** After the feature freeze at 23:59 ET on 2026-11-30 (D-032), on the frozen `dev`.
- **What it is.** A delta on prompt v2 (`prompts/demo/browser_e2e_demo_video_v2.md`). It reuses the tooling in `tools/demo/` (PR #125, on `main`) and lists only what changes.
- **The aim.** One re-test of everything merged since the v2 run (`a029030`), then the **final** product scenes for the submission video, and still screenshots for the slides.

---

## Part A — for Truyen Anh, before you paste Part B

1. **Start after the freeze,** at 00:05 ET on Dec 1 or later. Brian's loops stop at 23:59 ET. Check `git fetch origin && git log -1 --format='%h %ci %s' origin/dev`.
2. **Run no agent loop tonight:** no worker, no reviewer, no planner. After the freeze only `fix` work is allowed. Bugs found tonight become `fix` rows on Dec 1.
3. **`backend/.env`** must hold your Groq settings (`LLM_PROVIDER=groq`, your key, `LLM_MODEL=openai/gpt-oss-120b`, D-030). Never paste the key into chat.
4. **Budget:** at most **40 checks** through Groq, all on our `MOCK` fixture posts (D-016 (d)). Expect 2–4 hours.
5. **Optional, off by default.** Granite through Ollama (T71) is on `dev`. A live Granite take needs Ollama and a ~2 GB model download on your laptop. Say yes in chat only if you want it.
6. **Paste Part B** into a fresh Claude Code session at the repo root, with full access.

---

## Part B — paste everything below this line into Claude

You are continuing the browser test and demo work that you did on 2026-11-26 (v1) and 2026-11-29 (v2) for this repo.
- **Read first:** the v2 prompt at `prompts/demo/browser_e2e_demo_video_v2.md`, your own report at `docs/demo/e2e_report_2026-11-29.md`, and the tooling in `tools/demo/`.
- **The rules.** Every rule in v2 §1 ("Rules you never break") and v2 §8 ("Stop and ask") still applies. This file adds to them; where it differs, it wins.

### 1. Extra rules

- **No product changes.** Never edit product code (`backend/`, `extension/`, `fixture/`) or `contracts/`. Never push, never open a pull request, and never change anything on GitHub.
- **No agent loops.** Never start `tools/agents/` loops.
- **Never read `.env`.** Truyen Anh gives you the model id in chat.
- **Fixture pages only.** Check only our own fixture pages on `127.0.0.1:8100` and `127.0.0.1:8200`.
- **Honest takes.** Every caption must be backed by a test that passed in this run. A replayed result is labelled on screen, as `tools/demo/record_demo.py` already does. Never edit a take or an `Annotation`.

### 2. What changed on `dev` since `a029030` (your v2 run)

Record the exact commit you test. These are on `dev` at `9bafb13`, and some may have landed after:

| Change | PR | What to expect |
|---|---|---|
| B-02 | #132 | After a check paints, the selection is removed, so the highlights show at once |
| B-03 | #135 | `lost_at_hop` ignores letter case. On p7 the omission of "in aged mice" should now be `"post"` ("Not in the post; the article has it.") |
| B-05 | #136 | Every fixture page declares an empty icon, so there is no `favicon.ico` 404 |
| Failure log line | #138 | A failed check logs one fixed line with the error's class name (and an HTTP status for a provider error). It never logs text. |
| B-07 | #139 | A card too tall for either side of the phrase is capped to the room there, and its body scrolls |
| **B-01** | #141 | Among findings of equal priority, one with a lost hop comes first, so **the card's main finding shows the lost-hop sentence**. This is the storyboard scene at 0:50–1:20. |
| B-06 | #142 | The open card follows the pointer, and is shown again when the findings under the pointer change |
| **T69, the result line** | #153 | After a check that paints nothing, one line appears where "Checking…" was. It hides at the next selection or press of Check. It is one of: `∅ Source unavailable — not judged` (no source), `· No checkable claim found in the selection` (no claims), or `✓ No differences found against <source names>` (claims but no findings). |
| **T70, post p12** | #149 | A new last post, "Green tea cuts the risk of heart disease in half, a new study proves.", linking to `http://127.0.0.1:8200/green-tea-study.html`, a page that deliberately does not exist (404) |
| T71, optional Ollama provider | #151 | `LLM_PROVIDER=ollama`. The default stays Groq. |

Possibly merged just before the freeze; check `git log origin/dev`:
- **T72 (#152):** post p13, "Walking ten minutes a day cuts the risk of heart disease by 70 percent, a new study found.", whose source `walking-study.html` says 7 percent. It is a candidate for a **Coral** finding; the model decides.
- **T75 (#154):** a backend `Dockerfile`. There is nothing to test in the browser.

**Not on `dev`:** Granite Guardian (T73, T74).

**Errata to v2**, from your own notes:
- #121 is the issue and #122 the pull request;
- save each server's PID from `ss -ltnp`;
- if `record_video_size` gives 1280×720, capture frames with `Page.captureScreenshot` and a clip, as you did on 2026-11-29.

### 3. Phase 1: re-test

- **The old tests.** Re-run E01–E21 as in your v2 report. Many v2 FAILs and PARTIALs should now pass: E06, E20 and E21.
- **The new tests.** Add these:

| ID | Test |
|---|---|
| E22 | **B-01.** On p7 (and p10, if needed), in at least one take, the card's *main* finding is the omission finding with `lost_at_hop`. Its card shows the lost-hop sentence under the strip. Record the sentence's exact text. Expected after B-03: "Not in the post; the article has it." |
| E23 | **B-02.** Right after a check paints, the highlights are visible without clicking elsewhere. |
| E24 | **B-06.** Your E20 pointer sweep on p2: the card follows the pointer, and every painted finding is reachable as a main card or under "Also flagged here". |
| E25 | **B-07.** At 1440×900 and at 1280×720, every card opened in the takes is fully inside the window. A tall card's body scrolls. |
| E26 | **The result line.** Three cases: <ul><li>**p12:** the line reads `∅ Source unavailable — not judged`. The backend log shows the check and no model call: the source is a 404, so no Groq request is needed.</li><li>**p1:** if a take gives claims and zero findings, the line reads `✓ No differences found against …`. Record the names.</li><li>**Hiding:** the line hides on the next selection and on the next press of Check.</li></ul>Record what you see. Do not judge the model. |
| E27 | **p13**, only if T72 is on the commit you test: record the colours and types of its findings. A Coral `quantity_contradicted` is a bonus, not a requirement. |
| E28 | **B-05.** The feed and every source page load with no console error, including no `favicon.ico` 404. |

- **Count your checks.** p12 costs a check but no model call.
- **Bugs.** Report any new bug in the v2 format, with demo blockers first. Do not fix it.

### 4. Phase 2: the final shot list

Write `docs/demo/shot_list_<date>.md`. It is the **final** product part of the submission video: the Journal §11 storyboard from 0:00 to 1:45, about 100 seconds. Humans add the slides part and the narration (1:45–3:00). Keep only scenes whose tests passed in this run.

1. **Title card, 3 s.**
2. **The feed, 5 s.** Caption: "A local test page. Every post and source here is fictional."
3. **Select p7, then Check and "Checking…", 8 s.** (E03, E15, E23)
4. **Highlights appear, 6 s.** One callout per highlight. (E04)
5. **Hover the key phrase, 20 s.** The card opens with both quotes, the verdict line and the strip. (E05, E06, E17, E19)
6. **Where the condition was lost, 20 s.** The main card shows the lost-hop sentence. Callout on the strip and the sentence: "Lost at this step". (E22) This is the storyboard scene 0:50–1:20, and the most important one.
7. **Open evidence, 8 s.** (E16)
8. **Copy evidence note, 6 s.** (E07)
9. **Honesty, 15 s.** p12 shows `∅ Source unavailable — not judged` (E26). If a take of p1 gave the `✓ No differences found …` line, show it too. Never stage it.
10. **Optional, 8 s.** p13 with a Coral finding, only if E27 gave one.
11. **End card, 5 s.** "Recorded from `dev` at `<sha>` on `<date>` · model: `<model id>` via Groq · all posts and sources fictional (MOCK) · not medical advice".

### 5. Phase 3: recording and stills

- **The video.** Record with `tools/demo/record_demo.py` to `~/iehl-demo/out/video/demo_final_<date>.mp4`. It is 1920×1080, has no audio, and follows the shot list. Record a second take of any scene whose model output lacks what the scene needs, within the budget.
- **Stills for the slides.** Save these PNGs, at 1920×1080 or larger, to `~/iehl-demo/out/stills/`:
  - the feed;
  - the Check button on a selection;
  - p7's highlights;
  - the card with both quotes, the verdict line and the strip;
  - the card with the lost-hop sentence;
  - the source tab opened at the quote;
  - the two result lines (Slate and, if it occurs, Mint);
  - "Also flagged here".

  Name each still after its scene.

### 6. Phase 4: hand-off

1. **The report.** Write `docs/demo/e2e_report_<date>.md` in the v2 format. Cover E01–E28. Add a short "since v2" table that says which v2 bugs are now fixed.
2. **Commit locally.** Commit `docs/demo/` (and any `tools/demo/` change) on a local branch, with a message that says Claude wrote them. Do not push; Truyen Anh decides.
3. **Clean up.** Stop the servers you started, by their saved PIDs.
4. **Reply to Truyen Anh** with:
   - the video path;
   - the stills folder;
   - the report path;
   - the PASS and FAIL counts;
   - new bugs, with demo blockers first;
   - the check count (of 40);
   - anything you could not do.

**Done when:** the report covers E01–E28, the final MP4 is 90–120 s with every caption backed by a passing test, the stills are saved, the servers are stopped, and Truyen Anh has your summary.
