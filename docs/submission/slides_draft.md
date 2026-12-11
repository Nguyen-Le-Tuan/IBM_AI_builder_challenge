# Presentation slides: draft v2 (2026-11-30)

> **Superseded on 2026-12-11** by the slides of T5 in `prompts/agent_workflow/claude_submission_v1.md`. The product is now named SourceMark (D-045). This draft is kept as a record; its figures are as of Nov 29–30.

> **Internal header: delete before building the deck.**
> - **Who wrote it.** Le Tuan's Claude session wrote this draft from the same sources as `project_page_draft.md`. Like the page, v2 fixes what the fact-check of v1 found.
> - **What each slide has:** the text that goes on the slide, and speaker notes.
> - **Screenshots.** `[Screenshot: ...]` marks one to take from the real extension on our fixture, in the re-test after #141 (B-01) and #130 / PR #142 (B-06) merge.
> - **Style** (Journal §4): flat colours, no gradients, pastel highlights, and colour always paired with an icon and a label. Every demo post is our own fictional `MOCK` text.
> - **Two rules:**
>   - Do not add a number or a claim that is not on the project page.
>   - Make no claim about other products.

---

## Slide 1: Title

**Inline Evidence Highlights**
See exactly where a post differs from the study it cites.

Le Tuan · Truyen Anh · Lok Sang · Brian
IBM AI Builders Challenge, North America 2026

[Screenshot: the fixture feed with one highlighted phrase and the hover card open]

> **Notes:** One sentence on what it is: a Chrome extension that shows the exact words where a post changes its source, with the evidence one hover away.

---

## Slide 2: The problem

A post can cite a real study and still change what it found.

- "in mice" → *people*
- "associated with" → *prevents*
- a condition or a population disappears

Checking means opening the article, then the study, and comparing word by word.

> **Notes:**
> - Use the coffee post from our fixture as the example. It is fictional `MOCK` text, so use no real person's post.
> - Do not cite a share or a rate for how common this is. We have not measured it.

---

## Slide 3: Our question

Not "Is this post true?" but:

**Where** does the post differ from its source, and **what does the source say**?

- Two quotes side by side, the post's and the source's
- No truth scores
- The verdict always names its source

> **Notes:**
> - **What we show.** A pair of quotations the reader can verify themselves.
> - **The model can still be wrong,** but its mistakes are visible, because the evidence is right there.

---

## Slide 4: How it works for the reader

1. **Select** the post's text → press **Check** (or right-click)
2. **"Checking…"**: one plain state, no fake progress
3. **Highlights** appear on the exact phrases
4. **Hover** → the evidence card
5. **Open evidence** → the source, at the quote

[Screenshots: the Check button · a highlighted phrase · the open card · the source tab with the quote highlighted]

> **Notes:**
> - **Link discovery.** The extension finds the post's outbound link by itself. If there is none, it asks for the URL.
> - **Not tied to a platform.** It is selection-first: no adapter for any platform, and the content script runs on every page.
> - **What we tested.** So far only on our own fixture feed, in Chromium.

---

## Slide 5: The evidence card

[Screenshot: the card for "Coffee prevents Alzheimer's"]

- **Label + icon + colour:** e.g. "Changed from source"
- **Two quotes side by side:** the post's words | the source's words
- **Verdict that names its source:** "Claim not established by …"
- **Provenance strip:** post → article → study, with dates
- **Where context was lost:** "Not in the post; the article has it." [only if seen in the re-test]
- **Also flagged here:** the other flags on the same words [after #130]
- **Open evidence** · **Copy evidence note**

> **Notes:**
> - **Placement.** The card opens next to the pointer and never covers the phrase.
> - **Provenance.** The strip is built only from links we can observe; we never guess a chain.
> - **Lost context.** The lost-context sentence tells the reader at which hop a condition such as "in aged mice" was dropped.

---

## Slide 6: Architecture

```
Extension (Manifest V3, TypeScript)          Backend (Python, FastAPI)
content script → service worker  ──────────▶  fetch → claims → evidence → compare → validate → assemble
selection, link, highlights,     ◀──────────  Annotation: spans, colours, verdicts, sources, provenance
hover card (Shadow DOM)
```

Model: `openai/gpt-oss-120b` on Groq, behind a provider interface.

> **Notes:**
> - **The service worker** only relays; no secrets live in the extension.
> - **Each backend stage** is a plain function with typed input and output, tested on its own.
> - **The fetcher** goes from the article to the study by following the first link that carries a DOI. It refuses private addresses and never bypasses paywalls or bot checks.
> - **Evidence selection.** Short sources go to the model whole; for long ones, BM25 picks the top three passages.

---

## Slide 7: Keeping the AI honest

- **Quotes, not positions:** the model copies words; code finds them in the post
- **Verbatim check:** every source quote must be found in the fetched source, or the finding is downgraded or dropped
- **Numbers checked in code** for contradicted quantities
- **Source text marked as data** in the prompt, not instructions
- **No truth scores:** the verdict always names its source

> **Notes:**
> - **What validation proves:** that the evidence exists. It does not prove that the model read it correctly, which is why the reader always sees both quotes.
> - **What this build holds back:** time-mismatch findings, because it does not check source dates yet. It also paints nothing on a post that matches its source.

---

## Slide 8: Privacy by design

- **Sends nothing until you press Check,** then only your selection and its source link
- **To compare, the selected text goes to the model provider.** For now we send only our own mock and test posts
- **Post text never reaches disk or logs:** a SHA-256 hash, the source URL and the status are kept
- **The result lives in memory,** gone after 15 minutes
- **No API keys** in the extension

> **Notes:**
> - **Where the rules come from.** The core rules date from the first week of the project (Journal D-006, Nov 1).
> - **A later addition.** After our browser test we added a single fixed log line for failed checks, which carries the error's class name and never any text.
> - **Why only mock posts.** We have not reviewed Groq's data terms yet.

---

## Slide 9: How we used IBM Bob

```
Humans decide ─▶ Planner writes tasks ─▶ IBM Bob implements ─▶ AI review ─▶ dev ─▶ team approval ─▶ main
(journal)        (files, tests as        (Bob Shell, one loop    (criteria
                  acceptance criteria)    per member's lane)      + tests)
```

- **Bob wrote the product code:** backend, extension, demo fixture pages
- **Every worker-loop run is logged:** report, exit code, time, Bobcoin cost
- **Product code reaches `main`** only through a pull request a team member approves

> **Notes:**
> - **The loop.** Each member ran a worker loop on their own laptop. It picks the next approved task for its lane, runs Bob Shell headless in agent mode with a Bobcoin cap, runs the tests, and opens a pull request.
> - **Review.** An AI reviewer checks each pull request: Claude Code, with Codex as a fallback.
> - **Claude's part.** A Claude session planned the tasks. It also wrote the fictional demo texts, our test tooling and drafts of this deck. That work is logged, and none of it is product code.

---

## Slide 10: Bob in numbers (as of Nov 29)

| | |
|---|---|
| **120** | recorded Bob runs (Nov 16–29) |
| **60** | lane pull requests merged into `dev` |
| **43 of 59** | tasks done in one or two runs |
| **111.1** | Bobcoins, over the 106 runs with a recorded cost |
| **~5,300** | lines of product code, not counting tests |
| **634 · 574 · 187** | lane tests passing on Nov 29 (backend · extension · fixture) |

> **Notes:**
> - **Sources.** These come from our repository, GitHub and the Nov 29 test report.
> - **The 14 runs not in the Bobcoin total** did not report a cost; the loop counts such a run as the full per-run cap.
> - **Merges.** 57 of the 60 pull requests merged on a reviewer PASS, and 3 by hand.

---

## Slide 11: What we learned with Bob

- **Small tasks + tests as criteria** worked well for us: most tasks were done in one or two runs
- **Guard the tools, not just the prompt:** on our setup, a command on Bob's deny list still ran under `bob run --trust`, so the loop now puts a command guard in front of Bob
- **Check the environment first:** some failed runs were a Bob service outage or a laptop's git setup, not the task
- **Budget is a feature:** a Bobcoin cap and a run cap on every loop

> **Notes:** The command guard refuses `curl`, `gh` and `git push`. So Bob cannot push; the loop scripts push its work.

---

## Slide 12: How we tested it, and what we have not measured

**Tested**
- Lane test suites on every pull request, and in CI since Nov 26
- Browser end-to-end test, Nov 29: 21 items, 18 pass · 2 fail · 1 partial → 6 fix tasks [update after the re-test]

**Not measured yet**
- Accuracy on a held-out set of posts
- A comparison with a general chatbot

> **Notes:**
> - **Why there is no accuracy number.** We would rather say we have not measured it than show a number we cannot defend.
> - [If the team runs an evaluation before publishing, replace this half of the slide with n, the method and the baseline.]

---

## Slide 13: Limitations and next steps

**Limitations**
- Validation proves the quote exists, not the interpretation
- Readable web pages only; no PDFs or images yet; an unreadable source shows nothing yet
- Local backend; our own mock feed; tested in Chromium only; English only

**Next**
1. Held-out evaluation vs a search-enabled chatbot
2. Deploy the backend · test on real pages · Chrome Web Store
3. "Source unavailable" card, source dates, open-access PDFs, image posts read on the device
4. Compare models, including IBM Granite

> **Notes:** Keep this slide honest and short. Judges score feasibility, and a clear path matters more than a long list.

---

## Slide 14: Team

| | |
|---|---|
| Le Tuan | Backend pipeline · [role] |
| Truyen Anh | Extension · planner and reviewer loops · [role] |
| Lok Sang | Hover card · [role] |
| Brian | Demo fixture · [role] |

[Schools, full names: each member confirms]

Thank you.
