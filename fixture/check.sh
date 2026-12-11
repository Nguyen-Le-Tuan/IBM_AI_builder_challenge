#!/bin/sh
# check.sh — POSIX sh test for the fixture feed (run from repo root)
# Uses only: test, grep, find, wc, ls
# Prints one line per check starting with "ok" or "FAIL"; exits non-zero on any failure.

PASS=0
FAIL=0

check() {
  if eval "$1"; then
    echo "ok  $2"
    PASS=$((PASS + 1))
  else
    echo "FAIL $2"
    FAIL=$((FAIL + 1))
  fi
}

# AC1: fixture/ holds exactly thirteen files and nothing else
check '[ $(find fixture -type f | wc -l) -eq 13 ]' "AC1: exactly thirteen files in fixture/"
check 'test -f fixture/rerender.html' "AC1: fixture/rerender.html exists"
check 'test -f fixture/index.html' "AC1: fixture/index.html exists"
check 'test -f fixture/styles.css' "AC1: fixture/styles.css exists"
check 'test -f fixture/sources/coffee-news.html' "AC1: fixture/sources/coffee-news.html exists"
check 'test -f fixture/sources/coffee-abstract.html' "AC1: fixture/sources/coffee-abstract.html exists"
check 'test -f fixture/sources/sleep-report.html' "AC1: fixture/sources/sleep-report.html exists"
check 'test -f fixture/sources/walking-study.html' "AC1: fixture/sources/walking-study.html exists"
check 'test -f fixture/sources/brain-cleaning-news.html' "AC1: fixture/sources/brain-cleaning-news.html exists"
check 'test -f fixture/sources/brain-cleaning-mice.html' "AC1: fixture/sources/brain-cleaning-mice.html exists"
check 'test -f fixture/sources/brain-cleaning-trial.html' "AC1: fixture/sources/brain-cleaning-trial.html exists"
check 'test -f fixture/check.sh' "AC1: fixture/check.sh exists"
check 'test -f fixture/serve.sh' "AC1: fixture/serve.sh exists"

# AC2 (serve.sh content): two python3 http.server lines, trap, wait, no 0.0.0.0
check 'grep -qF "python3 -m http.server 8100 --bind 127.0.0.1 --directory fixture &" fixture/serve.sh' "AC2: serve.sh has 8100 server line"
check 'grep -qF "python3 -m http.server 8200 --bind 127.0.0.1 --directory fixture/sources &" fixture/serve.sh' "AC2: serve.sh has 8200 server line"
check 'grep -q "trap" fixture/serve.sh' "AC2: serve.sh has trap"
check 'grep -q "^wait" fixture/serve.sh' "AC2: serve.sh has wait"
check '! grep -q "0\.0\.0\.0" fixture/serve.sh' "AC2: serve.sh does not contain 0.0.0.0"

# AC3: post links in index.html use 8200 URLs; no href="sources/ left
check '[ $(grep -cF '"'"'<a class="post-link" href="http://127.0.0.1:8200/sleep-report.html">Health Agency Example: sleep and memory survey</a>'"'"' fixture/index.html) -eq 4 ]' "AC3: sleep-report link appears four times with 8200 URL"
check '[ $(grep -cF '"'"'<a class="post-link" href="http://127.0.0.1:8200/coffee-news.html">News Example: coffee study</a>'"'"' fixture/index.html) -eq 2 ]' "AC3: coffee-news link appears twice with 8200 URL"
check '[ $(grep -c '"'"'<a class="post-link"'"'"' fixture/index.html) -eq 10 ]' "AC3: exactly ten post-link anchors"
check '! grep -qF '"'"'href="sources/'"'"' fixture/index.html' "AC3: no href=\"sources/ in index.html"

# AC4: source pages have 8100 stylesheet and back links; no ../ left
for f in fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/sources/walking-study.html fixture/sources/nap-study.html fixture/sources/brain-cleaning-news.html fixture/sources/brain-cleaning-mice.html fixture/sources/brain-cleaning-trial.html; do
  check 'grep -qF '"'"'href="http://127.0.0.1:8100/styles.css"'"'"" $f" "AC4: $f has 8100 stylesheet href"
  check 'grep -qF '"'"'<a class="back-link" href="http://127.0.0.1:8100/index.html">Back to the feed</a>'"'"" $f" "AC4: $f has 8100 back link"
  check '! grep -q '"'"'\.\./'"'"" $f" "AC4: $f has no ../"
done

# AC5: coffee-news.html links the abstract with the MOCK DOI in its query string (T46)
check 'grep -qF '"'"'<a href="coffee-abstract.html?doi=10.5555/mock.coffee">published in Journal Example</a>'"'"' fixture/sources/coffee-news.html' "AC5: coffee-news.html has Journal Example link"

# T46: no plain abstract link; DOI appears exactly once
check '! grep -qF '"'"'href="coffee-abstract.html"'"'"' fixture/sources/coffee-news.html' "T46: coffee-news.html has no plain abstract link"
check '[ $(grep -c '"'"'10.5555/mock.coffee'"'"' fixture/sources/coffee-news.html) -eq 1 ]' "T46: the MOCK DOI appears on exactly one line of coffee-news.html"

# AC6: http:// lines in HTML pages and styles.css are only 8100/8200; no https://; no <script, <img, gradient
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/sources/walking-study.html fixture/sources/nap-study.html fixture/sources/brain-cleaning-news.html fixture/sources/brain-cleaning-mice.html fixture/sources/brain-cleaning-trial.html fixture/styles.css; do
  HTTP_LINES=$(grep -c 'http://' "$f" 2>/dev/null; true)
  KNOWN_LINES=$(grep -cE 'http://127\.0\.0\.1:(8100|8200)/' "$f" 2>/dev/null; true)
  check '[ '"$HTTP_LINES"' -eq '"$KNOWN_LINES"' ]' "AC6: all http:// lines in $f are 8100/8200"
  check '! grep -q '"'"'https://'"'"" $f" "AC6: no https:// in $f"
  check '! grep -q '"'"'<script'"'"" $f" "AC6: no <script in $f"
  check '! grep -q '"'"'<img'"'"" $f" "AC6: no <img in $f"
  check '! grep -q '"'"'gradient'"'"" $f" "AC6: no gradient in $f"
done

# AC7 (unchanged from earlier task): post texts exact
check 'grep -qF '"'"'<p class="post-text">A report says adults who slept at least seven hours scored higher on a memory test.</p>'"'"' fixture/index.html' "AC7: p1 post text exact"
check 'grep -qF '"'"'<p class="post-text">Sleeping seven hours guarantees a better memory for everyone.</p>'"'"' fixture/index.html' "AC7: p2 post text exact"
P7_TEXT='<p class="post-text">Coffee prevents Alzheimer'"'"'s, a new study shows.</p>'
check 'grep -qF "$P7_TEXT" fixture/index.html' "AC7: p7 post text exact"

# AC7: banner in all nine HTML pages
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/sources/walking-study.html fixture/sources/nap-study.html fixture/sources/brain-cleaning-news.html fixture/sources/brain-cleaning-mice.html fixture/sources/brain-cleaning-trial.html; do
  check 'grep -qF '"'"'<p class="mock-banner">MOCK test page. Every post, author, article and study here is fictional.</p>'"'"" $f" "AC7: banner in $f"
  check 'grep -q '"'"'lang="en"'"'"" $f" "AC7: lang=en in $f"
done
check 'grep -qF '"'"'<title>MOCK fixture feed</title>'"'"' fixture/index.html' "AC7: title in index.html"
check 'grep -qF '"'"'<title>MOCK News Example: coffee study</title>'"'"' fixture/sources/coffee-news.html' "AC7: title in coffee-news.html"
check 'grep -qF '"'"'<title>MOCK Journal Example: abstract</title>'"'"' fixture/sources/coffee-abstract.html' "AC7: title in coffee-abstract.html"
check 'grep -qF '"'"'<title>MOCK Health Agency Example: sleep survey</title>'"'"' fixture/sources/sleep-report.html' "AC7: title in sleep-report.html"

# AC7 (from earlier): MOCK badges, article structure
check '[ $(grep -c '"'"'<article class="post"'"'"' fixture/index.html) -eq 10 ]' "AC7: exactly ten article.post elements"
check 'grep -qF '"'"'<article class="post" data-post-id="p1" data-mock="true">'"'"' fixture/index.html' "AC7: p1 article present"
check 'grep -qF '"'"'<article class="post" data-post-id="p2" data-mock="true">'"'"' fixture/index.html' "AC7: p2 article present"
check 'grep -qF '"'"'<article class="post" data-post-id="p7" data-mock="true">'"'"' fixture/index.html' "AC7: p7 article present"
check 'p1l=$(grep -n '"'"'data-post-id="p1"'"'"' fixture/index.html); p1l=${p1l%%:*}; p2l=$(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html); p2l=${p2l%%:*}; [ "$p1l" -lt "$p2l" ]' "AC7: p1 before p2"
check 'p2l=$(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html); p2l=${p2l%%:*}; p7l=$(grep -n '"'"'data-post-id="p7"'"'"' fixture/index.html); p7l=${p7l%%:*}; [ "$p2l" -lt "$p7l" ]' "AC7: p2 before p7"
check '[ $(grep -c '"'"'<span class="mock-badge">MOCK</span>'"'"' fixture/index.html) -eq 10 ]' "AC7: exactly ten mock-badge spans"

# AC (T22): p8 and p9 article lines present exactly once each
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p8" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T22: p8 article line present once"
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p9" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T22: p9 article line present once"

# AC (T22): author names present exactly once each
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account D</span>'"'"' fixture/index.html) -eq 1 ]' "T22: Sample Account D present once"
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account E</span>'"'"' fixture/index.html) -eq 1 ]' "T22: Sample Account E present once"

# AC (T22): post order p7 before p8 before p9
check 'p7l=$(grep -nF '"'"'data-post-id="p7"'"'"' fixture/index.html); p7l=${p7l%%:*}; p8l=$(grep -nF '"'"'data-post-id="p8"'"'"' fixture/index.html); p8l=${p8l%%:*}; [ "$p7l" -lt "$p8l" ]' "T22: p7 before p8"
check 'p8l=$(grep -nF '"'"'data-post-id="p8"'"'"' fixture/index.html); p8l=${p8l%%:*}; p9l=$(grep -nF '"'"'data-post-id="p9"'"'"' fixture/index.html); p9l=${p9l%%:*}; [ "$p8l" -lt "$p9l" ]' "T22: p8 before p9"

# AC (T22): p8 four paragraph lines exact
P8_P1='<p class="post-text">I finally read the sleep survey that keeps showing up in my feed, and most posts about it leave out the important part.</p>'
P8_P2='<p class="post-text">The survey asked 1,200 adults how long they sleep and gave each of them a memory test. Those who reported sleeping at least seven hours a night scored higher than those who slept less.</p>'
P8_P3='<p class="post-text">That is all it found. The report says the survey cannot show that sleep caused the difference. People who sleep longer may differ in many other ways, and the survey did not look at any of them.</p>'
P8_P4='<p class="post-text">So please stop posting that seven hours of sleep will fix your memory. It is one survey of adults, and it describes what they reported.</p>'
check 'grep -qF "$P8_P1" fixture/index.html' "T22: p8 paragraph 1 exact"
check 'grep -qF "$P8_P2" fixture/index.html' "T22: p8 paragraph 2 exact"
check 'grep -qF "$P8_P3" fixture/index.html' "T22: p8 paragraph 3 exact"
check 'grep -qF "$P8_P4" fixture/index.html' "T22: p8 paragraph 4 exact"

# AC (T22): p8 paragraphs in order
check 'l1=$(grep -nF "$P8_P1" fixture/index.html); l1=${l1%%:*}; l2=$(grep -nF "$P8_P2" fixture/index.html); l2=${l2%%:*}; [ "$l1" -lt "$l2" ]' "T22: p8 para1 before para2"
check 'l2=$(grep -nF "$P8_P2" fixture/index.html); l2=${l2%%:*}; l3=$(grep -nF "$P8_P3" fixture/index.html); l3=${l3%%:*}; [ "$l2" -lt "$l3" ]' "T22: p8 para2 before para3"
check 'l3=$(grep -nF "$P8_P3" fixture/index.html); l3=${l3%%:*}; l4=$(grep -nF "$P8_P4" fixture/index.html); l4=${l4%%:*}; [ "$l3" -lt "$l4" ]' "T22: p8 para3 before para4"
check 'l4=$(grep -nF "$P8_P4" fixture/index.html); l4=${l4%%:*}; p9l=$(grep -nF '"'"'data-post-id="p9"'"'"' fixture/index.html); p9l=${p9l%%:*}; [ "$l4" -lt "$p9l" ]' "T22: p8 para4 before p9 article"
check 'p8l=$(grep -nF '"'"'data-post-id="p8"'"'"' fixture/index.html); p8l=${p8l%%:*}; l1=$(grep -nF "$P8_P1" fixture/index.html); l1=${l1%%:*}; [ "$p8l" -lt "$l1" ]' "T22: p8 article before p8 para1"

# AC (T22): p9 paragraph exact and after p9 article
P9_P1='<p class="post-text">Sleep seven hours and your memory improves, the survey says. It did not say seven hours works for children, and it did not say seven hours is enough for everyone.</p>'
check 'grep -qF "$P9_P1" fixture/index.html' "T22: p9 paragraph exact"
check 'p9l=$(grep -nF '"'"'data-post-id="p9"'"'"' fixture/index.html); p9l=${p9l%%:*}; p9pl=$(grep -nF "$P9_P1" fixture/index.html); p9pl=${p9pl%%:*}; [ "$p9l" -lt "$p9pl" ]' "T22: p9 article before p9 paragraph"

# AC8: publisher, headline, <time> on each source page
check 'grep -qF '"'"'<p class="source-publisher">News Example</p>'"'"' fixture/sources/coffee-news.html' "AC8: coffee-news publisher"
CN_H1='<h1>Coffee linked to lower Alzheimer'"'"'s risk in a new study</h1>'
check 'grep -qF "$CN_H1" fixture/sources/coffee-news.html' "AC8: coffee-news headline"
check 'grep -qF '"'"'<time datetime="2026-11-08">2026-11-08</time>'"'"' fixture/sources/coffee-news.html' "AC8: coffee-news time element"

check 'grep -qF '"'"'<p class="source-publisher">Journal Example</p>'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract publisher"
CA_H1='<h1>Coffee intake and Alzheimer'"'"'s-like pathology in aged mice</h1>'
check 'grep -qF "$CA_H1" fixture/sources/coffee-abstract.html' "AC8: coffee-abstract headline"
check 'grep -qF '"'"'<time datetime="2026-10-29">2026-10-29</time>'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract time element"
check 'grep -q '"'"'was associated with a lower incidence of'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract has 'was associated with a lower incidence of'"
check 'grep -q '"'"'in aged mice'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract has 'in aged mice'"

check 'grep -qF '"'"'<p class="source-publisher">Health Agency Example</p>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report publisher"
check 'grep -qF '"'"'<h1>Sleep and memory survey</h1>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report headline"
check 'grep -qF '"'"'<time datetime="2026-09-15">2026-09-15</time>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report time element"

# AC (T25): p10 article and content checks
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p10" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T25: p10 article line present once"
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account F</span>'"'"' fixture/index.html) -eq 1 ]' "T25: Sample Account F present once"

P10_P1='<p class="post-text">Good news for coffee drinkers: a new study links daily coffee to a lower risk of memory loss.</p>'
P10_P2='<p class="post-text">The study was done in aged mice, not in people. It reports an association and did not test whether coffee causes the difference.</p>'
check 'grep -qF "$P10_P1" fixture/index.html' "T25: p10 paragraph 1 exact"
check 'grep -qF "$P10_P2" fixture/index.html' "T25: p10 paragraph 2 exact"

DETAILS_LINE='<details class="post-more">'
SUMMARY_LINE='<summary>See more</summary>'
DETAILS_CLOSE='</details>'
check '[ $(grep -cF "$DETAILS_LINE" fixture/index.html) -eq 1 ]' "T25: exactly one <details class=post-more>"
check '[ $(grep -cF "$SUMMARY_LINE" fixture/index.html) -eq 1 ]' "T25: exactly one <summary>See more</summary>"
check '[ $(grep -cF "$DETAILS_CLOSE" fixture/index.html) -eq 1 ]' "T25: exactly one </details>"
check '! grep -qF '"'"'<details class="post-more" open>'"'"' fixture/index.html' "T25: no <details open> attribute (literal)"
check '! grep -q '"'"'<details[^>]*[[:space:]]open'"'"' fixture/index.html' "T25: no <details tag with open attribute"

# T25: order checks — <details> before <summary> before </details>, p1 before <details>, p2 (second para) after <details>, p9 before p10
check 'dl=$(grep -nF "$DETAILS_LINE" fixture/index.html); dl=${dl%%:*}; sl=$(grep -nF "$SUMMARY_LINE" fixture/index.html); sl=${sl%%:*}; [ "$dl" -lt "$sl" ]' "T25: <details> before <summary>"
check 'sl=$(grep -nF "$SUMMARY_LINE" fixture/index.html); sl=${sl%%:*}; dc=$(grep -nF "$DETAILS_CLOSE" fixture/index.html); dc=${dc%%:*}; [ "$sl" -lt "$dc" ]' "T25: <summary> before </details>"
check 'l=$(grep -nF "$P10_P2" fixture/index.html); l=${l%%:*}; dc=$(grep -nF "$DETAILS_CLOSE" fixture/index.html); dc=${dc%%:*}; [ "$l" -lt "$dc" ]' "T25: p10 para2 before </details>"
check 'l=$(grep -nF "$P10_P1" fixture/index.html); l=${l%%:*}; dl=$(grep -nF "$DETAILS_LINE" fixture/index.html); dl=${dl%%:*}; [ "$l" -lt "$dl" ]' "T25: p10 para1 before <details>"
check 'dl=$(grep -nF "$DETAILS_LINE" fixture/index.html); dl=${dl%%:*}; l=$(grep -nF "$P10_P2" fixture/index.html); l=${l%%:*}; [ "$dl" -lt "$l" ]' "T25: <details> before p10 para2"
check 'dc=$(grep -nF "$DETAILS_CLOSE" fixture/index.html); dc=${dc%%:*}; p10l=$(grep -nF '"'"'data-post-id="p10"'"'"' fixture/index.html); p10l=${p10l%%:*}; [ "$p10l" -lt "$dc" ]' "T25: p10 article before </details>"
check 'p9l=$(grep -nF '"'"'data-post-id="p9"'"'"' fixture/index.html); p9l=${p9l%%:*}; p10l=$(grep -nF '"'"'data-post-id="p10"'"'"' fixture/index.html); p10l=${p10l%%:*}; [ "$p9l" -lt "$p10l" ]' "T25: p9 before p10"

# T70: p12 post checks
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p12" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T70: p12 article line present once"
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account H</span>'"'"' fixture/index.html) -eq 1 ]' "T70: Sample Account H present once"
check '[ $(grep -cF '"'"'<p class="post-text">Green tea cuts the risk of heart disease in half, a new study proves.</p>'"'"' fixture/index.html) -eq 1 ]' "T70: p12 post text exact"
check '[ $(grep -cF '"'"'<a class="post-link" href="http://127.0.0.1:8200/green-tea-study.html">Health News Example: green tea study</a>'"'"' fixture/index.html) -eq 1 ]' "T70: p12 green-tea link exact"
check 'p10l=$(grep -nF '"'"'data-post-id="p10"'"'"' fixture/index.html); p10l=${p10l%%:*}; p12l=$(grep -nF '"'"'data-post-id="p12"'"'"' fixture/index.html); p12l=${p12l%%:*}; [ "$p10l" -lt "$p12l" ]' "T70: p12 after p10"
check '! test -f fixture/sources/green-tea-study.html' "T70: fixture/sources/green-tea-study.html does not exist"

# T72: p13 post and walking-study.html checks
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p13" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T72: p13 article line present once"
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account I</span>'"'"' fixture/index.html) -eq 1 ]' "T72: Sample Account I present once"
check '[ $(grep -cF '"'"'  <p class="post-text">Walking ten minutes a day cuts the risk of heart disease by 70 percent, a new study found.</p>'"'"' fixture/index.html) -eq 1 ]' "T72: p13 post text exact"
check '[ $(grep -cF '"'"'  <a class="post-link" href="http://127.0.0.1:8200/walking-study.html">Journal Example: walking study</a>'"'"' fixture/index.html) -eq 1 ]' "T72: p13 walking link exact"
check 'p12l=$(grep -nF '"'"'data-post-id="p12"'"'"' fixture/index.html); p12l=${p12l%%:*}; p13l=$(grep -nF '"'"'data-post-id="p13"'"'"' fixture/index.html); p13l=${p13l%%:*}; [ "$p12l" -lt "$p13l" ]' "T72: p13 after p12"
check '[ $(grep -cxF '"'"'<title>MOCK Journal Example: walking study</title>'"'"' fixture/sources/walking-study.html) -eq 1 ]' "T72: walking-study.html title exact"
check '[ $(grep -cxF '"'"'<p class="source-text">In a study of 4,000 adults followed for five years, those who walked at least ten minutes a day had a 7 percent lower risk of heart disease than those who did not.</p>'"'"' fixture/sources/walking-study.html) -eq 1 ]' "T72: walking-study.html first source-text exact"
check '[ $(grep -cxF '"'"'<p class="source-publisher">Journal Example</p>'"'"' fixture/sources/walking-study.html) -eq 1 ]' "T72: walking-study.html publisher exact"
check '[ $(grep -cxF '"'"'<h1>Daily walking and heart disease</h1>'"'"' fixture/sources/walking-study.html) -eq 1 ]' "T72: walking-study.html h1 exact"
check '[ $(grep -cxF '"'"'<time datetime="2026-10-05">2026-10-05</time>'"'"' fixture/sources/walking-study.html) -eq 1 ]' "T72: walking-study.html time exact"

# T25: styles.css new selectors
check 'grep -qF '"'"'.post-more {'"'"' fixture/styles.css' "T25: styles.css has .post-more {"
check 'grep -qF '"'"'.post-more summary {'"'"' fixture/styles.css' "T25: styles.css has .post-more summary {"
check 'grep -qF '"'"'.post-more .post-text {'"'"' fixture/styles.css' "T25: styles.css has .post-more .post-text {"

# AC9 (styles.css checks unchanged)
check 'grep -q '"'"'max-width'"'"' fixture/styles.css' "AC9: styles.css has max-width"
check '! grep -q '"'"'url('"'"' fixture/styles.css' "AC9: styles.css has no url("
check '! grep -q '"'"'@import'"'"' fixture/styles.css' "AC9: styles.css has no @import"

# AC (T35): rerender.html
# AC: line count exactly 38
check '[ $(wc -l < fixture/rerender.html) -eq 39 ]' "T35: rerender.html has 39 lines"

# AC: exact line content checks (whole-line, one occurrence each)
RR_L1='<!doctype html>'
RR_L2='<html lang="en">'
RR_L3='<head>'
RR_L4='<meta charset="utf-8">'
RR_L5='<title>MOCK fixture: re-rendered post</title>'
RR_L6='<link rel="stylesheet" href="styles.css">'
RR_L7='</head>'
RR_L8='<body>'
RR_L9='<p class="mock-banner">MOCK test page. Every post, author, article and study here is fictional.</p>'
RR_L10='<main class="feed">'
RR_L11='<article class="post" data-post-id="p11" data-mock="true">'
RR_L12='  <header class="post-header"><span class="post-author">Sample Account G</span> <span class="mock-badge">MOCK</span></header>'
RR_L13='  <div class="post-body" data-state="short"><p class="post-text">Good news for coffee drinkers: a new study links daily coffee to a lower risk of memory loss.</p></div>'
RR_L14='  <button type="button" class="post-expand">See more</button>'
RR_L15='  <a class="post-link" href="http://127.0.0.1:8200/coffee-news.html">News Example: coffee study</a>'
RR_L16='</article>'
RR_L17='</main>'
RR_L18='<script>'
RR_L19='  // MOCK: when the post expands, its text is rendered again from scratch, as feeds built with React do.'
RR_L20='  // The old text nodes are removed and new ones take their place. No network request.'
RR_L21='  var FIRST = "Good news for coffee drinkers: a new study links daily coffee to a lower risk of memory loss.";'
RR_L22='  var SECOND = "The study was done in aged mice, not in people. It reports an association and did not test whether coffee causes the difference.";'
RR_L23='  var body = document.querySelector(".post-body");'
RR_L24='  var expand = document.querySelector(".post-expand");'
RR_L25='  expand.addEventListener("click", function () {'
RR_L26='    var first = document.createElement("p");'
RR_L27='    first.className = "post-text";'
RR_L28='    first.textContent = FIRST;'
RR_L29='    var second = document.createElement("p");'
RR_L30='    second.className = "post-text";'
RR_L31='    second.textContent = SECOND;'
RR_L32='    body.replaceChildren(first, second);'
RR_L33='    body.setAttribute("data-state", "full");'
RR_L34='    expand.remove();'
RR_L35='  });'
RR_L36='</script>'
RR_L37='</body>'
RR_L38='</html>'

check '[ $(grep -cxF "$RR_L1" fixture/rerender.html) -eq 1 ]' "T35: RR_L1 exact once"
check '[ $(grep -cxF "$RR_L2" fixture/rerender.html) -eq 1 ]' "T35: RR_L2 exact once"
check '[ $(grep -cxF "$RR_L3" fixture/rerender.html) -eq 1 ]' "T35: RR_L3 exact once"
check '[ $(grep -cxF "$RR_L4" fixture/rerender.html) -eq 1 ]' "T35: RR_L4 exact once"
check '[ $(grep -cxF "$RR_L5" fixture/rerender.html) -eq 1 ]' "T35: RR_L5 exact once"
check '[ $(grep -cxF "$RR_L6" fixture/rerender.html) -eq 1 ]' "T35: RR_L6 exact once"
check '[ $(grep -cxF "$RR_L7" fixture/rerender.html) -eq 1 ]' "T35: RR_L7 exact once"
check '[ $(grep -cxF "$RR_L8" fixture/rerender.html) -eq 1 ]' "T35: RR_L8 exact once"
check '[ $(grep -cxF "$RR_L9" fixture/rerender.html) -eq 1 ]' "T35: RR_L9 exact once"
check '[ $(grep -cxF "$RR_L10" fixture/rerender.html) -eq 1 ]' "T35: RR_L10 exact once"
check '[ $(grep -cxF "$RR_L11" fixture/rerender.html) -eq 1 ]' "T35: RR_L11 exact once"
check '[ $(grep -cxF "$RR_L12" fixture/rerender.html) -eq 1 ]' "T35: RR_L12 exact once"
check '[ $(grep -cxF "$RR_L13" fixture/rerender.html) -eq 1 ]' "T35: RR_L13 exact once"
check '[ $(grep -cxF "$RR_L14" fixture/rerender.html) -eq 1 ]' "T35: RR_L14 exact once"
check '[ $(grep -cxF "$RR_L15" fixture/rerender.html) -eq 1 ]' "T35: RR_L15 exact once"
check '[ $(grep -cxF "$RR_L16" fixture/rerender.html) -eq 1 ]' "T35: RR_L16 exact once"
check '[ $(grep -cxF "$RR_L17" fixture/rerender.html) -eq 1 ]' "T35: RR_L17 exact once"
check '[ $(grep -cxF "$RR_L18" fixture/rerender.html) -eq 1 ]' "T35: RR_L18 exact once"
check '[ $(grep -cxF "$RR_L19" fixture/rerender.html) -eq 1 ]' "T35: RR_L19 exact once"
check '[ $(grep -cxF "$RR_L20" fixture/rerender.html) -eq 1 ]' "T35: RR_L20 exact once"
check '[ $(grep -cxF "$RR_L21" fixture/rerender.html) -eq 1 ]' "T35: RR_L21 exact once"
check '[ $(grep -cxF "$RR_L22" fixture/rerender.html) -eq 1 ]' "T35: RR_L22 exact once"
check '[ $(grep -cxF "$RR_L23" fixture/rerender.html) -eq 1 ]' "T35: RR_L23 exact once"
check '[ $(grep -cxF "$RR_L24" fixture/rerender.html) -eq 1 ]' "T35: RR_L24 exact once"
check '[ $(grep -cxF "$RR_L25" fixture/rerender.html) -eq 1 ]' "T35: RR_L25 exact once"
check '[ $(grep -cxF "$RR_L26" fixture/rerender.html) -eq 1 ]' "T35: RR_L26 exact once"
check '[ $(grep -cxF "$RR_L27" fixture/rerender.html) -eq 1 ]' "T35: RR_L27 exact once"
check '[ $(grep -cxF "$RR_L28" fixture/rerender.html) -eq 1 ]' "T35: RR_L28 exact once"
check '[ $(grep -cxF "$RR_L29" fixture/rerender.html) -eq 1 ]' "T35: RR_L29 exact once"
check '[ $(grep -cxF "$RR_L30" fixture/rerender.html) -eq 1 ]' "T35: RR_L30 exact once"
check '[ $(grep -cxF "$RR_L31" fixture/rerender.html) -eq 1 ]' "T35: RR_L31 exact once"
check '[ $(grep -cxF "$RR_L32" fixture/rerender.html) -eq 1 ]' "T35: RR_L32 exact once"
check '[ $(grep -cxF "$RR_L33" fixture/rerender.html) -eq 1 ]' "T35: RR_L33 exact once"
check '[ $(grep -cxF "$RR_L34" fixture/rerender.html) -eq 1 ]' "T35: RR_L34 exact once"
check '[ $(grep -cxF "$RR_L35" fixture/rerender.html) -eq 1 ]' "T35: RR_L35 exact once"
check '[ $(grep -cxF "$RR_L36" fixture/rerender.html) -eq 1 ]' "T35: RR_L36 exact once"
check '[ $(grep -cxF "$RR_L37" fixture/rerender.html) -eq 1 ]' "T35: RR_L37 exact once"
check '[ $(grep -cxF "$RR_L38" fixture/rerender.html) -eq 1 ]' "T35: RR_L38 exact once"

# AC: </main> comes before <script> (line order)
check 'ml=$(grep -nF "$RR_L17" fixture/rerender.html); ml=${ml%%:*}; sl=$(grep -nF "$RR_L18" fixture/rerender.html); sl=${sl%%:*}; [ "$ml" -lt "$sl" ]' "T35: </main> before <script>"

# AC: order of key script lines
check 'l=$(grep -nF "$RR_L31" fixture/rerender.html); l=${l%%:*}; l2=$(grep -nF "$RR_L32" fixture/rerender.html); l2=${l2%%:*}; [ "$l" -lt "$l2" ]' "T35: second.textContent before replaceChildren"
check 'l=$(grep -nF "$RR_L32" fixture/rerender.html); l=${l%%:*}; l2=$(grep -nF "$RR_L34" fixture/rerender.html); l2=${l2%%:*}; [ "$l" -lt "$l2" ]' "T35: replaceChildren before expand.remove()"

# AC: exactly one <script> line, exactly one </script> line
check '[ $(grep -cxF "<script>" fixture/rerender.html) -eq 1 ]' "T35: exactly one <script> line"
check '[ $(grep -cxF "</script>" fixture/rerender.html) -eq 1 ]' "T35: exactly one </script> line"

# AC: no <script src=...
check '! grep -q '"'"'<script[^>]*src='"'"' fixture/rerender.html' "T35: no <script src= in rerender.html"

# AC: forbidden strings absent
for BANNED in fetch XMLHttpRequest WebSocket innerHTML localStorage sessionStorage indexedDB; do
  check '! grep -q '"'"''"$BANNED"''"'"' fixture/rerender.html' "T35: no $BANNED in rerender.html"
done
check '! grep -q '"'"'eval('"'"' fixture/rerender.html' "T35: no eval( in rerender.html"
check '! grep -q '"'"'<img'"'"' fixture/rerender.html' "T35: no <img in rerender.html"
check '! grep -q '"'"'gradient'"'"' fixture/rerender.html' "T35: no gradient in rerender.html"
check '! grep -q '"'"'https://'"'"' fixture/rerender.html' "T35: no https:// in rerender.html"
check '! grep -q '"'"'import'"'"' fixture/rerender.html' "T35: no import in rerender.html"

# AC: every http:// line contains 8200
HTTP_LINES_RR=$(grep -c 'http://' fixture/rerender.html 2>/dev/null; true)
KNOWN_LINES_RR=$(grep -c 'http://127\.0\.0\.1:8200/' fixture/rerender.html 2>/dev/null; true)
check '[ '"$HTTP_LINES_RR"' -eq '"$KNOWN_LINES_RR"' ]' "T35: all http:// lines in rerender.html are 8200"

# AC: index.html does not contain rerender.html, still has no <script
check '! grep -q '"'"'rerender\.html'"'"' fixture/index.html' "T35: index.html does not reference rerender.html"
check '! grep -q '"'"'<script'"'"' fixture/index.html' "T35: index.html still has no <script"

# T65: each of the ten fixture pages declares an empty icon (no favicon.ico request)
for f in fixture/index.html fixture/rerender.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/sources/walking-study.html fixture/sources/nap-study.html fixture/sources/brain-cleaning-news.html fixture/sources/brain-cleaning-mice.html fixture/sources/brain-cleaning-trial.html; do
  check '[ $(grep -cxF '"'"'<link rel="icon" href="data:,">'"'"' '"$f"') -eq 1 ]' "T65: $f has exactly one whole line <link rel=\"icon\" href=\"data:,\">"
  check '[ $(grep -cF '"'"'rel="icon"'"'"' '"$f"') -eq 1 ]' "T65: $f has exactly one line containing rel=\"icon\""
  check 'ssl=$(grep -nF '"'"'rel="stylesheet"'"'"' '"$f"'); ssl=${ssl%%:*}; il=$(grep -nxF '"'"'<link rel="icon" href="data:,">'"'"' '"$f"'); il=${il%%:*}; hl=$(grep -nxF '"'"'</head>'"'"' '"$f"'); hl=${hl%%:*}; [ "$ssl" -lt "$il" ] && [ "$il" -lt "$hl" ]' "T65: $f icon line is after stylesheet and before </head>"
done

# Night branch 2026-12-01 (written by Claude): p14 and nap-study.html, for a "Time mismatch" finding
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p14" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "p14: article line present once"
check '[ $(grep -cF '"'"'  <p class="post-text">A brand-new study shows that a short nap improves memory.</p>'"'"' fixture/index.html) -eq 1 ]' "p14: post text exact"
check '[ $(grep -cF '"'"'  <a class="post-link" href="http://127.0.0.1:8200/nap-study.html">Journal Example: nap study</a>'"'"' fixture/index.html) -eq 1 ]' "p14: nap link exact"
check 'test -f fixture/sources/nap-study.html' "p14: fixture/sources/nap-study.html exists"
check '[ $(grep -cxF '"'"'<time datetime="2023-03-14">2023-03-14</time>'"'"' fixture/sources/nap-study.html) -eq 1 ]' "p14: nap-study.html is dated 2023-03-14"
check '[ $(grep -cxF '"'"'<title>MOCK Journal Example: nap study</title>'"'"' fixture/sources/nap-study.html) -eq 1 ]' "p14: nap-study.html title exact"

# T78: p15 and the brain-cleaning pages, for the hop-2 scene of the real-page test (D-037)
check '[ $(grep -cF '"'"'<article class="post" data-post-id="p15" data-mock="true">'"'"' fixture/index.html) -eq 1 ]' "T78: p15 article line present once"
check '[ $(grep -cF '"'"'<span class="post-author">Sample Account K</span>'"'"' fixture/index.html) -eq 1 ]' "T78: Sample Account K present once"
check '[ $(grep -cF '"'"'  <p class="post-text">A nightly treatment boosts the cleaning system of your brain, and it works in people.</p>'"'"' fixture/index.html) -eq 1 ]' "T78: p15 post text exact"
check '[ $(grep -cF '"'"'  <a class="post-link" href="http://127.0.0.1:8200/brain-cleaning-news.html">University Example: brain cleaning news</a>'"'"' fixture/index.html) -eq 1 ]' "T78: p15 news link exact"
check 'p14l=$(grep -nF '"'"'data-post-id="p14"'"'"' fixture/index.html); p14l=${p14l%%:*}; p15l=$(grep -nF '"'"'data-post-id="p15"'"'"' fixture/index.html); p15l=${p15l%%:*}; [ "$p14l" -lt "$p15l" ]' "T78: p15 after p14"
check '[ $(grep -cxF '"'"'<title>MOCK University Example: brain cleaning news</title>'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html title exact"
check '[ $(grep -cxF '"'"'<p class="source-publisher">University Example</p>'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html publisher exact"
check '[ $(grep -cxF '"'"'<h1>A nightly treatment speeds up the cleaning system of the brain in healthy adults</h1>'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html h1 exact"
check '[ $(grep -cxF '"'"'<time datetime="2026-11-20">2026-11-20</time>'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html time exact"
NEWS_MICE='<p class="source-text"><a href="brain-cleaning-mice.html?doi=10.5555/mock.cleaning.mice">Previous studies in mice</a> showed that the treatment sped up the cleaning system of the brain during sleep.</p>'
NEWS_TRIAL='<p class="source-text"><a href="brain-cleaning-trial.html?doi=10.5555/mock.cleaning.trial">Research article in Journal Example</a></p>'
check '[ $(grep -cxF "$NEWS_MICE" fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html mice link line exact"
check '[ $(grep -cxF "$NEWS_TRIAL" fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: brain-cleaning-news.html trial link line exact"
check 'ml=$(grep -nxF "$NEWS_MICE" fixture/sources/brain-cleaning-news.html); ml=${ml%%:*}; tl=$(grep -nxF "$NEWS_TRIAL" fixture/sources/brain-cleaning-news.html); tl=${tl%%:*}; [ "$ml" -lt "$tl" ]' "T78: the mice link comes before the trial link"
check '[ $(grep -c '"'"'10.5555/mock.cleaning.mice'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: the mice DOI appears on exactly one line of brain-cleaning-news.html"
check '[ $(grep -c '"'"'10.5555/mock.cleaning.trial'"'"' fixture/sources/brain-cleaning-news.html) -eq 1 ]' "T78: the trial DOI appears on exactly one line of brain-cleaning-news.html"
check '[ $(grep -cxF '"'"'<title>MOCK Journal Example: brain cleaning in mice</title>'"'"' fixture/sources/brain-cleaning-mice.html) -eq 1 ]' "T78: brain-cleaning-mice.html title exact"
check '[ $(grep -cxF '"'"'<time datetime="2024-02-06">2024-02-06</time>'"'"' fixture/sources/brain-cleaning-mice.html) -eq 1 ]' "T78: brain-cleaning-mice.html time exact"
check '[ $(grep -cxF '"'"'<p class="source-text">In a study of 40 mice, the treatment sped up the flow of fluid that clears waste from the brain during sleep.</p>'"'"' fixture/sources/brain-cleaning-mice.html) -eq 1 ]' "T78: brain-cleaning-mice.html first source-text exact"
check '[ $(grep -cxF '"'"'<title>MOCK Journal Example: brain cleaning trial</title>'"'"' fixture/sources/brain-cleaning-trial.html) -eq 1 ]' "T78: brain-cleaning-trial.html title exact"
check '[ $(grep -cxF '"'"'<time datetime="2026-11-18">2026-11-18</time>'"'"' fixture/sources/brain-cleaning-trial.html) -eq 1 ]' "T78: brain-cleaning-trial.html time exact"
check '[ $(grep -cxF '"'"'<p class="source-text">In a trial of 29 healthy adult volunteers, the fluid that clears waste from the brain moved faster during a night of sleep with the treatment than during a night without it.</p>'"'"' fixture/sources/brain-cleaning-trial.html) -eq 1 ]' "T78: brain-cleaning-trial.html first source-text exact"

echo ""
echo "Results: $PASS passed, $FAIL failed"

[ "$FAIL" -eq 0 ]
