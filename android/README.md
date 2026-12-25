# android

The Android app: a share target, a sign-in, and an item view with its Links tab. Plans: [14](../plans/14-apps-and-extensions.md) for the app and sign-in, [16](../plans/16-web-share-sheet.md) for the share sheet, [55](../plans/55-link-previews.md) for the Links tab. Gradle 9.5.1, AGP 9.2.0 with built-in Kotlin 2.4.0, compileSdk 37, minSdk 31, arm64-v8a and x86_64 only.

## Modules

- `core/`: plain Kotlin/JVM, toolchain 21, no Android dependencies. `MenagerieApi` (the calls the app makes, bearer header, refresh once on 401 then `NotSignedInException`), `OAuthFlow` (PKCE S256, the authorize URL, code exchange, refresh with rotation, revoke), `Models` (kotlinx.serialization), `Transport` (OkHttp, swapped for a fake in tests), `TokenStore` (an interface the app implements). `Sources` (plans/55: `aggregateSources`, a port of `worker/app/lib/sources.ts` that must stay in step with it, plus the card's picture shape and site line). Tests under `core/src/test` run against fixtures in `core/src/test/resources/fixtures/*.json`; no network.
- `app/`: Compose, package and application id `com.artifact.menagerie`.
  - `ShareActivity`: the share target, registered for `ACTION_SEND` (`text/plain`, `image/*`) and `ACTION_SEND_MULTIPLE` (`image/*`), `singleTask`, out of Recents, a translucent sheet over the sharing app. It is a `WebView` host of `https://menagerie.fyi/share`, the product's own Add flow ([plans/16-web-share-sheet.md](../plans/16-web-share-sheet.md)); nothing native knows what saving means. JavaScript and DOM storage are on, cookies (first and third party) are accepted so the session cookie the page sets persists across shares, and `MenagerieHost` is the page's JavaScript interface. A progress indicator covers the page until it posts `ready`.
    - `ShareInput` parses the intent: `EXTRA_TEXT`, `EXTRA_TITLE` or `EXTRA_SUBJECT`, and the stream URIs.
    - `SharePayload` builds the version-1 payload off the main thread: `token` (from `AccessToken`, which refreshes through `OAuthFlow` when the stored one has expired), `url` when the text is one URL or `text` otherwise, `title`, `images` (base64 with `media_type` and the content resolver's display name; at most 10, 20 MB each), and `files` for `text/*` streams. No `jsonld` or `og`: a share intent carries neither.
    - Host to page: `window.menagerie.receive(payload)` through `evaluateJavascript`, sent after `onPageFinished` and again on `ready`; the page buffers, so order does not matter.
    - Page to host: `window.MenagerieHost.post(JSON.stringify(message))`, parsed into `HostMessage` and handled on the main thread. `ready` sends the payload; `signin` opens `MainActivity` and finishes; `done` and `cancel` finish; `open` starts an `ACTION_VIEW` for the URL and finishes; `error` shows the message with Close.
    - `ShareWebViewClient` keeps the view on the product origin: a link to another host opens in the browser and the navigation is cancelled, an outside frame is dropped, and a main-frame load error shows "Menagerie needs a connection" with Close.
  - `MainActivity`: sign in, who is signed in (`GET /api/me`), open `https://menagerie.fyi/` in a Custom Tab, sign out (`POST /oauth/revoke` with the refresh token, then clear).
  - `ItemActivity`: one thing, with **Details** and **Links** tabs ([plans/55](../plans/55-link-previews.md)), opened with `menagerie://e/{id}` (its own scheme: claiming `https://menagerie.fyi/e/` would send every item link on the phone to the app). Nothing in the app opens it yet; it is the view a native list will open.
    - `ItemViewModel` reads `GET /api/entities/{id}`, then `GET /api/entities/{id}/anchors`, and while that answers `syncing: true` reads again every 4 s, four reads in all, as the web does.
    - The Links tab (`ui/LinksTab.kt`): the gathered view (About, clamped to five lines until tapped and credited to its source; every rating on its own scale; the facts, each naming its source), then each link as a Messages card in a staggered grid (picture on top at 1.91:1 for wide, 4:5 or 1:1 for tall, grids whole; title and site with rating below; a link glyph when there is no picture), then Add a link. A card the viewer added has a remove button.
    - `ui/RemoteImage.kt` loads pictures at their source with OkHttp, sending the app's own user agent (Wikimedia answers 403 to OkHttp's).
    - Debug builds take `--es origin <dev server> --es token <personal access token>` extras, to read a local `npm run dev` with `adb reverse`.
  - `SecureTokenStore`: `EncryptedSharedPreferences` (file `menagerie.tokens`), holding the access token (24 h), the refresh token (90 d), and the PKCE verifier and state while a sign-in is in flight. Both activities read the same file.
  - Icon: `mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` over `drawable/ic_launcher_background.xml` (`#1f5a3f`) and `drawable/ic_launcher_foreground.xml`, the glyphs from `brand/menagerie-icon.svg` in one vector group, scaled to sit inside the 66 dp safe zone. `drawable/ic_mark.xml` is the rounded icon tile for in-app use. When the icon changes, copy its two paths into both files. No raster mipmaps.
- `fastlane/`: `check`, `preview`, and `publish(track)` lanes for Google Play; the service account key is read from `keystore/play-service-account.json`.
- `keystore/`: upload key, `keystore.properties`, and the Play service account. Gitignored at the repo root; the vault holds the originals. Release signing is configured only when `keystore/keystore.properties` exists, so CI and fresh clones build an unsigned release.

## Build

The SDK path comes from `local.properties` (gitignored): `sdk.dir=/Users/<you>/Library/Android/sdk`. JDK 21.

```
cd android && ./gradlew :core:test :app:assembleDebug
```

CI runs the same two tasks on Linux. `./gradlew :app:assembleRelease` runs R8 and signs only when the keystore is present. `./gradlew :app:bundleRelease` makes the AAB fastlane uploads.

## How sign-in returns

`MainActivity` builds the authorize URL from `OAuthFlow.begin()` (client id `https://menagerie.fyi/clients/android.json`, redirect `https://menagerie.fyi/oauth/app`, scope `read write:collections write:social share`, resource `https://menagerie.fyi/mcp`, S256 challenge, a state), stores the verifier and state, and opens the URL in a Chrome Custom Tab. Consent redirects to `https://menagerie.fyi/oauth/app?code=…&state=…`, which the manifest claims as an App Link (`autoVerify`, host `menagerie.fyi`, path prefix `/oauth/app`). Because the activity is `singleTask`, the return arrives in `onNewIntent`, the Custom Tab above it is finished, the state is checked against the one stored, and the code is exchanged at `POST /oauth/token` (form-encoded: `grant_type=authorization_code`, `client_id`, `code`, `code_verifier`, `redirect_uri`).

The App Link only verifies when `https://menagerie.fyi/.well-known/assetlinks.json` lists the signing certificate. The Worker serves that file from the `ANDROID_CERT_SHA256` var (comma-separated fingerprints). Until the var holds the certificate of the build being tested, the browser shows the Worker's "Signed in" page instead of returning to the app.

## Certificate fingerprint

For a debug build:

```
keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android | grep SHA256
```

For a Play build, take the app signing certificate from the Play Console (Play re-signs the AAB), not the upload key. Put every fingerprint that should open the App Link in `ANDROID_CERT_SHA256`.
