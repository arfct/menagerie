# extension

The browser extension: "Save to Menagerie" from the toolbar, the keyboard, and the context menu. One Manifest V3 source in TypeScript, two targets, built by Vite. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

It is a front door to the web Add flow and nothing more: sign in, turn what it was handed into candidates, save them, link to the website. In Chrome, a side panel also lists the person's collections. No UI framework; the popup and the side panel are plain DOM.

## Layout

```
src/
  config.ts        ORIGIN and the OAuth constants; the only place the product origin is named
  types.ts         Candidate, EntityInput, Collection, PageData, SaveRequest, the message unions
  platform/        one interface over chrome.* and browser.*: storage, identity, tabs, windows, messaging, menus, action, side panel
  oauth.ts         PKCE S256, the authorize URL, code exchange, refresh with rotation, revoke
  api.ts           the API calls with bearer auth and refresh-once-on-401 (a factory, for tests)
  tokens.ts        the token set in storage.local: {access, refresh, expires_at}
  client.ts        the api instance the popup, side panel, and worker share
  candidates.ts    the local JSON-LD candidate, the link fallback, the "clear candidate" rule, type labels
  save.ts          candidates for a request, the way AddFlow.tsx finds them
  flow.ts          the save flow the popup and side panel share: read the page, find candidates, add one
  dom.ts           el(), the spinner line, the candidate card
  collections.ts   the side panel's order (Saved, then most recently updated) and its add targets
  follow.ts        the side panel's tab-following rules, free of the browser for tests
  content.ts       the content script: reads the page on request; reports the OAuth code on /oauth/app
  worker.ts        the service worker: menus, sign-in, headless saves, the pending request for the popup
  popup.{html,ts,css}
  sidepanel.{html,ts,css}   Chrome only; the CSS imports popup.css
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

## Side panel (Chrome)

The Chrome target declares `side_panel.default_path` (`sidepanel.html`) and the `sidePanel` permission; Vite builds the panel only for `--mode chrome`, so `dist/safari` has no panel and no new permission. The toolbar button still opens the popup. The extension doesn't call `setPanelBehavior`, so `openPanelOnActionClick` stays off. To open the panel, use "Open side panel" in the popup's footer, or right-click the toolbar button and choose "Open side panel". Chrome's own side panel menu lists it too.

- Collections: Saved first (`GET /api/me/saved?limit=0`), then the person's own collections from `GET /api/collections`, most recently updated first. Opening one shows its first page of items (`GET /api/collections/{id}`) with title, type, and a thumbnail. The preview URL needs the bearer token, so the panel fetches it and shows a blob URL. Each item and collection links to menagerie.fyi in a new tab.
- Add: the panel shows the active tab of its window and an "Add to" choice of Saved or a collection the person can edit. Add runs the popup's flow from `flow.ts`. The worker reads the page, a clear candidate saves at once, and several show a pick list. After a save, the panel reloads the list and the open collection.
- Following the tab: `tabs.onActivated` and `tabs.onUpdated` feed `follow.ts`. A different page (another tab, or a new URL apart from its hash) starts the add over. A new title on the same page only renames it. A change that arrives during a save waits until the save ends, and a line keeps the last save in view.
- Sign-in and sign-out: the panel uses the popup's path (the worker runs the OAuth flow). It watches the token key in `storage.local`, so signing in or out in the popup updates an open panel.

Permissions: following the tab needs the URL and title of tabs the person never invoked the extension on, so the Chrome manifest adds `tabs`. Chrome warns "Read your browsing history" at install. A side panel click doesn't grant `activeTab`. The worker can inject `content.js` only into tabs where the person used the toolbar button, a context menu item, or the shortcut. On other tabs the add sends the URL and title, and the server resolves the page itself.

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

PKCE against RFC 7636's vector, the authorize URL and token forms, the JSON-LD candidate builder (arrays, `@graph`, type arrays, `mainEntity`, missing names, bad JSON), the link fallback title, the "clear candidate" rule, type labels, the API's refresh-once-on-401 and the side panel's calls against a fake fetch, the side panel's collection order and add targets, collection URLs, and the tab-following rules (switching, navigating, retitling, other windows, changes held during a save).
