# Moving the web app to TanStack Start

_Plan 23. 2026-10-06. Decided: option C of [plan 19](19-tanstack-proposal.md), agreed by Justin. This is the implementation plan, built in one change the same day. Siblings: [17](17-fast-by-default.md) (the client cache this replaces), [10](10-urls-layout-structure.md) (the addresses, which do not change)._

## Summary

The web app moves from React Router 7 in framework mode to TanStack Start, with TanStack Router for routes and TanStack Query for the data the pages share. Addresses, the API, the MCP server, OAuth, and the render origin do not change. The hand-written client cache from plan 17 goes, replaced by the router's loader cache and Query's keyed cache, with invalidation per write instead of clearing everything.

## Shape

**One Worker, as before.** The Worker's entry keeps routing `/api`, `/oauth`, `/.well-known`, `/mcp`, and the agent paths to their Hono apps and the Durable Object classes stay exported from it. Everything else goes to the Start handler. The entry runs each request inside an async-local store holding the Cloudflare env and execution context, so server code reads them without threading them through every call.

**Server functions are the bridge.** Loaders run on the client after the first page, so anything that touches the API in process runs in a server function. One file per area under `app/server/` holds them: the session, collections, items, entities, people, search, settings, auth. They call the Hono API in process with the browser's cookie, as loaders did, and set cookies on the response when the API sets them.

**Routes are files.** `app/routes/` holds one file per route, with the dotted names TanStack uses for nesting. The collection's children (the open item, select, reorder, add, share) exist twice, under `/saved` and under `/$handleAt/$slug`, as they do today. The root route renders the shell. The generated route tree is committed.

**Data lives in Query under keys.** Shared data, the viewer and the rail, the collections list, Saved's summary, has a query. Page data has a query keyed by its address. Loaders ask the query client for the data, which returns it from cache when fresh and fetches it otherwise. The item dialog reads its entity from the collection's cached data, so it opens with no call.

**Writes name what they change.** A write calls a server function, then invalidates the query keys it affects and tells the router to reload. Adding an item invalidates that collection, Saved, the collections list, and the rail. Changing a status invalidates the entity and the collection it's shown in. The old cache cleared everything.

**View transitions keep working.** The thumbnail of the item being opened or closed carries the shared name. A small store records which item is in motion, set before the navigation starts, so the name is on exactly one element in each snapshot.

**Forms become calls.** Form submissions become calls to server functions with the form's data, through one small hook that submits, invalidates, and reports errors. Sign-in keeps a plain form that posts straight to its server function, so it works before JavaScript loads. (As built 2026-11-15: without JavaScript the form posts to `/login`, which the Worker answers itself (`src/auth/loginForm.ts`) and redirects back with the result.)

## What changes for people

Nothing visible. Addresses, pages, dialogs, and the share sheet in the apps look and work the same. Pages still render on the server. Going back and forward stays instant. After a write, the pages that changed refresh and the rest stay cached.

## What goes

- The React Router packages, config, and type generation.
- The hand-written client cache (`app/lib/cache.ts`) and the dimming store's hero flag.
- Loaders that call the API directly, and the per-route `clientLoader` and `shouldRevalidate` pairs.
- Actions with string intents, replaced by typed server functions.

## Checks

- Typecheck, lint, and the test suites pass. The worker tests don't touch the web app and stay as they are.
- In the browser: sign-in, the gallery, collections, a collection with its item dialog and the view transition, Saved with its type chips, tags, select and reorder modes, share, settings, search, following, the entity page, the add flow and popover, the web share sheet's bridge.
- The budget test from plan 17 still holds, since the API didn't change.
- A production deploy, then the same pass on the live site.

## Steps

1. Install Start, Router, Query, and the SSR query integration. Replace the Vite config and the Worker entry. Get the root route and the home page rendering.
2. Server functions for every API read the pages make, and queries for them.
3. The routes, one by one: static pages, then the collections pages and their children, then people, search, following, settings, add, import, the share sheet, the lab pages.
4. The writes: the collection action, the entity actions, sign-in and sign-out, settings, person follow and friend.
5. Remove React Router and the old cache. Typecheck, lint, test, and the browser pass.
6. Deploy, pull request, merge.

## What the build settled

- **Request context.** `workers/app.ts` runs Start's handler inside an async-local store (`app/lib/cloudflare.server.ts`) holding the Worker's env, execution context, and request; `apiCall()` reads it on a page render and on a call from the browser alike.
- **Addresses as strings.** `app/lib/nav.tsx` wraps the router's Link and navigate so the pages keep passing paths with their queries, as plan 10 names them. A query on its own names the current page.
- **Writes.** `app/lib/action.tsx` turns a server function into a form and a submit; a result's `redirect` is followed, its `error` shown. Server functions take FormData and carry the collection or entity id as a field.
- **The item in motion.** `app/lib/hero.ts` records which item is opening or closing, set in the click before the navigation, so each view-transition snapshot names one element.
- **The open item reads from its list.** The dialog shows the entity and status from the list on screen, which is what refreshes after a write; the loader's copy serves an item opened by address.
- **Hydration.** Drawable previews decide from the renderer registry on both sides; the module loads on mount.

## Risks

- **Start is a release candidate.** Versions are pinned. If a bug blocks a page, that page can fall back to a client-only render while the fix lands.
- **Server functions in the Cloudflare runtime.** The async-local store for env and context relies on Node compatibility, which the Worker already enables.
- **Hydration differences.** The theme script and the shell's use of the current address are the places to watch.
