# contracts/

The frozen data contract that the backend and the extension both build against.

- [`annotation.example.json`](annotation.example.json) is the example from Journal section 10, copied without changes on 2026-11-15. **It is `MOCK` data: the post, the article, the study, the URLs and the quotes are fictional.** It shows the shape of one `Annotation`, the response of `GET /checks/{id}`.
- This folder is protected (`AGENTS.md` section 2.4). It changes only through a pull request labeled `contract-change` that touches contract files only and that a human approves. An agent that thinks the contract must change stops and reports it.
- Field notes are in Journal section 10: `lost_at_hop` records the hop at which a condition disappeared, and `source_quote_verified` is true only when the quote was found verbatim in the source.
