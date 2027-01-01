#!/usr/bin/env bash
# Turn raw IRL footage into a web-ready MP4 for the zabbadat.com hero screen.
# No CapCut or Premiere. Uses ffmpeg, which is already on the machine.
#
# Usage:
#   tools/hero-web-edit.sh INPUT [OUTPUT] [START] [DURATION]
#
# Examples:
#   tools/hero-web-edit.sh raw/hive-rescue.mov
#   tools/hero-web-edit.sh raw/honey-harvest.mp4 promo/honey-harvest.mp4 00:00:12 45
#
# Output defaults to promo/<input-name>.mp4
# Hero playback is muted autoplay, 16:9, H.264, so the file is silent, yuv420p, and faststart.
set -euo pipefail

in=${1:-}
if [[ -z "$in" || ! -f "$in" ]]; then
  echo "Usage: $0 INPUT [OUTPUT] [START] [DURATION]" >&2
  exit 1
fi

base=$(basename "$in")
stem=${base%.*}
out=${2:-"promo/${stem}.mp4"}
start=${3:-}
duration=${4:-}

mkdir -p "$(dirname "$out")"

args=(-y -hide_banner -loglevel error)
if [[ -n "$start" ]]; then args+=(-ss "$start"); fi
args+=(-i "$in")
if [[ -n "$duration" ]]; then args+=(-t "$duration"); fi

# Scale to fit 1920x1080 without cropping the action, pad to 16:9, 30 fps, web-safe H.264.
args+=(
  -an
  -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p"
  -c:v libx264 -preset medium -crf 23 -profile:v high -level 4.1
  -movflags +faststart
  "$out"
)

ffmpeg "${args[@]}"

echo "Wrote $out"
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,avg_frame_rate,pix_fmt -show_entries format=duration,size -of default=nw=1 "$out"
