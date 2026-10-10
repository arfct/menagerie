#!/bin/sh
# Renders every platform's icons from the SVG sources here (plans/14).
# Web icons, favicon, og.png, the extension icons, and the iOS app icon come
# from worker/scripts/brand-images.mjs; Android's vector icons are committed
# under android/ and carry the same paths.
set -e
cd "$(dirname "$0")/.."
node worker/scripts/brand-images.mjs
echo "icons rendered: worker/public, extension/targets/*/icons, apple AppIcon"
