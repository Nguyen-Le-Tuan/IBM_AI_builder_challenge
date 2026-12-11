# Submission morning, 2026-12-11: assets, slides, video and project page (v1.2)

Written by Le Tuan's Claude session on 2026-12-11, v1 at about 01:30 ET, v1.1 at about 02:00 ET, and v1.2 (the rename) at about 02:10 ET. It is for a new Claude Code session on Truyen Anh's laptop. The decision is D-044 (Le Tuan, 2026-12-11), on journal pull request #200. It holds for this morning only.

**The hard end.** Le Tuan publishes the project page by **10:45 ET**, and leaves for a final exam at 11:00. The official deadline is 3:00 PM ET, but nobody will be free after 11:00.
- Every task below has an end time. At that time, ship what is good; never let one task eat the next.
- When a task runs late, cut scope, never the next task's time.

**What the night left** (`docs/handoff/night_2026-12-11.md` on `night/claude-2026-12-11`, draft PR #211):
- the claim fix for picked studies;
- the Ink & Marker UI;
- the new icon in `extension/icons/`;
- the tests, all passing;
- MOCK screenshots of the new UI in `docs/handoff/night_2026-12-11/`.

**The product's new name is Sourcemark** (D-045, Le Tuan, 2026-12-11). It replaces "Inline Evidence Highlights" everywhere a reader sees it: the extension, the README, the assets, the slides, the video and the page. Records keep the old name: the Journal, `BOB_LOG.md`, `bob_log/`, `docs/demo/` and `docs/handoff/`. The repository and its folders keep their names.

**Three facts that shape this morning:**
1. **No desktop computer use.** It is not available on Linux.
   - Claude in Chrome works in Truyen Anh's Brave, but refuses reddit.com and cannot open `brave://` pages.
   - So the **Reddit footage comes from Le Tuan's own test at 07:40**, which is screen-recorded.
   - Claude in Chrome may retake the X posts.
2. **Le Tuan has already pasted the page texts**, from `docs/submission/project_page_final.md`. This morning only adds the pictures, the slides, the video link and the certificates.
3. **The GitHub repository is private.** Whether it goes public is Le Tuan's call (2.3). Until he decides, the page does not link it.

**Who does what.**

| Who | Does |
|---|---|
| **Claude (you)** | the asset set, the README, the teleprompter recorder, the cut Bob clips, the cut product footage and stills, the slides and the video edit |
| **Le Tuan** | the recorded live test, the merges, the voice-over in his own voice (never a synthetic one), the YouTube upload, and publishing the page |
| **Lok Sang** | his SkillsBuild certificate: it is still missing from the Drive, and without it the project cannot be judged |

---

## Part 1: Le Tuan, 07:30–07:40 ET, at Truyen Anh's laptop

1. **Download the Drive folder.** In Brave, open the team's Drive folder and choose *Download all*. It runs in the background: about 700 MB, four Bob recordings and the certificates. When it finishes, unzip it into `~/iehl-video/raw/`.
2. **Plug in the microphone or headset** you will read with. Check that Ubuntu's Sound settings show it as the input.
3. **Start a new Claude Code session** in `~/IBM-night` (the night's folder), in Auto mode, and paste the kick-off message below.

   ```
   Run git fetch origin, then read the morning plan in full with: git show origin/prompts/submission-2026-12-11:prompts/agent_workflow/claude_submission_v1.md. Follow Part 2 on its timeline. I am Le Tuan, at this laptop until 10:45 ET; I confirm D-044. Computer use is not available here, so use Claude in Chrome in this Brave only as Part 2 says (X posts only, read-only). Start with 2.2 step 0 now: tell me whether this is X11 or Wayland and how I record the screen for my test.
   ```
4. **Reload the extension.** Follow the night report's step 2:
   - `brave://extensions` → reload "Inline Evidence Highlights" (it shows the old name until the rename of T2b is built and reloaded);
   - pin the new icon;
   - reload the X and Reddit tabs.

---

## Part 2: Claude

### 2.1 Rules
The rules of `prompts/agent_workflow/claude_overnight_v1.md` §2.2 still hold, with these changes for this morning:

1. **Branch.** Work on a new branch, `submission/2026-12-11`.
   - Cut it from `origin/night/claude-2026-12-11`. If Le Tuan has already merged PR #211, cut it from `origin/dev`.
   - Open one **draft** pull request into `dev`. Never merge it: Le Tuan merges it.
2. **The night's work is closed.**
   - No product-code change, except a P0 bug that Le Tuan names during his test, fixed in 20 minutes or less, with tests.
   - Everything else this morning is assets, docs and tools.
3. **Browser control.** You use Claude in Chrome in Truyen Anh's Brave, with the same read-only rules as last night (`claude_overnight_v1.md` §2.8). Last night Truyen Anh chose it, because desktop computer use does not exist on Linux.
   - Use it only to retake **X** posts 1–2, and only if Le Tuan's recording of them is not good enough.
   - Never open reddit.com through it: the tool refuses reddit.com, so never retry it and never work around it.
   - Stop at any CAPTCHA, bot check or login wall.
4. **The live quota.** The whole morning, Le Tuan's test included, uses at most **8 live checks and 3 live searches**, at least 2 minutes apart. Keep the night's ledger script (`~/iehl-night/ledger_add.sh`) for your own calls. Le Tuan's test uses about 5 checks and 1 search.
5. **Real pages in submission material.**
   - Footage and stills of real posts may go into the slides and the video (D-037 (b)), but **never into the repo**.
   - Blur or crop out the poster's name, avatar and handle, and other people's comments.
   - Every frame that shows a real post carries this line: *Automated comparison with one source — not a verdict on the post or its author.*
6. **Pitch style.** Le Tuan's rule for the video, the slides and the README:
   - warm and persuasive, in plain words for a non-technical, middle-aged viewer;
   - **no numbers in the video**, and few elsewhere;
   - the vision can reach well beyond today's product, but it is always worded as the future ("imagine", "next", "one day");
   - **nothing unbuilt is shown or described as built**, and no figure is changed.
7. **Authorship.**
   - No co-author or "Generated with" lines.
   - The README says that IBM Bob wrote most of the product, and names Claude Code's share as `BOB_LOG.md` records it.
8. **One style.** The banner, logo, slides, title cards and end card all share one style:
   - the hero banner's layout;
   - the Ink & Marker tokens of `claude_overnight_v1.md` Part 3;
   - the night's icon (`extension/icons/icon.svg`).
9. **Work folder.** Work files go in `~/iehl-video/`, in the subfolders `raw/`, `rec/`, `clips/`, `shots/`, `voice/`, `build/` and `final/`. Only assets, the README, tools and texts are committed.
10. **Subagents.** Use subagents for work that can run side by side, such as the slides while you edit the video. Never run two jobs that both need Brave or the microphone.

### 2.2 Timeline (ET)

| When | Claude | Le Tuan | Done when |
|---|---|---|---|
| **0.** 07:40 | Run `echo $XDG_SESSION_TYPE` and tell Le Tuan how to record (T4) | Starts the screen recording | the recording runs |
| 07:40–08:05 | **T2** assets and README; **T3** teleprompter | **The recorded test:** the night report's §9 step 3, slowly, as footage | Le Tuan says go or no-go on PR #211 |
| 08:05 | — | If go: merges PR #211 into `dev`. Checks that `~/iehl-video/raw/` is unzipped | — |
| 08:05–08:35 | **T1** Bob clips; **T4** cut the footage and stills | **The voice-over** with T3 (needs only the script) | the takes in `voice/` |
| 08:35–09:05 | **T5** slides (subagent) | Free: check that Lok Sang's certificate is in Drive | `final/slides.pdf` |
| 08:35–09:50 | **T7** the video | — | `final/inline-evidence-highlights.mp4` |
| 09:05–09:15 | **T6** the page pictures | — | three step stills and the banner |
| 09:50–10:10 | Fix what Le Tuan names | Reviews the video and the slides | the final files |
| 10:10–10:45 | Stand by | YouTube (Public), merges, the page, **Publish** | published |

#### T1. The Bob clips (from `~/iehl-video/raw/`)
- **Cut the waiting.** Lok Sang's new recording is long because of long waits for GitHub checks.
  - Find the stretches where the screen does not change, with `ffmpeg -vf freezedetect=n=0.003:d=2`.
  - Cut them, or speed them up 8–16× with a small corner tag "sped up".
- **Pick four moments,** 4–6 s each, ideally from different members:
  1. the loop takes a task;
  2. Bob writes code and the tests turn green;
  3. a pull request opens;
  4. the reviewer says PASS and it merges.
- **The duplicate.** If `brian_bob.mov` and `lok_sangBOB.mov` are the same file (`sha256sum`), use one and tell Le Tuan.
- **Privacy.** Blur any token, key, email address or home path.

#### T2. The asset set and the README
**The logo.** In `tools/assets/render_assets.py`, replace `draw_logo()`'s drawing with the night's icon geometry (`extension/icons/icon.svg`, a 128 px master):
- an Ink `#1B2559` tile with corner radius 22/96 of its side, and a 12% white hairline border;
- three white rounded bars;
- the amber `#F2B93B` marker behind the middle bar's right part.

Scale the icon exactly; do not redraw it.

**The banner.** In `hero()`, keep the layout of today's 1280×410 banner exactly: the logo tile and the kicker, the title, the subtitle, the five legend chips, the credits line, and the mock post with its card. Change only:
- **the logo tile:** the new mark;
- **the navy background constant:** Ink `#1B2559`, if it differs;
- **the title:** "Sourcemark" in place of "Inline Evidence Highlights", same font and size or larger; the logo's caption also reads "SOURCEMARK";
- **the subtitle:** "See exactly where a post drifts from its source, with the evidence one hover away.";
- **the credits line:** "Tuan Nguyen · Truyen Anh Thach · Lok Sang Cheung · Brian Chin — IBM AI Builders Challenge, North America 2026" (shrink the size until it fits);
- **the legend chips:** keep the five highlight colours as they are.

**Two new frames for the video,** at 1920×1080 in the same style (Ink ground, the logo, the white title, a muted line):
- `assets/video-title.png`: "Sourcemark" and "See what the source really says, before you share.";
- `assets/video-end.png`: the logo, the four names, and "IBM AI Builders Challenge · North America 2026".

**Render and check:**
- Run the script, keeping the file names: `assets/logo.svg`, `assets/logo-1024.png`, `assets/discord-icon-512.png` and `assets/hero-banner.png`, plus the two new frames.
- Open each PNG and look at it. Check that no text is clipped and that the logo is sharp at 512 px.

**The README.** Replace the part above the first technical section:
- the banner;
- the title "# Sourcemark" and the tagline;
- one warm paragraph (adapt "About" from `docs/submission/project_page_final.md`);
- "Try it": load `extension/dist` unpacked, then run the backend;
- "Built with IBM Bob": two sentences and links to `BOB_LOG.md` and `bob_log/`.

Keep the rest. Commit, push, and open the draft pull request.

#### T2b. The rename to Sourcemark in the product (D-045; about 10 minutes, with tests)
This is the one product-code change of the morning that is allowed besides a named P0. Change only these display strings:

| File | Today | New |
|---|---|---|
| `extension/manifest.json` | `"name": "Inline Evidence Highlights"` | `"name": "Sourcemark"` |
| `extension/manifest.json` | `default_title` "Inline Evidence Highlights: select text on a post, then press Check" | "Sourcemark: select text on a post, then press Check" |
| `extension/src/background/service-worker.ts` | `MENU_TITLE` "Check with Inline Evidence Highlights" | "Check with Sourcemark" |
| `extension/src/card/evidence-note.ts` | `NOTE_FOOTER` "Checked with Inline Evidence Highlights. …" | "Checked with Sourcemark. …" (keep the rest of the sentence) |
| `backend/app/main.py` | `FastAPI(title="Inline Evidence Highlights API")` | `"Sourcemark API"` |
| `extension/icons/icon.svg` | the comment line | "Sourcemark: a highlighted line of text…" |

- **Tests.** Update the tests that pin these strings: `context-menu.test.ts`, `skeleton.test.ts`, and any other that `git grep -n 'Inline Evidence Highlights' -- extension backend` finds.
- **Demo tools.** In `tools/demo/` (`e2e_check.py`, `record_demo.py`, `iehl.py`, `narration.json`), change a string only where it matches the extension by its manifest name. Leave the comments alone.
- **Run** the extension and backend suites. Rebuild `extension/dist`.
- **Commit:** "Rename the product to Sourcemark in its display strings (D-045)".
- **Tell Le Tuan to reload the extension in Brave before his recorded test.** If T2b is not done by 07:45, he records with the old build. The footage then shows no name, except in the right-click menu, which the takes do not show.

#### T3. The teleprompter recorder (`tools/video/teleprompter.py`)
A terminal tool that Le Tuan runs to read and record the voice-over one line at a time. Build it first in T2's slot: Le Tuan needs it at 08:05.

**Run:**
```
python3 tools/video/teleprompter.py --script docs/submission/video_script_final.md --out ~/iehl-video/voice
```

**Dependencies:** the Python standard library only, plus a recorder that Ubuntu has: `pw-record --rate 48000 --channels 1`, or else `arecord -f S16_LE -r 48000 -c 1`.

**The screen,** cleared and redrawn after each key:
- the top line: `Line 3 / 9 · target 0:12 · take 2`;
- the line to read, large and easy to read: wrapped at about 60 columns, bold, with a blank line around it;
- the next line, dimmed, as a preview;
- the status: `READY`, or `● REC 00:07` in red with a running timer, or `saved 03.wav (0:11)`;
- at the bottom, the keys.

**Keys:**

| Key | Action |
|---|---|
| **Space** | starts recording; Space again stops and saves |
| **n** or **Enter** | goes to the next line |
| **b** | goes back one line |
| **r** | records this line again: the old take is kept as `03_take1.wav`, the new one becomes `03.wav` |
| **p** | plays the last take (`pw-play` or `aplay`) |
| **q** | quits, and prints which lines have a take and which do not |

**When it starts:** a two-second microphone test that shows the peak level, with a warning if it is near silence.

**After it ends:** `--finish` trims the silence at both ends of each take, normalizes the loudness (ffmpeg `silenceremove`, then `loudnorm=I=-16`) and writes `NN_final.wav`.

**The script file.** `docs/submission/video_script_final.md` holds the 9 blocks of §2.4, one block per line, each with its target length. Commit it with the tool.

**Test it** with a two-second recording, then delete the test files.

#### T4. The product footage, from Le Tuan's recorded test
**Step 0, the recorder.**
- **On `x11`:** start it yourself in the background:
  ```
  ffmpeg -f x11grab -framerate 30 -video_size <screen> -i :0 -c:v libx264 -preset veryfast -crf 18 ~/iehl-video/rec/test.mp4
  ```
  Stop it with `q` or SIGINT when Le Tuan says done.
- **On `wayland`:** Le Tuan records with GNOME's screenshot tool:
  1. Press Print Screen.
  2. Switch to the video camera.
  3. Choose *Screen*, then Record.
  4. Stop with the red button in the top bar.

  The file lands in `~/Videos/Screencasts/`; copy it to `rec/`. If it stops by itself after 30 s, he records each post as its own clip.

**Before he starts,** tell Le Tuan:
- maximize Brave, and set its zoom to 125%;
- no other tabs and no bookmarks bar;
- move slowly: select, pause, press Check, wait, hover, and hold each card for 3 s.

**Then cut:**
- **Take A:** the best Reddit post, from select to the card, plus "Open evidence" if he clicked it.
- **Take B:** X post 1 without a link: select → Check → the panel → pick → the highlight → the card.
- **Take C:** close-ups of one card and one toolbar.

**Stills,** grabbed from frames with `ffmpeg -ss <t> -frames:v 1` for the slides and the page:
- the toolbar;
- the panel;
- the card;
- the highlights on a dark page;
- the pinned icon.

**Privacy and labels:**
- Find the poster's name, avatar and handle in each take: look at frames with the Read tool.
- Blur them with `boxblur` overlays that follow their position.
- Add the D-037 line.

**If a take is unusable:**
- retake an X post through Claude in Chrome (2.1.3);
- for a Reddit post, ask Le Tuan for one retake.

**Back-up stills:** the night's MOCK screenshots in `docs/handoff/night_2026-12-11/`, labelled "demo page" where shown.

#### T5. The slides (`~/iehl-video/final/slides.pdf`, 16:9)
**Build.** HTML with the Ink & Marker tokens, printed to PDF with headless Chromium, so that the slides match the banner exactly. There are ten slides, each with a real picture:

| # | Slide | Picture |
|---|---|---|
| 1 | Title | the banner |
| 2 | The problem: words shift between the study and the feed | a simple drawing: "linked to" → "causes", "in mice" fading |
| 3 | Meet Sourcemark | the toolbar on a real post |
| 4 | How it works, in three steps | three stills |
| 5 | The evidence card | a close-up |
| 6 | No link? It finds the study | the panel |
| 7 | Honest and private | the "source unavailable" state or the MOCK shot; a lock |
| 8 | Built with IBM Bob | the loop drawn simply (a teammate → their Bob → tests → an AI reviewer → a teammate's approval), the four Bob stills from T1, and the two figures from `project_page_final.md` |
| 9 | Where it goes next | the vision, worded as the future |
| 10 | Team | the four names and the end frame |

Slide 8 together with the page's More Info covers the checklist item "IBM Bob Usage Summary". Before you use the two figures, check them again (`bob_log/` count; merged lane PRs into `dev`). If they changed, use the new values in both files.

#### T6. The page pictures
Export these for Le Tuan to upload:
- the banner (`assets/hero-banner.png`);
- **three step images, square 600×600 PNG, each under 10 MB** (the page's limit): `final/step1-select.png`, `final/step2-source.png` and `final/step3-card.png`. Crop each around the UI element, so that it reads at 600 px. Blur names and avatars, and add the D-037 line;
- two optional images for the Issue and Solution boxes, under 20 MB each:
  - `final/issue.png`: slide 2's drawing;
  - `final/solution.png`: a highlight with its card.

The page's limits:
- About: 100 characters;
- step titles: 45 characters;
- step descriptions: 200 characters.

The texts in `project_page_final.md` fit these limits.

`docs/submission/project_page_final.md` is already pasted. Change it only if a fact changed, and tell Le Tuan exactly which field to update.

#### T7. The video (`~/iehl-video/final/inline-evidence-highlights.mp4`)
**Assemble** it with ffmpeg in the order of §2.4. Le Tuan's `NN_final.wav` takes set each scene's length. Add:
- burned-in subtitles of the spoken words, in a clean sans font, white on a translucent Ink bar;
- `assets/video-title.png` and `assets/video-end.png`;
- the D-037 line on every real-post frame.

**Block 2's words** ("linked to" → "causes"; "in mice" fading) are simple animated text on the Ink ground. **Block 8's pictures** are your own simple drawings in the banner style, never stock images.

**Music:** none, or a very quiet bed from `tools/demo/audio.py` (sine waves).

**Check before hand-over:**
- the length is 2:40–2:55 by `ffprobe`, and never over 3:00;
- the voice is clear and nothing clips;
- names and avatars are blurred;
- the subtitles match the words.

**Export:** 1080p, H.264 and AAC. Give Le Tuan the path and a one-line list of the scenes with their times.

### 2.3 Hand-over to Le Tuan (by 09:50; final files by 10:10)
In the chat, give him:
- the paths of `slides.pdf`, the MP4, and the four page pictures;
- the draft pull request's link, with its body updated: what changed, the authorship line, "merge after #211".

Then list what he still does:
1. Upload the MP4 to YouTube as **Public**, and check the link in a private window.
2. In Drive, the folder "SkillsBuild certificates" holds **four** PDFs, Lok Sang's included, shared as *Anyone with the link: Viewer*.
3. On the page:
   - upload the banner and the three step pictures;
   - upload `slides.pdf` under Presentation;
   - paste the video link and the certificates link;
   - check that all four members are on the team.
4. **GitHub is private.** Either leave it private and link it nowhere, or make it public after he has checked what it holds (the journal, `data/`, the logs). This is his call.
5. Merge the submission pull request into `dev`. If he wants it, open `dev` → `main` and merge it himself.
6. **Publish**, then open the page as a visitor and check it.

### 2.4 The video script (Le Tuan reads it; about 2:50)
You may change a word so that it fits the real footage, but keep the tone. Each numbered block is one teleprompter line.

| # | Target | Picture | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | A familiar feed; a shared post that cites "a study" | We've all seen it. Someone we trust shares a post: "Scientists say…" It sounds convincing. It even links to a study. But there's a quiet question nobody has time to ask: does the study really say that? |
| 2 | 0:15–0:30 | Words shift on screen: "linked to" becomes "causes"; "in mice" fades away | Somewhere between the lab and your feed, words shift. "Linked to" becomes "causes." "In mice" quietly disappears. Often not on purpose, but it changes what people believe, and what they pass on. |
| 3 | 0:30–0:42 | `video-title.png`, then the banner | Meet Sourcemark: a small, friendly helper that lives in your browser and reads the source for you. |
| 4 | 0:42–1:20 | Take A: select → Check → highlights → hover → card → Open evidence | It couldn't be simpler. Highlight the words of any post, and press Check. In a moment, the exact phrases that drift from the source light up in gentle colors, each with its own meaning. Rest your mouse on one, and the evidence opens right there: what the post says, side by side with what the source truly says. No lectures. No verdicts. Just both sides, so you can decide. |
| 5 | 1:20–1:45 | Take B: a post with no link → the panel → pick → highlights | And when a post shares no link at all? It goes looking for you. It searches published research, shows you the studies that fit, and once you choose one, it compares the post with that study's own summary. |
| 6 | 1:45–2:00 | A card; a small lock | It's honest about what it knows. If it can't read a source, it simply tells you, instead of guessing. And it's respectful: it looks only at the words you choose, and never keeps them. |
| 7 | 2:00–2:25 | The four Bob clips (T1) → a pull request with PASS | Behind the scenes, this was built with IBM Bob. Each of us worked alongside our own Bob, handing it one careful task at a time. Bob wrote the code and tested it, and every change was reviewed before it joined the product. A team of four, working like a much larger one. |
| 8 | 2:25–2:48 | Simple drawings: a news article, a newsletter, video captions, a family chat, a classroom | And this is only the beginning. Imagine the same quiet check on news articles, newsletters and video captions, in any language. For a teacher preparing a lesson, a reporter on deadline, a clinic answering patients' questions, or a parent about to forward a message to the family chat. One click, and the source speaks for itself. |
| 9 | 2:48–3:00 | `video-end.png` | Sourcemark. See what the source really says, before you share. |

If it runs long, cut "A team of four, working like a much larger one." first, then "Often not on purpose".
