#!/bin/bash
# Ships the current tree to TestFlight from this Mac (plans/14): generates
# the project, archives with Xcode-managed signing, and exports straight to
# App Store Connect. The build number is minutes since 2026-01-01, so every
# run is newer than the last without a counter to commit; MARKETING_VERSION
# stays in project.yml. Needs Xcode signed in to the team's Apple account.
#
#   apple/Menagerie/scripts/testflight.sh            # archive and upload
#   apple/Menagerie/scripts/testflight.sh --no-upload  # archive only
set -eo pipefail
cd "$(dirname "$0")/.."
BUILD=$(( ($(date -u +%s) - 1767225600) / 60 ))
echo "build $BUILD"
xcodegen generate -q
if [ -d ../../extension/node_modules ] || [ -d ../../node_modules ]; then (cd ../.. && npm run build -w extension >/dev/null); fi
rm -rf build/Menagerie.xcarchive
xcodebuild archive -quiet -scheme Menagerie -destination 'generic/platform=iOS' -archivePath build/Menagerie.xcarchive \
  -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$BUILD"
echo "archived build $BUILD"
[ "$1" = "--no-upload" ] && exit 0
if ! xcodebuild -exportArchive -archivePath build/Menagerie.xcarchive -exportPath build/export \
  -exportOptionsPlist ExportOptions.plist -allowProvisioningUpdates 2>&1 | tee build/export.log | grep -v '^    export '; then
  if grep -q "Error Downloading App Information" build/export.log; then
    echo "App Store Connect has no app record for com.artifact.menagerie yet: create it at https://appstoreconnect.apple.com/apps (New App, iOS, Menagerie, that bundle id), then run this again." >&2
  fi
  exit 1
fi
echo "uploaded build $BUILD; it appears under TestFlight in App Store Connect after processing"
