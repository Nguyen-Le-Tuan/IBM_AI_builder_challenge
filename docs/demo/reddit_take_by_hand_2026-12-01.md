# A Reddit take, recorded by hand (2026-12-01)

Written by Claude (Anthropic) for Truyen Anh.

**Why by hand.** Reddit answered Claude's automated browser with a "Prove your humanity" page. Claude does
not solve or get around bot checks, so it cannot run or record anything on Reddit. A person using their
own browser can. The team's earlier decision D-006 kept Reddit out of the project; showing a Reddit post
in the submission reverses it, so the team should agree before the clip is published.

**What you need:** about ten minutes, your own Chrome, and this branch (`night/claude-2026-12-01`).

## Steps

1. **Start the backend on IBM Granite, so that the post's text never leaves this laptop.** Ollama and the
   model are already installed under `~/iehl-demo/ollama/`.
   ```
   cd ~/iehl-demo/ollama && OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS=$PWD/models OLLAMA_CONTEXT_LENGTH=8192 ./bin/ollama serve
   ```
   In a second terminal, from the repo:
   ```
   cd backend && set -a && . ./.env && set +a && export CHECKS_IN_BACKGROUND=1 LLM_PROVIDER=ollama LLM_MODEL=granite3.3:8b LLM_BASE_URL=http://127.0.0.1:11434 && .venv/bin/python -m uvicorn --factory app.main:create_app_from_env --host 127.0.0.1 --port 8000
   ```
   For the faster Groq model, leave out the three `LLM_…` overrides. Then the selected text goes to Groq.
   On 2026-12-01 Groq's daily allowance for this key is used up until about 3:30 AM ET on December 2
   (every check ends in "Check failed — try again"), so use Granite today.
2. **Load the extension:** `chrome://extensions` → Developer mode → Load unpacked → `extension/dist`
   (already built from this branch).
3. **Pick a post** whose title states a finding and that links to an article you can open without a
   login, for example a link post in a science community.
4. **Select the title text.** Two buttons appear: **Check** and **Other source…**.
   - **Check** uses the link the extension finds near the selection.
   - **Other source…** shows that link so that you can confirm it or paste the article's address.
     Use it when the first result names the wrong page.
5. **Wait.** "Checking…" names each step. Granite takes 15 to 60 seconds; Groq a few seconds.
6. **Read the result:** highlights and the card, or one line: "No differences found against …",
   "Source unavailable — not judged" (the site refused the backend), or "Check failed — try again".
7. **Record** with GNOME's recorder (`PrtSc` → video → select an area) or OBS. Keep the poster's name
   and avatar out of the recorded area.
8. **Tell Claude the file's path.** Claude adds a caption and a badge ("Real page · recorded by hand") and
   cuts the clip into the video.

## What to keep in mind

- **It is untested on Reddit.** The link search now reads a container's `content-href` attribute, which
  the Journal says Reddit's post element carries, but nobody has tried it there.
- **The result is a comparison with one page, not a verdict on the post or its author.** The model makes
  mistakes; on a real page tonight it called words "contradicted" that the source merely did not
  mention (fixed since: only a number that differs can now be marked that way). Do not present a flag
  as proof that someone posted something false.
- **A real person wrote the post.** Keep the clip short, hide the name, and say on screen that it is an
  automated comparison.
