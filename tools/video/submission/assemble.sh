#!/usr/bin/env bash
# Assemble ~/iehl-video/final/sourcemark.mp4 from voice/NN_final.wav and the clips in build/scenes.json.
# Usage: ~/iehl-video/build/assemble.sh [--out PATH] [--scenes PATH]
set -euo pipefail
export FFMPEG="${FFMPEG:-$HOME/iehl-video/build/bin/ffmpeg}"
exec python3 "$HOME/iehl-video/build/assemble.py" "$@"
