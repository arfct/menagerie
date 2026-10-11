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
  flow.ts          sign-in and sign-out through the worker, and error text
  share.ts         the share payload and the share page's messages (plans/41)
  sheet.ts         the share sheet in a frame, for the popup and the side panel
  settings.ts      what the toolbar button opens, and the right-click items; applied by the worker
  options.{html,ts}  the settings page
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

The toolbar popup is the share sheet (plans/41): the website's `/share` page in a frame, the same sheet the iOS share extension shows.

1. Signed in, the popup reads the request: one a context-menu item left with the worker, or the active page. For a page, the worker injects `content.js` (under `activeTab`) and asks it for `{url, title, description, selection, jsonld, og}`.
2. `share.ts` turns that into the bridge's version-1 payload (plans/16) with a fresh access token (`api.accessToken()`, renewed first when it is about to expire) and `capabilities: ["browse"]`: a page with what the content script read, a selection as text, a link or an image as its address.
3. The popup frames `https://menagerie.fyi/share`. The page posts `ready` to its parent; the popup answers with `{menagerieHost: {payload}}` by `postMessage`, to the site's origin only. The page takes a payload only from its parent window and only from the Menagerie extensions' origins, and `/share` may be framed by those origins alone (`frame-ancestors chrome-extension://pkhcmlkoapoebkkppeiidhnbbhdjdffl safari-web-extension:`).
4. The page exchanges the token for a session and runs the sheet: it saves to Saved, then the collection row, note, tags, and marks act on the saved item.
5. The page's messages come back the same way: `done` and `cancel` close the popup, `open` and `browse` open a tab, `signin` starts the extension's sign-in.

Context menu items on the page, a link, a selection, and an image store the request and open the popup (or, when the toolbar button opens the side panel, set the popup for that one opening). Where the browser cannot open the popup from code, the worker saves to Saved itself and flashes the badge. `Ctrl+Shift+S` (`⌘⇧S` on a Mac) opens the popup.

## Settings

The settings page (`options.html`, the extension's Options) holds two choices, kept in `storage.local` and applied by the worker on install, on startup, and on every change: what the toolbar button opens (the share sheet, or in Chrome the side panel), and whether the right-click Save items show. It lists the shortcuts, which Chrome lets people change at `chrome://extensions/shortcuts`. The popup and the side panel link to it.

## Side panel (Chrome)

The Chrome target declares `side_panel.default_path` (`sidepanel.html`) and the `sidePanel` permission; Vite builds the panel only for `--mode chrome`, so `dist/safari` has no panel and no new permission. To open the panel: ⌥⇧M (Alt+Shift+M, the `open-side-panel` command), "Open side panel" in the popup's footer, or right-click the toolbar button and choose "Open side panel". Chrome's own side panel menu lists it too. With the setting "The toolbar button opens: the side panel", the worker takes the popup off the button (`action.setPopup("")`) and turns on `openPanelOnActionClick`; the button's own menu then gains "Save this page", which opens the share sheet.

- Collections: Saved first (`GET /api/me/saved?limit=0`), then the person's own collections from `GET /api/collections`, most recently updated first. Opening one shows its first page of items (`GET /api/collections/{id}`) with title, type, and a thumbnail. The preview URL needs the bearer token, so the panel fetches it and shows a blob URL. Each item and collection links to menagerie.fyi in a new tab.
- Save: the panel shows the active tab of its window with a Save button, which opens the same share sheet as the popup (`sheet.ts`, plans/41) in the panel, for that tab. Done returns to Save and reloads the list and the open collection.
- Following the tab: `tabs.onActivated` and `tabs.onUpdated` feed `follow.ts`. A different page (another tab, or a new URL apart from its hash) closes a sheet open for the last one and starts over. A new title on the same page only renames it.
- Sign-in and sign-out: the panel uses the popup's path (the worker runs the OAuth flow). It watches the token key in `storage.local`, so signing in or out in the popup updates an open panel.

Permissions: the tab the person opened the panel from is readable through `activeTab` (the popup button and the toolbar menu both grant it). Following the tabs they switch to needs their URLs, which Chrome gives only with the `tabs` permission, so the Chrome manifest lists `tabs` under `optional_permissions` and the panel asks for it the first time it is looking at a tab it cannot read, from a button in the add section. Nothing is asked at install.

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
