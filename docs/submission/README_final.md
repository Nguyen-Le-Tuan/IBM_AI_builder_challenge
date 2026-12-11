<p align="center"><img src="assets/hero-banner.png" alt="SourceMark: see exactly where a post drifts from its source, with the evidence one hover away." width="100%"></p>

<p align="center">
  <a href="YOUTUBE_URL"><img src="https://img.shields.io/badge/Watch_the_demo-3_min-1B2559?style=for-the-badge&logo=youtube&logoColor=F2B93B" alt="Watch the demo on YouTube"></a>
  <a href="BEMYAPP_URL"><img src="https://img.shields.io/badge/Project_page-BeMyApp-1B2559?style=for-the-badge&logoColor=F2B93B" alt="Read the project page on BeMyApp"></a>
  <a href="#try-it"><img src="https://img.shields.io/badge/Try_it-in_5_minutes-F2B93B?style=for-the-badge&labelColor=1B2559" alt="Try it in five minutes"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Built_with-IBM_Bob-1B2559?logo=ibm&logoColor=white" alt="Built with IBM Bob">
  <img src="https://img.shields.io/badge/Search-OpenAlex-1B2559" alt="Search: OpenAlex">
  <img src="https://img.shields.io/badge/Model-gpt--oss--120b_(open_weights)-1B2559" alt="Model: gpt-oss-120b, open weights">
  <img src="https://img.shields.io/badge/Extension-TypeScript_·_MV3-1B2559?logo=typescript&logoColor=white" alt="Extension: TypeScript, Manifest V3">
  <img src="https://img.shields.io/badge/Backend-Python_·_FastAPI-1B2559?logo=fastapi&logoColor=white" alt="Backend: Python and FastAPI">
  <img src="https://img.shields.io/badge/IBM_AI_Builders_Challenge-North_America_2026-F2B93B?labelColor=1B2559" alt="IBM AI Builders Challenge, North America 2026">
</p>

<p align="center"><b>
  <a href="YOUTUBE_URL">Demo video</a> ·
  <a href="BEMYAPP_URL">Project page</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#built-with-ibm-bob">Built with IBM Bob</a> ·
  <a href="#run-it-with-a-real-model">Run it</a>
</b></p>

Someone you trust shares a post: *"A new study shows…"* It sounds convincing, and it even links to the study. But somewhere between the lab and the feed the words often shift. "Linked to" becomes "causes". "In mice" quietly disappears. An old finding comes back as news. Checking means finding the study, reading it and comparing it line by line, and almost nobody has time for that.

**SourceMark reads the source for you.** Highlight the words of any post and press **Check**. The exact phrases that drift from the source light up in gentle colours. Rest your mouse on one, and the evidence opens right there: what the post says, next to what the source really says. It never tells you what to think. It shows you both sides, says so honestly when it cannot read a source, and reads only the words you select.

<p align="center"><img src="docs/media/check-flow.gif" alt="On a demo page: the reader selects a post, presses Check, three phrases light up, and hovering one opens the evidence card with the post's words next to the study's words." width="88%"></p>
<p align="center"><sub>Recorded on our demo page. The post and its source are fictional (MOCK).</sub></p>

## Try it
You need no account and no key: the demo backend answers with recorded examples.

1. **Build the extension and start the demo backend.**
   ```bash
   git clone https://github.com/Nguyen-Le-Tuan/IBM_AI_builder_challenge.git && cd IBM_AI_builder_challenge
   npm --prefix extension ci && npm --prefix extension run build
   python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt
   cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000
   ```
2. **Load it in Chrome or Brave.** Open `chrome://extensions` (or `brave://extensions`), turn on **Developer mode**, choose **Load unpacked**, and pick `extension/dist`. Then pin SourceMark.
3. **Check a post on the demo page.** In a second terminal, run `bash fixture/serve.sh`, then open http://127.0.0.1:8100/. Select a post's text and press **Check** in the small toolbar that appears. The demo backend answers with a recorded example, labelled MOCK. To check real posts on any website, [run it with a real model](#run-it-with-a-real-model).

## No link? It finds the study
Many posts say "scientists found" and link nothing. SourceMark searches [OpenAlex](https://openalex.org), the open index of scholarly research. It shows you the studies that fit, and lets **you** choose the right one, or paste a link of your own. It then compares the post with that study's own abstract, and the card says plainly that you chose the source and that only the abstract was read.

<p align="center"><img src="docs/media/source-panel.png" alt="The source panel docked at the top right: a list of candidate studies with titles, years and journals, and a button to check against the chosen study." width="70%"></p>

## How it works
<p align="center"><img src="docs/media/how-it-works.svg" alt="The flow: the reader's selection goes to the backend. The backend finds the source, either the post's link or a study the reader picked from an OpenAlex search. It reads the source's text. A language model finds the claims and compares each one with the source. Code checks every quoted word against the source text. The result returns to the page as highlights and evidence cards." width="100%"></p>

- **Find.** If the post links to its source, SourceMark follows the link, and follows a news article on to the study it cites. If the post links nothing, it searches OpenAlex and the reader picks the study.
- **Compare.** A language model finds the post's checkable claims and compares each one with the source. Each claim gets one of five labels, each with its own colour, icon and words: **matches**, **changed**, **contradicts**, **outdated** and **not found**.
- **Prove.** Code checks every source quote word for word against the text it fetched. It drops or downgrades anything it cannot find, so a card only quotes what is really there. One click opens the source at that passage.

**Private by design.** The extension sends only the text you select, and only when you press Check. The backend keeps no post text: it stores fingerprints, evidence links and its own results.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/media/toolbar.png" alt="The selection toolbar: a navy Check button and an Other source button over the selected text."><br><sub><b>One small toolbar.</b> It appears only when you select text.</sub></td>
<td width="50%" valign="top"><img src="docs/media/card.png" alt="The evidence card: the label, the post's words, the source's words, and the source's name and date."><br><sub><b>The evidence card.</b> Both quotes side by side, with the source one click away.</sub></td>
</tr>
<tr>
<td width="50%" valign="top"><img src="docs/media/dark-page.png" alt="Highlights on a dark page, in deeper tints that stay readable."><br><sub><b>Light or dark.</b> The highlights adapt to the page's theme.</sub></td>
<td width="50%" valign="top"><img src="docs/media/source-unavailable.png" alt="The result line saying that the source could not be read, so nothing was judged."><br><sub><b>Honest when it cannot read.</b> No source text means no verdict.</sub></td>
</tr>
</table>
<sub>Screenshots from our demo pages (MOCK). The extension runs the same way on real websites.</sub>

## Built with IBM Bob
IBM Bob wrote most of SourceMark. Each of the four of us ran our own Bob in a small loop:
1. Bob takes one clearly written task from the GitHub board.
2. Bob writes the code and its tests.
3. The tests must pass.
4. Bob opens a pull request.

An AI reviewer then checks each pull request against its task, and nothing reaches the main branch without a teammate's approval.

- **Every Bob run is logged** in [`bob_log/`](bob_log/), and [`BOB_LOG.md`](BOB_LOG.md) tells the whole story, Claude Code's share included: planning, reviews, demo tooling, and two overnight fix-and-polish passes.
- **The loops themselves** are in [`tools/agents/`](tools/agents/), and the rules every agent follows are in [`AGENTS.md`](AGENTS.md).

<p align="center"><img src="docs/media/bob-loop.png" alt="A Bob worker loop in a terminal: it takes a task, runs Bob, runs the tests, and opens a pull request." width="80%"></p>

## What is real, what is MOCK
| Real | MOCK (fictional, labelled) |
|---|---|
| The extension and the backend, which run on any website | The posts and sources on our demo pages (`fixture/`) |
| Source search through OpenAlex, and the studies' abstracts | The demo backend's recorded answers (`uvicorn app.main:app`) |
| The language model's claims and comparisons, checked word for word by code | Every image in this README |

## What we have tested, and what we have not
- **Tested.** The backend, the extension and the demo pages each have their own test suite. An end-to-end check drives the built extension in Chromium on the demo pages. We have also checked real posts by hand in Brave.
- **Not measured yet.** Accuracy on a held-out set of posts. It is the first thing on our list, together with a public deployment.

## What's next
- **More kinds of text.** The same quiet check on news articles, newsletters and video captions, in more languages.
- **Easy to get.** One-click install from the Chrome Web Store, then other browsers.
- **IBM Granite.** The model layer is swappable, and running fully on IBM Granite is next on our list.
- **Tools for people who teach and inform:** classrooms, newsrooms and clinics.

## Run it with a real model
```bash
cp backend/.env.example backend/.env   # set LLM_PROVIDER, LLM_API_KEY, LLM_MODEL; OPENALEX_API_KEY is optional
cd backend && set -a && . ./.env && set +a
CHECKS_IN_BACKGROUND=1 .venv/bin/python -m uvicorn --factory app.main:create_app_from_env --port 8000
```
- **Keys.** They stay in `backend/.env`, which git ignores, and never go into the extension.
- **Tests.** Run `.venv/bin/python -m pytest -q` in `backend/`, and `npm --prefix extension test` from the root.

## Repository
| Path | What |
|---|---|
| `extension/` | The browser extension: content script, toolbar, source panel, highlights, evidence card (TypeScript, Manifest V3) |
| `backend/app/` | The FastAPI backend: finding sources, claims, comparison, quote checks, OpenAlex search |
| `contracts/` | The request and response examples shared by the extension and the backend |
| `fixture/` | Demo pages with fictional posts and sources (MOCK) |
| `tools/agents/` | The IBM Bob worker loops and the reviewer loop |
| `bob_log/`, `BOB_LOG.md` | A log of every Bob run, and the story of how we built it |
| `Journal.md` | Our decision log and session notes |

## Team
Built for the IBM AI Builders Challenge, North America 2026, by:
- Tuan Nguyen ([Nguyen-Le-Tuan](https://github.com/Nguyen-Le-Tuan))
- Truyen Anh Thach ([Anh-08](https://github.com/Anh-08))
- Lok Sang Cheung ([thehonoured1](https://github.com/thehonoured1))
- Brian Chin ([brian-chin22](https://github.com/brian-chin22))

<sub>SourceMark compares a post with one source. It is not a verdict on the post or its author, and it is not medical advice.</sub>
