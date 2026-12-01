# Night report: branch `night/claude-2026-12-01` (2026-12-01)

Written by Claude (Anthropic) for Truyen Anh and the team.

## What this is

At about 01:30 ET on 2026-12-01 Truyen Anh gave Claude full access on a new local branch, to improve the app overnight and to deliver a video with narration and music by 08:00. Truyen Anh reported that Le Tuan had agreed, and chose "Claude writes the product code" after being told that the competition asks for a prototype "developed primarily using IBM Bob".

- **Everything is on the local branch** `night/claude-2026-12-01`, cut from `main` at `f49503a`. Nothing was pushed, merged or opened as a pull request.
- **The product code on this branch that IBM Bob did not write** is listed in [`BOB_LOG.md`](../../BOB_LOG.md): 21 product files (+601 / −87 lines, the fixture's new post included) and 11 test files (+625 / −29 lines), against about 5,900 lines of product code that Bob wrote. No human has reviewed it.
- **The team decides** what is merged and how the project page describes it.

## What changed

| Area | Before (on `main`) | Now (on this branch) | Checked by |
|---|---|---|---|
| **IBM Granite** | The Ollama adapter existed and had never been run | Granite 3.3 8B runs the whole pipeline on this laptop's GPU, through Ollama. Installed without sudo under `~/iehl-demo/ollama/` | The consistency check below; the Granite scene of the video |
| **Coral, "Contradicts source"** | Never seen in three test runs; p13 (70 against 7 percent) came back Amber | p13 is Coral in every run. Only a contradicted quantity, confirmed by distinct numbers on both sides, can be Coral | E27; consistency check |
| **Mint, "Matches source"** | Never painted; the verdict `supported` did not exist | A post that says what its source says gets a Mint highlight and "Claim supported by …", only with a verbatim source quote | E08; consistency check |
| **Lavender, "Time mismatch"** | Every such finding was dropped | A post that presents a finding as new is flagged when the source's own date is more than a year before the check. The note states the dates. New fixture post p14 | E29 |
| **A failed check** | "Checking…" went away and nothing else appeared | "! Check failed — try again". A rate-limited request to Groq is retried up to four times first | E12; backend tests |
| **Progress** | One state, "Checking…" (D-028) | "Checking… reading the source", "… finding the claims", "… comparing with the source". The check runs in the background, so a slow local model can finish (the service worker waits up to four minutes) | E15 |
| **The source link** | The nearest outbound link, or a prompt when there is none | An "Other source…" button lets the reader confirm or replace the link. The search also reads a container's `content-href`, `data-href` or `data-url` | Extension tests; the real-page scene |
| **B-08** | A quote crossing two paragraphs was not highlighted by "Open evidence" | A long quote becomes a range text fragment | Extension tests; E16 |
| **B-09** | The result line stayed in place when the page scrolled | It follows the checked text | E26 |
| **B-10** | A second lost-hop finding showed no sentence | A finding listed under "Also flagged here" shows its lost-hop sentence | E21 (now PASS) |
| **Lost hop, quote of two sentences** | When the article had one sentence of a study quote and not the other, the card said the condition was lost between the study and the article, which was wrong in substance (seen once, with Granite) | No lost-hop sentence in that case: the words alone cannot tell the step | Backend tests; E21 and E22 on Granite |
| **Quotes the model gets slightly wrong** | Other letter case, a trailing "…", or the wrong document: downgraded to "Not found in source" or dropped | Repaired with the source's own wording when the words exist; never invented | Backend tests; 0 unverified quotes in 25 Groq runs |
| **Duplicate findings** | Two findings of one type on the same words | One per type per span | Backend tests |
| **A real public page** | Never tried | One sentence of an fda.gov page checked against a medlineplus.gov page that the reader names | `tools/demo/real_page_probe.py`; the video |

## A false accusation, found and fixed

On the real fda.gov page the model first marked "the FDA has cited" as **"Contradicts source"**, with the note "The source does not mention the FDA". Silence is not a contradiction, and the Journal (§5, rule 1) calls a false accusation the costliest error.

The fix: the prompt now says that silence is not a difference, and the backend shows a contradiction as Coral only when it is a quantity whose numbers differ on both sides. Any other contradiction the model reports is shown as "changed". After the fix the same check gave "✓ No differences found against medlineplus.gov".

## Tests on this branch

| | Result |
|---|---|
| Backend unit tests | 726 passed |
| Extension unit tests | 652 passed |
| Fixture checks | 251 passed |
| Browser tests E01–E29 (Groq, live) | 24 PASS and 3 recorded (not judged), 0 FAIL, on Groq. The last full run was made before the "Time mismatch" change; after it, E28 and E29 were run on Groq (both PASS) |
| Browser tests on the branch's last code (local Granite) | Run after Groq's allowance was used up, to test the extension and the pipeline, not the model. PASS: E01–E07, E10, E16–E23, E25, E26, E28. E15 partial (the stage texts are seen; the stopped-backend half was not run). **E29 FAIL: Granite gave no "Time mismatch" finding on p14.** Not run on Granite: E08, E09, E11–E14, E24, E27 |

Older unit tests that encoded the earlier behaviour were updated, each with a comment that says what changed and why.

## How often does it find what each fixture post was written to show?

`tools/demo/consistency.py` sends each fixture post five times and counts how often the planted difference comes back. **This is not the held-out evaluation and says nothing about real posts**: the posts are fictional, each was written to show one thing, and five runs is a small number.

| Post | Written to show | Groq `gpt-oss-120b` | Granite 3.3 8B, local |
|---|---|---|---|
| p1 | Faithful to its source: no difference flag | 5 of 5 (Mint in 5) | **0 of 5** (it flags differences) |
| p2 | "guarantees … for everyone" | 5 of 5 | 4 of 4, and one check failed |
| p7 | "prevents", and the mice are left out | 5 of 5 (lost hop in 5) | 5 of 5 (lost hop in 5) |
| p13 | 70 percent against the source's 7 | 5 of 5 (Coral in 5) | 5 of 5 (Coral in 5) |
| p12 | Its source page does not exist | 5 of 5 | 5 of 5 |
| **All** | | **25 of 25** | **19 of 24** |
| Coral on a post other than p13 | | 0 | 0 |
| Quotes that could not be verified | | 0 | 9 |
| Median time for p7 | | 11.3 s (with waits for the rate limit) | 31.8 s |

These runs were made before the "Time mismatch" change (prompt `compare-v3`). In the test of that change, p14 gave a Lavender finding in 3 of 3 Groq checks.

## Groq's free tier: tonight used up the day's allowance

Groq's own answers for this key and model give **8,000 tokens a minute, 200,000 tokens a day and 1,000 requests a day**. One check is two or more requests and several thousand tokens.

- **The day's 200,000 tokens were used up at about 03:35 ET**, by tonight's 101 checks through Groq (59 from the browser tests and recordings, 42 from probes) on top of the v3 run. Groq answered "tokens per day (TPD): Limit 200000, Used 199808". The allowance comes back gradually over 24 hours, so `openai/gpt-oss-120b` on this key is of little use until about the same hours on Dec 2. Claude should have watched the token count, not only the number of checks.
- **Until then:** IBM Granite runs locally with no limit (commands in the Reddit note). Another Groq model has its own allowance, but the model is a team decision (D-030).
- **The per-minute limit** means about two checks a minute even on a fresh day. The backend retries a 429 four times (3, 8, 15 and 20 s) before the extension says "Check failed — try again". For a live demo, leave half a minute between checks.
- The final video was recorded before the allowance ran out. Two later recordings, meant to add the Lavender scene, lost their Groq scenes to the limit and were discarded.

## Data handling

Tonight's two backend logs (2,500 and 1,055 lines) and Ollama's log hold no post text: a search for a phrase of each checked post, and of the fda.gov sentence, finds nothing. The line for a failed check holds only the error's class name and status.

## The original wishlist, item by item

Claude's own estimate, with equal weight per item. "Before" is `main` at the v3 test.

| # | Item (Journal §4, §5, §8, §11, D-019) | Before | Now |
|---|---|---|---|
| 1 | Select text, Check button, right-click menu | done | done |
| 2 | Compare with the linked page (hop 1) | done | done |
| 3 | Span-level typed findings, highlighted in place | done | done |
| 4 | Hover card with both quotes side by side | done | done |
| 5 | Claim verdict, naming the pages it was judged against | 2 of 4 verdicts | 3 of 4 (`conflicting` is not built) |
| 6 | Chain post → article → study, through a DOI link (hop 2) | done | done |
| 7 | "Lost at which hop" | done on the main card | done, also in the list |
| 8 | Copy evidence note | done | done |
| 9 | Open evidence at the quote | done for one-paragraph quotes | done |
| 10 | Source link: nearest link, or ask the reader | done | done, with "confirm or replace" |
| 11 | Amber, "Changed from source" | done | done |
| 12 | Coral, "Contradicts source" | never seen | done for numbers; other contradictions are shown as Amber on purpose |
| 13 | Mint, "Matches source" | not built | done |
| 14 | Lavender, "Time mismatch" | not built | one of its two types |
| 15 | Slate, "Source unavailable — not judged" | done | done |
| 16 | Honest states when a check cannot be made | partly (a failed check was silent) | done |
| 17 | Stage-by-stage progress | not built | done |
| 18 | Granite behind the provider interface | built, never run | runs locally; noisier than Groq |
| 19 | "Works anywhere" on a real page | not tried | one public page; Reddit not possible for Claude |
| 20 | Granite Guardian as a second check | not built | not built |
| 21 | Docling for open-access PDFs | not built | not built |
| 22 | Image posts with OCR | not built | not built |
| 23 | "N articles → 1 origin" | not built | not built |
| 24 | Writer mode | not built | not built |
| 25 | Held-out evaluation | not run | not run (the consistency check is not it) |
| 26 | Chrome Web Store, a hosted deployment | not done (a Dockerfile exists) | not done |

Counting "done" as 1 and a partial item as one half to three quarters: about **12.5 of 26 (48 %) before, 17.5 of 26 (67 %) now**. For the MVP itself (items 1 to 17): about **71 % before, 96 % now**.

## The video

`~/iehl-demo/out_night/video/demo_final_2026-12-01.mp4`: **2 min 58.6 s**, 1920×1080, 30 fps, H.264 with AAC sound. The contest allows three minutes.

- **Recorded live** on this branch at `7586555`, with Groq for every scene but one, and local Granite for the Granite scene. Nothing is replayed or staged; the recorder checks each take against what the extension drew before it uses a caption.
- **Scenes:** title · the MOCK feed · select and Check, with the stage texts · the highlight · the card (quotes, verdict line, strip) · "lost at this step" · Copy evidence note · Open evidence and the source tab · **Coral** on p13 (70 against 7 percent) · **Mint** on p1 ("Claim supported by …") · the **Slate** line on p12 · a **real public page** (one sentence of fda.gov against medlineplus.gov, through "Other source…"; the check found no difference) · **IBM Granite 3.3, local** (the 21 s wait is cut, and the caption says so) · end card.
- **Narration:** spoken by Piper, a local text-to-speech model, with the LJ Speech voice (public domain). Each line starts with its caption and none overlap. `tools/demo/narration.json` holds the lines.
- **Music:** generated by `tools/demo/audio.py` from sine waves; no third-party asset. It is turned down under the voice.
- **Not in the video:**
  - **Lavender.** It was built after the recording, and Groq's allowance ran out before a new one. A screenshot of its card is in the stills folder.
  - **"Also flagged here".** Recorded, then cut to fit three minutes. `take_meta_full_recording.json` is the 181.9 s cut with it.
  - **"Check failed — try again"** and **Reddit**.
- **Stills:** `~/iehl-demo/out_night/stills/`, 13 PNG files.
- **Subtitles:** `demo_final_2026-12-01.srt`, next to the video: the captions drawn in the frames, with their times. `README.txt` in the same folder says what every other file there is; two failed recordings and an uninspected re-cut are in folders named so.
- **Nobody has listened to it.** Claude can measure the sound (level, timing, no overlapping lines) but cannot hear it. Please check the voice and the music by ear.

## Reddit

Reddit answered Claude's automated browser with a "Prove your humanity" page, and nih.gov with a Cloudflare block. Claude does not solve or get around bot checks, so the Reddit take has to be recorded by a person: [`reddit_take_by_hand_2026-12-01.md`](reddit_take_by_hand_2026-12-01.md). The team's decision D-006 kept Reddit out; the team should agree before a Reddit clip is published.

## What is not done, and what to decide

- **Who wrote it.** The night's product changes are Claude's. If they are merged, the project page must not say that Bob wrote them. A way to stay inside the rule: give the changes to Bob as briefs and let the usual loops build and review them; the tests on this branch can serve as acceptance criteria.
- **No human has run this branch in real Chrome.** The checklist of the v3 report still applies, plus: "Other source…", the stage texts, "Check failed".
- **Reversed decisions** (listed in `BOB_LOG.md`): the backend may say `supported`; D-028's single "Checking…" state now names stages; unverified quotes are repaired where the words exist.
- **Background checks are off by default** (`CHECKS_IN_BACKGROUND=1` turns them on). Without it the stage texts do not appear and a check longer than about 30 s can be cut off by the browser.
- **Granite is weaker than Groq** on these posts: it flags the faithful post every time, and some of its quotes cannot be verified.
- **Not built:** Granite Guardian, Docling, image posts, the held-out evaluation, the `conflicting` verdict, the second Lavender type.
- **The last backend change was not run on Groq.** The lost-hop rule for a quote of two sentences (see the table above) was made after Groq's allowance ran out. It has unit tests and passed E21 and E22 on Granite. The video was recorded before it, at `7586555`; nothing in the video depends on it.
- **Model variation remains.** Results differ from run to run; the video shows one set of live results.

## How to run this branch

```
git switch night/claude-2026-12-01
cd extension && npm ci && npm run build        # then load extension/dist in Chrome
sh fixture/serve.sh                            # the MOCK feed and sources
cd backend && set -a && . ./.env && set +a && export FETCH_ALLOW_LOOPBACK=1 CHECKS_IN_BACKGROUND=1 && .venv/bin/python -m uvicorn --factory app.main:create_app_from_env --host 127.0.0.1 --port 8000
```

For Granite, start Ollama and add three settings to the last command; both are in the Reddit note.
