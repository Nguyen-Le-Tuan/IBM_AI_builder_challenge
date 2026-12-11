"""Build the SourceMark slides: slides.html -> final/slides.pdf (16:9) and preview PNGs.

Run with a Python that has Playwright:
    ~/iehl-demo/.venv-demo/bin/python ~/iehl-video/build/slides/build.py

Images live in img/; slots.json says which are placeholders (kind "mock": a "Demo page (MOCK)" pill)
and which show real posts (kind "real": the D-037 line under the picture). Ink & Marker tokens.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
FINAL = Path.home() / "iehl-video" / "final"
SLOTS = json.loads((HERE / "slots.json").read_text())
D037 = "Automated comparison with one source — not a verdict on the post or its author."

ICONS = {
    "news": '<rect x="10" y="8" width="44" height="48" rx="5"/><rect x="17" y="16" width="14" height="12" rx="2"/>'
            '<line x1="36" y1="18" x2="47" y2="18"/><line x1="36" y1="25" x2="47" y2="25"/>'
            '<rect class="hl amber" x="15" y="33" width="34" height="6" rx="2"/><line x1="17" y1="36" x2="47" y2="36"/>'
            '<line x1="17" y1="45" x2="40" y2="45"/>',
    "mail": '<rect x="8" y="14" width="48" height="36" rx="5"/><polyline points="9,16 32,34 55,16"/>'
            '<rect class="hl mint" x="18" y="40" width="22" height="6" rx="2"/>',
    "captions": '<rect x="6" y="10" width="52" height="36" rx="5"/><polygon class="fill" points="27,19 39,27 27,35"/>'
                '<rect class="hl lav" x="14" y="50" width="36" height="7" rx="2"/><line x1="17" y1="53.5" x2="47" y2="53.5"/>',
    "chat": '<path d="M8 14h30a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H20l-8 7v-7H8a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z"/>'
            '<path d="M48 28h8a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5h-2v6l-7-6H34a5 5 0 0 1-5-5v-3"/>'
            '<rect class="hl coral" x="10" y="21" width="24" height="6" rx="2"/>',
    "class": '<rect x="8" y="8" width="48" height="32" rx="4"/><line x1="20" y1="40" x2="14" y2="56"/>'
             '<line x1="44" y1="40" x2="50" y2="56"/><rect class="hl amber" x="14" y="16" width="26" height="6" rx="2"/>'
             '<line x1="16" y1="19" x2="38" y2="19"/><line x1="16" y1="29" x2="46" y2="29"/>',
    "lock": '<rect x="14" y="28" width="36" height="28" rx="5"/><path d="M22 28v-8a10 10 0 0 1 20 0v8"/>'
            '<circle class="fill" cx="32" cy="41" r="3.5"/><line x1="32" y1="44" x2="32" y2="49"/>',
    "eye": '<path d="M4 32s10-18 28-18 28 18 28 18-10 18-28 18S4 32 4 32z"/><circle cx="32" cy="32" r="8"/>',
}


def icon(name, size=72, cls=""):
    return (f'<svg class="icon {cls}" width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" '
            f'stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>')


def pic(name, cls="", alt=""):
    kind = SLOTS.get(name, {}).get("kind", "asset")
    pill = '<span class="pill">Demo page (MOCK)</span>' if kind == "mock" else ""
    note = f'<figcaption class="d037">{D037}</figcaption>' if kind == "real" else ""
    return f'<figure class="pic {cls}"><div class="frame"><img src="img/{name}" alt="{alt}">{pill}</div>{note}</figure>'


TOTAL = 12


def footer(n):
    return (f'<footer><img src="img/logo.svg" alt=""><span>SourceMark</span>'
            f'<span class="num">{n} / {TOTAL}</span></footer>')


CSS = """
@page { size: 1920px 1080px; margin: 0; }
:root { --ink:#1B2559; --ink-2:#26337A; --tint:#EEF1FB; --bg:#F4F6F8; --surface:#FFFFFF; --text:#1F2328;
        --muted:#57606A; --border:#D0D5DD; --on-ink:#FFFFFF; --ink-muted:#A3ABB8; --ink-soft:#C3D0FF;
        --mint:#D5F2E1; --mint-b:#8FD1A9; --mint-t:#1F6B45; --amber:#FCEBC0; --amber-b:#E8C468; --amber-t:#8A5A00;
        --coral:#FAD7CF; --coral-b:#EE9A8C; --coral-t:#9B3B2E; --lav:#E6E0F8; --lav-b:#B9AEE9; --lav-t:#5B4A9E;
        --slate:#E5E9EE; --slate-b:#B7C0CB; --slate-t:#475569; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: var(--bg); }
body { font-family: "Noto Sans", -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: var(--text);
       -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.slide { width: 1920px; height: 1080px; position: relative; overflow: hidden; page-break-after: always;
         background: var(--bg); padding: 110px 120px 120px; }
.slide.ink { background: var(--ink); color: var(--on-ink); }
h1 { font-size: 72px; line-height: 1.12; font-weight: 700; color: var(--ink); letter-spacing: -0.5px; }
.ink h1 { color: var(--on-ink); }
h2 { font-size: 30px; font-weight: 700; color: var(--ink); }
.kicker { font-size: 22px; font-weight: 700; letter-spacing: 2.5px; text-transform: uppercase; color: var(--muted); margin-bottom: 22px; }
.ink .kicker { color: var(--ink-muted); }
p.lead { font-size: 36px; line-height: 1.42; color: var(--text); margin-top: 30px; max-width: 760px; }
.ink p.lead { color: #E6E8EB; }
ul.points { list-style: none; margin-top: 40px; }
ul.points li { font-size: 32px; line-height: 1.38; margin: 0 0 22px; padding-left: 44px; position: relative; max-width: 780px; }
ul.points li::before { content: ""; position: absolute; left: 0; top: 17px; width: 20px; height: 9px; border-radius: 3px;
                       background: var(--ink); }
.ink ul.points li::before { background: var(--ink-soft); }
footer { position: absolute; left: 120px; right: 120px; bottom: 44px; display: flex; align-items: center; gap: 14px;
         font-size: 20px; color: var(--muted); font-weight: 700; }
footer img { width: 30px; height: 30px; }
footer .num { margin-left: auto; font-weight: 400; font-variant-numeric: tabular-nums; }
.ink footer { color: var(--ink-muted); }
.split { display: grid; grid-template-columns: 820px 1fr; gap: 80px; align-items: center; height: 100%; }
.pic { margin: 0; }
.pic .frame { position: relative; border-radius: 18px; overflow: hidden; background: var(--surface);
              box-shadow: 0 10px 40px rgba(16,24,40,.16), 0 2px 6px rgba(16,24,40,.08); border: 1px solid var(--border); }
.ink .pic .frame { border-color: rgba(255,255,255,.14); box-shadow: 0 14px 44px rgba(0,0,0,.45); }
.pic img { display: block; width: 100%; height: auto; }
.pill { position: absolute; top: 14px; right: 14px; background: rgba(27,37,89,.92); color: #fff; font-size: 17px;
        font-weight: 700; padding: 6px 14px; border-radius: 999px; letter-spacing: .3px; }
.d037 { font-size: 18px; color: var(--muted); margin-top: 12px; }
.ink .d037 { color: var(--ink-muted); }
.chip { display: inline-flex; align-items: center; gap: 10px; font-size: 24px; font-weight: 700; padding: 8px 18px;
        border-radius: 999px; border: 2px solid; margin: 0 10px 12px 0; }
.chip::before { content: ""; width: 10px; height: 10px; border-radius: 50%; background: currentColor; }
.chip.mint { background: var(--mint); border-color: var(--mint-b); color: var(--mint-t); }
.chip.amber { background: var(--amber); border-color: var(--amber-b); color: var(--amber-t); }
.chip.coral { background: var(--coral); border-color: var(--coral-b); color: var(--coral-t); }
.chip.lav { background: var(--lav); border-color: var(--lav-b); color: var(--lav-t); }
.chip.slate { background: var(--slate); border-color: var(--slate-b); color: var(--slate-t); }
svg.icon .hl { stroke: none; }
svg.icon .hl.amber { fill: #F2D58A; } svg.icon .hl.mint { fill: #8FD1A9; } svg.icon .hl.lav { fill: #B9AEE9; }
svg.icon .hl.coral { fill: #EE9A8C; } svg.icon .fill { fill: currentColor; stroke: none; }

/* slide 1 */
.s1 { padding: 0; display: flex; flex-direction: column; justify-content: center; }
.s1 img.banner { width: 1920px; display: block; }
.s1 .meta { text-align: center; font-size: 26px; color: var(--muted); margin-top: 26px; }
/* slide 2 drawing */
.drawing { margin: 40px -40px 0; padding: 30px 40px; background: var(--bg); }
.shift { display: flex; align-items: center; gap: 46px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: 40px 44px 46px;
        width: 700px; box-shadow: 0 10px 40px rgba(16,24,40,.12); }
.card .label { font-size: 20px; font-weight: 700; letter-spacing: 2px; color: var(--muted); margin-bottom: 18px; }
.card .says { font-size: 44px; line-height: 1.38; }
.mark { border-radius: 6px; padding: 0 6px; white-space: nowrap; }
.gone { white-space: nowrap; }
.mark.tint { background: var(--tint); box-shadow: inset 0 -3px 0 #AFC0FF; }
.mark.amber { background: var(--amber); box-shadow: inset 0 -3px 0 var(--amber-b); }
.gone { color: #B7C0CB; text-decoration: line-through; text-decoration-thickness: 3px; }
.arrow { font-size: 80px; color: var(--ink); font-weight: 700; }
.note { font-size: 20px; color: var(--muted); margin-top: 26px; }
/* slide 4 steps */
.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 48px; margin-top: 56px; }
.step .n { display: inline-flex; width: 52px; height: 52px; border-radius: 50%; background: var(--ink); color: #fff;
           align-items: center; justify-content: center; font-weight: 700; font-size: 26px; margin: 26px 0 14px; }
.step h3 { font-size: 32px; color: var(--ink); margin-bottom: 10px; }
.step p { font-size: 24px; line-height: 1.42; color: var(--muted); }
.step .frame { height: 330px; display: flex; align-items: center; justify-content: center; background: var(--surface); }
.step .frame img { width: 100%; height: 100%; object-fit: contain; }
/* slide 7 */
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 60px; margin-top: 50px; }
.two .col { background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: 38px 40px; }
.two .col .icon { color: var(--ink); }
.two .col h2 { margin: 14px 0 14px; font-size: 36px; }
.two .col p { font-size: 27px; line-height: 1.45; color: var(--text); }
.checks { list-style: none; margin-top: 30px; }
.checks li { font-size: 27px; line-height: 1.4; padding: 14px 0 14px 50px; border-top: 1px solid var(--border); position: relative; }
.checks li::before { content: ""; position: absolute; left: 6px; top: 22px; width: 20px; height: 11px;
                     border-left: 4px solid var(--mint-t); border-bottom: 4px solid var(--mint-t); transform: rotate(-45deg); }
/* slide 8 */
.loop { display: flex; align-items: center; gap: 14px; margin: 36px 0 34px; flex-wrap: nowrap; }
.node { background: rgba(255,255,255,.08); border: 1.5px solid rgba(255,255,255,.22); border-radius: 999px;
        padding: 14px 26px; font-size: 25px; font-weight: 700; white-space: nowrap; }
.node.bob { background: #fff; color: var(--ink); }
.sep { color: var(--ink-soft); font-size: 30px; font-weight: 700; }
.bobs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 22px; }
.bobs .pic .frame { border-radius: 12px; }
.bobs figcaption { font-size: 19px; color: var(--ink-muted); margin-top: 10px; line-height: 1.35; }
.figs { display: flex; gap: 70px; margin-top: 40px; align-items: baseline; }
.fig b { font-size: 64px; font-weight: 700; color: #fff; font-variant-numeric: tabular-nums; margin-right: 14px; }
.fig span { font-size: 26px; color: #E6E8EB; }
.credit { font-size: 20px; color: var(--ink-muted); margin-top: 22px; max-width: 1500px; line-height: 1.45; }
/* slide 9 */
.tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 26px; margin-top: 56px; }
.tile { background: rgba(255,255,255,.07); border: 1.5px solid rgba(255,255,255,.18); border-radius: 22px;
        padding: 34px 20px 28px; text-align: center; color: #fff; }
.tile .icon { color: #fff; }
.tile div { font-size: 25px; font-weight: 700; margin-top: 16px; }
.future { display: grid; grid-template-columns: 1fr 1fr; gap: 26px 70px; margin-top: 58px; }
.future p { font-size: 29px; line-height: 1.42; color: #E6E8EB; }
.future p b { color: #fff; }
/* workflow slides (9, 10) */
.wf2 { display: grid; grid-template-columns: 800px 1fr; gap: 64px; margin-top: 30px; }
.wf2 h2, .flowhead { color: #fff; font-size: 30px; margin-bottom: 18px; }
.lane { display: grid; grid-template-columns: 92px 1fr; align-items: center; column-gap: 8px; background: rgba(255,255,255,.07);
        border: 1.5px solid rgba(255,255,255,.18); border-radius: 18px; padding: 11px 24px; margin-bottom: 10px; }
.lane .code { grid-row: span 2; font-size: 34px; font-weight: 800; color: #fff; }
.lane .who2 { font-size: 26px; font-weight: 700; color: #fff; }
.lane .path { font-size: 21px; color: var(--ink-soft); }
.lane .path code { font-family: "Noto Sans Mono", "DejaVu Sans Mono", monospace; font-size: 20px; color: #fff; }
.small { font-size: 22px; line-height: 1.45; color: #E6E8EB; margin-top: 10px; }
.small code, .st p code { font-family: "Noto Sans Mono", "DejaVu Sans Mono", monospace; font-size: .92em; color: #fff; }
.digest { background: #0F1640; border: 1.5px solid rgba(255,255,255,.18); border-radius: 18px; padding: 20px 26px;
          font-family: "Noto Sans Mono", "DejaVu Sans Mono", monospace; font-size: 18.5px; line-height: 1.5; color: #DDE3F5;
          white-space: pre; overflow: hidden; }
.digest .dim { color: var(--ink-muted); }
.digcap { font-size: 18px; color: var(--ink-muted); margin-top: 10px; }
.guards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 26px; }
.guard { font-size: 21px; line-height: 1.4; color: #E6E8EB; padding: 14px 18px 14px 52px; position: relative;
         border-radius: 14px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.16); }
.guard::before { content: ""; position: absolute; left: 20px; top: 21px; width: 16px; height: 9px;
                 border-left: 3.5px solid #8FD1A9; border-bottom: 3.5px solid #8FD1A9; transform: rotate(-45deg); }
.flow { display: flex; align-items: stretch; margin-top: 46px; }
.st { flex: 1; background: rgba(255,255,255,.07); border: 1.5px solid rgba(255,255,255,.18); border-radius: 22px;
      padding: 24px 22px 26px; }
.st .no { font-size: 17px; font-weight: 700; letter-spacing: 2px; color: var(--ink-muted); }
.st h3 { font-size: 31px; color: #fff; margin: 6px 0 12px; line-height: 1.15; }
.st p { font-size: 21.5px; line-height: 1.45; color: #E6E8EB; margin-top: 12px; }
.who { display: inline-block; font-size: 18px; font-weight: 700; padding: 5px 13px; border-radius: 999px; margin: 0 6px 6px 0; }
.who.bob { background: #fff; color: var(--ink); }
.who.claude { background: var(--lav); color: var(--lav-t); }
.who.codex { background: var(--mint); color: var(--mint-t); }
.who.human { background: var(--amber); color: var(--amber-t); }
.flow .arr { align-self: center; color: var(--ink-soft); font-size: 34px; font-weight: 700; padding: 0 9px; }
.verdicts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 30px; }
.verdicts .v { font-size: 22px; line-height: 1.4; padding: 14px 20px; border-radius: 14px; background: rgba(255,255,255,.06);
               border: 1px solid rgba(255,255,255,.16); color: #E6E8EB; }
.verdicts .v b { color: #fff; }
.legend { font-size: 20px; color: var(--ink-muted); margin-top: 22px; }
/* slide 12 */
.s10 { padding: 0; }
.s10 img { width: 1920px; height: 1080px; display: block; }
.s10 .thanks { position: absolute; left: 0; right: 0; bottom: 120px; text-align: center; font-size: 30px;
               color: var(--ink-soft); font-weight: 700; letter-spacing: 1px; }
"""


def slides():
    s = []
    # 1 Title
    s.append(f'''<section class="slide s1"><img class="banner" src="img/s1-banner.png" alt="SourceMark banner">
</section>''')
    # 2 Problem
    s.append(f'''<section class="slide"><div class="kicker">The problem</div>
<h1>Somewhere between the study<br>and the feed, words shift.</h1>
<div class="drawing"><div class="shift">
 <div class="card"><div class="label">WHAT THE STUDY SAYS</div>
  <div class="says">Drinking coffee was <span class="mark tint">linked to</span> a lower risk <span class="mark tint">in mice</span>.</div></div>
 <div class="arrow">→</div>
 <div class="card"><div class="label">WHAT THE POST SAYS</div>
  <div class="says">Drinking coffee <span class="mark amber">causes</span> a lower risk<span class="gone"> in mice</span>.</div></div>
</div></div>
<p class="lead" style="max-width:1500px">Usually nobody means harm. But it changes what people believe, and what they pass on. Checking means finding the study and comparing it line by line, and almost nobody has the time.</p>
<div class="note">An illustration we wrote (MOCK), not a real post.</div>{footer(2)}</section>''')
    # 3 Meet
    s.append(f'''<section class="slide"><div class="split"><div>
<div class="kicker">Meet SourceMark</div><h1>A small helper that reads the source for you.</h1>
<ul class="points"><li>Select the words of a post on any website, and press <b>Check</b>.</li>
<li>The exact phrases that drift from the source light up.</li>
<li>Rest your mouse on one, and the evidence opens right there.</li></ul></div>
{pic("s3-toolbar.png", alt="The Check toolbar over a selected post")}</div>{footer(3)}</section>''')
    # 4 Steps
    s.append(f'''<section class="slide"><div class="kicker">How it works</div><h1>Three steps, right where you read.</h1>
<div class="steps">
 <div class="step">{pic("s4-step1.png")}<div class="n">1</div><h3>Select the words, press Check</h3>
  <p>Highlight the words of a post on any website. Nothing else on the page is read.</p></div>
 <div class="step">{pic("s4-step2.png")}<div class="n">2</div><h3>It finds the source for you</h3>
  <p>It follows the link the post shares. With no link, it searches published research and lets you pick the study.</p></div>
 <div class="step">{pic("s4-step3.png")}<div class="n">3</div><h3>See the evidence on hover</h3>
  <p>The words that differ light up. Hover one to see the post's words next to the source's words.</p></div>
</div>{footer(4)}</section>''')
    # 5 Card
    s.append(f'''<section class="slide"><div class="split"><div>
<div class="kicker">The evidence card</div><h1>Both sides, side by side.</h1>
<p class="lead">What the post says next to what the source says, the kind of change, the source and its date, and a link that opens the source at that passage.</p>
<div style="margin-top:40px"><span class="chip mint">Matches</span><span class="chip amber">Changed</span><span class="chip coral">Contradicts</span><span class="chip lav">Outdated</span><span class="chip slate">Not found</span></div>
<p class="lead" style="font-size:28px;color:var(--muted);margin-top:18px">Each colour comes with a label. No scores, no verdict on the author.</p></div>
{pic("s5-card.png", alt="An evidence card over a highlighted phrase")}</div>{footer(5)}</section>''')
    # 6 Panel
    s.append(f'''<section class="slide"><div class="split"><div>
<div class="kicker">No link?</div><h1>It goes looking for the study.</h1>
<p class="lead">When a post shares no link, SourceMark searches published research through OpenAlex, the open index of scholarly work, and shows the studies that fit.</p>
<p class="lead">You choose the one the post means. Then it compares the post with that study's own summary.</p></div>
{pic("s6-panel.png", alt="The possible-sources panel")}</div>{footer(6)}</section>''')
    # 7 Honest and private
    s.append(f'''<section class="slide"><div class="kicker">Honest and private</div><h1>It says what it knows, and keeps nothing.</h1>
<div class="two">
 <div class="col">{icon("eye", 64)}<h2>Honest</h2><p>If it cannot read a source, it tells you instead of guessing. Every quote on a card is checked word for word against the source, and anything it cannot find is dropped.</p>
  <div style="margin-top:26px">{pic("s7-state.png", alt="The prompt shown when no source was found")}</div></div>
 <div class="col">{icon("lock", 64)}<h2>Private</h2><p>It reads only the words you select, and only for the moment of the check. The server keeps no post text: only fingerprints, links and our results.</p>
  <ul class="checks"><li>Only the words you select are sent</li><li>No post text is stored</li><li>No API key inside the extension</li></ul></div>
</div>{footer(7)}</section>''')
    # 8 Bob
    s.append(f'''<section class="slide ink"><div class="kicker">How we built it</div><h1>Built with IBM Bob.</h1>
<div class="loop"><span class="node">A teammate</span><span class="sep">→</span><span class="node bob">their Bob</span><span class="sep">→</span>
<span class="node">tests</span><span class="sep">→</span><span class="node">an AI reviewer</span><span class="sep">→</span><span class="node">a teammate's approval</span></div>
<div class="bobs">
 <div>{pic("s8-bob1_task.png")}<figcaption>The loop hands Bob the next task · Brian</figcaption></div>
 <div>{pic("s8-bob2_tests.png")}<figcaption>Bob runs the tests, and they pass · Tuan</figcaption></div>
 <div>{pic("s8-bob3_pr.png")}<figcaption>A check passes, and a pull request opens · Lok Sang</figcaption></div>
 <div>{pic("s8-bob4_review.png")}<figcaption>Reviewed, then merged · Truyen Anh's reviewer loop</figcaption></div>
</div>
<div class="figs"><div class="fig"><b>166</b><span>Bob runs, each one logged in the repository</span></div>
<div class="fig"><b>86</b><span>pull requests from Bob's lanes, merged</span></div></div>
<p class="credit">IBM Bob wrote most of the product. Claude Code (Anthropic) helped us plan and review, built our demo and test tools, and did two overnight fix-and-polish passes; BOB_LOG.md lists its share.</p>
{footer(8)}</section>''')
    # 9 Lanes and the board
    s.append(f'''<section class="slide ink"><div class="kicker">How our agents work together</div><h1>Four lanes, one board.</h1>
<div class="wf2">
 <div><h2>Each lane has an owner</h2>
  <div class="lane"><span class="code">A1</span><span class="who2">Le Tuan</span><span class="path"><code>backend/</code> · the server</span></div>
  <div class="lane"><span class="code">B1</span><span class="who2">Truyen Anh</span><span class="path"><code>extension/</code> · the browser extension</span></div>
  <div class="lane"><span class="code">C1</span><span class="who2">Brian</span><span class="path"><code>fixture/</code> · the test pages</span></div>
  <div class="lane"><span class="code">D1</span><span class="who2">Lok Sang</span><span class="path"><code>extension/src/card/</code> · the evidence card</span></div>
  <p class="small">Every issue carries one lane label. A lane's Bob edits only that lane's folders, on whichever laptop runs it. A change needed anywhere else becomes a written <code>REQUEST</code> for the humans, never a quiet edit.</p></div>
 <div><h2>The AGENT BOARD, a pinned GitHub issue</h2>
  <div class="digest">DIGEST 2026-11-16T05:06Z (base branch: dev)
<span class="dim">Open PRs into dev:</span>
  #9 [A1] T01 Backend skeleton: schemas and MOCK endpoints
<span class="dim">Lane A1 (Le Tuan):</span>
  ready:       #7
  in progress: #3
<span class="dim">…</span>
<span class="dim">Merged into dev in the last 24 h:</span>
  #11 [B1] T02 Extension skeleton: MV3, TypeScript, build…
  #10 [C1] T03 Fixture feed page with three MOCK posts</div>
  <p class="digcap">A real digest the loops posted on the board (shortened).</p>
  <p class="small">The loops post what is open, ready, in progress, waiting for a human, and merged. The planner asks its questions on a second issue, BACKLOG PLAN, and a teammate answers there. Only comments from the four team accounts count.</p></div>
</div>
<div class="guards">
 <div class="guard">Bob cannot commit, push, or run <code style="font-family:'Noto Sans Mono',monospace">gh</code>, curl or wget</div>
 <div class="guard">Secrets are removed before any test runs</div>
 <div class="guard">Rules, contracts and data are for humans only</div>
 <div class="guard">One account merges, and only into dev</div>
</div>{footer(9)}</section>''')
    # 10 The flow
    s.append(f'''<section class="slide ink"><div class="kicker">How our agents work together</div><h1>One issue, one lane, one pull request.</h1>
<div class="flow">
 <div class="st"><div class="no">1 · PLAN</div><h3>An issue is written</h3><span class="who claude">Claude Code</span>
  <p>Writes the backlog as GitHub issues, checks each one against a written list, labels it <code>approved</code> and gives it a lane. Any teammate can veto.</p></div>
 <div class="arr">→</div>
 <div class="st"><div class="no">2 · BUILD</div><h3>Bob does the work</h3><span class="who bob">IBM Bob</span>
  <p>The lane's worker loop claims the next ready issue. Bob writes a test for each acceptance criterion, then the code.</p></div>
 <div class="arr">→</div>
 <div class="st"><div class="no">3 · PRE-CHECK</div><h3>A first look</h3><span class="who claude">Claude Code</span><span class="who codex">Codex</span>
  <p>The lane's tests run, and the lane's own model reads the change. Advice only: weak work goes straight back to Bob.</p></div>
 <div class="arr">→</div>
 <div class="st"><div class="no">4 · REVIEW</div><h3>Review and merge</h3><span class="who claude">Claude Code</span><span class="who codex">Codex, as backup</span>
  <p>Checks the branch, the lane's folders, protected files and secrets, runs the tests in a clean copy, then judges the change against the issue.</p></div>
 <div class="arr">→</div>
 <div class="st"><div class="no">5 · RELEASE</div><h3>A person decides</h3><span class="who human">A teammate</span>
  <p>Only a person moves <code>dev</code> into <code>main</code>, after reading the pull request.</p></div>
</div>
<div class="verdicts">
 <div class="v"><b>PASS</b> → merged into <code style="font-family:'Noto Sans Mono',monospace">dev</code> automatically</div>
 <div class="v"><b>FAIL</b> → numbered findings go back to Bob</div>
 <div class="v"><b>NEEDS-HUMAN</b> → nobody touches it until a teammate does</div>
</div>
<p class="legend">Agents talk only through issue and pull-request comments. An idle loop calls no model: it just checks GitHub every few minutes.</p>
{footer(10)}</section>''')
    # 11 Next
    s.append(f'''<section class="slide ink"><div class="kicker">Where it goes next</div><h1>And this is only the beginning.</h1>
<div class="tiles">
 <div class="tile">{icon("news")}<div>News articles</div></div>
 <div class="tile">{icon("mail")}<div>Newsletters</div></div>
 <div class="tile">{icon("captions")}<div>Video captions</div></div>
 <div class="tile">{icon("chat")}<div>The family chat</div></div>
 <div class="tile">{icon("class")}<div>The classroom</div></div>
</div>
<div class="future">
 <p><b>Imagine</b> the same quiet check on news articles, newsletters and video captions, in any language.</p>
 <p><b>Imagine</b> a teacher preparing a lesson, a reporter on deadline, a clinic answering patients' questions, or a parent about to forward a message.</p>
 <p><b>Next:</b> one-click install from the Chrome Web Store, then other browsers.</p>
 <p><b>Next:</b> running fully on IBM Granite, behind the same swappable model layer.</p>
</div>{footer(11)}</section>''')
    # 12 Team
    s.append('''<section class="slide s10"><img src="img/s10-end.png" alt="SourceMark, the team">
<div class="thanks">Thank you</div></section>''')
    return s


def main():
    html = ("<!doctype html><html lang='en'><head><meta charset='utf-8'><title>SourceMark</title>"
            f"<style>{CSS}</style></head><body>" + "\n".join(slides()) + "</body></html>")
    (HERE / "slides.html").write_text(html, encoding="utf-8")
    from playwright.sync_api import sync_playwright
    FINAL.mkdir(parents=True, exist_ok=True)
    prev = HERE / "preview"
    prev.mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1920, "height": 1080})
        pg.goto((HERE / "slides.html").as_uri())
        pg.wait_for_load_state("networkidle")
        pg.pdf(path=str(FINAL / "slides.pdf"), width="1920px", height="1080px", print_background=True)
        pg.query_selector("div.drawing").screenshot(path=str(FINAL / "issue.png"))
        for i, el in enumerate(pg.query_selector_all("section.slide"), 1):
            el.screenshot(path=str(prev / f"slide{i:02d}.png"))
        b.close()
    print("wrote", FINAL / "slides.pdf", "and", len(list(prev.glob('*.png'))), "previews")


if __name__ == "__main__":
    main()
