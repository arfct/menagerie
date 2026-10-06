#!/bin/sh
# Copies the built Chrome extension to Dropbox, unpacked and as a zip, so a
# person can load it from there. Run after `npm run build`.
set -e
cd "$(dirname "$0")/.."
version=$(node -p "require('./targets/chrome/manifest.json').version")
dest="${MENAGERIE_DROPBOX:-$HOME/Library/CloudStorage/Dropbox/Menagerie}"
mkdir -p "$dest"
rm -rf "$dest/menagerie-chrome"
cp -R dist/chrome "$dest/menagerie-chrome"
rm -f "$dest"/menagerie-chrome-*.zip
(cd "$dest" && zip -qr "menagerie-chrome-$version.zip" menagerie-chrome)
echo "$dest ($version)"
