#!/bin/sh
# Copies the Safari web extension's resources into the .appex. The real ones
# come from `npm run build -w extension` (extension/dist/safari); until that
# has run, the placeholder manifest keeps the project building.
set -eu

built="$SRCROOT/../../extension/dist/safari"
placeholder="$SRCROOT/../MenagerieSafari/Placeholder"
if [ -f "$built/manifest.json" ]; then
  src="$built"
else
  src="$placeholder"
  echo "warning: extension/dist/safari is not built; bundling the placeholder manifest"
fi

dest="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
mkdir -p "$dest"
cp -R "$src"/. "$dest"/
echo "web extension resources from $src"
