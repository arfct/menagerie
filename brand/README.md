# brand

The mark as SVG (`menagerie-mark.svg`, the rounded tile; the favicon is a copy) and `sync.sh`, which renders what is rendered: the web icons, favicon, and og.png in `worker/public`, and the extension icons in `extension/targets/*/icons`. Edit the SVG here, run the script, commit the outputs.

The native icons are sources of their own and read the same mark by hand: `apple/Menagerie/Assets.xcassets/AppIcon.appiconset` holds a 1024-pixel render with the corner radius removed (iOS rounds it), and `android/app/src/main/res/drawable/ic_launcher_foreground.xml` is the path converted to a vector drawable inside the adaptive icon's safe zone. When the mark changes, redo both; each README says how.
