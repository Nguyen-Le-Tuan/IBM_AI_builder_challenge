<p align="center"><img src="assets/hero-banner.png" alt="SourceMark: see exactly where a post drifts from its source, with the evidence one hover away." width="100%"></p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=M-yxsig3hoE"><img src="https://img.shields.io/badge/Watch_the_demo-3_min-1B2559?style=for-the-badge&logo=youtube&logoColor=F2B93B" alt="Watch the demo on YouTube"></a>
  <a href="https://aibuilderschallenge-na-platform.bemyapp.com/#/projects/6b1b925171f5a4d68c39cb19"><img src="https://img.shields.io/badge/Project_page-BeMyApp-1B2559?style=for-the-badge" alt="Read the project page on BeMyApp"></a>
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
  <a href="https://www.youtube.com/watch?v=M-yxsig3hoE">Demo video</a> ·
  <a href="https://aibuilderschallenge-na-platform.bemyapp.com/#/projects/6b1b925171f5a4d68c39cb19">Project page</a> ·
  <a href="#try-it">Try it</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#built-with-ibm-bob">Built with IBM Bob</a> ·
  <a href="#team">Team</a>
</b></p>

Someone you trust shares a post: *"A new study shows…"* It sounds convincing, and it even links to the study. But somewhere between the lab and the feed the words often shift. "Linked to" becomes "causes". "In mice" quietly disappears. An old finding comes back as news. Checking means finding the study, reading it, and comparing it line by line. Almost nobody has time for that.

<p align="center"><img src="docs/media/words-shift.png" alt="What the study says: drinking coffee was linked to a lower risk in mice. What the post says: drinking coffee causes a lower risk, with 'in mice' struck out." width="88%"></p>

**SourceMark reads the source for you.** Highlight the words of any post and press **Check**. The exact phrases that drift from the source light up in gentle colours. Rest your mouse on one, and the evidence opens right there: what the post says, next to what the source really says. It never tells you what to think. It shows you both sides, says honestly when it cannot read a source, and reads only the words you select.

<p align="center">
  <a href="https://www.youtube.com/watch?v=M-yxsig3hoE"><img src="assets/video-title.png" alt="SourceMark demo video. See what the source really says, before you share." width="72%"></a><br>
  <sub><b>▶ Watch the 3-minute demo</b>: SourceMark on real posts, end to end.</sub>
</p>

## Try it
You need no account and no key: the demo backend answers with a recorded example.

1. **Build the extension, and start the demo backend.**
   ```bash
   git clone https://github.com/Nguyen-Le-Tuan/IBM_AI_builder_challenge.git && cd IBM_AI_builder_challenge
   npm --prefix extension ci && npm --prefix extension run build
   python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt
   cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000
   ```
2. **Load it in Chrome or Brave.**
   - Open `chrome://extensions` (or `brave://extensions`).
   - Turn on **Developer mode**, choose **Load unpacked**, and pick `extension/dist`.
   - Pin SourceMark.
3. **Check a post on our demo page.**
   - In a second terminal, run `bash fixture/serve.sh`, then open http://127.0.0.1:8100/.
   - Select the text of the coffee post ("Coffee prevents Alzheimer's…"), and press **Check** in the small toolbar that appears.
   - The demo backend answers with a recorded example, labelled MOCK.

   To check real posts on any website, [run it with a real model](#run-it-with-a-real-model).

## No link? It finds the study
Many posts say "scientists found" and link nothing. For those, SourceMark searches [OpenAlex](https://openalex.org), the open index of scholarly research.
- It shows you the studies that fit, and **you** choose the right one, or paste a link of your own.
- Studies with no readable text sit at the bottom, and cannot be picked.
- SourceMark then compares the post with the chosen study's own abstract. The card says plainly that you chose the source, and that only the abstract was read.

<p align="center"><img src="docs/media/source-panel.png" alt="The source panel: five possible sources found for 'breakfast consumption health outcomes', each with its title, journal, year and whether an abstract is available." width="46%"></p>

## How it works
```mermaid
flowchart LR
    A["Your selection<br/>(only the words you chose)"] --> B{"Does the post<br/>link a source?"}
    B -- yes --> C["Follow the link,<br/>and on to the study it cites"]
    B -- no --> D["Search OpenAlex;<br/>you pick the study"]
    C --> E["Read the source's text"]
    D --> E
    E --> F["Language model:<br/>find the claims, compare each one"]
    F --> G["Code: check every quote<br/>word for word"]
    G --> H["Highlights and<br/>evidence cards"]
    classDef ink fill:#1B2559,stroke:#1B2559,color:#ffffff
    classDef marker fill:#F2B93B,stroke:#B8861B,color:#1B2559
    class A,C,D,E,F,G ink
    class B,H marker
```

- **Find.** If the post links to its source, SourceMark follows the link, and follows a news article on to the study it cites. If the post links nothing, it searches OpenAlex, and the reader picks the study.
- **Compare.** A language model finds the post's checkable claims and compares each one with the source. Each claim gets one of five labels, each with its own colour, icon and words: **matches**, **changed**, **contradicts**, **outdated**, **not found**.
- **Prove.** Code checks every source quote word for word against the text it fetched. It drops or downgrades anything it cannot find, so a card only quotes what is really there. One click opens the source at that passage.

**Private by design.** The extension sends only the text you select, and only when you press Check. The backend keeps no post text. It stores only fingerprints, evidence links and its own results.

## What is real, what is MOCK
| Real | MOCK (fictional, labelled) |
|---|---|
| The extension and the backend, which run on any website | The posts and sources on our demo pages (`fixture/`) |
| Source search through OpenAlex, and the studies' abstracts: the source panel above is a real search | The demo backend's recorded answers (`uvicorn app.main:app`) |
| The language model's claims and comparisons, checked word for word by code | The post and card in the banner |
| The terminals in the IBM Bob animation below, recorded on our four laptops | The "words shift" drawing (an illustration) |

## What we have tested, and what we have not
- **Tested.** The backend, the extension and the demo pages each have their own test suite. An end-to-end check drives the built extension in Chromium on the demo pages. We also checked real posts on Reddit and X by hand in Brave.
- **Not measured yet.** Accuracy on a held-out set of posts. It is first on our list, together with a public deployment.

## What's next
- **More kinds of text.** The same quiet check on news articles, newsletters and video captions, in more languages.
- **Easy to get.** One-click install from the Chrome Web Store, then other browsers.
- **IBM Granite.** The model layer is swappable, and running fully on IBM Granite is next on our list.
- **Tools for people who teach and inform.** Classrooms, newsrooms and clinics.

## Run it with a real model
```bash
cp backend/.env.example backend/.env   # set LLM_PROVIDER, LLM_API_KEY, LLM_MODEL; OPENALEX_API_KEY is optional
cd backend && set -a && . ./.env && set +a
CHECKS_IN_BACKGROUND=1 .venv/bin/python -m uvicorn --factory app.main:create_app_from_env --port 8000
```
- **Keys.** They stay in `backend/.env`, which git ignores. They never go into the extension.
- **Tests.** Run `.venv/bin/python -m pytest -q` in `backend/`, and `npm --prefix extension test` from the root.

## Repository
| Path | What |
|---|---|
| `extension/` | The browser extension: content script, toolbar, source panel, highlights and evidence card (TypeScript, Manifest V3) |
| `backend/app/` | The FastAPI backend: finding sources, claims, comparison, quote checks, OpenAlex search |
| `contracts/` | Request and response examples shared by the extension and the backend |
| `fixture/` | Demo pages with fictional posts and sources (MOCK) |
| `tools/agents/` | The IBM Bob worker loops and the reviewer loop |
| `bob_log/`, `BOB_LOG.md` | A log of every Bob run, and the story of how we built SourceMark |
| `Journal.md` | Our decision log and session notes |

## Built with IBM Bob
IBM Bob wrote most of SourceMark. Each of the four of us ran our own Bob in a small loop on our own laptop. An AI reviewer checked every pull request against its task, and nothing reached the main branch without a teammate's approval.

<p align="center"><img src="docs/media/bob-workflow-grid.gif" alt="Four terminals in a 2 by 2 grid. Top left, Brian's laptop: the worker loop hands Bob the next task. Top right, Tuan's laptop: Bob runs the tests and they pass. Bottom left, Lok Sang's laptop: a check passes and a pull request opens. Bottom right, Truyen Anh's laptop: the reviewer loop marks the pull request PASS, and it is merged." width="100%"></p>

| | One task, four laptops |
|---|---|
| ① top left | **The loop hands Bob the next task.** Brian Chin's laptop, IBM Bob worker loop. |
| ② top right | **Bob runs the tests, and they pass.** Tuan Nguyen's laptop, IBM Bob worker loop. |
| ③ bottom left | **A check passes, and a pull request opens.** Lok Sang Cheung's laptop, IBM Bob worker loop. |
| ④ bottom right | **Every change is reviewed before it is merged.** The reviewer loop on Truyen Anh Thach's laptop. |

<sub>Real terminal recordings, sped up where marked. Private paths are blurred.</sub>

- **Every Bob run is logged** in [`bob_log/`](bob_log/).
- [`BOB_LOG.md`](BOB_LOG.md) tells the whole story, Claude Code's share included: planning, reviews, demo tooling, and two overnight fix-and-polish passes.
- **The loops** are in [`tools/agents/`](tools/agents/), and the rules every agent follows are in [`AGENTS.md`](AGENTS.md).

## Team
Built for the IBM AI Builders Challenge, North America 2026, by:
- Tuan Nguyen ([Nguyen-Le-Tuan](https://github.com/Nguyen-Le-Tuan))
- Truyen Anh Thach ([Anh-08](https://github.com/Anh-08))
- Lok Sang Cheung ([thehonoured1](https://github.com/thehonoured1))
- Brian Chin ([brian-chin22](https://github.com/brian-chin22))

<p align="center"><img src="assets/logo-1024.png" alt="SourceMark logo" width="72"></p>

<sub>SourceMark compares a post with one source. It is not a verdict on the post or its author, and it is not medical advice.</sub>
