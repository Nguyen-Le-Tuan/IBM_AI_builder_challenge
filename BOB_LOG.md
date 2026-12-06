# BOB_LOG.md: product code that IBM Bob did not write

`CLAUDE.md` asks that product code written by Claude be recorded here. IBM Bob's own runs are recorded one
file per run under `bob_log/` (129 records on `main` at `f49503a`).

## 2026-12-01 — branch `night/claude-2026-12-01` — written by Claude (Anthropic)

**Who asked.** Truyen Anh, in a Claude Code session, at about 01:30 ET on 2026-12-01: full access on a
new branch that continues from the current version, to improve the app overnight. Truyen Anh reported
that Le Tuan had agreed. Asked who should write the product code, Truyen Anh chose "Claude writes",
after being told that the competition asks for a prototype "developed primarily using IBM Bob".

**Where it is.** A local branch, cut from `main` at `f49503a`. Nothing was pushed, merged or opened as a
pull request. The team decides what, if anything, is merged, and how the project page describes it.

**Size.** On `main`, the product code (backend, extension without tests, fixture) is about 5,900 lines,
written by IBM Bob. This branch changes 21 product files (+657 / −90 lines, the fixture's
new post included) and 11 test files (+777 / −30 lines). None of it was written or reviewed by Bob, and no human had reviewed it when this
was written. A second Claude agent reviewed the diff once, at about 04:10 ET; its six reproduced defects are fixed
in `b89d379`, and its open points are listed in `docs/demo/night_report_2026-12-01.md`.

**What Claude changed in product code.**

| Area | Change |
|---|---|
| `backend/app/compare.py` | Prompt `compare-v3`, then `v4`: a different number for the same quantity is `quantity_contradicted`; each difference once; silence in the source is not a difference; a `matches_source` finding when the model reports no difference and quotes the source sentence that says the same. One finding per type per span. |
| `backend/app/validate.py`, `quotes.py` | The quote check repairs and never invents: other letter case, a trailing ellipsis, or a quote that is in another document of the chain. A `matches` finding needs a verbatim quote and every number of the post in it. Only a contradicted quantity, confirmed by distinct numbers, stays "Contradicts source"; other contradiction types are shown as "changed". |
| `backend/app/assemble.py` | Verdict `supported` when a claim's only findings are verified matches. |
| `backend/app/groq_provider.py` | A rate-limited request (429) is tried again up to four times. |
| `backend/app/compare.py`, `validate.py`, `pipeline.py` | "Time mismatch": a finding presented as new is kept only when the source's own date is more than a year before the check. The compare stage is told the dates (prompt `compare-v4`). |
| `fixture/` | Post p14 and `sources/nap-study.html`, dated 2023 (MOCK), for that case. |
| `backend/app/pipeline.py` | The lost-hop rule gives no value when only part of a study quote is in the article (before, it named the article step, which could be wrong). |
| `backend/app/pipeline.py`, `compare.py`, `validate.py`, `groq_provider.py`, `main.py` (`b89d379`, after the review) | A match needs every number of the whole claim in its source quote, and stands only when the model reported nothing else. A time-mismatch finding stays with the document whose date confirmed it; "just", "today" and "New" before a name do not present a finding as new. A contradicted quantity whose numbers are all in the source quote is shown as "changed". No lost-hop value when the article shares five words in a row with a study quote without having all of it. A "retry-after" above a minute fails at once. A background check whose result cannot be stored ends as failed. |
| `backend/app/main.py`, `pipeline.py` | With `CHECKS_IN_BACKGROUND=1` a check runs in a thread and `GET /checks/{id}` reports its stage. Off by default. |
| `extension/src/content/` | "Check failed — try again" when a check does not finish; the result line follows the page on scroll; "Checking…" names the stage; an "Other source…" button lets the reader confirm or replace the source link; the link search reads container attributes and climbs out of a shadow tree. |
| `extension/src/card/` | A finding listed under "Also flagged here" shows its lost-hop sentence; a long quote becomes a range text fragment in "Open evidence". |
| `extension/src/background/` | The relay passes stage names to the page and polls for up to four minutes. |

**Tests.** Backend 742 passed, extension 652 passed, fixture 251 passed, on this branch at `4a2add3`. Older tests that
encoded the earlier behaviour were updated, each with a comment that says what changed and why.

**Decisions this reverses or extends** (for the team to confirm or reject): the backend may now say
`supported` (an older test forbade the word); a finding with an unverified quote is repaired where the
words exist instead of being downgraded; D-028 (a single "Checking…" state) is extended with stage names;
contradiction types other than a confirmed quantity are no longer shown as Coral; a contradicted quantity
whose numbers are all in the source quote, which an older test kept as Coral, is now shown as "changed".
