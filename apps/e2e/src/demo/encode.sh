#!/bin/sh
# Encode la vidéo brute du tournage pour la landing (apps/landing/public/demo/) :
# MP4 H.264 (lu par tous les navigateurs, environ 1 Mo ; un WebM n'était pas plus léger) et
# image d'aperçu.
# Prérequis : ffmpeg (brew install ffmpeg).
set -eu
RAW=$(ls dist/demo-video/raw/*/video.webm | head -1)
OUT=apps/landing/public/demo
mkdir -p "$OUT"
# Sans les premières images (page encore blanche).
TRIM=0.6
ffmpeg -v error -y -ss "$TRIM" -i "$RAW" -an -c:v libx264 -preset slow -crf 26 \
  -pix_fmt yuv420p -movflags +faststart "$OUT/creation-site.mp4"
# Aperçu : capture de l'écran « Votre site est en ligne » faite pendant le tournage.
ffmpeg -v error -y -i dist/demo-video/poster.png -q:v 4 "$OUT/creation-site.jpg"
ls -l "$OUT"
