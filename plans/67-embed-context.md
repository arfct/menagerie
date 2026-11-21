# Context for an embedding host

_Plan 67. 2026-11-20. Builds on [66](66-framed-by-hatch.md) (who may frame the site, and the cookies a frame needs), [41](41-unified-save.md) (the extensions' bridge) and [10](10-urls-layout-structure.md) (every page an address)._

## Why

An approved embedding host (the hosts `frameAncestors` in `worker/src/framing.ts` names, beside the extensions) shows a Menagerie page in a panel beside its chat, or in its phone app's WebView. Its page API asks three things of the page:

- **What is on screen**, as a message: the page's URL, what a person would call the view, the selected text, and the records shown, by the IDs the connector's tools take.
- **Every view an address.** The host drives the page only by the frame's URL: it opens it, reloads it at the last URL the page reported after it changed data through the connector, and puts it in its own address bar. A view that isn't in the URL is lost on each of those.
- **Sign-in inside a third-party frame.** The frame is sandboxed with scripts, forms, popups and same-origin storage, and without top-level navigation.

## What

1. **The message.** `worker/app/lib/embedContext.ts` posts `{ type: "embed:context", url, title?, selection?, items? }` (the protocol's literal type) to the host, 250 ms after the last change, each replacing the one before.
   - **Who hears it.** The framing page's origin, from `location.ancestorOrigins[0]`, else `document.referrer`, else the origin remembered for this tab in `sessionStorage` (a reload inside the frame makes the referrer our own). It must match one of the embedding hosts in `frameAncestors` (the extensions are not hosts here), read with CSP's own wildcard rules: `*.` is any subdomain, `:*` any port. It is posted to that exact origin, never `"*"`, so a page that frames ours without leave can't read the selection; the browser already refuses such a frame through `frame-ancestors`.
   - **Not framed.** The host's phone apps open the page in a WebView whose `window.parent` is the page itself, and read the message there. The page posts to its own window, at `location.origin`, only when the browser says it is an embedded WebView (Android's `; wv)`, or an iOS WebKit view without `Safari/` in its user agent) and it is not one of Menagerie's own apps (the bridge's `webkit.messageHandlers.menagerie` or `MenagerieHost`). A normal browser tab posts nothing. Posting to one's own window is harmless, since only the page's own scripts hear it, but the host's apps read the URL and selection natively anyway, so nothing is lost by staying quiet where no host can be listening.
   - **When.** The router's history (every push and replace the app makes, and back and forward), `popstate`, `hashchange`, `selectionchange`, and a page changing what it reports. History is not monkeypatched; the router's own history is subscribed to.
   - **No global.** The API's reference script exposes `window.setEmbedContext`; here the context stays inside the app. Pages report through `useEmbedContext` (2), so nothing else running in the page can set what the host is told, and nothing outside the app needs to.
   - **The bridge is untouched.** `hostBridge.ts` still takes payloads only from the extensions; the host is sent context and never handed anything back.
2. **What it says.** Each page reports `{ title, items }` with `useEmbedContext`; the deepest page wins, so the open item speaks over its collection.
   - Collection (and Saved): title is the collection's, with the tag, type or mark that narrows it (`Coffee · #espresso`); items are the collection (`collection`, its id) and then the first 19 things in the order shown, after the filter and sort and section by section when the page draws sections (`item`, the item's id). Display order, not what is in the viewport: it is what a reload at the URL shows, and scrolling sends nothing.
   - Open item: `Thing · Collection`, with `· Links` on the Links tab; items are the item (`item`), its collection (`collection`) and the thing (`entity`, which `get_entity` and `list_anchors` take). An item opened by address that isn't in the loaded list reports the thing, then the collection.
   - A thing's own page, `/e/<id>`: its title; the thing (`entity`).
   - A person: `Name (@handle)`; the person (`person`, by handle, which `get_person` takes), then the collections shown.
   - Search: `Search: <query>`; the collections, then the things found (`entity`).
   - Collections: `Collections`; the collections shown.
   - Every other page: its document title without ` · Menagerie`, and no items.

   IDs are the API's: collection and item ULIDs, which `get_collection`, `update_item` (with the collection's) and `list_comments` take; entity ULIDs; handles. Only what the page already draws for this viewer is reported.
3. **Limits.** `title` and each `name`: one line (line breaks, tabs and control characters become spaces, runs collapse), at most 200 characters, cut on a code point. `id` and `type` must match `[A-Za-z0-9_.:-]{1,100}`; an item whose id or type doesn't is dropped, not mangled. At most 20 items, duplicates dropped. `selection`: plain text, control characters other than line breaks and tabs removed, at most 2,000 characters, left out when blank. Fields hold data only; the page adds no sentences of its own.
4. **Every view an address.** Already in the URL: a collection's view, tag, sort, Saved's type and mark, the open item (`/e/<id>`), select and reorder modes, the share dialog, search's query and section, and Collections' sort. Added:
   - The item's tab: `?tab=links` (replace, so Back still leaves the item). The tab reads it on load, the dialog's previous and next keep it, and closing the item drops it. `/e/<id>` reads it the same way.
   - A collection's comment thread: `?comments=1` (replace), so a reload reopens the thread.

   Left as they are: View settings' display overrides (they last for the visit by design, plans/20), the bigger map, the "who changed what" dialog on a phone, context menus, and editing states (an edit is not a place to come back to; `?edit=1` already opens one from a menu).
5. **Links can't navigate the top.** Inside a frame (`window.parent !== window`), a click on a link to another origin, or to sign-in (`/login`, `/api/auth/…`), opens a new tab rather than navigating the frame, where most sites and both sign-in providers refuse to be framed. No page uses `target="_top"` or `window.top.location`; the renderers' `target="_top"` links run in the render origin's own frame (see Not in this plan).
6. **Signing in from the frame.** Framed and signed out, the band's Sign in, and Sign in to save on a collection or a thing, become one button:
   - When `document.hasStorageAccess` exists and says no, it reads **Use your Menagerie sign-in**, and a tap calls `document.requestStorageAccess()` from the click; granted, the page reloads with the person's session. Refused (Safari refuses a site the person hasn't used at the top level), it opens sign-in in a new tab.
   - Otherwise it reads **Sign in** and opens sign-in in a new tab.
   - When the frame gets focus back after opening sign-in, the session is read again, so where third-party cookies reach the frame (Chrome by default) the page turns signed in by itself; where they don't, the button is there for the second step.
   - Not framed, they are the links they were.
7. **No `X-Frame-Options`.** Confirmed: the Worker sends none on HTML; the document's CSP carries `frame-ancestors` (plan 66).

## Not in this plan

- The host's sandbox. `requestStorageAccess()` is refused in a sandboxed frame without `allow-storage-access-by-user-activation`, and a popup from a sandboxed frame inherits the sandbox unless the frame has `allow-popups-to-escape-sandbox`, so sign-in in the new tab would run sandboxed. Both tokens are asks for the host; until then the new tab is the way in.
- Renderer links. The renderers' outbound links say `target="_top"` inside the render frame, whose own sandbox has no `allow-top-navigation`; that is the same framed or not, and belongs to the renderers.
- Items in the viewport, and the selection's record (which item the selected text is in).
- Telling the host which tab of a thing's dialog to open other than by URL.

## Tests

`worker/tests/embed-context.test.ts`: the origin matcher against the `frameAncestors` hosts (exact, wildcard subdomains, any localhost port, refusing the extensions, look-alikes, other schemes and ports); the WebView rule; the sanitizer's one-line, length, token and selection rules; the message builder (url kept, selection left out when blank, items capped at 20, duplicates and bad tokens dropped); each page's report (collection, open item, person, search); which links open a new tab. In a browser: a page on `http://localhost:3000` frames the local dev server with the host's sandbox and logs each message, for opening a collection and an item, switching tabs, selecting text, and a reload at the reported URL; plus an outside link and Sign in opening new tabs while the frame stays, and a browser tab posting nothing. Over local http the harness (`localhost:3000`) and the dev server are the same site, so the frame is signed in by the Lax cookie and `hasStorageAccess()` says yes; the storage-access step needs https and Safari and was not exercised.
