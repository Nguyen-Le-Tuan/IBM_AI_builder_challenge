# contracts/

The frozen data contract that the backend and the extension both build against.

- [`annotation.example.json`](annotation.example.json) is the example from Journal section 10, copied without changes on 2026-11-15. **It is `MOCK` data: the post, the article, the study, the URLs and the quotes are fictional.** It shows the shape of one `Annotation`, the response of `GET /checks/{id}`.
- This folder is protected (`AGENTS.md` section 2.4). It changes only through a pull request labeled `contract-change` that touches contract files only and that a human approves. An agent that thinks the contract must change stops and reports it.
- Field notes are in Journal section 10: `lost_at_hop` records the hop at which a condition disappeared, and `source_quote_verified` is true only when the quote was found verbatim in the source.

## Conventions (D-018, 2026-11-16)

These rules are part of the contract. The example file shows only one case of each.

- **Request.** [`check_request.example.json`](check_request.example.json) is the body of `POST /checks` (`MOCK` values). `post_text` is the text the user selected, unchanged. `source_url` is a string or `null`. The response is `202` with `{"check_id", "status"}`.
- **Offsets.** Every `span` and `post_span` counts **UTF-16 code units** from the start of `post_text`, the unit of JavaScript strings and DOM ranges. `end` is exclusive. One emoji outside the Basic Multilingual Plane counts as 2.
- **`color` values.** Exactly five, one per label in Journal section 5:

  | `color` | Label (UI copy) | Palette |
  |---|---|---|
  | `matches` | Matches source | Mint |
  | `changed` | Changed from source | Amber |
  | `contradicts` | Contradicts source | Coral |
  | `time_mismatch` | Time mismatch | Lavender |
  | `not_found` | Not found in source | Slate |

- **`post`.** `platform` is required; it is `"web"` when the user selected text on an ordinary page and `"fixture"` on our fixture feed. `post_id` and `created_at` are optional, because a selection on a real page has neither.

## Source search for posts without a link (D-038, 2026-12-08)

Additions only. The files above are unchanged, and a request without the new field behaves exactly as before. All values in the new example files are `MOCK`: the DOIs use the test prefix `10.5555`, and the titles, venues and quotes are fictional.

- **Search request.** [`source_search_request.example.json`](source_search_request.example.json) is the body of `POST /sources/search`: `{"post_text"}`, the text the user selected, unchanged. It is a JSON body, never a query string, so the words never reach a URL or an access log. An empty `post_text` or any other field gives `422`.
- **Search response.** [`source_search_response.example.json`](source_search_response.example.json). The status is `200` whenever the request is valid, even when every search API failed.
  - `query` is the string of words that was searched, shown to the reader. It is `""` when nothing could be searched.
  - `candidates` holds 0 to 5 entries, in the search API's order. Nothing is ever picked automatically; the reader picks one or none.
  - Each candidate has:
    - `title`, a string;
    - `venue`, a string or `null`;
    - `year`, an integer or `null`;
    - `type`, the work type as the API gives it, for example `article`, `review`, `preprint`, `letter`, `editorial` or `conference-abstract`;
    - `doi`, lowercase, without a `https://doi.org/` prefix;
    - `source_url`, exactly `"https://doi.org/" + doi`;
    - `text`: `abstract` when the API holds the work's abstract, `open_access` when an open-access full text with a CC BY, CC0 or public-domain licence is known (reserved; not emitted yet), otherwise `none`;
    - `found_by`, the API's name, for now always `openalex`.
  - `apis` lists one entry per search API that was called, each with a `name` and a `status`: `ok`, `timeout`, `rate_limited` or `error`.
  - Retrieved text (titles, venues) is untrusted: a client inserts it as text, never as HTML.
  - The default app with no searcher configured serves this example file with the header `X-Mock-Data: true`, as `POST /checks` does today.
- **Checking a picked source.** [`check_request_search_pick.example.json`](check_request_search_pick.example.json) is the `POST /checks` body after the reader picked a candidate. `source_origin` is optional:
  - absent: today's behaviour, unchanged;
  - `"search_pick"`: the reader chose this source from search results; the post did not link it. `source_url` must then start with `https://doi.org/`, or the request gets `422`;
  - any other value gives `422`.
- **The annotation of a picked source.** [`annotation_search_pick.example.json`](annotation_search_pick.example.json):
  - the source's `kind` is `paper_abstract`: its text is the study's abstract from the scholarly index, not the publisher's page;
  - `url` is the doi.org link, a page a person can open, never an API URL;
  - the provenance edge is `{"from": "reader", "to": "d1", "basis": "search_pick"}`. `"from": "reader"` appears only with `"basis": "search_pick"`, and never `post_link`, because the post did not link the source;
  - no hop 2 is followed, and no finding carries `lost_at_hop`. `lost_at_hop` appears only along a chain of links we actually observed.
- **`kind` values.** `kind` stays a plain string. The pipeline emits `web_page` for a fetched page (D-027 (b)); `paper_abstract` is an abstract from a scholarly index; `paper_full_text` is reserved for an open-access full text.
