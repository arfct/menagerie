#!/bin/sh
# Renders every platform's icons from the SVG sources here (plans/14).
# Web icons, favicon, og.png, and the extension icons come from
# worker/scripts/brand-images.mjs; the Apple and Android icon sources are
# committed under apple/ and android/ and read the same mark.
set -e
cd "$(dirname "$0")/.."
node worker/scripts/brand-images.mjs
echo "icons rendered: worker/public, extension/targets/*/icons"
