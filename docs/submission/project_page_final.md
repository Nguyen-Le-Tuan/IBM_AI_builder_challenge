# Project page: final texts (2026-12-11)

These are the texts for the BeMyApp project page, one section of this file for each section of the page. Le Tuan's Claude session wrote them at about 02:00 ET on 2026-12-11, in Le Tuan's pitch style (D-044 (d)). Le Tuan pastes them in the night before; on the morning, Truyen Anh's Claude adds the pictures and checks the two Bob figures again.

**Sources of the facts:**
- **The Bob figures** come from `origin/dev` at 01:50 ET on Dec 11:
  - **166** files in `bob_log/` (one per recorded Bob run);
  - **86** lane pull requests (`A1/`, `B1/`, `C1/`, `D1/`) merged into `dev`.
- **The rest** describes what is built on `dev` together with the night branch (PR #211). Everything in "What's next" is future work and is worded as the future.

---

## Project name
Inline Evidence Highlights

## Tagline (short description)
See exactly where a post drifts from the source it cites, with the evidence one hover away.

## About
Inline Evidence Highlights is a browser extension that reads the source for you. Highlight the words of any post and press Check. The exact phrases that drift from the study or article behind it light up in gentle colours. Rest your mouse on one, and the evidence opens right there: what the post says, next to what the source really says. Built by a team of four with IBM Bob.

*(Image: the new hero banner, `assets/hero-banner.png`.)*

## Issue and solution

### The Issue
Every day, people share posts that begin "a new study shows…". Somewhere between the lab and the feed, the words shift:
- "linked to" becomes "causes";
- "in mice" quietly disappears;
- an old finding comes back as news.

Usually nobody means harm, but the change shapes what people believe and what they pass on. Checking takes real work: you have to find the study, read it, and compare it line by line. Almost nobody has time for that, least of all the parents, teachers and grandparents who forward these posts to the people they love.

### Our Magic Solution
Inline Evidence Highlights does that comparison in a moment, right where you read.

**It finds the source.** It follows the source the post cites. When the post shares no link, it searches published research and lets you choose the study.

**It marks the exact words.** Each phrase that differs from the source gets a colour: matches, changed, contradicts, outdated, or not found.

**It shows the evidence.** Each highlight opens a small card with both quotes side by side, and a link that opens the source at that passage.

It never tells you what to think. It shows you both sides, says honestly when it cannot read a source, and reads only the words you select, without keeping them.

## How it works

**1. Select and Check**
Highlight the words of a post, on any website, and press **Check** in the small toolbar that appears. Nothing else on the page is read.
*(Image: the toolbar over a selected post.)*

**2. It finds the source**
If the post links to its source, the extension follows the link. If it does not, the extension searches published research and shows you the studies that fit, so you choose the right one.
*(Image: the source panel with its list of studies.)*

**3. See the evidence**
The phrases that differ light up in colour. Hover one to see the post's words next to the source's words. One more click opens the source at that passage.
*(Image: the evidence card over a highlight.)*

## Optional: More Info

### Built with IBM Bob
IBM Bob wrote most of this product. Each of the four of us ran our own Bob in a simple loop:
1. Bob takes one small, clearly written task from our GitHub board.
2. Bob writes the code and its tests.
3. The tests must pass.
4. Bob opens a pull request.

An AI reviewer then checks each pull request against its task, and nothing reaches the main branch without a teammate's approval. Every Bob run is logged in the repository. Since mid-November, Bob has recorded **166 runs**, and **86 pull requests** from its lanes have been merged.

Claude Code (Anthropic) helped us plan and review, built our demo and test tools, and did two overnight fix-and-polish passes. Its share is listed in `BOB_LOG.md`.

### Under the hood
- **The extension and the backend:** a Manifest V3 browser extension in TypeScript, and a FastAPI backend in Python.
- **The model:** an open-weight language model (gpt-oss-120b, served by Groq) finds the claims and compares them with the source.
- **The check:** code then checks every quoted word against the source and drops anything it cannot find, so the card only ever quotes what is really there.
- **The search:** OpenAlex, the open index of scholarly research, finds candidate studies for posts that share no link.
- **Privacy:**
  - the extension sends only the text you select;
  - the backend keeps no post text, only fingerprints, links and our results.
- **The model layer is swappable.** Running fully on IBM Granite is next on our list.

### What's next
- **More kinds of text.** The same quiet check on news articles, newsletters and video captions, in more languages.
- **Easy to get.** One-click install from the Chrome Web Store, then other browsers.
- **Tools for people who teach and inform:** teachers preparing a lesson, newsrooms on deadline, and clinics answering patients' questions.

## Presentation
Upload `slides.pdf`: 10 slides in the banner style.

## Questions / custom form
- **3-Minute Video Presentation Link:** the YouTube link. Set the video to **Public**, and open the link in a private window to check that it plays.
- **IBM SkillsBuild certificates:** the Drive link to the folder "SkillsBuild certificates", which holds the four PDFs (Tuan Nguyen, Truyen Anh Thach, Lok Sang Cheung, Brian Chin), shared as *Anyone with the link: Viewer*. Do not link the parent folder that holds the videos.

## Our Team
Tuan Nguyen · Truyen Anh Thach · Lok Sang Cheung · Brian Chin. All four must be on the page (Discord checklist).
