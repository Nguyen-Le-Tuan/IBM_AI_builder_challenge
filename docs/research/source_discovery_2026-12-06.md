# Source discovery for posts without a link

Research report, 2026-12-06. Prepared in Truyen Anh's Claude session (Claude Opus 5.5) for Le Tuan, by merging the work of six research subagents. **Research only.** No product code was written, no issue was opened, and nothing here is decided.

**Tags**, as in `Journal.md`:
- `VERIFIED`: checked on 2026-12-06 against the primary page linked next to it, or seen in a live API response that day.
- `HYPOTHESIS`: not checked, from memory, from a secondary source, or a legal reading. **Every legal conclusion here is a `HYPOTHESIS` and is not legal advice.**
- `RECOMMENDED`: Claude's proposal. The team has not agreed to it.
- `OPEN`: needs a decision.
- `MOCK`: invented text, never a real result.

---

## 0. Summary

**The question.** When a post says only "a new study shows …" and links nothing, the extension stops at the paste-a-link prompt. Can the product find the study, get text it may legally use, let the reader pick the right candidate, and then run the comparison it already has? The budget is 0 USD and there are about two days of build time.

**Short answer: yes, as a narrow slice, provided the card says plainly that the reader chose the source and that only the abstract was compared.**

1. **The query step decides everything** (small probe, n = 15, `VERIFIED` for this sample). The probe sent search APIs 15 `MOCK` posts about real, publicly reported studies:
   - pasting the post text found 0 of 15 studies in the top 5;
   - stopword-stripped keywords found 2;
   - LLM-style extraction of scholarly terms ("night owls" → evening chronotype, "Tylenol" → acetaminophen, "forever chemicals" → PFAS) found 12 of 15 in the top 5, and 7 at rank 1.
   The exact rates are not reliable at this size; the size of the gap is.
2. **OpenAlex is the best single search API.**
   - It indexed all 15 studies, had an abstract for 14, and answered in a median 265 ms with no errors.
   - Alone it put the right study in the top 5 for 11 of 15. In a post-hoc check, re-ranking its top 10 matched the five-API merge (12 of 15, 7 at rank 1).
   - Its data is CC0 and a DOI lookup is free. Without a key, search is limited to about 100 calls a day per IP, so a member should register a free key (about 1,000 searches a day).
3. **Which text we may use: abstracts and open-access text only.** Abstracts are usually copyrighted by publishers; comparing transiently and quoting at most two attributed sentences with a link is likely fair use (`HYPOTHESIS`). Open-access full text comes legally and quickly from PubMed Central's APIs (BioC, about 0.2 s), with the licence attached. Never paywalled text.
4. **Library access: link out only.** Signing in with a member's university account or EZproxy, fetching paywalled text in the reader's browser, or calling the LibKey API with a library's key are all not allowed (`HYPOTHESIS` reading of `VERIFIED` licence clauses). An "Open the study" link via `https://doi.org/<DOI>` is allowed; the reader's own library access does the rest.
5. **News-article hop: skip it.** No free route is both reliable and legal today. GDELT is legal but answered 4 of 6 test queries with HTTP 429 and took 24–27 s; Google News RSS is barred by robots.txt and Google's terms; the free news APIs are development-only, non-commercial, or forbid AI use.
6. **Fit with the code.** One new endpoint (`POST /sources/search`), one new optional request field (`source_origin`) and additive contract files. The comparison pipeline stays as it is. That makes about 10 must-have issues of at most 300 lines each, all testable offline. Lane A1 is the bottleneck.

### Recommended design in one paragraph (`RECOMMENDED`)

When Check finds no link, the extension asks the backend for possible sources and shows them as "Possible sources — pick one" (3–5 candidates, never picked automatically, with "None of these" leading to today's paste prompt). The backend asks the configured LLM provider to turn the selected text into a short scholarly query (falling back to plain keywords if the provider fails). It searches OpenAlex with that query and returns titles, venues, years and DOIs. Nothing is stored or logged. When the reader picks one, the extension sends the usual check with `source_url = https://doi.org/<DOI>` plus `source_origin: "search_pick"`. The backend then:
- reads the study's abstract through the OpenAlex DOI lookup (free), not from the publisher's page;
- skips hop 2;
- records the edge as chosen by the reader, not as a link in the post;
- runs the existing comparison.

The card says "Source chosen by you from search results — the post did not link it." and "Compared with the study's abstract only, not the full paper.", and offers "Open the study" via doi.org.

### What Le Tuan needs to decide (details in §6)

1. Whether this feature goes into the Dec 10 build at all, and the freeze date (D-035 left it `OPEN`; Claude earlier recommended the end of Dec 8 ET). The rows must be named on #2.
2. Whether a source the reader picks may be compared and shown, although the post never linked it (Journal §0 shows only observed links).
3. Whether a few words derived from the post may go to OpenAlex, a new third party (D-006).
4. Approving the contract PR (H0 in §5).
5. Who registers the free OpenAlex key, with which team address (a human credential task, D-004).
6. Whether the search starts automatically when no link is found, or behind a "Find possible sources" button.

---

## 1. Problem, constraints and method

### 1.1 What happens today

Verified in the code on `origin/dev` at `03c671e`, which has the same product code as `origin/main` at `80d9d24`:

- **No link means a prompt.** The extension looks for the nearest outbound link around the selection (`extension/src/content/source-link.ts`). When there is none, it opens the paste prompt and sends nothing until the reader pastes a link (`content-script.ts:272-289`, `source-prompt.ts:2-3`).
- **The backend fetches the link.** It fetches the linked page once: HTML or plain text only, at most 2,000,000 bytes, 10 s per request. It then follows one DOI link to the study (hop 2) and runs the comparison (`backend/app/fetch.py:21-24`, `pipeline.py:165-224`). PDFs are refused (`fetch.py:311-312`).
- **Every source counts as a link in the post.** Each one becomes a provenance edge `post → d1` with `basis: "post_link"` (`pipeline.py:214`). The card draws the chain only from `post` (`extension/src/card/provenance-strip.ts`).

### 1.2 Constraints from the Journal

| Constraint | Source | What it means here |
|---|---|---|
| Budget 0 USD | D-016 | Free tiers only. Every key we would use is free but needs a human to create it. |
| Post text processed transiently, never stored | D-006 (e), `CLAUDE.md` | Queries built from the post must not be logged or stored. |
| The backend fetches sources, honestly | D-017 | Honest User-Agent; no paywall or bot-check bypass; size and time limits. |
| No link → paste prompt | D-018 (d) | This feature changes that behaviour, so it needs a new decision row. |
| Results live only in memory for 15 minutes | D-022 | No cache of candidates or source text. |
| Show the chain only along links we actually observed | Journal §0, §9 | A source the reader picks from search results is not an observed link. |
| `contracts/` changes need a human-approved PR | `contracts/README.md`, `AGENTS.md` §2 | A new endpoint or field starts with a contract PR (H0 in §5). |
| Tests never use the network | `AGENTS.md` §2.11 | Every issue must be testable with fakes and `MOCK` JSON. |
| Deadline Dec 10, 5 PM ET; freeze reopened, freeze date `OPEN` | D-035 | Rows for this feature must be named on #2 by a member. |
| Real X and Reddit testing before the video | D-037 | The feature should be tested by members, in their own Chrome, on real link-less posts. |
| Competition rule on third-party rights binds the video | D-036 (g) | Source text shown on screen in the video must be clear of third-party rights (§2.2). |

### 1.3 Method

Six subagents worked in parallel, each reading primary sources and tagging every claim:
1. scholarly search APIs;
2. legal full text and licences;
3. library access;
4. query building, plus a small live probe;
5. news discovery;
6. fit with the code.

The orchestrator then re-checked several things itself:
- the main code references;
- the OpenAlex price list and the Semantic Scholar licence, by fetching the pages again;
- the probe's numbers, by re-scoring its saved responses offline with the network disabled. Every headline number reproduced.

Rules they followed:
- No social platform was opened.
- No key, account or email was used, and every request carried a generic User-Agent.
- Nobody worked around a bot check. Pages behind one were dropped and other primary sources used.
- All fetched text was treated as data.

**Text addressed to AI agents was seen and ignored.** OpenAlex's authentication page, and the `meta.notice` field of its keyless responses, tell AI agents to ask their user for an email address and request an API key with it. No subagent did so. Getting a key is a human credential task (D-004). `VERIFIED` <https://help.openalex.org/api/authentication/>

**Pages that showed a bot check, and so were not used:**
- the NCBI E-utilities guide (reCAPTCHA);
- the europepmc.org documentation pages (Cloudflare challenge);
- biorxiv.org;
- phys.org and medicalxpress.com.

Where facts about those services were needed, they come from other official sources (NCBI Insights, NLM Support, Europe PMC staff answers on the EBI-hosted forum), and the text says so.

---

## 2. Findings

### 2.1 Where to search: five scholarly APIs

| API | Key | Free limits | Terms for our use | Abstracts | OA and licence data | Search latency | Role (`RECOMMENDED`) |
|---|---|---|---|---|---|---|---|
| **OpenAlex** | Optional. A free key needs a human sign-up with a verified email | No key: 10 requests/s and a **$0.10 daily budget shared per IP**. Free key: 30 requests/s and $1/day. A search costs $0.001; a DOI lookup is free. That is about 100 searches/day without a key and 1,000 with one (derived) | Data CC0; commercial use allowed; attribution optional | Inverted index only (no plaintext, "for legal reasons"). Over 60% of 2022 works have one; 14 of 15 probe studies did | Strong: `open_access`, `best_oa_location.license`, `ids.pmid`, `ids.pmcid`, `is_retracted` | median 265 ms, p90 410 ms (probe, n = 60) | **Primary search, and the DOI lookup for the picked study** |
| **PubMed E-utilities** | Optional (NCBI account) | 3 requests/s per IP without a key; 10/s with one | US government service. Abstracts may be copyrighted by publishers. NCBI's disclaimer and copyright notice must be evident to users. `tool` and `email` parameters are requested | Full abstracts via EFetch, including some OpenAlex lacks | Weak: only whether a PMCID exists | median 215 ms per request; a search is 2 requests (probe, n = 81) | Optional abstract fallback by PMID; second search source later |
| **Europe PMC** | None | 10 requests/s or 500/min per IP (a staff answer on the forum; its docs were behind a bot check) | Free; commercial use allowed (staff). EMBL-EBI's terms add no restriction of their own | `abstractText` with `resultType=core` | Good: `isOpenAccess`, `license`, `authMan`, full-text links | median 4.0 s, p90 7.9 s (probe, n = 60) | Not for search (slow). Its 0 of 15 in the probe may be an ordering effect, since no sort was sent (`HYPOTHESIS`) |
| **Semantic Scholar** | Optional; a key (by form, human) is limited to 1 request/s | One keyless pool shared by all users | **Attribution "Semantic Scholar" required.** Its data comes under licences such as CC BY-NC or ODC-BY. AI2 may use data sent to the API | Missing for some papers, for legal reasons; `tldr` often present | `openAccessPdf` with status and licence | 36 of 40 keyless requests got HTTP 429 | Skip for Dec 10 |
| **Crossref** | None; the polite pool needs a real contact email | Public pool: 5/s for a DOI, 1/s for a search, concurrency 1 | Metadata usable for any purpose; abstracts may be copyrighted | JATS, only when deposited (8 of its 14 probe studies) | Licence URLs only | median 1.2 s | Skip: it ranks news items about a study above the study |

Sources, all `VERIFIED` 2026-12-06:
- **OpenAlex:**
  - <https://help.openalex.org/api/authentication/>
  - <https://help.openalex.org/access/example-costs/> (a search costs 10 credits, $0.001; a single entity is free; re-fetched by the orchestrator)
  - <https://help.openalex.org/access/pricing/> (CC0)
  - <https://help.openalex.org/data/works/attributes/> (no plaintext abstracts; abstract coverage)
  - <https://help.openalex.org/api/searching/>
  - In the probe, keyless headers showed 1,000 daily credits, 10 per search and 0 per DOI lookup.
- **PubMed:**
  - <https://ncbiinsights.ncbi.nlm.nih.gov/2017/11/02/new-api-keys-for-the-e-utilities/>
  - <https://support.nlm.nih.gov/knowledgebase/article/KA-05317/en-us>
  - <https://www.ncbi.nlm.nih.gov/home/about/policies/>
  - <https://www.nlm.nih.gov/databases/download.html>
- **Europe PMC:**
  - staff answers <https://groups.google.com/a/ebi.ac.uk/g/epmc-webservices/c/x3PLL09mels> and <https://groups.google.com/a/ebi.ac.uk/g/epmc-webservices/c/cZLnV1JhCj8>
  - <https://www.ebi.ac.uk/about/terms-of-use/>
- **Semantic Scholar:**
  - <https://www.semanticscholar.org/product/api>
  - <https://www.semanticscholar.org/product/api/license> (re-fetched by the orchestrator)
  - <https://api.semanticscholar.org/graph/v1/swagger.json>
- **Crossref:**
  - <https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/>
  - <https://www.crossref.org/documentation/retrieve-metadata/rest-api/>

Useful details for the build (`VERIFIED`, same pages):
- **OpenAlex search:**
  - `GET /works?search=<words>`, which matches title, abstract, full text and keywords;
  - filters `type`, `from_publication_date` and `to_publication_date`; `per_page` up to 100; `select=` to trim fields;
  - a search stops after 5 s and sets `meta.timed_out`;
  - a key may be sent as `Authorization: Bearer <key>`, which keeps it out of URLs and logs;
  - the old `mailto` polite pool is gone, and `mailto` is ignored.
- **The probe's lesson on types:** a narrow type filter drops conference abstracts and short editorials, which news often covers. Include `conference-abstract`, `editorial` and `letter` as well as `article`, `review` and `preprint`.
- **New accounts are paced:** a free account created on or after 3 Nov 2026 spends its first $1 at no more than $0.10 per 5 minutes. A key registered today is therefore slow on its first day.

### 2.2 Which text we may use

**Routes from a DOI to text** (`VERIFIED` live; single observations, not benchmarks):

| Route | Gives | Key or email | Speed seen | Licence signal |
|---|---|---|---|---|
| OpenAlex `works/doi:{DOI}` | OA status, each copy's licence and version, PMID, PMCID, retraction flag, abstract index | none; free | 0.1–0.35 s | `license` per copy |
| PMC Cloud Service (S3) `metadata/PMC….json` | licence code before any text; then TXT or JATS | none | 0.09–0.21 s | `license_code` (a CC code, or `TDM` for author manuscripts) |
| NCBI BioC JSON | full text split by section (ABSTRACT, METHODS, RESULTS, …), with the licence attached | none | 0.18–0.20 s | `infons.license` |
| E-utilities EFetch, `db=pmc` | JATS full text | `tool`/`email` requested | 0.24 s | `<license>` |
| Europe PMC search by DOI | abstract, OA flags, licence | none | 0.5–1.2 s | `license` |
| Europe PMC `fullTextXML` | JATS full text | none | 10.9 s once; HTTP 500 after 19.3 s once | `<license>` |
| arXiv API | abstract (CC0) | none | 0.2 s | licence only in the OAI `arXiv` format |
| bioRxiv/medRxiv API | abstract and licence by DOI; **no keyword search** | none | 3.1 s | `license` (e.g. `cc_no`) |
| Unpaywall | the same OA data as OpenAlex | **an email in every call** | not called | `license` |

Key facts (`VERIFIED`):
- **PMC permits automated retrieval through four services only:** the Cloud Service, OAI-PMH, E-utilities and BioC. Systematic retrieval by any other automated process is prohibited. The PMC OA Web Service was retired in August 2026.
  - <https://pmc.ncbi.nlm.nih.gov/tools/openftlist/>
  - <https://ncbiinsights.ncbi.nlm.nih.gov/2026/02/12/pmc-article-dataset-distribution-services/>
- **PMC licence groups:** commercial use allowed (CC0, CC BY, BY-SA, BY-ND), non-commercial only (BY-NC, NC-SA, NC-ND), and other. Author manuscripts are available for text mining, plus fair use. <https://pmc.ncbi.nlm.nih.gov/tools/textmining/>
- **Unpaywall:** it needs an email in every call and caps use at 100,000 calls a day. Its search was retired on 18 Sep 2026, and since late 2025 it serves the OpenAlex data. Skip it. <https://help.openalex.org/access/unpaywall/>
- **OpenAlex also serves cached PDFs and TEI XML,** but only with a key, at $10 per 1,000 downloads. The PDFs keep their original copyright. <https://help.openalex.org/access/fulltext/>
- **arXiv:** abstracts are CC0. The API allows one request every 3 s. E-prints must not be stored and served again unless their licence allows it.
  - <https://info.arxiv.org/help/api/tou.html>
  - <https://info.arxiv.org/help/license/index.html>
- **Abstracts are generally copyrighted by publishers or authors.** NLM, Crossref, OpenAlex and Semantic Scholar all say so or act on it.
  - <https://www.ncbi.nlm.nih.gov/home/about/policies/>
  - <https://www.crossref.org/documentation/retrieve-metadata/rest-api/>
- **OpenAlex text fields are not sanitised,** so the extension must escape titles and abstracts before display. <https://help.openalex.org/api/>

Legal reading (`HYPOTHESIS`, not legal advice):
- **Abstracts are probably fine to compare and quote briefly.** The comparison is transient. The card shows one or two verbatim, attributed and linked sentences as comment on how the post departs from them. That is likely fair use in the US: the purpose is criticism, the work is factual, the portion is small, and the card sends readers to the source.
  - A team cap of two sentences and about 50 words per check keeps the portion small. It is a design choice, not a legal threshold.
- **What each licence allows:**
  - public domain, CC0, CC BY and CC BY-SA: processing and attributed quotes;
  - NC licences: the same, while the product is free and non-commercial;
  - ND licences: verbatim quotes only;
  - author manuscripts, bronze ("free to read" without a licence) and unlicensed abstracts: one short attributed sentence as comment.
- **Abstract source.** OpenAlex ships abstracts only as an inverted index, for legal reasons, while NLM serves them as plaintext. Rebuilding an abstract to compare it and quote two sentences has the same legal standing as using PubMed's copy: the publisher's copyright, plus fair use.

**For the submission video, which is stricter** (D-036 (g)):
- Show only text from US federal public-domain works, CC0 works, or CC BY works with on-screen attribution. Prefer the first two.
- Never show NC, ND, author-manuscript, bronze or unlicensed text.
- Never show journal figures or logos, or anything implying endorsement by NLM, EMBL-EBI or arXiv.

Whether CC BY counts as clear of third-party rights is a `HYPOTHESIS`; the organisers could be asked.

### 2.3 Library access

| Option | Verdict (`HYPOTHESIS` reading of `VERIFIED` clauses) | Why |
|---|---|---|
| (a) The backend signs in with a member's university account or EZproxy and fetches full text for any user | **Not allowed** | Licences limit access to the institution's authorised users and forbid sharing logins and systematic downloading. EZproxy's monitoring flags this pattern, so the member could lose access. It also breaks D-017. |
| (b) The extension fetches paywalled full text with the reader's own access and sends it to our backend and Groq | **Not allowed** | Elsevier allows AI tools only in a closed environment that shares nothing with a third party. A 2024 Wiley agreement bans uploading any part to generative AI, naming extensions. Springer Nature does not allow third-party AI access unless licensed. |
| (c) The card offers only an "Open the study" link via `https://doi.org/<DOI>`, and the comparison uses abstracts or open-access text | **Allowed** | doi.org is the documented, free way to link to a work. The reader's own campus network, proxy or LibKey Nomad gives access; our product never touches the paywalled text. |
| (c′) The same, through `https://libkey.io/<DOI>`, where the reader picks their library once | **Allowed after one email to Third Iron** | Third Iron offers it to third-party developers, but its 2025 page for platforms asks for a free licence agreement and a `utm_source` suffix. |
| (d) The reader selects text on an article page they have open, and it is processed transiently | **Split** | Fine for CC-licensed open-access text. Not allowed for Wiley or Elsevier text, even transiently. Unclear for other publishers. Do not advertise this use. |
| (e) The backend calls the LibKey API with a library's token | **Not allowed as-is** | A library's key is authorised for that institution only. Serving everyone needs Third Iron's no-fee Integration Partner licence, and the API returns links, not text. |

LibKey Nomad is active only on a list of domains (publisher sites, PubMed and others). It will very likely not decorate a link inside our card on X or Reddit, but it does act once the click reaches a supported publisher page. `VERIFIED` <https://support.thirdiron.com/support/solutions/articles/72000570000-libkey-nomad-for-it-professionals>

Sources (`VERIFIED`):
- **Third Iron:**
  - <https://thirdiron.atlassian.net/wiki/spaces/BrowZineAPIDocs/pages/1173094454/LibKey.io+Linking+Syntax>
  - <https://thirdiron.atlassian.net/wiki/spaces/BrowZineAPIDocs/pages/1449394179>
  - <https://thirdiron.atlassian.net/wiki/spaces/BrowZineAPIDocs/pages/2732064773/Library+List+Endpoint>
- **Model licences:**
  - CRL Model License (2025): <https://www.crl.edu/model-license-agreement>
  - NISO SERU: <https://www.niso.org/publications/rp-7-2012-seru>
- **Elsevier:**
  - <https://www.elsevier.com/legal/msa-product-specific-terms-conditions-for-subscribed-products>
  - <https://www.elsevier.com/legal/elsevier-website-terms-and-conditions>
- **Wiley:** the 2024 agreement with the World Federation of Science Journalists, a journalists' federation contract rather than a university licence: <https://wfsj.org/wp-content/uploads/2024/04/Wiley-WFSJ-2024-Agreement-for-members_new1.pdf>
- **Springer Nature:**
  - <https://link.springer.com/termsandconditions>
  - <https://group.springernature.com/gp/group/ai/ai-guidance-for-our-communities-and-partners>
- **OCLC:** EZproxy security rules: <https://help.oclc.org/Library_Management/EZproxy/EZproxy_troubleshooting/OCLC_EZproxy_security_rules_explained>
- **DOI Foundation:** resolution documentation: <https://www.doi.org/the-identifier/resources/factsheets/doi-resolution-documentation>

### 2.4 Query building and the live probe

**This is a small probe, not an evaluation.** It used 15 hand-picked studies and 15 `MOCK` posts written by one agent. One claim moves any rate by 6.7 points.

**Method:**
- **Studies.** 15 real studies with mainstream news coverage, 2012–2026, across nutrition, alcohol, sweeteners, exercise, sleep, mental health, medicines, vaccines, pregnancy, environment and AI use. Each DOI was resolved in Crossref and OpenAlex, and one news article identifying the study was opened (`VERIFIED`). None of the studies is a held-out source in `data/sources/source_candidates.csv` (checked by grep).
- **Hard cases on purpose:** an arXiv preprint, a conference abstract whose coverage exaggerated an observational result, and an older famous note.
- **Posts.** One `MOCK` post per study: at most 280 characters, no link, title or DOI, written with the slang and exaggeration of real posts. Five posts carry one hint (a university, country or journal).
- **Four query strategies, each sent to five APIs (top 10 results):**
  - S1, the raw post;
  - S2, deterministic keywords;
  - S2y, keywords plus a year filter;
  - S3, LLM-style extraction.
- **How S3 was kept blind.** The S3 queries were written by the orchestrator from the posts alone, with a prompt fixed before the posts were read; the orchestrator never saw the answer list. The orchestrator stands in for the product's LLM (Groq `openai/gpt-oss-120b`), so S3 approximates the product step; it is not the product step.
- **Ranking and scoring.** A merged re-ranker with weights fixed before the run combined BM25 on title and abstract, a recency prior and cross-API agreement. The full method is in Appendix A.

**Headline results** (count of 15; re-scored offline by the orchestrator):

| Strategy | Merged hit@1 | Merged hit@5 | Best single API, hit@1 / hit@5 |
|---|---|---|---|
| S1 raw post text | 0 | 0 | 0 / 0 (every API) |
| S2 keywords | 1 | 2 | PubMed or Europe PMC 1 / 1 |
| S2y keywords + year | 1 | 2 | OpenAlex, PubMed or Europe PMC 1 / 1 |
| **S3 LLM-style extraction** | **7** | **12** | **OpenAlex 5 / 11** (hit@10: 12); PubMed 5 / 7 |

**Is the study in the index at all?** (DOI lookups; indexed / with an abstract, of 15):

| OpenAlex | Semantic Scholar | Crossref | PubMed | Europe PMC |
|---|---|---|---|---|
| 15 / 14 | 15 / 14 | 14 / 8 | 13 / 12 | 13 / 12 |

The study published one month before the probe (2026-11-05) was already in all five indexes. **Freshness was not the problem; ranking was.**

**What the misses teach** (S3):
- **Not indexed:** the conference abstract is absent from PubMed and Europe PMC. It also reports "all-cause and cause-specific mortality" where the post says "dying from heart disease". Never found.
- **Lay or vague wording:** the post said "an aggressive type" of breast cancer, while the abstract says estrogen-receptor-negative. The blind query also guessed "serum" where the abstract says plasma. Not found, though indexed everywhere. **Lesson for the prompt:** when the post is vague, keep its broad terms instead of guessing a specific one.
- **News exaggeration:** "1.5x more effective than therapy or antidepressants" is press-release framing that the review's abstract does not contain. The study ranked 17th.
- **Crowded topics:** the semaglutide trial and the alcohol meta-analysis were ranked below related papers (merged ranks 4 and 3). **A list to pick from is needed, not an automatic top hit.**
- **Abstract missing:** two studies had no abstract in some APIs, so ranking fell back to titles.

**Other observations:**
- **Year filters never excluded a study here,** but they made AND-style engines (PubMed, Europe PMC) return nothing more often.
- **Deterministic keywords keep the post's lay words** ("poison", "keto snacks", "night owls"). AND-style engines then return nothing, and Crossref ranks news items about the study first.
- **Post-hoc only** (computed after the results were seen, so these are hypotheses for the next round):
  - re-ranking only OpenAlex's top 10 gave the same 7 / 12 as all five APIs;
  - BM25 against the LLM's keywords instead of the post's words gave OpenAlex 9 / 11;
  - dropping papers published more than 60 days after the post helped two claims.
- **Deviation, disclosed by the subagent.** OpenAlex's type filter was widened (adding conference abstracts and editorials) after the DOI lookups showed two studies have those types, but before any search ran. It is also a finding: narrow type filters silently drop such studies.

**Offline experiment the team can rerun** (no network in tests):
1. Record each API response once as a gzipped fixture.
2. Score offline with `probe.py score`.
3. Unit-test parsers, dedupe, BM25 and hit@k against the fixtures, with sockets patched to fail.

Before quoting any rate publicly, grow to 50–100 real link-less posts sampled by a human (D-004), with gold fixed by two people and a pre-registered prompt. Report hit@1, hit@5 and MRR@5 (the CLEF 2025 CheckThat! Task 4b metric) with intervals. The probe's files are in the session scratchpad and are not committed; they can be copied to `tools/` if the team wants them.

**Context from the literature** (`VERIFIED`; it shows the task is studied, not that our numbers will hold): CLEF 2025 CheckThat! Task 4b retrieved the paper an X post mentions without a URL, from a closed pool of 7,718 CORD-19 papers. A BM25 baseline reached MRR@5 0.43 and the best team 0.68, and rewriting posts into formal language tended to help. <https://ceur-ws.org/Vol-4038/paper_54.pdf>

### 2.5 The news-article hop

**No free route is both reliable and clearly legal today. Skip the hop for Dec 10 and go from post to study directly.**

| Route | Finding (`VERIFIED` 2026-12-06 unless marked) |
|---|---|
| GDELT DOC 2.0 API | Free, no key; any use allowed with a citation and link (<https://www.gdeltproject.org/about.html#termsofuse>). In the test, 4 of 6 requests got HTTP 429 and successful ones took 24–27 s. It found nothing about an NIH-publicised study two days after the release. Six queries is a small sample. |
| Google News RSS | Not usable. `news.google.com/robots.txt` disallows `/rss`, and Google's terms forbid automated access that ignores robots.txt. Not called. <https://news.google.com/robots.txt>, <https://policies.google.com/terms> |
| Free news APIs | NewsAPI.org's free plan is for development only. The Guardian's terms forbid use with AI; NYT's forbid commercial and AI use. The Bing News Search API was retired on 2025-08-11. Currents API's free tier (250 requests/day) allows commercial use with attribution and transient processing, but needs a key and is untested. |
| Press-release feeds | Releases usually carry the DOI (NIH releases, ScienceDaily story pages). EurekAlert! and Science X forbid downloading or aggregation, and Science X serves a bot check. NIH's feed is clean but small (about 1–2 releases a week). |
| A news-coverage signal for ranking | None free and legal for a public product. Altmetric's free access is for academic one-off projects; Crossref Event Data was shut down on 2026-04-23; PlumX needs a Scopus subscription; OpenAlex and Semantic Scholar have no news field. |

**A wider risk.** Several publishers reserve their pages against AI use in robots.txt comments and terms (nytimes.com, theguardian.com, bbc.com). Sending such a page to an LLM may breach those terms even when nothing is stored (`HYPOTHESIS`). This already applies to today's hop 1, and it would grow if the backend, not the reader, chose the page.

**Optional and nearly free:** a "Search news coverage" link in the card that opens an ordinary search in the reader's own tab, with no backend call. About 1–2 hours of work (`HYPOTHESIS`).

### 2.6 How it fits today's code

Verified in the code (`origin/dev` at `03c671e`; the orchestrator re-checked the main references):
- **The request schema rejects unknown fields.** `CheckRequest` is `{post_text, source_url}` with `extra: "forbid"` (`backend/app/schemas.py:89-93`). A new field needs a schema change first, and the extension must not send it before the backend accepts it, or the check fails with 422.
- **`SourceDoc` and `ProvenanceEdge` use plain strings** for `kind`, `from` and `basis` (`schemas.py:25-41`). New values such as `paper_abstract` or `basis: "search_pick"` need no schema change, and the contract example already uses `paper_abstract`.
- **Hop 2 runs for every hop-1 page** and takes the first DOI link that is not the page's own (`hop2.py:59-89`, `pipeline.py:181-183`). On a study's landing page that is likely a reference, so a picked study must skip hop 2.
- **The lost-at-hop sentence assumes an article** ("the article has it", `provenance-strip.ts:5`). That is wrong when there is no article, so a picked study must carry no `lost_at_hop`.
- **The extension may call only the backend** (`manifest.json`: `host_permissions` is `http://127.0.0.1:8000/*`). All scholarly API calls therefore belong in the backend, which keeps D-017's reasoning, and no new permission is needed.
- **The backend already has the fakes tests need:**
  - `FakeFetcher`, which maps a URL to a canned response (`fetch.py:45-57`);
  - `FakeProvider`, which answers by task name (`provider.py:49-91`).
- **Existing tests pin today's behaviour:**
  - the relay body is exactly `post_text` and `source_url` (`relay.test.ts:100`);
  - with no link, the prompt opens and nothing is sent (`prompt-wiring.test.ts:211`, `:496`);
  - the paste panel has five children (`source-prompt.test.ts:213-221`).
  New behaviour must sit behind a flag that is off by default, and new keys may be sent only when set.
- **Lanes** (`tools/agents/config.sh`): A1 owns `backend/`; B1 owns `extension/` except `extension/src/card/`, which D1 owns; C1 owns `fixture/`. `contracts/` and `docs/` are humans-only. A lane may have at most 2 open PRs.

---

## 3. Recommended design (`RECOMMENDED`)

### 3.1 Flow

```
content script --FIND_SOURCES{post_text}--> service worker --POST /sources/search--> backend
  (Check pressed, no link found)                                                  | 1. LLM: post -> {query, year range}
                                                                                  |    (fallback: plain keywords)
  "Possible sources - pick one"  <---- up to 5 candidates, none pre-selected <-----| 2. OpenAlex search (5 s timeout)
        | reader picks one ("None of these" -> today's paste prompt)
        v
  CHECK_SELECTION{post_text, source_url: "https://doi.org/<doi>", source_origin: "search_pick"}
        --> service worker --POST /checks (existing endpoint, one optional field)--> run_check:
              OpenAlex DOI lookup (free) -> abstract (or, optionally, open-access full text)
              no hop 2; edge {from: "reader", to: "d1", basis: "search_pick"}; no lost_at_hop
              -> the existing claims / evidence / compare / validate / assemble stages
```

Search and check are separate calls. The backend keeps no state between them and never starts a check by itself.

### 3.2 Backend (lane A1)

- **`POST /sources/search`.** A JSON body, not a GET with `?q=`, so the words never reach access logs (`HYPOTHESIS` on uvicorn's log format).
  - Request: `{"post_text": "<selection>"}`.
  - Response:
    - `query`: the words searched, shown to the reader;
    - `candidates`: 0–5 of `{title, venue, year, type, doi, source_url, text, found_by}`;
    - `apis`: per-API status (`ok`, `timeout`, `rate_limited`, `error`).
    - `text` is `abstract`, `open_access` or `none`, and drives the badges.
  - If every API fails, it still answers 200, so the panel can say "Search is not available right now" instead of "nothing found".
  - With no searcher configured, it serves the `MOCK` example with `X-Mock-Data: true`, as `POST /checks` does today, so lane B1 can build against it.
- **Query building.** A new provider task returns `{query, keywords, year_from, year_to}`; the probe's pre-registered prompt is a starting point.
  - Rules: 3–8 scholarly terms; brand names mapped to generic drug names; no numbers, hedges, institutions or journals in the query; a year range only when the post says "new" or names a year; keep broad words when the post is vague.
  - If the provider fails or times out, fall back to deterministic keywords, which are weak but safe.
  - Cost: about 500 tokens per search (`HYPOTHESIS`), small next to the roughly 200,000-token daily Groq allowance noted in the Journal (2026-12-05).
- **OpenAlex searcher.** `GET https://api.openalex.org/works?search=<query>`:
  - filter `type:article|review|preprint|letter|editorial|conference-abstract`, plus the year range when set; `per_page=10`; `select=` the needed fields;
  - the key, when set, goes in the `Authorization` header from the backend `.env` as `OPENALEX_API_KEY`;
  - a 5 s timeout; the top 5 are shown in OpenAlex's order;
  - reuse the existing `Fetcher` protocol, so SSRF checks, size caps and `FakeFetcher` tests come for free.
- **The picked study's text.** New `resolve_study(doi)`:
  1. OpenAlex `works/doi:{doi}` (free).
  2. Abstract from `abstract_inverted_index`, rebuilt and stripped of markup → `kind: "paper_abstract"`; `published_at` = the publication date; `url` = `https://doi.org/<doi>` (a page a person can open; never an API URL).
  3. Optional (A1-7): no abstract but a PMID → PubMed EFetch abstract.
  4. Optional (A1-8): a PMCID and a CC BY, CC0 or public-domain licence → BioC JSON, sending only the ABSTRACT, RESULTS and DISCUSS sections → `kind: "paper_full_text"`.
  5. Otherwise: no text → no source → today's "Source unavailable — not judged".
  6. **Do not fall back to the publisher's landing page for a picked study.** Publisher site terms (e.g. Elsevier's) forbid AI processing, and landing pages often block server fetches (21% in R1). The doi.org link lets the reader go there themselves.
- **At most two quoted sentences per check** (§2.2, §3.5). This is applied after validation. The `source_quote` values of a `paper_abstract` source cover at most two of its sentences, taken in the comparison's order, and an unverified quote counts as one sentence. A later finding keeps its colour and span, with `source_quote: ""`. The card already shows "No quote from the source" for an empty quote.
- **`run_check` with `source_origin: "search_pick"`:**
  - use `resolve_study` instead of `fetch_page`;
  - skip hop 2;
  - emit the edge `{"from": "reader", "to": "d1", "basis": "search_pick"}` instead of `post_link`;
  - set no `lost_at_hop`.
  Without the field, behaviour is byte-identical to today.
- **Logging:** only `"source search: <api> <status>"`. Never the post text, the query, API URLs (they contain the query), response bodies, abstracts or candidate lists.

### 3.3 Contract additions (one human-approved `contract-change` PR, H0)

Only additions; `check_request.example.json` and `annotation.example.json` stay as they are.

| File | Content |
|---|---|
| `contracts/source_search_request.example.json` (new) | `{"post_text": "<MOCK selection>"}` |
| `contracts/source_search_response.example.json` (new) | `query`; `candidates` (0–5) of `{title, venue, year, type, doi, source_url, text, found_by}`; `apis` of `{name, status}`. `MOCK` values, DOIs with the test prefix `10.5555`. |
| `contracts/check_request_search_pick.example.json` (new) | The `POST /checks` body plus the **optional** `"source_origin": "search_pick"`. A missing field means today's behaviour. |
| `contracts/annotation_search_pick.example.json` (new) | A `MOCK` annotation: `d1` with `kind: "paper_abstract"`; `provenance: [{"from": "reader", "to": "d1", "basis": "search_pick"}]`; no `lost_at_hop`. |
| `contracts/README.md` | A conventions section covering: the endpoint; `source_origin`; the reader edge; the `kind` values `web_page`, `paper_abstract` and `paper_full_text`; `lost_at_hop` only on observed chains; candidates never picked automatically. |

**"Source chosen by you" needs a field on the request, not on the annotation.** Without `source_origin` the backend cannot avoid three problems:
- recording `basis: "post_link"` for a link the post never had, which is a fabricated provenance edge;
- following hop 2 from a landing page;
- saying "the article has it".

With the field, the card learns the origin from the `provenance` array it already receives, so nothing new has to travel from the content script to the card.

### 3.4 Extension: "Possible sources — pick one" (lane B1)

- **A new panel, `content/source-picker.ts`, with its own shadow root.** `source-prompt.ts` and its pinned tests stay unchanged. The panel calls the existing prompt for "None of these".
- **States and copy:**
  1. **Searching.** "No link in this post. Looking for the study…", with buttons "Paste a link instead" and "Cancel".
  2. **Results.** A fieldset with the legend "Possible sources — pick one" and 1–5 native radio buttons, none checked.
     - Each shows the title, then "Venue · Year · Preprint / Conference abstract, where it applies · Abstract only / Open access / No text available", and a "View" link that opens doi.org in a new tab.
     - Below: "Pick one only if it is the study the post means." and "Searched for: …".
     - Buttons: "Check against this study", "None of these", "Cancel".
  3. **Nothing found.** The paste prompt opens with "No possible sources found. Paste the link to the source:".
  4. **Search unavailable.** The paste prompt opens with "Search is not available right now. Paste the link to the source:".
- **Accessibility and safety:**
  - native radios; a `role="status"` live region ("4 possible sources found"); `role="dialog"`; Escape cancels;
  - badges are words, not colour alone;
  - page events are blocked as in the paste prompt;
  - all retrieved text is inserted as text, never as HTML.
- **Wiring:**
  - a `FIND_SOURCES` message and a relay call with a client timeout of about 20 s;
  - a `searchWhenNoLink` start-up flag, off by default in tests and on in the real start-up;
  - the existing `pressId` guard drops stale searches;
  - a pick sends `CHECK_SELECTION` with `source_origin`, which the relay adds only when set.
- **Result line:** when every source is `paper_abstract` and nothing is painted, say "No differences found in the study's abstract — the full paper was not read" instead of "No differences found against <host>".

### 3.5 Card wording (lane D1)

Shown when an edge has `basis: "search_pick"` for the finding's source:
- **Origin line:** "Source chosen by you from search results — the post did not link it."
- **Basis line:** "Compared with the study's abstract only, not the full paper." For open-access full text: "Compared with the study's open-access full text (<licence>)."
- **No chain line** is drawn, because the edge starts at `reader`, not `post`. The chain keeps showing only links that were actually observed.
- **Link:** "Open the study", pointing to `https://doi.org/<DOI>` in a new tab with `rel="noopener noreferrer"`.
  - Tooltip: "Opens the official version via doi.org. If it is paywalled, your own library access may let you read it. We never see your login or the full text."
  - Avoid "via your library" on a plain doi.org link, and avoid "free full text" unless an open copy was confirmed.
- **Quotes:** at most two source sentences per check, attributed and linked (§2.2). The backend enforces this cap (§3.2, A1-6).

### 3.6 Privacy and logging (D-006)

| Data | Where it goes | Stored or logged? |
|---|---|---|
| The selected post text | Our backend (twice: search, then check), and the configured LLM provider, as today (D-036 (d)) | Never |
| 3–8 query words and a year range | OpenAlex (**a new third party**; optionally PubMed later) | Never by us; the API may log its requests |
| The picked DOI | OpenAlex; optionally NCBI | Yes: the job row's `source_url` holds `https://doi.org/<DOI>`, an evidence URL that D-006 (e) allows |
| Candidate lists, abstracts, full text | Memory only, for the request | Never; no cache (D-022 covers results only) |
| The OpenAlex key | Backend `.env` → `Authorization` header | Never in code, URLs or logs |

### 3.7 Not in the Dec 10 slice

- the news-article hop;
- news-coverage signals;
- Semantic Scholar, Crossref and Europe PMC search;
- PDFs (`fetch.py` refuses them; a PDF library would be a new dependency);
- libkey.io links (until Third Iron replies);
- any library login;
- automatic picking;
- a candidate cache.

---

## 4. Risks

1. **The reader picks a similar but wrong study.** The comparison is then against the wrong paper, and "time mismatch" can fire because the picked paper is old.
   - Mitigations: never pick automatically; show year, venue and type; "Pick one only if it is the study the post means"; the origin line on the card.
2. **The right study is not among the candidates.** In the probe this happened for 3 of 15 posts.
   - Mitigation: "None of these" leads to the paste prompt, which is the fallback.
   - Not measured: how often this happens on real X and Reddit posts. That is what the D-037 testing should record.
3. **The abstract lacks what the post quotes.** For example, a number that appears only in the full text: the comparison stays silent, and "No differences found" would overstate the result.
   - Mitigations: the basis line, and the abstract-specific result line (B1-4).
4. **API limits and outages:**
   - OpenAlex without a key has a $0.10/day budget shared per IP, which a cloud host's shared IP may already have spent (`HYPOTHESIS`);
   - a new free account is paced for its first $1.
   - Mitigations: register the key early; show a per-API status; time out at 5 s; never crash the panel.
5. **Copyright on abstracts:**
   - at most two quoted sentences per check, never whole abstracts, always attributed and linked;
   - the video shows only public-domain, CC0 or CC BY text (§2.2).
6. **Third-party data flow.** Words derived from the post go to OpenAlex. This needs Le Tuan's decision (§6, row 3) and a line in the product's privacy text.
7. **Untrusted text:**
   - abstracts and API notices are data; OpenAlex's own docs and notices already contain instructions aimed at AI agents;
   - the comparison prompt already frames passages as data (`compare.py:47`);
   - the extension must escape all retrieved text, because OpenAlex does not sanitise it.
8. **Schedule:**
   - about 10 must-have issues in roughly two days;
   - lane A1 has 5 of them and may hold at most 2 open PRs, so at least three merge rounds;
   - B1-3 must merge after A1-5, or the backend rejects the new field with 422 and the reader sees "Check failed — try again".
   - If A1 falls behind, D-036 (b) lets a member ask a Claude session to take an issue, recorded in `BOB_LOG.md`. That is the team's call.
9. **Scope of the indexes.** The probe covered health and science studies, all in OpenAlex. Posts about other fields, or about reports that are not papers (e.g. a government survey), may find nothing (`HYPOTHESIS`).
10. **Existing compliance gaps, outside this feature but surfaced by it** (`HYPOTHESIS` readings):
    - publishers' AI reservations apply to today's hop-1 fetches of their pages;
    - PMC permits automated retrieval only through its four services, while hop 1 fetches `pmc.ncbi.nlm.nih.gov/articles/…` pages as HTML. One fetch per reader action is arguably not "systematic" retrieval, but mapping such links to BioC would remove the doubt.
11. **The fixture cannot demo real search honestly.** Its banner says every study is fictional, and searching a fictional claim returns real, unrelated papers. Options:
    - demo on real posts (D-037);
    - or have C1 add one `MOCK` post about a real public-domain or CC BY study, with a banner change (C1-1).

---

## 5. Proposed issues

One issue is one PR, at most 300 lines including tests, all testable offline. Sizes are estimates. "Cut" orders what to drop first if time runs out (1 = first). Each acceptance-criteria sketch assumes the `MOCK` fixtures from H0.

**Must-have: the smallest honest feature.**

| # | Title | Lane | Files | Size | Needs | Acceptance criteria (sketch) |
|---|---|---|---|---|---|---|
| H0 | Contract: source search, `source_origin`, search-pick annotation | human | `contracts/*` (4 new files, README) | ~120 | a Journal row | Example files validate; README conventions written; approved by a human |
| A1-1 | `POST /sources/search`: models and a `MOCK` default answer | A1 | `backend/app/schemas.py`, `main.py`, a new test | ~200 | H0 | With no searcher, returns the `MOCK` example with `X-Mock-Data: true`. With a fake searcher, the response validates. Empty `post_text` gives 422. GET gives 405. No log record contains the post text (caplog) |
| A1-2 | Search query from the selected text (provider task, keyword fallback) | A1 | `backend/app/search_query.py`, `provider.py` (fake task), test | ~250 | none | `FakeProvider` JSON gives `{query, year_from, year_to}`. Malformed output, an error or a timeout falls back to keywords. At most 8 terms; no digits; empty input gives an empty query and no API call |
| A1-3 | OpenAlex searcher: deadline, per-API status, top 5, env key | A1 | `backend/app/source_search.py`, `main.py` (wiring), test | ~280 | A1-1, A1-2 | The exact URL is built (type and year filters, `select`). The key goes in the header, never the URL. `FakeFetcher` with `MOCK` JSON maps title, venue, year, type, DOI, `source_url` and badge. 429 gives `rate_limited`; timeout gives `timeout`. At most 5 candidates. Records without a DOI are dropped |
| A1-5 | Check a picked source: `source_origin`, reader edge, no hop 2, no `lost_at_hop` | A1 | `schemas.py`, `main.py`, `pipeline.py`, test | ~220 | H0 | An unknown `source_origin` gives 422. Without the field, the annotation is byte-identical to today's. With it: one source, the edge `reader→d1/search_pick`, one fetch only (no hop 2), no `lost_at_hop` |
| A1-6 | Read a picked study's abstract through the OpenAlex DOI lookup, and quote at most two of its sentences | A1 | `backend/app/study_text.py`, `pipeline.py`, test | ~290 | A1-5 | `MOCK` `abstract_inverted_index` rebuilds to the exact text, and a quote from it verifies. `kind="paper_abstract"`, `url` = doi.org, `published_at` set. No abstract gives zero sources (Slate). It never fetches a publisher page. **At most two quoted sentences per check (§3.2):** a `MOCK` abstract with findings that quote three of its sentences keeps the quotes from the first two only. The third finding keeps its colour and span, with `source_quote: ""`. Quotes from a source that is not `paper_abstract` are unchanged |
| B1-1 | `FIND_SOURCES` message, relay call, service-worker handler | B1 | `shared/messages.ts`, `background/relay.ts`, `background/service-worker.ts`, tests | ~270 | H0 | The guard accepts only `{type, post_text}`. The POST body is exactly `{post_text}`. Network error, non-2xx, bad JSON or client timeout give `{ok: false}`. `CHECK_SELECTION` is unchanged |
| B1-2 | "Possible sources — pick one" panel | B1 | `content/source-picker.ts`, test | ~300 | H0 | Each state renders its exact copy. No radio starts checked. "Check" with nothing picked shows an error. A pick calls `onPick` once. "None of these" calls `onNone`; Escape cancels. The live region updates. Badges are text. Retrieved text is not parsed as HTML |
| B1-3 | Search when no link is found; check the picked source | B1 | `content/content-script.ts`, `background/relay.ts`, tests | ~260 | B1-1, B1-2; **merge after A1-5** | With the flag off, existing tests pass unchanged. With it on and no link, `FIND_SOURCES` is sent once. A pick sends `source_url` with `source_origin`. Stale results are ignored. Nothing found or an error opens the paste prompt with the right text |
| D1-1 | Card: "Source chosen by you" and "abstract only" lines, "Open the study" link | D1 | `card/provenance-strip.ts`, `card/card.ts`, tests | ~200 | H0 | The `MOCK` search-pick annotation gives the origin and basis lines and no chain. `annotation.example.json` gives no new line. The link has `rel="noopener noreferrer"` |
| B1-4 | Result line for abstract-only sources | B1 | `content/result-line.ts`, test | ~80 | H0 | All sources `paper_abstract` and nothing painted give the abstract wording; anything else gives today's text |

**Optional: in this order if time allows.**

| # | Title | Lane | Size | Cut |
|---|---|---|---|---|
| C1-1 | Fixture post p15 without a link, about a real public-domain or CC BY study (`MOCK` post text, written by Brian per D-020 (e)), with the banner reworded | C1 | ~40 | 6 |
| A1-7 | PubMed EFetch abstract fallback by PMID | A1 | ~200 | 5 |
| A1-8 | Open-access full text through PMC BioC, with licence check (CC BY, CC0 or public domain only; abstract, results and discussion sections) | A1 | ~280 | 4 |
| A1-9 | Skip hop 2 when the hop-1 URL itself is a DOI (a latent bug for posts that link a paper) | A1 | ~70 | 3 |
| D1-2 | The evidence note says the source was picked from search results | D1 | ~100 | 2 |
| B1-5 | "Search news coverage" link-out in the card (no backend call) | B1/D1 | ~60 | 1 |

**Order for Dec 7–8 (if Le Tuan says yes).**
- **Dec 7 morning:** the Journal row, the #2 rows and H0 (humans). The OpenAlex key is registered. A1-2 can start before H0.
- **After H0:** A1-1 and A1-5 (A1's two PR slots), B1-1 and B1-2 (B1's two slots), D1-1.
- **Dec 7 evening to Dec 8:** A1-3 after A1-1 and A1-2; A1-6 after A1-5; B1-3 after B1-1 and B1-2 and only once A1-5 is on `dev`; then B1-4.
- **Then:** members test on real link-less X and Reddit posts (D-037).
- **If the must-haves are not on `dev` by the freeze:** ship without the feature. Today's paste prompt stays and nothing breaks, because every change sits behind the off-by-default flag.

---

## 6. Rules and decisions that need Le Tuan's review (D-036 (f))

None of these blocks the research. Each one blocks or shapes the build.

| # | Rule or decision | Where | Why this feature touches it | Claude's proposal (`RECOMMENDED`) |
|---|---|---|---|---|
| 1 | Feature freeze and scope | D-035 (b): rows must be named on #2; the freeze date is `OPEN` | This is new scope after the original freeze | Decide yes or no now. If yes, name the §5 must-have rows on #2 and set the freeze date (Claude's earlier recommendation was the end of Dec 8 ET) |
| 2 | Show the chain "only along links we can actually observe" | Journal §0; §9 ("at most 2 hops, links/DOIs only") | A reader-picked study is not an observed link | Allow a reader-picked source as a distinct kind of evidence: an origin line instead of a chain, never `post_link`, never automatic |
| 3 | Post text is processed transiently; who receives it | D-006 (e); `CLAUDE.md` product data handling | 3–8 words derived from the post go to OpenAlex, a new third party | Allow query words, never the full post, nothing logged or stored. Mention OpenAlex in the privacy text |
| 4 | No link → paste prompt | D-018 (d) | Changes to: no link → search and pick, with paste as the fallback | A new §2 row that extends D-018 (d) |
| 5 | "Search API: `OPEN`"; content class "posts with a link or explicit citation" | Journal §1 | This feature chooses the API and widens the content class | OpenAlex for search and DOI lookup; content class "posts that cite a study, with or without a link" |
| 6 | `contracts/` is human-approved | `contracts/README.md`, `AGENTS.md` §2.4 | A new endpoint and an optional field | Approve H0 (additions only; frozen files unchanged) |
| 7 | Credential setup is a human task | D-004; `CLAUDE.md` | An OpenAlex key needs a sign-up with a verified email; NCBI asks for a `tool` name and a contact email | A member registers the free OpenAlex key with a team address (not a personal one) and puts it in the backend `.env`. No agent requests keys, although OpenAlex's docs invite agents to |
| 8 | Competition §10 (not the team's to relax) | D-036 (g) | Source text shown in the video | Video: public-domain, CC0 or attributed CC BY text only. Prefer a US federal source. Consider asking the organisers about CC BY |
| 9 | Third-party attribution duties | Provider terms (§2.1) | NCBI's disclaimer must be evident to users if PubMed is used; Semantic Scholar requires attribution; OpenAlex suggests it | An About or Privacy line: "Data from OpenAlex (CC0)", plus NLM's acknowledgement and disclaimer link if PubMed is used |
| 10 | Library access | Licences (§2.3); D-017 | Tempting shortcuts are not allowed | Decide that the product never uses library logins or paywalled text, and links via doi.org. A member may email Third Iron about libkey.io links (an outward message, so a human sends it) |
| 11 | Who writes the code if A1 falls behind | D-036 (b), `BOB_LOG.md` | Five A1 must-haves in about two days | Bob first; a member may ask a Claude session for one A1 issue, logged the same day |
| 12 | Search starts automatically, or by a button | D-006 consent spirit | An automatic search sends query words to OpenAlex without an extra click | Automatic, since the reader already pressed Check and only a few words leave the backend. A "Find possible sources" button is the more conservative choice |

---

## 7. Not verified, and open questions

- **Real-post hit rate.** Unmeasured. The probe used `MOCK` posts about well-covered studies, which favours finding them. The D-037 tests should note, for each link-less post, whether the right study appeared and at what rank.
- **How common link-less study posts are.** Not measured. The D-037 tests on X and Reddit could count them.
- **The product's own LLM.** S3 was written by Claude Opus 5.5 standing in for `openai/gpt-oss-120b`. The real provider's query quality is unmeasured.
- **Europe PMC:**
  - its documentation, terms and rate limits are known only from staff forum answers (its site served a bot check);
  - its poor search result may be due to sending no sort parameter (`HYPOTHESIS`).
- **NCBI E-utilities guide** (behind reCAPTCHA): the exact `tool`/`email` wording was not re-read today.
- **Semantic Scholar:** which licence covers the `abstract` and `tldr` fields is not stated.
- **Groq's data and retention terms** are still unchecked (D-030 (b)). They matter more once abstracts and full text are sent.
- **Whether CC BY text counts as "clear of third-party rights"** for the video.
- **Third Iron's answer** on libkey.io (no one has asked).
- **The meaning of bioRxiv/medRxiv `cc_no`** (its licence page was behind a bot check).
- **OpenAlex's terms of service** contain a sentence against republishing data without consent, which sits uneasily with its CC0 statement. The two subagents that read both judged the risk low for our use (`HYPOTHESIS`).

---

## Appendix A. Probe details

**Files** (session scratchpad, not committed): `claims.jsonl` (`MOCK`), `gold.jsonl`, `queries_llm.jsonl`, `probe.py` (standard library only), `results_phaseA.json`, `results_phaseB.json`, `requests_log.jsonl` (every HTTP attempt), and `raw/` (gzipped fixtures).

**Budget:** 354 requests of a 500 cap, at most 1 per second per API, generic User-Agent, no key, email or name. OpenAlex: 980 of 1,000 keyless credits before the first search, 370 after.

**Re-ranker** (fixed before the run): `score = BM25norm + 0.3 × recency + 0.1 × (n_apis − 1)`.
- BM25 (k1 = 1.2, b = 0.75) between the post's content words and title + abstract.
- `recency` = 1 if published between 18 months before and 60 days after the post date, 0.5 if 18–36 months before, else 0.
- `n_apis` = how many APIs had the record in their top 10.

**A hit** is a match on DOI, else PMID, else exact normalised title. API errors count as misses.

**Per-API results for S3** (of 15): hit@1 / hit@5 / hit@10.

| OpenAlex | PubMed | Crossref | Europe PMC | Semantic Scholar |
|---|---|---|---|---|
| 5 / 11 / 12 | 5 / 7 / 9 | 1 / 2 / 3 | 0 / 0 / 2 | 1 / 1 / 2 (13 of 15 searches errored with HTTP 429) |

**Latency per request** (median / 90th percentile, from this laptop):

| API | Requests | Median | 90th percentile |
|---|---|---|---|
| OpenAlex search | 60 | 265 ms | 410 ms |
| OpenAlex DOI lookup | 15 | 113 ms | 153 ms |
| PubMed (2 requests per search) | 81 | 215 ms | 502 ms |
| Crossref search | 60 | 1,199 ms | 1,944 ms |
| Europe PMC search | 60 | 4,036 ms | 7,878 ms |

**The 15 `MOCK` posts and their studies** (studies `VERIFIED` by DOI lookup in Crossref and OpenAlex and by one news article each; post dates are `MOCK`):

| id | `MOCK` post (abridged) | Study (DOI) | S3 merged rank |
|---|---|---|---|
| Q01 | Columbia scientists counted ~240,000 tiny plastic particles in a liter of bottled water | 10.1073/pnas.2300582121 (PNAS 2024) | 1 |
| Q02 | Night owls: staying up late linked to type 2 diabetes | 10.7326/m23-0728 (Ann Intern Med 2023) | 1 |
| Q03 | MIT EEG study: ChatGPT users had the weakest brain activity | 10.48550/arxiv.2506.08872 (arXiv preprint 2025) | 1 |
| Q04 | Ultra-processed food tied to 32 health problems | 10.1136/bmj-2023-077310 (BMJ 2024, umbrella review) | 1 |
| Q05 | In Wales, the shingles vaccine meant 20% fewer dementia diagnoses | 10.1038/s41586-025-08800-x (Nature 2025) | 3 |
| Q06 | A huge review: moderate drinkers don't live longer | 10.1001/jamanetworkopen.2023.6185 (JAMA Netw Open 2023) | 3 |
| Q07 | 8-hour eating window: 91% higher risk of heart-disease death | 10.1161/circ.149.suppl_1.p192 (AHA conference abstract 2024) | not found |
| Q08 | Swedish sibling study: no link between acetaminophen in pregnancy and autism or ADHD | 10.1001/jama.2024.3172 (JAMA 2024) | 1 |
| Q09 | About 7,000 steps a day cuts the risk of dying by almost half | 10.1016/s2468-2667(25)00164-1 (Lancet Public Health 2025) | 1 |
| Q10 | Chocolate-eating countries win more Nobel Prizes | 10.1056/nejmon1211064 (NEJM 2012) | 2 |
| Q11 | Semaglutide: 20% fewer heart attacks, strokes and cardiovascular deaths | 10.1056/nejmoa2307563 (NEJM 2023) | 4 |
| Q12 | "Forever chemicals" may double the risk of an aggressive breast cancer | 10.1200/jco-26-00318 (J Clin Oncol 2026) | not found |
| Q13 | Exercise is 1.5x more effective than therapy or antidepressants | 10.1136/bjsports-2022-106195 (BJSM 2023) | 17 |
| Q14 | NEJM: plastic in artery plaque, 4.5x heart attack, stroke or death | 10.1056/nejmoa2309822 (NEJM 2024) | 1 |
| Q15 | Erythritol makes blood clot faster, double the heart attack and stroke risk | 10.1038/s41591-023-02223-9 (Nat Med 2023) | 2 |

**S3 queries** (written blind from the posts, before the answers were seen), for example:
- Q02: "evening chronotype type 2 diabetes risk"
- Q08: "prenatal acetaminophen exposure autism ADHD sibling comparison"
- Q12: "PFAS serum breast cancer aggressive subtype"

The pre-registered prompt asks for 3–8 scholarly terms built from the exposure, the outcome and the population. It maps lay terms to the terms titles use, and adds no numbers, hedges, institutions or journals. It sets a year range only when the post says "new" or names a year.

**News articles opened to identify each study** (one per study, opened 2026-12-06):
- PBS NewsHour/AP (Q01)
- NBC News (Q02, Q05, Q08)
- Scientific American (Q03)
- CBS News (Q04, Q09, Q10, Q15)
- Fortune (Q06, Q07)
- Science News (Q11)
- Boston Globe (Q12)
- Yahoo Life UK (Q13)
- STAT (Q14)

The URLs are in the probe's `gold.jsonl`.
