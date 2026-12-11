# Submission morning, 2026-12-11: assets, slides, video and project page (v1)

Written by Le Tuan's Claude session at about 01:30 ET on 2026-12-11, for the Claude Code session on Truyen Anh's laptop. The decision is D-044 (Le Tuan, 2026-12-11), on the journal pull request #200. It holds for this morning only.

**The hard end.** Le Tuan publishes the project page by **10:45 ET**. He leaves for a final exam at 11:00. The official deadline is 3:00 PM ET, but nobody will be free after 11:00. Every task below has an end time. Ship what is good at that time; never let one task eat the next.

**Who does what.**
- **Claude (you):** the asset set, the README, the slides, the teleprompter recorder, cutting the clips, the product footage (through computer use), the video edit, and the project page texts ready to paste.
- **Le Tuan:**
  - tests the night build at 07:30;
  - merges the pull requests;
  - reads the voice-over (his own voice, never a synthetic one);
  - uploads to YouTube;
  - fills in and publishes the page.
- **Lok Sang:** his SkillsBuild certificate. It is still missing from the Drive. Without it the project cannot be judged.

---

## Part 1: humans, 07:15–07:30 ET

1. **Download the Drive folder.** Le Tuan or Truyen Anh downloads the team folder (Download all) and unzips it into `~/iehl-video/raw/`. It holds:
   - the four Bob terminal recordings: `TuanNguyenBOB.mp4`, `TruyenAnhBob.webm`, `lok_sangBOB.mov` (the new upload) and `brian_bob.mov`;
   - the certificates.
2. **Certificates.** In Drive, put the four certificate PDFs (Tuan, Truyen Anh, Brian, **Lok Sang**) into one subfolder, "SkillsBuild certificates". Share it as *Anyone with the link: Viewer*, and keep its link for the page. Do not share the folder that holds the videos.
3. **Microphone.** Plug in the headset or microphone you will read with, and check that Ubuntu's Sound settings show it as the input.
4. **Start the session.** Start a new Claude Code session in the `IBM-night` folder, in Auto mode. Paste:

   ```
   Run git fetch origin, then read prompts/agent_workflow/claude_submission_v1.md with: git show origin/prompts/submission-2026-12-11:prompts/agent_workflow/claude_submission_v1.md. Follow Part 2. Le Tuan confirms D-044: you make the assets, slides, video and page texts this morning, and you may use computer use in Brave on the five test posts, read-only, for screenshots and footage. Le Tuan is at this laptop from 07:30 and must publish by 10:45 ET.
   ```

---

## Part 2: Claude

### 2.1 Rules
The rules of `prompts/agent_workflow/claude_overnight_v1.md` §2.2 still hold, with these changes for this morning:

1. **Branch.** Work on a new branch, `submission/2026-12-11`.
   - Cut it from `origin/dev` if Le Tuan has merged the night pull request. Otherwise cut it from `origin/night/claude-2026-12-11`, and say so in the pull request.
   - Open one **draft** pull request into `dev`. Never merge it; Le Tuan merges it.
2. **The night's work is closed.**
   - No product-code change, except a P0 bug that Le Tuan names at 07:30, fixed in 20 minutes or less, with tests.
   - Everything else this morning is assets, docs and tools.
3. **Computer use** (D-044):
   - Brave, on the five posts of `claude_overnight_v1.md` §2.8 only, read-only, under the rules of that file.
   - At most **6 live checks** this morning: the quota is shared with Le Tuan's test.
   - Stop at any CAPTCHA, bot check or login wall, and never work around one.
4. **Real pages in submission material.**
   - Screenshots and footage of real posts may go into the slides and the video, which D-037 (b) allows, but **never into the repo**.
   - Blur or crop out the poster's name, avatar and handle, and comments from other people.
   - Every frame that shows a real post carries the line: *Automated comparison with one source — not a verdict on the post or its author.*
5. **Pitch style** (Le Tuan's rule for the video, the slides and the page):
   - warm and persuasive, in plain words for a non-technical, middle-aged viewer;
   - **no numbers in the video**, and few elsewhere;
   - the vision can go well beyond today's product, but it is always worded as the future ("imagine", "next", "one day");
   - **nothing unbuilt is shown or described as built**, and no number is changed.
6. **Authorship.**
   - No co-author or "Generated with" lines.
   - The README and the page say that IBM Bob wrote most of the product. They name Claude Code's share (the night of Dec 1, the night of Dec 11, the demo tooling), as in `BOB_LOG.md`.
7. **Style.** Every visual (banner, logo, slides, video title cards, end card) uses one style: the hero banner's layout with the tokens of "Ink & Marker" (`claude_overnight_v1.md` Part 3), and the icon drawn last night in `extension/icons/`.
8. **Work folder.** Work files go in `~/iehl-video/`, with the subfolders `raw/`, `clips/`, `shots/`, `voice/`, `build/` and `final/`. Only assets, the README, tools and texts are committed.

### 2.2 Tasks, in this order; run them in parallel where they do not compete for Brave or the microphone

| ET | Task | Done when |
|---|---|---|
| 07:20–07:50 | **T1, the clips of IBM Bob** (below) | four 4–6 s clips in `~/iehl-video/clips/` |
| 07:20–08:00 | **T2, the assets and the README** | the new PNGs and README are committed, and the draft pull request is open |
| 07:20–07:50 | **T3, the teleprompter recorder** | `tools/video/teleprompter.py` works with the script of §2.4 |
| 07:50–08:30 | **T4, the product footage and screenshots** (Brave is free after Le Tuan's test) | the clips and stills in `~/iehl-video/shots/` |
| 08:00–08:40 | **T5, the slides** | `~/iehl-video/final/slides.pdf` |
| 08:30–08:50 | **Le Tuan reads the voice-over** with T3 | one good take per line in `~/iehl-video/voice/` |
| 08:40–09:00 | **T6, the page texts** | `docs/submission/project_page_final.md`, committed |
| 08:50–09:50 | **T7, the video edit** | `~/iehl-video/final/inline-evidence-highlights.mp4`, 2:40–2:55 long |
| 09:50–10:10 | Le Tuan reviews the video; you fix what he names | the final file |
| 10:10–10:45 | Le Tuan uploads to YouTube as **Public**, merges the PRs and fills in the page; you stay ready for last fixes | the page is published |

#### T1. The clips of IBM Bob
- **Cut the waiting.** Lok Sang's recording is long because of long waits for GitHub checks.
  - Use `ffmpeg` scene and freeze detection (`freezedetect`, `select='gt(scene,0.02)'`) to find the stretches where the screen does not change.
  - Cut those stretches, or speed them up 8–16×, with a small corner tag "sped up".
- **Pick four moments,** 4–6 s each, ideally from different members:
  1. the loop takes a task;
  2. Bob writes code and the tests turn green;
  3. a pull request opens;
  4. the reviewer says PASS and it merges.
- **The duplicate.** If `brian_bob.mov` and `lok_sangBOB.mov` are still the same file (same size, same hash), use only one, and tell Le Tuan.
- **Privacy.** Blur anything that shows a token, a key, an email address or a home path.

#### T2. The assets and the README
- **Assets.** Update `tools/assets/render_assets.py` so that it draws:
  - the **logo** from the new icon (`extension/icons/icon.svg`): the same shape language as the icon, sized for 1024 px and for a 512 px Discord icon;
  - the **hero banner**, keeping today's layout exactly:
    - the logo is the new mark;
    - the credits line reads "Tuan Nguyen · Truyen Anh Thach · Lok Sang Cheung · Brian Chin — IBM AI Builders Challenge, North America 2026";
    - colours from the Ink & Marker tokens where they replace today's.
- **Regenerate** `assets/logo.svg`, `assets/logo-1024.png`, `assets/discord-icon-512.png` and `assets/hero-banner.png`. Keep the file names.
- **README.** Refresh its top part:
  - the hero banner;
  - one warm paragraph about what it does;
  - "Try it" (load unpacked, run the backend);
  - "Built with IBM Bob", which points to `BOB_LOG.md` and the `bob_log/` folder.

  Keep the rest.

#### T3. The teleprompter recorder (`tools/video/teleprompter.py`)
A terminal tool that Le Tuan runs to read and record the voice-over one line at a time.

- **Run it:**

  ```
  python3 tools/video/teleprompter.py --script docs/submission/video_script_final.md --out ~/iehl-video/voice
  ```
- **Dependencies.** The Python standard library only (`termios`, `tty`, `subprocess`, `json`), plus a recorder that exists on Ubuntu: `pw-record`, falling back to `arecord -f S16_LE -r 48000 -c 1`.
- **The screen,** redrawn after each key:
  - the top line: `Line 3 / 9 · target 0:12 · take 2`;
  - the line to read, large and easy to read: wrapped at about 60 columns, with a blank line around it;
  - the next line, dimmed, as a preview;
  - the status: `READY`, or `● REC 00:07` in red with a running timer, or `saved 03.wav (0:11)`.
- **Keys:**

  | Key | Does |
  |---|---|
  | **Space** | start recording; Space again stops it and saves |
  | **n** or **Enter** | next line |
  | **b** | back one line |
  | **r** | record this line again (the old take is kept as `03_take1.wav`, the new one becomes `03.wav`) |
  | **p** | play the last take (`pw-play` or `aplay`) |
  | **q** | quit; it prints which lines have a take and which do not |
- **When it starts:** a two-second microphone test that shows the peak level, and a warning if it is near silence.
- **After it ends:** `--finish` trims the silence at both ends of each take and normalizes the loudness (ffmpeg `silenceremove`, `loudnorm=I=-16`), and writes `NN_final.wav`.
- **The script file.** The lines come from `docs/submission/video_script_final.md` (§2.4), with one line per spoken block and its target length. Commit that file and the tool.
- **Test it yourself** with a two-second recording before Le Tuan arrives.

#### T4. The product footage and screenshots (computer use, in Brave)
- **Record the screen.**
  - Use `ffmpeg -f x11grab` on X11. On Wayland, use GNOME's screencast over `gdbus` (`org.gnome.Shell.Screencast`).
  - Record at 1080p, with the Brave window maximized, its zoom at 110–125% so that text reads in the video, and no other tabs or bookmarks visible.
- **The takes:**

  | Take | Post | What to show |
  |---|---|---|
  | **A** | A Reddit r/science post with a link | Select its text → the new Check toolbar → "Checking…" → the highlights appear → hover one → the card opens → "Open evidence" opens the source at the quote |
  | **B** | The X post without a link | Select the quoted first line → Check → the new panel searches → pick the best study → the highlights → hover → the card |
  | **C** | Any | A close-up of one card; a "source unavailable" state, only if one shows up naturally |
- **Stills for the slides:** the toolbar, the panel, the card, the highlights on a dark page, and the new icon pinned in the toolbar.
- **The quota.** At most 6 live checks (2.1.3). A take that fails is retaken once.
- **If computer use cannot do it:** tell Le Tuan at 07:50. He records takes A and B himself with GNOME's recorder (Ctrl+Alt+Shift+R) and saves them into `~/iehl-video/raw/`, and you read them from there.

#### T5. The slides (`~/iehl-video/final/slides.pdf`, 16:9)
- **Build.** Write them in HTML with the Ink & Marker tokens and print to PDF with headless Chromium, so that they match the banner exactly.
- **Ten slides, each with a real screenshot or picture:**
  1. **Title:** the banner.
  2. **The problem:** words shift between the study and the feed.
  3. **Meet Inline Evidence Highlights.**
  4. **How it works in three steps,** with stills.
  5. **The evidence card:** a close-up, with the post's words and the source's words.
  6. **No link? It finds the study:** the panel.
  7. **Honest and private:** it says when it cannot read a source; it reads only the words you select, and keeps nothing.
  8. **Built with IBM Bob:** the workflow as a simple drawing (a teammate → their Bob loop → tests → a reviewer → merge), with terminal stills from T1. This is the "IBM Bob usage summary" evidence.
  9. **Where it goes next:** the vision, worded as the future.
  10. **Team.**
- The "IBM Bob Usage Summary" item of the checklist is covered by slide 8 and by the page's More Info section (T6). Facts there come from `BOB_LOG.md` and `docs/submission/project_page_draft.md`, never invented.

#### T6. The page texts (`docs/submission/project_page_final.md`)
For each section of the BeMyApp page, the exact text to paste:
- **About:** one or two warm sentences.
- **Issue** and **Solution:** about 80 words each.
- **How it works:** three steps, each with a title, two sentences and the name of the still to upload.
- **More Info:** the IBM Bob usage summary, in plain words, with at most three facts from `BOB_LOG.md`, worded exactly as recorded. Also the GitHub link and how to try the extension.
- **Presentation:** "upload `slides.pdf`".
- **Questions:** where the video link and the certificates folder link go.

Follow the pitch style of 2.1.5.

#### T7. The video edit
- **Assemble** the shots by §2.4 with `ffmpeg`:
  - Le Tuan's takes `NN_final.wav` set the timing of each scene;
  - burned-in subtitles of the voice-over, in a small clean sans font, in the Ink & Marker colours;
  - the title card and the end card in the banner style;
  - the D-037 line on every frame with a real post.
- **Music.** A quiet bed only, made by `tools/demo/audio.py` (sine waves, no third-party asset), turned down under the voice. No music at all is fine too.
- **Check before you hand it over:**
  - the length is 2:40–2:55 (`ffprobe`), and must never pass 3:00;
  - the sound is clear, with no clipping;
  - names and avatars are blurred;
  - the subtitles match the words that were spoken.
- **Export:** 1080p, H.264 and AAC, as `~/iehl-video/final/inline-evidence-highlights.mp4`. Give Le Tuan the path, and a one-line list of the scenes with their times.

### 2.3 Hand-over (by 10:10 ET)
- Push the branch and update the draft pull request's body: what changed, the authorship line, and "merge before publishing so GitHub shows the new README".
- Give Le Tuan, in the chat:
  - the paths of `slides.pdf` and the MP4;
  - `docs/submission/project_page_final.md`;
  - the order of the page fields.

### 2.4 The video script (Le Tuan reads it; about 2:50)
You may change a word so that it matches the real footage, but keep the tone. Each numbered block is one teleprompter line.

| # | Target | Picture | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | A familiar feed; a shared post that cites "a study" | We've all seen it. Someone we trust shares a post: "Scientists say…" It sounds convincing. It even links to a study. But there's a quiet question nobody has time to ask: does the study really say that? |
| 2 | 0:15–0:30 | Words shift on screen: "linked to" becomes "causes"; "in mice" fades away | Somewhere between the lab and your feed, words shift. "Linked to" becomes "causes." "In mice" quietly disappears. Often not on purpose, but it changes what people believe, and what they pass on. |
| 3 | 0:30–0:42 | The new logo and the banner | Meet Inline Evidence Highlights: a small, friendly helper that lives in your browser and reads the source for you. |
| 4 | 0:42–1:20 | Take A: select → Check → highlights → hover → card → Open evidence | It couldn't be simpler. Highlight the words of any post, and press Check. In a moment, the exact phrases that drift from the source light up in gentle colors, each with its own meaning. Rest your mouse on one, and the evidence opens right there: what the post says, side by side with what the source truly says. No lectures. No verdicts. Just both sides, so you can decide. |
| 5 | 1:20–1:45 | Take B: a post with no link → the panel → pick → highlights | And when a post shares no link at all? It goes looking for you. It searches published research, shows you the studies that fit, and once you choose one, it compares the post with that study's own summary. |
| 6 | 1:45–2:00 | A card; a small lock | It's honest about what it knows. If it can't read a source, it simply tells you, instead of guessing. And it's respectful: it looks only at the words you choose, and never keeps them. |
| 7 | 2:00–2:25 | The four Bob clips (T1) → a pull request with PASS | Behind the scenes, this was built with IBM Bob. Each of us worked alongside our own Bob, handing it one careful task at a time. Bob wrote the code and tested it, and every change was reviewed before it joined the product. A small student team, working like a much larger one. |
| 8 | 2:25–2:48 | Gentle pictures: a news article, a newsletter, video captions, a family chat, a classroom | And this is only the beginning. Imagine the same quiet check on news articles, newsletters and video captions, in any language. For a teacher preparing a lesson, a reporter on deadline, a clinic answering patients' questions, or a parent about to forward a message to the family chat. One click, and the source speaks for itself. |
| 9 | 2:48–3:00 | The end card: the logo; Tuan Nguyen · Truyen Anh Thach · Lok Sang Cheung · Brian Chin; IBM AI Builders Challenge 2026 | Inline Evidence Highlights. See what the source really says, before you share. |

- **If it runs long,** cut "A small student team, working like a much larger one." first, then "Often not on purpose".
- **Pictures for block 8.** Use your own simple drawings in the banner style, never stock images with rights.
