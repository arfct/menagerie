# apple

The iOS app and its two extensions, generated with XcodeGen from `Menagerie/project.yml` (the `.xcodeproj` is not committed). Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md). The app reads a person's collections in native screens ([plans/76-native-apps.md](../plans/76-native-apps.md)), signs in, and gives the extensions a token to share. Adding a thing is the website's sheet, through the share extension.

| Target | Kind | Bundle id |
| --- | --- | --- |
| `Menagerie/` | app: collections, items, search, comments and hearts; sign in, host the extensions, drain the inbox | `com.artifact.menagerie` |
| `MenagerieShare/` | share extension: the share sheet's "Save to Menagerie" | `com.artifact.menagerie.share` |
| `MenagerieSafari/` | Safari web extension host: the `extension/` build, wrapped | `com.artifact.menagerie.safari` |
| `MenagerieKit/` | Swift package: API client, OAuth, token keychain, App Group inbox, the library kept on the phone, the type catalog, the gathered view of a thing's links (plans/55) | |

Team `TVA9Z8LD95`, automatic signing, iOS 17.4, version `0.1.0` build `1` as build settings in `project.yml`. Apple builds run on Xcode Cloud (`Menagerie/ci_scripts/ci_post_clone.sh` installs XcodeGen, stamps the build number, generates) or a local Mac, never on GitHub Actions.

## Build

```
brew install xcodegen
cd apple/MenagerieKit && swift test
cd apple/Menagerie && xcodegen generate && open Menagerie.xcodeproj
```

Or without Xcode's UI:

```
cd apple/Menagerie && xcodegen generate && xcodebuild -scheme Menagerie -destination 'generic/platform=iOS Simulator' -configuration Debug build CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY=
```

The `Menagerie` scheme builds the app with both extensions embedded and runs the package's tests under its test action, which is what an Xcode Cloud workflow should point at.

To look at the screens with no account, a Debug build takes a server and a personal token from the environment, `MENAGERIE_ORIGIN` and `MENAGERIE_TOKEN` (for the simulator, `SIMCTL_CHILD_` before each name on `xcrun simctl launch`). Run `npm run dev` in `worker/`, `npx wrangler dev --port 8788` in `render/`, and `worker/scripts/seed-menagerie.mjs --dev` for something to look at. `MENAGERIE_OPEN_COLLECTION` opens a collection at launch, by id.

## The screens and the library

`LibraryView` lists collections and searches, `CollectionView` draws one as a list, a grid or a map, and `ItemScreen` shows an item with its content, links and comments. All of them draw from `Library` in MenagerieKit, one JSON file per collection in Application Support, so they open with no connection. `Library.sync` asks `GET /me/changes` what changed since its cursor and reads only those collections again; signing out deletes the lot. Hearts and comments need a connection.

`TypeCatalog.drawing(of:)` picks how a type's own content is drawn: natively for cards, places, links, text and images, and otherwise by the registry's renderer in `RendererView`, a web view on the render origin that holds no token or cookies. What that view refuses is in [renderers/src/README.md](../renderers/src/README.md), "In an app's web view". `Thumbnails.swift` draws pictures for things that have none in one hidden web view and keeps them in Caches (plans/76, "Drawn pictures"); the log category `thumbnails` has the time each took. `DesignTokens.swift` copies the colors in `worker/app/app.css`, and a test fails when they differ.

`GalleryView` is the website's Gallery: the render origin's `/gallery` page in a web view, with native cards around it and a native list of the types when the page can't be had. `Gallery.swift` in MenagerieKit holds the types' words and which class is which type; tests hold both to the website's.

## Sign-in and where the token lives

The app is the public OAuth client `https://menagerie.fyi/clients/ios.json` (`worker/src/oauth/firstparty.ts`). It opens `/oauth/authorize` in `ASWebAuthenticationSession` with PKCE S256, scope `read write:collections write:social share`, resource `https://menagerie.fyi/mcp`, and the https callback `https://menagerie.fyi/oauth/app`, a Universal Link (`applinks:menagerie.fyi`) so no other app can claim the return. If the session does not catch the return, the same URL arriving through `onOpenURL` completes the sign-in. The code is exchanged at `POST /oauth/token`; Sign out posts the refresh token to `/oauth/revoke` and clears the Keychain.

Tokens (`access` for 24 hours, `refresh` for 90 days, rotated on every refresh) are one Keychain generic-password item, service `com.artifact.menagerie`, account `oauth`, in the access group `$(AppIdentifierPrefix)com.artifact.menagerie`. All three targets list that group first in `keychain-access-groups`, so `TokenStore` writes without naming the team prefix and both extensions read what the app wrote. `AuthSession` refreshes an expired token before a call; `MenagerieAPI` retries once after a 401 and then fails with `unauthorized`. A refresh that answers `invalid_grant` clears the store, and the extensions then say "Sign in to Menagerie in the app first".

App Group `group.com.artifact.menagerie` holds the inbox: the share extension writes there, as `EntityInput` JSON, what the page could not take, and the app, on its next foreground (or on `menagerie://inbox`), posts each to `POST /api/entities` and adds it to Saved.

## The share extension

The sheet is the website's own Add flow: `ShareViewController` is a `WKWebView` of `https://menagerie.fyi/share` and nothing in the extension draws a list or calls the API ([plans/16-web-share-sheet.md](../plans/16-web-share-sheet.md)). It accepts URLs, Safari pages, text, up to ten images, and up to ten files. `Attachments.swift` collects them into the bridge payload: for a Safari page, `MenagerieShare/ExtensionPreprocessing.js` runs in the page first and returns the title, URL, JSON-LD blocks, and Open Graph tags; for a bare link (from Messages, Mail, or most apps), `LinkPage` reads the same fields itself with `PageReader` in MenagerieKit, from the phone's connection, with LinkPresentation's title as the fallback, and asks Google for a Maps or Search link the way a link preview does, so the read carries the place's photo, rating, and address (plans/38); images travel as base64 (ten at most, 20 MB each), text files as text. The token comes from the Keychain through `AuthSession`, refreshed if expired, and is only ever evaluated into the product's origin: a main-frame navigation to any other host (or a new window) is cancelled and handed to `extensionContext.open`.

The bridge, as plan 16 defines it. Host to page: `window.menagerie.receive(payload)`, evaluated on `ready` and once more after the page finishes loading, because `ready` may beat the handler; the page buffers, so a second delivery is harmless. Page to host, through `window.webkit.messageHandlers.menagerie`: `signin` opens `menagerie://signin` and completes the request, `done` completes it, `open` opens the URL and completes, `cancel` cancels, `error` shows the message with a Close button. The web view uses `WKWebsiteDataStore.default()`, so the session cookie the page sets persists across shares and most skip the token exchange.

Without a connection the sheet says so, keeps any images and text files in the App Group inbox, and the app uploads them on its next foreground. Binary files other than images (a PDF) always go to the inbox, since the bridge carries only images and text.

## The Safari extension's resources

`MenagerieSafari` is the host for the web extension built from `extension/` (`npm run build -w extension` writes `extension/dist/safari`). A post-build script, `MenagerieSafari/copy-resources.sh`, copies that directory into the `.appex` when it exists and otherwise copies `MenagerieSafari/Placeholder/` (a minimal `manifest.json` and icon), so the project builds before the extension does. `ENABLE_USER_SCRIPT_SANDBOXING` is off on that target because the script reads outside the project. The native handler answers two messages from the extension's JS: `getToken` returns the Keychain access token (refreshed if needed) and `signIn` opens the app at `menagerie://signin`.

## TestFlight

`Menagerie/scripts/testflight.sh` ships the tree from this Mac: it generates the project, builds the Safari extension's resources, archives with Xcode-managed signing, and exports with `ExportOptions.plist` (method `app-store-connect`, destination `upload`), which re-signs with the team's cloud-managed distribution certificate and uploads. The build number is minutes since 2026-01-01, so each run is newer than the last; `MARKETING_VERSION` stays in `project.yml`. `--no-upload` stops after the archive. Xcode must be signed in to the team's Apple account. The app runs on iPhone and iPad; iPad multitasking requires every orientation in `UISupportedInterfaceOrientations`, which `project.yml` lists.

The first upload needs the app record to exist in App Store Connect for `com.artifact.menagerie`; after processing, the build appears under TestFlight, and anyone on the team with a TestFlight-eligible role installs it through an internal group. Each target carries a `PrivacyInfo.xcprivacy` (user defaults and file timestamps, both for the app's own data) and `ITSAppUsesNonExemptEncryption` is false, so a build needs no export compliance answer.

## App Review

The app declares the `audio` background mode (`UIBackgroundModes` in `Menagerie/project.yml`) for one use: the guides' picture-in-picture videos. App Review asks about the mode, so every submission carries this in its review notes:

> The app's audio background mode is used only for picture in picture: the setup guides play a short silent video of their steps (pinning Menagerie in the share sheet) in a picture-in-picture window over Safari, so the steps stay visible while the person follows them. The app plays no audio.

## Icon

`Menagerie/Assets.xcassets/AppIcon.appiconset/icon-1024.png` is `brand/menagerie-icon.svg` rendered full bleed at 1024 (iOS rounds it). `brand/sync.sh` renders it with the web icons. The accent color is the icon's green, `#1f5a3f`.
