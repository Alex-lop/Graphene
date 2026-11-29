#!/bin/bash
# The look glitches of 29 November, shot in the preview page (Cursor Dark, reduced motion, so no card is caught mid-glide).
#   dev/process/runs/edges/shoot.sh CHECKOUT/editors/vscode OUTDIR TAG
# Run `npm run build` in CHECKOUT/editors/vscode first: the preview reads the built page. Chrome's profile lives under
# /tmp/gr-edges- and is deleted at the end. The real session's pictures come from ../real.mjs, on a scratch session.
set -o pipefail
EXT=$(cd "$1" && pwd); D=$2; T=$3; mkdir -p "$D"; P=$(mktemp -d /tmp/gr-edges-XXXX)
s() { "${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" --headless=new --disable-gpu --hide-scrollbars \
  --force-device-scale-factor=1 --allow-file-access-from-files --force-prefers-reduced-motion --user-data-dir="$P" \
  --virtual-time-budget=4000 --window-size=$2,$3 --screenshot="$D/$T-$1.png" "file://$EXT/media/preview.html?$4&theme=cursor" >/dev/null 2>&1; }
s 1-run-1440 1440 900 "fixture=run-working"
s 1-agents-1440 1440 900 "fixture=agents"
s 1-strict-1440 1440 900 "fixture=running"
s 1-plan-680 680 560 "fixture=run-plan"
s 2-review-680x560 680 560 "fixture=run-review"
s 3-run-pane-1280 1280 800 "fixture=run-working&select=r1/s2"
s 3-review-pane-1440 1440 900 "fixture=run-review&select=r1/check"
s 4-run-pane-680x310 680 310 "fixture=run-working&select=r1/s2"
s 4-agents-pane-680x260 680 260 "fixture=agents&select=s/a1"
s 5-review-pane-680x420 680 420 "fixture=run-review&select=r1/check"
for sc in plan:fixture=run-plan run:fixture=run-working review:fixture=run-review agents:fixture=agents; do
  s "look-${sc%%:*}-680" 680 560 "${sc#*:}"; s "look-${sc%%:*}-1440" 1440 900 "${sc#*:}"
done
rm -rf "$P"
