#!/usr/bin/env bash
# Offline checks of the machine: no VOICEVOX and no network (npm ci and the Chrome download of Remotion aside).
#
#   tools/check.sh [<out dir>]        (default: dist/check)
#
# 1. the code: type check (npm run check), Python compile, unit tests, channel files, every script and posting
#    caption, bash -n on the shell scripts;
# 2. each sample (scripts/mau-k13.json, scripts/mau-k14.json): a silent voice (each line as long as the usual
#    reading speed), its plan, a stills sheet <out>/<sample>/sheet.jpg and a 6-second clip with the final encode
#    <out>/<sample>/clip.mp4 (the render speed is printed);
# 3. the kit tour: one still of every shot of every scene, <out>/kit/kit.jpg.
# CHECK_QUICK=1 does only 1.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-dist/check}"
mkdir -p "$OUT"

echo "== code"
npm run --silent check
python3 -m compileall -q threed tests
python3 -m unittest discover -s tests 2>&1 | tail -n 3
python3 -m threed.channels
python3 -m threed.check scripts/*.json
for caption in captions/*.txt; do
  [[ -e "$caption" ]] && python3 -m threed.captions "$caption"
done
for file in tools/*.sh; do bash -n "$file"; done
echo "shell scripts: syntax OK"
[[ "${CHECK_QUICK:-}" == 1 ]] && { echo "quick check: OK"; exit 0; }

for sample in mau-k13 mau-k14; do
  echo "== $sample"
  work="$OUT/$sample"
  rm -rf "$work/stills"
  python3 -m threed.voice "scripts/$sample.json" "$work" --silent
  python3 -m threed.plan "scripts/$sample.json" "$work"
  node tools/render.mjs stills "$work/plan.json" "$work/stills" | tail -n 1
  python3 -m threed.sheet "$work/stills" "$work/sheet.jpg"
  node tools/render.mjs video "$work/plan.json" "$work/clip-pictures.mp4" --frames=0-179 | grep -E '^rendered'
  python3 -m threed.encode "$work/clip-pictures.mp4" "$work/voice.wav" "$work/clip.mp4"
done

echo "== kit"
rm -rf "$OUT/kit/stills"
python3 -m threed.kit "$OUT/kit"
node tools/render.mjs stills "$OUT/kit/plan.json" "$OUT/kit/stills" --at="$(cat "$OUT/kit/times.txt")" | tail -n 1
python3 -m threed.sheet "$OUT/kit/stills" "$OUT/kit/kit.jpg"
echo "offline check: OK ($OUT)"
