#!/bin/bash
# Cuts the walk's recording (runs.mjs --video) to the 30-second clip: usage runs-clip-cut.sh <walk>.webm <out folder>
# The segments are source seconds and a speed; they were read off one walk's log, so look at your own frames first
# (ffmpeg -i in.webm -vf fps=1/3,scale=426:-1,tile=5x7 -frames:v 1 sheet.png) and move them to fit.
set -euo pipefail
in=$1; out=$2; fc=""; cat=""; n=0
for s in "1.8 7 1" "7 19 6" "19.5 23 1" "23 33 5" "33 40 1" "40 53 8" "53.5 56 1" "74 86 1.5"; do
  set -- $s; fc+="[0:v]trim=$1:$2,setpts=(PTS-STARTPTS)/$3,fps=20[v$n];"; cat+="[v$n]"; n=$((n+1))
done
ffmpeg -v error -y -i "$in" -filter_complex "${fc}${cat}concat=n=$n:v=1:a=0,format=yuv420p[o]" -map "[o]" -c:v libx264 -crf 30 -preset slow -movflags +faststart "$out/runs-clip.mp4"
ffmpeg -v error -y -sseof -0.5 -i "$out/runs-clip.mp4" -frames:v 1 "$out/runs-clip-poster.png"
ffmpeg -v error -y -i "$out/runs-clip.mp4" -vf "fps=6,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none" "$out/runs-clip.gif"
