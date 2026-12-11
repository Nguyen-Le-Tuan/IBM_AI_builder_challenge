# Project page: draft v2 (2026-11-30)

> **Superseded on 2026-12-11** by `docs/submission/project_page_final.md`. The product is now named SourceMark (D-045). This draft is kept as a record; its figures are as of Nov 29–30.

> **Internal header: delete before publishing.**
> - **Who wrote it.** Le Tuan's Claude session wrote this draft from `Journal.md`, the code on `dev`, `bob_log/`, GitHub, and `docs/demo/e2e_report_2026-11-29.md`. A separate Claude session then fact-checked v1 against those sources, and v2 fixes what it found.
> - **Pinned numbers.** Every number is pinned to **`dev` at `6603a68` (Nov 29)**. Refresh them, or keep the pin, when you publish.
> - **Bugs in flight.** #133 (B-01) merged as PR #141 on Nov 30. #130 (B-06) is still open, as PR #142.
> - **Before you publish:** fill every `[...]`; run the checklist at the end; re-check each claim against the product as it is on the day you publish.
> - **What must not appear.** Rules §10 make the page public, so it must not show:
>   - the frozen Reddit pilot or its numbers (D-006 (a));
>   - real people's posts;
>   - another platform's branding;
>   - any number nobody measured;
>   - claims about other products.

---

## Inline Evidence Highlights

**See exactly where a post differs from the study it cites.**

A Chrome extension for social posts that cite a scientific or health finding:
- You select the post's text and press **Check**.
- The extension highlights the exact phrases where the post differs from its source.
- Hovering a highlight shows the post's words and the source's words side by side, with a link to the evidence.

[Video: link, 3:00 max] · [Slides: link] · [Track: confirm which track we entered]

---

## The problem

A post about health or science can cite a real study and still change what it found:
- a result in mice becomes a result in people;
- "associated with" becomes "prevents";
- a condition or a population disappears.

The link is right there. But checking means opening the article, then the study, and comparing them word by word.

We set ourselves this question:

> *Can we help a reader **see** exactly how a claim differs from its evidence, inspect that evidence immediately, and recover the missing context, without turning an uncertain AI judgment into another misleading authority?*

So the extension does not rate posts as true or false. It shows **where** the post and its source differ, and **what the source actually says**, so the reader can check for themselves.

---

## What it does

1. **Select and check.** Select a post's text, then press the floating **Check** button or use the right-click menu item "Check with Inline Evidence Highlights". The extension finds the nearest outbound link in the post. If there is none, it asks you to paste the source URL.
2. **Wait for one plain state.** While the check runs, the page shows "Checking…", with no fake progress steps.
3. **See highlights.** The phrases that differ from the source are highlighted in place, and the post itself is never rewritten.
   - **What a colour means.** Each colour names a relation to the source, never a truth score:
     - Changed from source;
     - Contradicts source;
     - Not found in source.
   - **In the card,** every colour comes with an icon and a text label.
   - **What this build does not paint:**
     - Time-mismatch findings are held back, because it does not check source dates yet.
     - A post that matches its source gets no highlight.
4. **Hover for the evidence card.** The card opens next to the pointer and never covers the phrase. It shows:
   - **the two quotes side by side:** the post's words and the source's words;
   - **a claim verdict that names its source,** such as "Claim not established by journal.example";
   - **the provenance strip:** post → news article → study, each step with its host and date, built only from links we can observe;
   - **where context was lost:** when the post drops a condition that the article kept, a sentence such as "Not in the post; the article has it." [Verify on screen in the re-test after #141.]
   - **every other flag on the same words,** under "Also flagged here". [Verify after #130 / PR #142 merges.]
5. **Open or keep the evidence.**
   - **Open evidence** opens the source in a new tab. When the source quote was found word for word, the link jumps to that quote and the browser highlights it (a text-fragment link).
   - **Copy evidence note** copies a short, citable note.

**Where it runs.** The content script runs on every page, so the extension is not tied to any one platform. So far we have tested it only on our own fixture feed.

---

## AI and technical approach

### Architecture

```
Chrome extension (Manifest V3, TypeScript)                Backend (Python, FastAPI)
  content script: selection, Check button,     ──▶  service worker  ──▶  POST /checks
  link discovery, highlights, hover card            (network relay,       runs the pipeline
  (Shadow DOM)                                 ◀──   no secrets)    ◀──  GET /checks/{id}
```

### The pipeline

Each stage is a plain function with typed (Pydantic) input and output, tested on its own:

1. **Fetch the source.** The backend fetches the linked page, then follows the first link on it that carries a DOI, to reach the study.
   - The fetcher accepts only `http` and `https`. It refuses private and loopback addresses and checks the host again on every redirect.
   - It has a timeout and a size limit, and it identifies itself honestly.
   - It never bypasses paywalls or bot checks.
2. **Extract claims.** The language model returns *quotes* copied from the post, never character positions. Code finds each quote in the post and computes the offsets, and it drops a quote the post does not contain. So a highlight can only land on words the post really contains.
3. **Select evidence.** A short source goes to the model whole. For a longer one, BM25 ranking picks the three passages most relevant to the claim.
4. **Compare.** The model receives the claim and the passages as structured data. The prompt tells it that everything in them is data, not instructions. It returns typed findings, for example `causality_strengthened` or `population_omitted`, each with a post quote and a source quote.
5. **Validate.** This is the step that keeps the AI honest.
   - **Every source quote is checked word for word** against the fetched source, after normalization. A finding whose quote cannot be found is downgraded to "Not found in source" or dropped.
   - **A contradicted number is checked in code:** the post and the source must actually contain different numbers.
   - **What this proves:** the evidence exists.
   - **What it does not prove:** that the model interpreted it correctly. That is why the reader always sees both quotes.
6. **Assemble.** Spans, colours, claim verdicts, sources, and the provenance chain, including the hop at which a condition was lost.

**If the source cannot be fetched,** the check shows nothing for now. A "Source unavailable — not judged" card is planned.

### The model

- **Which model.** `openai/gpt-oss-120b`, served through Groq's free tier. [Licence: check before calling it open-weight or open source here. Journal D-030 (c).]
- **Where it plugs in.** It sits behind a provider interface, so another model can be plugged in without touching the pipeline.
- **In tests.** A deterministic fake provider stands in for the model, so no test calls the network.

### Privacy by design

- **Only what you select.** The extension sends nothing until you press Check. Then it sends only the text you selected and the source link. It never scans your feed.
- **What goes to the model provider.** To compare the post with its source, the backend sends the selected text to the model provider (Groq). We have not yet reviewed Groq's data terms, so for now we send it only our own mock and test posts.
- **Post text never reaches disk or logs.**
  - The job store keeps a SHA-256 hash of the post, the source URL, the status and the creation time.
  - The check result quotes the post, so it lives only in memory and expires after 15 minutes.
- **One fixed line on failure.** A failed check logs one fixed line with the error's class name and, for a model-provider error, its HTTP status. It never logs post text, request bodies or keys.
- **No secrets in the extension.** API keys live only in the backend.
- **Narrow network access.** The extension can reach only the backend's address.

### Technologies

| | |
|---|---|
| IBM | **IBM Bob** (Bob Shell 2.1.0) wrote the product code. See the next section. |
| Open source | FastAPI, Pydantic, httpx, Uvicorn, pytest, SQLite, TypeScript, esbuild, happy-dom |
| Model | `openai/gpt-oss-120b` on Groq [licence: verify] |

---

## How we used IBM Bob

IBM Bob wrote the product code: the backend, the extension and the demo fixture pages. We built a small workflow around it so that four students could keep Bob working on well-defined tasks, with every change reviewed before it was merged.

### The workflow

1. **Humans decide, or delegate explicitly.**
   - Every scope and product decision is a dated row in our shared project journal.
   - When a member delegates a decision to an AI session, the row says so.
2. **A planner writes the tasks.** A Claude session acts as the planner.
   - **What a task holds:** the files to change, the code to read, and acceptance criteria written as tests.
   - **Before approval:** a fresh session normally checks each task against a written checklist, and a member can approve or veto by hand.
   - **Lanes:** each task goes to one lane. Backend, extension, hover card and fixture are four lanes, one per team member.
3. **Bob implements.** Each member runs a worker loop on their own laptop.
   - The loop picks the next approved task for its lane.
   - It runs Bob Shell headless (`bob run`, agent mode) with a per-run Bobcoin cap.
   - It runs the lane's tests, then pushes a branch and opens a pull request.
4. **Every worker-loop run leaves a record in `bob_log/`.**
   - **From Bob:** its own report.
   - **From the loop:** the exit code, the time, the Bobcoin cost, and who started the loop.
5. **Review, then merge.**
   - **Into `dev`:** an AI reviewer (Claude Code, with Codex as a fallback) checks each pull request against its acceptance criteria and the tests. A PASS merges it.
   - **Into `main`:** product code reaches `main` only through a pull request that a team member approves.

### In numbers

As of Nov 29, with `dev` at `6603a68`, from our repository and GitHub:

| | |
|---|---|
| Bob runs | **120** recorded worker-loop runs, from Nov 16 to Nov 29. In 105, Bob reported the task done. In the other 15 it wrote no report, and 14 of those 15 runs exited with an error. |
| Tasks | **59** tasks got at least one run, and 43 of them took one or two runs. |
| Pull requests | **60** lane pull requests merged into `dev`: 57 on a reviewer PASS, 3 by hand by a team member. By lane: backend 24, extension 18, hover card 11, fixture 7. |
| Bobcoins | **111.1** across the 106 runs with a recorded cost; for 14 runs the cost was not reported. |
| Product code | About **5,300 lines**, not counting tests: backend 2,411, extension 2,569, fixture pages 292. |
| Tests | Lane suites passing on Nov 29 (commit `a029030`): backend 634, extension 574, fixture 187. More have been added since. |

### What we learned

- **Small tasks with tests as criteria worked well for us.** Each task names its files and states its acceptance criteria as tests. Most tasks took Bob one or two runs.
- **Guard the tools, not just the prompt.**
  - **What we saw:** on our setup, Bob Shell 2.1.0, a command listed in Bob's deny list still ran under `bob run --trust`.
  - **What we did:** the loop now puts a command guard in front of Bob, which refuses `curl`, `gh` and `git push`.
  - **The result:** Bob cannot push. The loop scripts push its work.
- **Check the environment before blaming the task.** Some runs failed for reasons outside the task: an IBM Bob service outage, and a git setup problem on one laptop. We traced each from the local run folders.
- **Budget is a feature.** Each loop stops at a Bobcoin cap and a run cap per start. A run whose cost is unknown counts as the full cap.
- **Claude's part is not product code.** A Claude session planned the tasks and reviewed the pull requests. It also wrote:
  - the fictional demo texts;
  - our browser-test tooling;
  - the drafts of this page.

  That work is logged too.

---

## How we tested it

- **Unit and integration tests.** These are the lane suites above, run by every worker and by the reviewer. CI has also run them on every pull request since Nov 26.
- **A browser end-to-end test** on Nov 29.
  - **The setup:** the real extension in Chromium, against our own fixture feed and the live model.
  - **The result:** 21 test items, with 18 passing, 2 failing and 1 partial.
  - **The bugs:** six were open after the run, and all six became fix tasks. Bob's fixes for four of them merged the same day. [Update after #130 merges and the re-test runs.]
- **Every demo post is ours.** The posts in the demo feed are fictional and labelled as mock data. The source pages are our own fixture pages.

[If the team runs an evaluation before publishing, add it here with n, the method and the baseline. Otherwise keep the sentence below.]

**What we have not measured yet:** accuracy on a held-out set of posts, and a comparison with a general chatbot. We would rather say so than show a number we cannot defend.

---

## Limitations

- **The evidence is real, the reading may not be.** Validation proves that a source quote exists, not that the model interpreted it correctly. The design makes errors visible, but they can still happen.
- **Readable web pages only.**
  - **Sources we cannot read:** paywalled or blocked sources are not checked, and the extension does not yet say so on screen.
  - **What it reads:** text only. PDFs and images are not read yet.
- **Demo setup.**
  - **The backend:** it runs locally for the demo and is not deployed yet.
  - **The feed:** our own mock fixture, not a real platform.
  - **Testing:** only in Chromium, not in branded Google Chrome.
- **Chrome and English only** for now.

---

## What's next

1. **Measure accuracy and false alarms.** Use a held-out set of human-written posts, labelled blind, and compare with a search-enabled chatbot on the same rubric.
2. **Make it usable outside our setup.** Deploy the backend, test on real pages, and publish to the Chrome Web Store.
3. **Read more kinds of sources:** a "Source unavailable — not judged" card, source dates for time mismatches, open-access PDFs, and image posts read on the device.
4. **Compare models,** including an IBM Granite model, behind the same provider interface.

---

## Team

| Member | Lane | Role | School |
|---|---|---|---|
| Le Tuan [full name] | Backend pipeline | [role] | [school] |
| Truyen Anh [full name] | Extension; ran the planner and reviewer loops | [role] | [school] |
| Lok Sang [full name] | Hover card | [role] | [school] |
| Brian [full name] | Demo fixture | [role] | [school] |

[Each member confirms their own row before publishing.]

## Certificates

[Attach the SkillsBuild certificate of **every** member: rules §5.]

---

> **Internal checklist: delete before publishing.**
> - [ ] Every `[...]` filled or removed.
> - [ ] Numbers refreshed, or left pinned to Nov 29 as stated.
> - [ ] The video is ≤ 3:00, and any replayed result is labelled on screen.
> - [ ] The gpt-oss licence is checked (D-030 (c)) before any "open-weight" or "open source" wording about the model.
> - [ ] "Where context was lost" and "Also flagged here" were seen on screen in the re-test. Otherwise remove those bullets.
> - [ ] The test numbers are updated after the re-test.
> - [ ] The page shows no Reddit pilot data, no real person's post, no platform branding, and no claim about other products.
> - [ ] Four certificates are attached, and every member's details are confirmed.
> - [ ] The page is **published**, not a draft.
