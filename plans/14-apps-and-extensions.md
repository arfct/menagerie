# Apps and extensions: the share sheet, the browser, and the agent hosts

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the native share sheets described below were replaced by one web sheet that every client hosts ([16](16-web-share-sheet.md), [40](40-share-sheet-saved.md), [41](41-unified-save.md))._

_Amended 2026-12-25 by [76](76-native-apps.md): "The iOS app is a host, not a product" and "The Android app is a share target, not a product" are overturned by the owner's decision for proper native apps, built all at once, later; the apps stay as described below until 76 is built._

_Plan 14. 2026-10-05. Siblings: [02](02-technical.md) (API, OAuth), [06](06-agents-and-mcp.md) (MCP, scopes, Apps), [10](10-urls-layout-structure.md) (the Add flow), [13](13-editors-and-renderers.md) (renderers). Layout borrowed from [arfct/vapor](https://github.com/arfct/vapor) (agent hosts, plugin, skill, deploy config) and [arfct/shareware](https://github.com/arfct/shareware) (`apple/` and `android/` beside the web workspaces, XcodeGen, a shared kit, fastlane); the extension layout from [arfct/hourglass](https://github.com/arfct/hourglass) `web/`._

## Summary

Four new clients of the one API, none of them special: a browser extension for Chrome and Safari, an iOS app whose only jobs are the share sheet and hosting the Safari extension, an Android app whose only job is the share target, and the ChatGPT app, which is the MCP server already running plus a submission file. Each client makes the same two calls the web Add flow makes, holds an OAuth token of its own, and opens the website for everything else. The repo gains five directories (`extension/`, `apple/`, `android/`, `agents/`, `brand/`) and the web product does not change shape.

## The received design is four apps; the thesis is one Add flow with four front doors

The received view is that mobile apps and extensions are products: a native list view, offline sync, a second renderer system in Swift and Kotlin. The distillation says the website is the product and renderers are the one view layer (plan 13). The thesis: **every client here is a front door to `/add`**, so it needs sign-in, a way to turn what it was handed into candidates, a way to save them, and a link to the website. Anything beyond that is the website's job, and the website already works on a phone.

What a front door does, in order:

1. Receives a URL, text, an image, or a file from the platform (share sheet, context menu, toolbar button, `ACTION_SEND`).
2. `POST /api/entities/resolve` with `{type: "application/ld+json", hint: {url | text | body}}`, exactly as `AddFlow.tsx` does. One candidate at high confidence saves at once; several show a pick list; none saves the URL as a link (`text/uri-list`).
3. `POST /api/collections/{id}/items` with `{items: [{entity: candidate.entity_input}]}`, to Saved by default (`GET /api/me/saved` gives its id) or to a collection the person picks from `GET /api/collections`.
4. Shows "Saved" with the title and type, and a button that opens `https://menagerie.fyi/e/{id}` or the collection.

That is the whole native surface. No list view, no renderer port, no offline store. Each client is a few hundred lines on top of the platform's share plumbing.

## Decisions

### Sign-in is OAuth 2.1, and each client is a public client with a metadata document

The authorization server in `worker/src/oauth` already does PKCE S256, refresh tokens, Client ID Metadata Documents, and custom-scheme or loopback redirects (`clients.ts`). Each client gets a metadata document the Worker serves as a static JSON file:

| Client | `client_id` | `redirect_uris` |
| --- | --- | --- |
| Browser extension | `https://menagerie.fyi/clients/extension.json` | `https://<extension-id>.chromiumapp.org/oauth` (Chrome), `menagerie-safari://oauth` (Safari) |
| iOS | `https://menagerie.fyi/clients/ios.json` | `https://menagerie.fyi/oauth/app` (a Universal Link, so the callback can't be hijacked by another app) |
| Android | `https://menagerie.fyi/clients/android.json` | `https://menagerie.fyi/oauth/app` (an App Link, same reason) |

Scopes: `read` and `write:collections`. Nothing here needs `write:social` or `share`. Tokens: access 24 hours, refresh 90 days, as the server already issues. Where they live: the iOS Keychain with an access group so the share extension and the Safari extension read the app's token; Android `EncryptedSharedPreferences`; the extension's `chrome.storage.local` (Chrome encrypts the profile at rest, and the extension's origin is its own). Settings on the website lists each client with Revoke, which already works for any `oauth_token` row.

Personal access tokens are rejected for this: they can only be minted from a browser session (`me/routes.ts`, `sessionOnly`), which is right for a developer and wrong for a share sheet.

What the server adds: the three static documents, the `/oauth/app` route that completes the Universal and App Link handoff, `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` with the team id and signing certificate hashes from vars, and `/oauth/userinfo` plus `/.well-known/openid-configuration` for ChatGPT's review (vapor needed `sub` and `email`; nothing else reads them).

### The extension reads the page; the server never has to fetch it

The server's resolvers (`worker/src/resolvers`) fetch a URL and look for JSON-LD, Open Graph, or a known site. Behind a login, a paywall, or a bot wall, that fetch fails and the thing saves as a bare link. The extension's content script runs inside the page the person is looking at, so it sends what it can see: the `application/ld+json` scripts, the Open Graph tags, the selection, and the title. That goes in `hint.body` of the same resolve call. A recipe from a site that blocks crawlers resolves on the first try. This is the one capability the website cannot have and the reason the extension comes first.

The share extensions get the same treatment where the platform allows it. On iOS, `NSExtensionJavaScriptPreprocessingFile` runs a script in the Safari page before the share sheet opens (Sharecode uses it to read the title and URL); it returns the JSON-LD too. Android's share intent carries only the URL and text.

### One extension source, two browsers, built by Vite

Manifest V3 for both. `extension/src` holds the popup (sign in, candidate pick, collection pick, Saved), the service worker (token refresh, the context menu, the keyboard shortcut), the content script, and `platform/` wrapping `chrome.*` and `browser.*` behind one interface, as hourglass does. `extension/targets/chrome` and `extension/targets/safari` hold each browser's manifest and icons; a Vite `closeBundle` step copies them into `dist/<target>`. The Safari target has no `oauth2` key and uses `browser.identity` where it exists; where it doesn't (iOS Safari), the popup hands off to the app, which signs in and writes the token to the shared Keychain.

`apple/MenagerieSafari` is the Safari web extension host target. It is declared in `project.yml` as an `app-extension` of point `com.apple.Safari.web-extension` with the standard `SafariWebExtensionHandler.swift`, and its resources are a copy of `extension/dist/safari`, made by a build phase that runs `npm run build -w extension`. `safari-web-extension-converter` is run once to learn the shape, not kept as a generator.

### The iOS app is a host, not a product

`apple/Menagerie` signs in (ASWebAuthenticationSession against `/oauth/authorize`), shows the website in a `SFSafariViewController` or as a web view with the session, and exists so the two extensions have somewhere to live and a token to share. `apple/MenagerieShare` is the share extension: `NSExtensionActivationRule` accepts `public.url`, `public.plain-text`, `public.image` (max 10), and `public.file-url`; a compact sheet shows the candidate, lets the person pick a collection, saves, and offers "Open in Menagerie". The share extension talks to the API directly; it has the token from the Keychain access group. `apple/MenagerieKit` is a Swift package with the API client (three calls), the token store, and a small inbox in the App Group for the case where the extension is offline and the app finishes the save later, as shareware's `SharedInbox` does.

XcodeGen, `bundleIdPrefix: com.artifact`, team `TVA9Z8LD95`, automatic signing, iOS 17, `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` as build settings, `ci_scripts/ci_post_clone.sh` installing xcodegen for Xcode Cloud, all as shareware does. The icon is an Icon Composer bundle rendered from `brand/`.

### The Android app is a share target, not a product

`android/app` registers a translucent `ShareActivity` for `ACTION_SEND` and `ACTION_SEND_MULTIPLE` with `text/plain` and `image/*`, `launchMode="singleTask"` so a share lands in one instance (shareware's lesson). It shows the same compact sheet as iOS and saves. `MainActivity` signs in (Custom Tabs against `/oauth/authorize`, the App Link brings the code back) and opens the website. `android/core` is a plain Kotlin module with the API client and models, tested on the JVM; `android/app` holds everything that touches Android. AGP with the version catalog, `com.artifact.menagerie`, minSdk 31, signing only when `keystore/keystore.properties` exists, fastlane lanes `check`, `preview`, `publish`, all as shareware and chronograph do.

### The ChatGPT app is the MCP server plus a file, and maybe a widget

ChatGPT connects to `/mcp` over OAuth like any host (plan 06). What review needs, from vapor's submission:

- `annotations` on every tool (`tools.ts` has `readOnlyHint`, `destructiveHint`, `idempotentHint`; add `openWorldHint`).
- `_meta.securitySchemes` per tool: `[{type: "oauth2", scopes: ["read"]}]` or `write:collections`, so the host knows which tools need which consent.
- `/oauth/userinfo` returning `sub` and `email`, and OIDC discovery.
- `/.well-known/openai-apps-challenge` serving a var for domain verification.
- `agents/chatgpt/chatgpt-app-submission.json`: `app_info`, every tool with annotations and the three justifications, five test prompts, three negative prompts. Generated by `agents/chatgpt/build.mjs` from `spec/generated` so it cannot drift; a test asserts the committed file matches.

Optional and second: Apps SDK widgets. A tool result carrying `_meta["openai/outputTemplate"] = "ui://menagerie/collection"` and a `ui://` resource whose HTML loads the page-trust renderers from the render origin (plan 13) would show a collection, a map, or a set of marbles inside the chat. Plan 06 named this and left it unverified; it stays unverified until step 2 has a connector working in ChatGPT developer mode and the host's sandbox is observed with a map in it.

### The connection instructions live in one shared package

How each host connects is the same question for every Artifact product, so the answer lives in [arfct/agent-connection](https://github.com/arfct/agent-connection) (decided 2026-10-05): the host table (Claude, ChatGPT and Codex, Gemini, Cursor, VS Code, Muse, other), the per-host setup snippets, the markdown guide for `/llms.txt`, the HTML a browser sees at `/mcp`, the ChatGPT submission builder, and the `<agent-connection>` web component that renders the Settings panel. Menagerie passes its endpoints (`worker/src/agents/product.ts`) and serves `/skill.md`, `/llms.txt`, and `/openapi.yaml`. Meta's Muse has no MCP menu: it takes the MCP URL (building its own bridge) or the OpenAPI document with a personal token in its credential store, and Muse Code reads the skill; the package says so, and `agents/muse/` points at it.

### The skill is one file, linked everywhere

`agents/claude/skills/menagerie/SKILL.md` is the one copy: when to use Menagerie (saving a thing the person mentions, importing a list, ranking), the tool names, and the rule that wide-audience tools confirm. The repo root's `.claude-plugin/marketplace.json` points at `agents/claude`; `skills/menagerie` and `.agents/skills/menagerie` are symlinks to it for Gemini, Codex, Cursor, and Copilot; `gemini-extension.json` at the root names the MCP URL; the Worker serves it at `/skill.md`. A test asserts the three places that name the MCP URL agree, as vapor's `plugin-skill-sync.test.ts` does.

### Brand renders from one SVG

`brand/menagerie-icon.svg` (the app icon) and `brand/menagerie-logo.svg` (the upright "m." the site shows) are the sources, with the wordmark. `brand/sync.sh` renders the web icons already in `worker/public`, the Icon Composer layers, the Android adaptive icon layers, and the extension's four PNG sizes. The outputs are committed so a checkout builds without the script.

### What the web product gains

The Web Share Target in `manifest.webmanifest` (`share_target` posting to `/add`), which the `/add` loader already expects (`?url=`, `?title=`, `?text=`) and the manifest never declared. One line; it goes in step 0 because it is the share sheet for anyone who installed the PWA and costs nothing.

## Layout

```
extension/           Vite, MV3; src/{popup,worker,content,platform}; targets/{chrome,safari}; dist/ ignored
apple/               XcodeGen; Menagerie (app), MenagerieShare, MenagerieSafari, MenagerieKit (package)
android/             Gradle; core (JVM), app (Compose, ShareActivity), fastlane, keystore/ ignored
agents/              chatgpt/ (submission JSON, build script), claude/ (plugin, skill)
brand/               mark and wordmark SVG, sync.sh
.claude-plugin/      marketplace.json pointing at agents/claude
skills/, .agents/    symlinks to the skill
gemini-extension.json
```

Workspaces: `extension` joins the npm workspaces once it has a `package.json`; `apple` and `android` are not npm workspaces and have their own build tools. `agents` is data plus one script run by `npm run build -w spec`.

CI stays on Linux (Primer, Deployment): the existing job gains `npm run build -w extension` and its tests, and a second job runs `./gradlew :core:test :app:assembleDebug`. Apple builds run on Xcode Cloud from `ci_post_clone.sh`. Store identities: `com.artifact.menagerie` on both stores, per the Primer.

## Steps

Each step ends with an exit test and a commit; nothing deploys without a go-ahead.

### 0. Foundation on the Worker

Client metadata documents at `/clients/*.json`; `/oauth/app` for the link handoff; the two well-known app files from vars (`APPLE_TEAM_ID` exists; add `ANDROID_CERT_SHA256`); `/oauth/userinfo` and OIDC discovery; `/.well-known/openai-apps-challenge`; `securitySchemes` and `openWorldHint` on tools; `share_target` in the manifest; `brand/` with `sync.sh` rendering the existing web icons from the SVG. Exit: the OAuth test suite passes with a custom-scheme and a Universal Link redirect; `curl` of each well-known file; the PWA share sheet on Android lands on `/add` with the URL.

### 1. Browser extension, Chrome first

Scaffold with Vite and the hourglass layout. Sign-in through `chrome.identity.launchWebAuthFlow`. Content script reads JSON-LD, Open Graph, selection, title. Popup: resolve, pick, collection, Saved. Context menu on links, selection, and images. Exit: a recipe page that blocks crawlers saves as a recipe; a place page saves as a place; a page with nothing saves as a link; revoking the client in Settings makes the next save ask to sign in again. Chrome Web Store listing follows, unlisted first.

### 2. Agent hosts

`agents/chatgpt/build.mjs` and the submission file; a ChatGPT developer-mode connector completes consent and `add_item` writes a row attributed "via ChatGPT"; `agents/claude` plugin, the skill, the symlinks, `gemini-extension.json`, `/skill.md`, and the sync test. Exit: `claude plugin install` from the marketplace lists the Menagerie tools; the sync test passes; the submission JSON validates against OpenAI's schema. Submit to the directory after the exit test, on a go-ahead.

### 3. iOS

`project.yml` with the four targets; `MenagerieKit` with the client and token store and JVM-free tests against recorded fixtures in `spec/fixtures/`; the share extension; the Safari extension target wrapping `extension/dist/safari`; `ci_post_clone.sh`. Exit: share a URL from Safari to Menagerie, it appears in Saved with the right type; enable the Safari extension on iOS, save from the toolbar; sign out in the app, both extensions ask to sign in. TestFlight, then App Store, on a go-ahead.

### 4. Android

`core` and `app`; `ShareActivity`; Custom Tabs sign-in with the App Link return; fastlane. Exit: share from Chrome on Android, it appears in Saved; `:core:test` runs in CI; a release build signs when the keystore is present and stays unsigned when it is not. Play internal track, then production, with the `play-store-assets` skill for the listing.

### 5. Widgets, links, and Direct Share

Only after the four front doors ship: Apps SDK widgets from the renderers if step 2 showed the sandbox runs them; Universal Links and App Links opening `menagerie.fyi/@handle/slug` in the apps (which then show the website, so this is mostly for the OAuth return and can wait); Android Direct Share shortcuts naming the person's collections; a macOS Safari extension from the same `apple/` project.

## What was built, 2026-10-05

Steps 0 through 4 landed on one branch the same day, each as a commit with its exit tests; step 5 and the store listings remain.

- Step 0: `/clients/{extension,ios,android}.json` resolved in process by `loadClient` (`worker/src/oauth/firstparty.ts`), `/oauth/app`, OpenID discovery and `/oauth/userinfo`, the Apple and Android association files and the ChatGPT challenge behind vars, `securitySchemes` and `openWorldHint` on every tool, `share_target` in the manifest, `brand/` with the extension icons rendered from the mark. Tests in `worker/tests/apps.test.ts`.
- Step 1: `extension/`, Vite and Manifest V3, both targets, 26 tests. The content script reads JSON-LD and builds the candidate locally, as the web does for pasted JSON. Chrome signs in through its identity API; Safari through a tab that returns to `/oauth/app`, where the content script reads the code.
- Step 2: `agents/` with the one skill, the Claude plugin and marketplace, `gemini-extension.json`, `agents/chatgpt/app.json` plus the generated submission, `agents/muse/`; the Worker serves `/skill.md`, `/llms.txt`, `/openapi.yaml`, and a guide at `/mcp` for browsers; Settings has the Agents panel. The per-host instructions moved to [arfct/agent-connection](https://github.com/arfct/agent-connection). Tests in `worker/tests/agents.test.ts`.
- Step 3: `apple/` with XcodeGen, three targets, and `MenagerieKit` (17 tests). Builds for the simulator with signing off; the Safari target bundles `extension/dist/safari` when it exists.
- Step 4: `android/` with `:core` (15 JVM tests) and `:app`; `assembleDebug` and an unsigned `assembleRelease` pass.

Deviations from the plan above: images go through `add_items` with `bytes_base64`, as the web does, not a separate `create_entity` call; the extension sends `hint.url` and keeps JSON-LD for the local candidate rather than sending it as `hint.body`; the iOS token store relies on the first keychain access group in the entitlement rather than naming the team; the Android share sheet uses an empty task affinity so it opens over the sharing app.

Not yet exercised: a real sign-in and share on a device or in a browser, the Universal and App Link returns (they need the association files deployed with the team id and the certificate fingerprint `E1:6C:…:6A:E2` for the debug build), ChatGPT developer mode against production, and the store listings.

## What the org already has

Team `TVA9Z8LD95` and automatic signing; XcodeGen, Icon Composer, Xcode Cloud, fastlane, and the Play upload key conventions from shareware and chronograph; PersonalShipYard for over-the-air dev installs over Tailscale; the `play-store-assets` skill; a Chrome MV3 Vite layout in hourglass; an OAuth server, a consent page, and a Settings page listing clients, all in this repo.

## Steelman: a real native app

Lists shown natively, offline, with a Swift renderer per type, would feel better than a web view and would work on a plane. It would also be a second product with a second renderer system, the exact duplication plan 13 removed from the web. If the website on a phone is found wanting, the fix is the website (plan 09's shell is already responsive), not a port. Reopens if a renderer needs something a web view cannot do, such as a camera pipeline for a type.

## Primer notes

The Artifact Primer (`arfct/ops`, `primer/`) does not yet say how a repo holds several platforms. This repo's layout is a proposal for that guidance: `apple/`, `android/`, `extension/`, `agents/`, and `brand/` as sibling directories beside the web workspaces, each with a README naming its targets and ids; Apple builds off GitHub Actions; `com.artifact.<product>` on every store; one copy of any agent skill, symlinked. If the Primer adopts or changes it, this repo follows the Primer.

## Calibration

Certain: the four clients need only the resolve and add-items calls, because the web Add flow needs only those. Certain: OAuth with metadata documents works for native and extension clients, because `clients.ts` already accepts custom-scheme and loopback redirects and the spec requires PKCE. Gray: whether iOS Safari's extension can complete OAuth on its own or must hand off to the app; whether ChatGPT's review wants anything beyond what vapor shipped; whether the renderers run under the Apps SDK sandbox. Not confirmed: Chrome Web Store and App Store review time; whether `chrome.identity` redirect URIs are stable across unpacked installs without a pinned `key` (hourglass pins one; do the same).

## Reopens when

A client needs a fourth API call. A store rejects the host-only iOS app as too thin (Apple's guideline 4.2 is the risk; the share extension and Safari extension are the answer). ChatGPT or another host supports Apps widgets in a way a test can observe. The Primer publishes a multi-platform layout that differs from this one.

Four front doors to one Add flow, each a few hundred lines, and the website stays the product.
