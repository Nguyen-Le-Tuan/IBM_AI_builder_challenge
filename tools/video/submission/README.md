# Submission video and slides: build scripts (2026-12-11)

Snapshot of the scripts that build the SourceMark video and slides for the submission (D-044). The working copies live outside the repo, in `~/iehl-video/build/` on Truyen Anh's laptop, because they read footage and stills that must never be committed (D-037 (b)): real posts, and the team's own screen recordings. Copy them back here when they change.

| File | What it does |
|---|---|
| `scenes.py` | Renders the video's own scenes into `~/iehl-video/clips/`: a MOCK feed illustration (block 1), the animated words of block 2, the title and banner (block 3), the drawings of block 8, the end frame (block 9), and MOCK placeholders for the real takes (blocks 4–6). |
| `scenes.json` | Which clip each of the nine script blocks shows, and how it fits the voice: `stretch`, `trim_hold` or `share`. `real: true` adds the D-037 line; `placeholder: true` marks footage that the real takes replace. |
| `assemble.py`, `assemble.sh` | Fits each block to Le Tuan's take (`~/iehl-video/voice/NN_final.wav`), burns in the subtitles from `docs/submission/video_script_final.md`, and writes `~/iehl-video/final/sourcemark.mp4` with a report of its length and scene times. A missing take or placeholder footage adds a DRAFT mark. |
| `slides_build.py`, `slides_slots.json` | Builds the ten slides as HTML in the banner's Ink & Marker style and prints them to `~/iehl-video/final/slides.pdf` with headless Chromium. Placeholders carry a "Demo page (MOCK)" pill; real stills get the D-037 line. |

Related tools one level up: `tools/video/teleprompter.py` (records the voice-over) and `tools/video/bob_clip.py` (cuts the IBM Bob clips and blurs home paths). They need ffmpeg (or `FFMPEG=path`), Pillow and numpy; `bob_clip.py` also needs OpenCV, and the slides and scenes need Playwright's Chromium.

Claude Code (Anthropic) wrote these scripts in Truyen Anh's session on the night of 2026-12-11. They are tools, not product code.
