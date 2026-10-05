# android

The Android app: a share target and a sign-in, nothing else. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md). Gradle 9.5.1, AGP 9.2.0 with built-in Kotlin 2.4.0, compileSdk 37, minSdk 31, arm64-v8a and x86_64 only.

## Modules

- `core/`: plain Kotlin/JVM, toolchain 21, no Android dependencies. `MenagerieApi` (the five calls the app makes, bearer header, refresh once on 401 then `NotSignedInException`), `OAuthFlow` (PKCE S256, the authorize URL, code exchange, refresh with rotation, revoke), `Models` (kotlinx.serialization), `Transport` (OkHttp, swapped for a fake in tests), `TokenStore` (an interface the app implements). Tests under `core/src/test` run against fixtures in `core/src/test/resources/fixtures/*.json`; no network.
- `app/`: Compose, package and application id `com.artifact.menagerie`.
  - `ShareActivity`: translucent sheet registered for `ACTION_SEND` (`text/plain`, `image/*`) and `ACTION_SEND_MULTIPLE` (`image/*`), `singleTask`, out of Recents. Text and URLs go through `POST /api/entities/resolve`; a URL nothing recognises saves as `text/uri-list`, other text as a `text/markdown` note. Images are read from the content URI and sent as `bytes_base64` in the same add-items call the web Add flow uses (20 MB cap per image). The chooser defaults to Saved (`GET /api/me/saved?limit=0`) and offers collections where the role is admin or edit (`GET /api/collections`). The save is `POST /api/collections/{id}/items`. "Open in Menagerie" opens `https://menagerie.fyi/e/{entity id}`. With no token the sheet says to sign in in the app first and offers to open it.
  - `MainActivity`: sign in, who is signed in (`GET /api/me`), open `https://menagerie.fyi/` in a Custom Tab, sign out (`POST /oauth/revoke` with the refresh token, then clear).
  - `SecureTokenStore`: `EncryptedSharedPreferences` (file `menagerie.tokens`), holding the access token (24 h), the refresh token (90 d), and the PKCE verifier and state while a sign-in is in flight. Both activities read the same file.
  - Icon: `mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` over `drawable/ic_launcher_background.xml` (`#1f5a3f`) and `drawable/ic_launcher_foreground.xml`, the glyphs from `brand/menagerie-mark.svg` with the SVG transform baked into vector groups and scaled to sit inside the 66 dp safe zone. `drawable/ic_mark.xml` is the full mark for in-app use. No raster mipmaps.
- `fastlane/`: `check`, `preview`, and `publish(track)` lanes for Google Play; the service account key is read from `keystore/play-service-account.json`.
- `keystore/`: upload key, `keystore.properties`, and the Play service account. Gitignored at the repo root; the vault holds the originals. Release signing is configured only when `keystore/keystore.properties` exists, so CI and fresh clones build an unsigned release.

## Build

The SDK path comes from `local.properties` (gitignored): `sdk.dir=/Users/<you>/Library/Android/sdk`. JDK 21.

```
cd android && ./gradlew :core:test :app:assembleDebug
```

CI runs the same two tasks on Linux. `./gradlew :app:assembleRelease` runs R8 and signs only when the keystore is present. `./gradlew :app:bundleRelease` makes the AAB fastlane uploads.

## How sign-in returns

`MainActivity` builds the authorize URL from `OAuthFlow.begin()` (client id `https://menagerie.fyi/clients/android.json`, redirect `https://menagerie.fyi/oauth/app`, scope `read write:collections`, resource `https://menagerie.fyi/mcp`, S256 challenge, a state), stores the verifier and state, and opens the URL in a Chrome Custom Tab. Consent redirects to `https://menagerie.fyi/oauth/app?code=…&state=…`, which the manifest claims as an App Link (`autoVerify`, host `menagerie.fyi`, path prefix `/oauth/app`). Because the activity is `singleTask`, the return arrives in `onNewIntent`, the Custom Tab above it is finished, the state is checked against the one stored, and the code is exchanged at `POST /oauth/token` (form-encoded: `grant_type=authorization_code`, `client_id`, `code`, `code_verifier`, `redirect_uri`).

The App Link only verifies when `https://menagerie.fyi/.well-known/assetlinks.json` lists the signing certificate. The Worker serves that file from the `ANDROID_CERT_SHA256` var (comma-separated fingerprints). Until the var holds the certificate of the build being tested, the browser shows the Worker's "Signed in" page instead of returning to the app.

## Certificate fingerprint

For a debug build:

```
keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android | grep SHA256
```

For a Play build, take the app signing certificate from the Play Console (Play re-signs the AAB), not the upload key. Put every fingerprint that should open the App Link in `ANDROID_CERT_SHA256`.
