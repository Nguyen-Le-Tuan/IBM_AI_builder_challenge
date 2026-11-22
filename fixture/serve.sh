#!/bin/sh
# serve.sh — start two local HTTP servers for the fixture (MOCK data).
# Everything served here is MOCK: fictional posts, authors and studies.
# Feed:    http://127.0.0.1:8100/
# Sources: http://127.0.0.1:8200/
# Run from the repo root: sh fixture/serve.sh

python3 -m http.server 8100 --bind 127.0.0.1 --directory fixture &
feed_pid=$!
python3 -m http.server 8200 --bind 127.0.0.1 --directory fixture/sources &
sources_pid=$!

trap 'kill "$feed_pid" "$sources_pid" 2>/dev/null' INT TERM EXIT

echo "Feed:    http://127.0.0.1:8100/"
echo "Sources: http://127.0.0.1:8200/"

wait
