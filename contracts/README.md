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
