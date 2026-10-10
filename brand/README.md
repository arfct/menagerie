# brand

Two SVG sources and `sync.sh`:

- `menagerie-logo.svg`: the logo, an upright "m." with a green m and a dark full stop. The site draws it inline (`worker/app/components/Wordmark.tsx`, `Mark`), colored by the theme so it holds in dark mode. The name itself is set as type, in upright Libre Baskerville; italic is for secondary titles.
- `menagerie-icon.svg`: the app icon, full bleed. The same glyphs in white with a bright green full stop on the brand green. The script adds rounded corners for the favicon, the manifest icons, and the extension, and shrinks the glyphs for the maskable icon. Its green is a Display P3 color, so every icon PNG holds P3 pixel values with a Display P3 profile embedded; colors the SVG gives in sRGB are converted, so they look the same.

`sync.sh` renders the web icons, favicon, and og.png in `worker/public`, the extension icons in `extension/targets/*/icons`, and the iOS app icon. Edit the SVGs here, run the script, and commit the outputs.

Android's icons are drawn by hand from the same paths: `android/app/src/main/res/drawable/ic_launcher_foreground.xml` holds the glyphs inside the adaptive icon's safe zone, and `ic_mark.xml` the rounded tile. When the icon changes, copy its two paths into both.
