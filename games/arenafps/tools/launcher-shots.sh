#!/usr/bin/env bash
# From the repo root after a native build and an arenafps_auto cart build:
# node deps/cartwheel-engine/tools/with-gpu-suite.mjs arena-art bash games/arenafps/tools/launcher-shots.sh
# Review the actual match frames before copying the JPEGs into art/. Bot routes
# and therefore the best frame numbers can change when a map is edited.
set -eu
out="$PWD/out/arenafps-launcher"
mkdir -p "$out"
capture() {
  local file="$out/shot-$1"
  ARENA_ID=$2 ARENA_MODE=$3 ARENA_PLAYERS=$4 ARENA_BOTS=6 ARENA_RES=1920x1080 \
    CW_QUALITY=high CW_GPU=gl CW_FRAMES=$5 CW_WARMUP_SPREAD=0 \
    SDL_AUDIODRIVER=dummy SDL_VIDEODRIVER=offscreen CW_SCREENSHOT="$file.png" \
    build/native/games/arenafps/arenafps_auto
  convert "$file.png" -strip -quality 92 "$file.jpg"
}
# shot, arena, mode, players, frame
capture 1 4 0 1 390
node games/arenafps/tools/launcher-drive.mjs
convert "$out/shot-2.png" -strip -quality 92 "$out/shot-2.jpg"
capture 3 3 3 1 600
capture 4 0 0 4 610
