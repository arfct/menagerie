# extension

The browser extension: "Save to Menagerie" from the toolbar, the keyboard, and the context menu. One Manifest V3 source in TypeScript, two targets, built by Vite. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

It is a front door to the web Add flow and nothing more: sign in, turn what it was handed into candidates, save them, link to the website. No UI framework; the popup is plain DOM.

## Layout

```
src/
  config.ts        ORIGIN and the OAuth constants; the only place the product origin is named
  types.ts         Candidate, EntityInput, Collection, PageData, SaveRequest, the message unions
  platform/        one interface over chrome.* and browser.*: storage, identity, tabs, messaging, menus, action
  oauth.ts         PKCE S256, the authorize URL, code exchange, refresh with rotation, revoke
  api.ts           the three API calls with bearer auth and refresh-once-on-401 (a factory, for tests)
  tokens.ts        the token set in storage.local: {access, refresh, expires_at}
  client.ts        the api instance the popup and worker share
  candidates.ts    the local JSON-LD candidate, the link fallback, the "clear candidate" rule
  save.ts          candidates for a request, the way AddFlow.tsx finds them
  content.ts       the content script: reads the page on request; reports the OAuth code on /oauth/app
  worker.ts        the service worker: menus, sign-in, headless saves, the pending request for the popup
  popup.{html,ts,css}
targets/chrome/    manifest.json (key pinned) and icons
targets/safari/    manifest.json (no key, no identity) and icons
dist/<target>/     build output, gitignored
```

`content.ts` imports no runtime module on purpose: it is injected as a classic script, and the build fails if it ever picks up a shared chunk.

## Build

```
npm install                      # from the repo root; the extension is a workspace
npm run build -w extension       # tsc --noEmit, then dist/chrome and dist/safari
npm run dev -w extension         # watch build, Chrome target
npm run test -w extension        # vitest
npm run typecheck -w extension
npm run lint                     # the root eslint covers extension/src
```

The manifest's `version` is overwritten at build time from `package.json`, so the package version is the one version number.

Load unpacked: `chrome://extensions`, Developer mode, "Load unpacked", pick `extension/dist/chrome`. The id must read `pkhcmlkoapoebkkppeiidhnbbhdjdffl`; if it does not, the `key` in the manifest is wrong. `apple/MenagerieSafari` bundles `dist/safari`.

## What a save does

1. The popup asks the worker for the page: the worker injects `content.js` into the active tab (under `activeTab`) and asks it for `{url, title, selection, jsonld, og}`.
2. If a JSON-LD block carries a type the site handles (Recipe, Product, Place, LocalBusiness, Restaurant, Movie, Book, Event, including inside an array, a `@graph`, or `mainEntity`), the candidate is built locally, as the web does for pasted JSON, and nothing is fetched. Pages behind a login or a bot wall still resolve.
3. Otherwise `POST /api/entities/resolve` with the URL (or the selection's text). One clear candidate saves at once; several show a pick list; none saves the URL as a link.
4. `POST /api/collections/{id}/items` into Saved (`GET /api/me/saved`). The saved view links to `/e/{id}` and offers "Add to a collection…" from `GET /api/collections` (roles admin and edit).

Context menu items on the page, a link, a selection, and an image store the request and open the popup. Where the browser cannot open the popup from code, the worker saves to Saved itself and flashes the badge. `Ctrl+Shift+S` (`⌘⇧S` on a Mac) opens the popup.

## Sign-in

OAuth 2.1 with PKCE against the product Worker; the extension never sees a session cookie. `client_id` is `https://menagerie.fyi/clients/extension.json`, scopes `read write:collections`, resource `https://menagerie.fyi/mcp`. Access tokens last 24 hours and refresh in the background, a minute early or on the first 401; refresh tokens rotate and last 90 days. Sign out revokes the refresh token and clears storage.

- Chrome: `chrome.identity.launchWebAuthFlow` with the redirect `https://pkhcmlkoapoebkkppeiidhnbbhdjdffl.chromiumapp.org/oauth`. The worker runs the flow, so the popup closing does not cancel it.
- Safari (no identity API): the worker opens a tab at the authorize URL with the redirect `https://menagerie.fyi/oauth/app`, keeps the verifier and state in storage, and the content script on that page sends the code back. The worker checks the state, exchanges the code, and closes the tab.

Both redirect URIs are registered in `worker/src/oauth/firstparty.ts`.

## The pinned key

`targets/chrome/manifest.json` pins a `key` so the extension id, and with it the identity redirect URI, is the same for every unpacked and store install. The private `key.pem` is gitignored and lives in the vault; a checkout builds without it. To confirm the id from the manifest:

```
node -e 'process.stdout.write(require("./targets/chrome/manifest.json").key)' | openssl base64 -d -A | shasum -a 256 | head -c 32 | tr 0-9a-f a-p
```

## Tests

PKCE against RFC 7636's vector, the authorize URL and token forms, the JSON-LD candidate builder (arrays, `@graph`, type arrays, `mainEntity`, missing names, bad JSON), the link fallback title, the "clear candidate" rule, and the API's refresh-once-on-401 against a fake fetch.
