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

# AC1: fixture/ holds exactly six files and nothing else
check '[ $(find fixture -type f | wc -l) -eq 6 ]' "AC1: exactly six files in fixture/"
check 'test -f fixture/index.html' "AC1: fixture/index.html exists"
check 'test -f fixture/styles.css' "AC1: fixture/styles.css exists"
check 'test -f fixture/sources/coffee-news.html' "AC1: fixture/sources/coffee-news.html exists"
check 'test -f fixture/sources/coffee-abstract.html' "AC1: fixture/sources/coffee-abstract.html exists"
check 'test -f fixture/sources/sleep-report.html' "AC1: fixture/sources/sleep-report.html exists"
check 'test -f fixture/check.sh' "AC1: fixture/check.sh exists"

# AC2: exactly three <article class="post" elements with p1, p2, p7 in order, data-mock="true", three MOCK badges
check '[ $(grep -c '"'"'<article class="post"'"'"' fixture/index.html) -eq 3 ]' "AC2: exactly three article.post elements"
check 'grep -q '"'"'<article class="post" data-post-id="p1" data-mock="true">'"'"' fixture/index.html' "AC2: p1 article present"
check 'grep -q '"'"'<article class="post" data-post-id="p2" data-mock="true">'"'"' fixture/index.html' "AC2: p2 article present"
check 'grep -q '"'"'<article class="post" data-post-id="p7" data-mock="true">'"'"' fixture/index.html' "AC2: p7 article present"
check '[ $(grep -c '"'"'<span class="mock-badge">MOCK</span>'"'"' fixture/index.html) -eq 3 ]' "AC2: exactly three mock-badge spans"
# Order check: p1 before p2 before p7 using grep line numbers
check '[ $(grep -n '"'"'data-post-id="p1"'"'"' fixture/index.html | grep -o "^[0-9]*") -lt $(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html | grep -o "^[0-9]*") ]' "AC2: p1 before p2"
check '[ $(grep -n '"'"'data-post-id="p2"'"'"' fixture/index.html | grep -o "^[0-9]*") -lt $(grep -n '"'"'data-post-id="p7"'"'"' fixture/index.html | grep -o "^[0-9]*") ]' "AC2: p2 before p7"

# AC3: exact post texts, no whitespace between tags and text
check 'grep -qF '"'"'<p class="post-text">A report says adults who slept at least seven hours scored higher on a memory test.</p>'"'"' fixture/index.html' "AC3: p1 post text exact"
check 'grep -qF '"'"'<p class="post-text">Sleeping seven hours guarantees a better memory for everyone.</p>'"'"' fixture/index.html' "AC3: p2 post text exact"
P7_TEXT='<p class="post-text">Coffee prevents Alzheimer'"'"'s, a new study shows.</p>'
check 'grep -qF "$P7_TEXT" fixture/index.html' "AC3: p7 post text exact"

# AC4: each post has exactly one <a class="post-link" with the right href+text; total=3
check '[ $(grep -cF '"'"'<a class="post-link" href="sources/sleep-report.html">Health Agency Example: sleep and memory survey</a>'"'"' fixture/index.html) -eq 2 ]' "AC4: sleep-report link appears twice (p1 and p2)"
check '[ $(grep -cF '"'"'<a class="post-link" href="sources/coffee-news.html">News Example: coffee study</a>'"'"' fixture/index.html) -eq 1 ]' "AC4: coffee-news link appears once (p7)"
check '[ $(grep -c '"'"'<a class="post-link"'"'"' fixture/index.html) -eq 3 ]' "AC4: exactly three post-link anchors"
check 'test -f fixture/sources/sleep-report.html' "AC4: sleep-report.html target exists"
check 'test -f fixture/sources/coffee-news.html' "AC4: coffee-news.html target exists"

# AC5: coffee-news.html contains the Journal Example link
check 'grep -qF '"'"'<a href="coffee-abstract.html">published in Journal Example</a>'"'"' fixture/sources/coffee-news.html' "AC5: coffee-news.html has Journal Example link"

# AC6: coffee-abstract.html contains the two required strings
check 'grep -q '"'"'was associated with a lower incidence of'"'"' fixture/sources/coffee-abstract.html' "AC6: coffee-abstract.html has 'was associated with a lower incidence of'"
check 'grep -q '"'"'in aged mice'"'"' fixture/sources/coffee-abstract.html' "AC6: coffee-abstract.html has 'in aged mice'"

# AC7: banner, <title>, lang="en" on all four HTML pages
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html; do
  check 'grep -qF '"'"'<p class="mock-banner">MOCK test page. Every post, author, article and study here is fictional.</p>'"'"" $f" "AC7: banner in $f"
  check 'grep -q '"'"'lang="en"'"'"" $f" "AC7: lang=en in $f"
done
check 'grep -qF '"'"'<title>MOCK fixture feed</title>'"'"' fixture/index.html' "AC7: title in index.html"
check 'grep -qF '"'"'<title>MOCK News Example: coffee study</title>'"'"' fixture/sources/coffee-news.html' "AC7: title in coffee-news.html"
check 'grep -qF '"'"'<title>MOCK Journal Example: abstract</title>'"'"' fixture/sources/coffee-abstract.html' "AC7: title in coffee-abstract.html"
check 'grep -qF '"'"'<title>MOCK Health Agency Example: sleep survey</title>'"'"' fixture/sources/sleep-report.html' "AC7: title in sleep-report.html"

# AC8: publisher, headline, <time>, back link on each source page
check 'grep -qF '"'"'<p class="source-publisher">News Example</p>'"'"' fixture/sources/coffee-news.html' "AC8: coffee-news publisher"
CN_H1='<h1>Coffee linked to lower Alzheimer'"'"'s risk in a new study</h1>'
check 'grep -qF "$CN_H1" fixture/sources/coffee-news.html' "AC8: coffee-news headline"
check 'grep -qF '"'"'<time datetime="2026-11-08">2026-11-08</time>'"'"' fixture/sources/coffee-news.html' "AC8: coffee-news time element"
check 'grep -qF '"'"'<a class="back-link" href="../index.html">Back to the feed</a>'"'"' fixture/sources/coffee-news.html' "AC8: coffee-news back link"

check 'grep -qF '"'"'<p class="source-publisher">Journal Example</p>'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract publisher"
CA_H1='<h1>Coffee intake and Alzheimer'"'"'s-like pathology in aged mice</h1>'
check 'grep -qF "$CA_H1" fixture/sources/coffee-abstract.html' "AC8: coffee-abstract headline"
check 'grep -qF '"'"'<time datetime="2026-10-29">2026-10-29</time>'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract time element"
check 'grep -qF '"'"'<a class="back-link" href="../index.html">Back to the feed</a>'"'"' fixture/sources/coffee-abstract.html' "AC8: coffee-abstract back link"

check 'grep -qF '"'"'<p class="source-publisher">Health Agency Example</p>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report publisher"
check 'grep -qF '"'"'<h1>Sleep and memory survey</h1>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report headline"
check 'grep -qF '"'"'<time datetime="2026-09-15">2026-09-15</time>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report time element"
check 'grep -qF '"'"'<a class="back-link" href="../index.html">Back to the feed</a>'"'"' fixture/sources/sleep-report.html' "AC8: sleep-report back link"

# AC9: no forbidden strings in the four HTML pages and styles.css
for f in fixture/index.html fixture/sources/coffee-news.html fixture/sources/coffee-abstract.html fixture/sources/sleep-report.html fixture/styles.css; do
  check '! grep -q '"'"'http://'"'"" $f" "AC9: no http:// in $f"
  check '! grep -q '"'"'https://'"'"" $f" "AC9: no https:// in $f"
  check '! grep -q '"'"'<script'"'"" $f" "AC9: no <script in $f"
  check '! grep -q '"'"'<img'"'"" $f" "AC9: no <img in $f"
  check '! grep -q '"'"'gradient'"'"" $f" "AC9: no gradient in $f"
done

# AC10: styles.css has max-width, no url(, no @import
check 'grep -q '"'"'max-width'"'"' fixture/styles.css' "AC10: styles.css has max-width"
check '! grep -q '"'"'url('"'"' fixture/styles.css' "AC10: styles.css has no url("
check '! grep -q '"'"'@import'"'"' fixture/styles.css' "AC10: styles.css has no @import"

echo ""
echo "Results: $PASS passed, $FAIL failed"

[ "$FAIL" -eq 0 ]
