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

# AC1: fixture/ holds exactly seven files and nothing else
check '[ $(find fixture -type f | wc -l) -eq 7 ]' "AC1: exactly seven files in fixture/"
check 'test -f fixture/index.html' "AC1: fixture/index.html exists"
check 'test -f fixture/styles.css' "AC1: fixture/styles.css exists"
check 'test -f fixture/sources/coffee-news.html' "AC1: fixture/sources/coffee-news.html exists"
check 'test -f fixture/sources/coffee-abstract.html' "AC1: fixture/sources/coffee-abstract.html exists"
check 'test -f fixture/sources/sleep-report.html' "AC1: fixture/sources/sleep-report.html exists"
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
check '[ $(grep -cF '"'"'<a class="post-link" href="http://127.0.0.1:8200/coffee-news.html">News Example: coffee study</a>'"'"' fixture/index.html) -eq 1 ]' "AC3: coffee-news link appears once with 8200 URL"
check '[ $(grep -c '"'"'<a class="post-link"'"'"' fixture/index.html) -eq 5 ]' "AC3: exactly five post-link anchors"
check '! grep -qF '"'"'href="sources/'"'"' fixture/index.html' "AC3: no href=\"sources/ in index.html"

# AC4: source pages have 8100 stylesheet and back links; no ../ left
for f in fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html; do
  check 'grep -qF '"'"'href="http://127.0.0.1:8100/styles.css"'"'"" $f" "AC4: $f has 8100 stylesheet href"
  check 'grep -qF '"'"'<a class="back-link" href="http://127.0.0.1:8100/index.html">Back to the feed</a>'"'"" $f" "AC4: $f has 8100 back link"
  check '! grep -q '"'"'\.\./'"'"" $f" "AC4: $f has no ../"
done

# AC5: coffee-news.html still has the relative abstract link
check 'grep -qF '"'"'<a href="coffee-abstract.html">published in Journal Example</a>'"'"' fixture/sources/coffee-news.html' "AC5: coffee-news.html has Journal Example link"

# AC6: http:// lines in HTML pages and styles.css are only 8100/8200; no https://; no <script, <img, gradient
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/styles.css; do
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

# AC7: banner in all four HTML pages
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html; do
  check 'grep -qF '"'"'<p class="mock-banner">MOCK test page. Every post, author, article and study here is fictional.</p>'"'"" $f" "AC7: banner in $f"
  check 'grep -q '"'"'lang="en"'"'"" $f" "AC7: lang=en in $f"
done
check 'grep -qF '"'"'<title>MOCK fixture feed</title>'"'"' fixture/index.html' "AC7: title in index.html"
check 'grep -qF '"'"'<title>MOCK News Example: coffee study</title>'"'"' fixture/sources/coffee-news.html' "AC7: title in coffee-news.html"
check 'grep -qF '"'"'<title>MOCK Journal Example: abstract</title>'"'"' fixture/sources/coffee-abstract.html' "AC7: title in coffee-abstract.html"
check 'grep -qF '"'"'<title>MOCK Health Agency Example: sleep survey</title>'"'"' fixture/sources/sleep-report.html' "AC7: title in sleep-report.html"

# AC7 (from earlier): MOCK badges, article structure
check '[ $(grep -c '"'"'<article class="post"'"'"' fixture/index.html) -eq 5 ]' "AC7: exactly five article.post elements"
check 'grep -qF '"'"'<article class="post" data-post-id="p1" data-mock="true">'"'"' fixture/index.html' "AC7: p1 article present"
check 'grep -qF '"'"'<article class="post" data-post-id="p2" data-mock="true">'"'"' fixture/index.html' "AC7: p2 article present"
check 'grep -qF '"'"'<article class="post" data-post-id="p7" data-mock="true">'"'"' fixture/index.html' "AC7: p7 article present"
check 'p1l=$(grep -n '"'"'data-post-id="p1"'"'"' fixture/index.html); p1l=${p1l%%:*}; p2l=$(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html); p2l=${p2l%%:*}; [ "$p1l" -lt "$p2l" ]' "AC7: p1 before p2"
check 'p2l=$(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html); p2l=${p2l%%:*}; p7l=$(grep -n '"'"'data-post-id="p7"'"'"' fixture/index.html); p7l=${p7l%%:*}; [ "$p2l" -lt "$p7l" ]' "AC7: p2 before p7"
check '[ $(grep -c '"'"'<span class="mock-badge">MOCK</span>'"'"' fixture/index.html) -eq 5 ]' "AC7: exactly five mock-badge spans"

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

# AC9 (styles.css checks unchanged)
check 'grep -q '"'"'max-width'"'"' fixture/styles.css' "AC9: styles.css has max-width"
check '! grep -q '"'"'url('"'"' fixture/styles.css' "AC9: styles.css has no url("
check '! grep -q '"'"'@import'"'"' fixture/styles.css' "AC9: styles.css has no @import"

echo ""
echo "Results: $PASS passed, $FAIL failed"

[ "$FAIL" -eq 0 ]
