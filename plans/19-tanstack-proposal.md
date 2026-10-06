# Proposal: move Menagerie's web app to TanStack Start and TanStack Query

_Plan 19. 2026-10-05. Decided 2026-10-06: option C, agreed by Justin; the implementation is [plan 23](23-tanstack-implementation.md). Written as a proposal for decision. Grows out of plan 17 (`plans/17-fast-by-default.md` in the menagerie repo), which fixed the database side of speed and added a small hand-written client cache. Time to execute is not a factor in this choice._

## The decision

Menagerie's web app runs on React Router 7 in framework mode, on one Cloudflare Worker that also serves the API, the MCP server, and OAuth. This proposal is to move the web app to TanStack Start, which combines TanStack Router and TanStack Query, on the same Worker.

The recommendation is to switch. The reason is not speed today, which plan 17 already fixed. It's that TanStack gives us a real data layer instead of the one we hand-wrote, and the rest of the app is going to lean on that layer more over time.

## Where we are now

- **Routing and data:** React Router 7, framework mode. Server loaders call the API in process, and actions handle writes through forms and fetchers.
- **Size of the web app:** 28 route files, 8 with actions, about 50 form and fetcher uses across 11 files, and 19 files that call the API.
- **Caching:** a hand-written client cache of about 80 lines, built on React Router's client loaders. It remembers each page's last answer, shows it at once on return, refreshes it in the background after 5 seconds, and clears everything on any write.
- **Hosting:** one Worker on Cloudflare. D1 for data, R2 for bytes and map tiles, Durable Objects for rate limiting and live updates.

What works well: one deployable, the API as the single source of truth, in-process calls from loaders, and server-rendered pages that work before JavaScript loads.

What's weak: the cache is ours to maintain. It clears everything on every write because it has no notion of what a write affects. It doesn't share state across tabs or survive a reload. Every new feature that reads data has to remember the cache's rules.

## Options

### Option A: stay on React Router 7 and keep the hand-written cache

Nothing changes. The cache gets small fixes as needed, such as telling other tabs to clear when one tab writes.

- **For:** no migration and no new dependencies. Forms keep working without JavaScript.
- **Against:** we own a caching layer that the ecosystem has already solved. Clearing everything on each write gets more expensive as pages hold more data. React Router has no built-in client cache, so this stays our code.

### Option B: React Router 7 with TanStack Query underneath

Keep React Router for routing, rendering, and actions. Loaders read through TanStack Query, and each write clears only the query keys it affects.

- **For:** targeted invalidation, request deduplication, retries, devtools, and optional cache persistence and cross-tab sync. It can be adopted one page at a time.
- **Against:** two data systems hold overlapping copies of the same data. React Router's revalidation and Query's invalidation have to be kept in agreement by hand, which is a new class of bug. Forms and actions stay React Router's, so writes run through two models.

### Option C: TanStack Start, with TanStack Router and TanStack Query (recommended)

Replace React Router with TanStack Start. Routes use TanStack Router, which has its own stale-while-revalidate loader cache. Data that's shared across pages, like collections, Saved, and the sidebar, lives in TanStack Query under typed keys. Writes become server functions or direct API calls that invalidate the keys they touch.

- **For:**
  - **One data model.** The router's cache and Query are designed to work together. The router's docs cover handing loader caching to Query directly.
  - **Targeted invalidation.** Adding an item clears that collection, Saved, and the sidebar, not every page.
  - **Typed addresses.** Route parameters and query strings are validated and typed end to end. That suits our filters, views, and modes, which today are untyped strings.
  - **Built-in behavior we wrote by hand.** The router keeps stale data on screen while it refreshes in the background, and preloads on hover. Freshness and garbage-collection windows are settings, not code.
  - **Server functions.** Typed calls from client to server replace the stringly typed action intents in the collection page.
  - **Cloudflare is a supported target.** Start runs on Workers through the same Cloudflare Vite plugin we use today, and Cloudflare is a TanStack partner.
- **Against:**
  - **Start is a release candidate, not 1.0.** Its docs call the API feature-complete and stable but not bug-free. React Router 7 is mature.
  - **Forms without JavaScript get weaker.** React Router's forms work before hydration. Start's server functions can accept form posts, but progressive enhancement takes deliberate work per form.
  - **Every page and every write changes.** That's the 28 routes, 8 actions, and about 50 forms and fetchers. The item dialog's view transition and the nested collection routes need rebuilding.
  - **A newer, faster-moving dependency.** Upgrades need more attention than React Router's.

### Not considered further

- **React Router's React Server Components mode.** It's an unstable preview, and it changes rendering, not client caching.
- **Remix 3.** It's no longer built on React, so moving to it would mean rewriting every component.

## What doesn't change, in every option

- **The API, the MCP server, OAuth, and the spec.** These are Hono routes in the same Worker and stay as they are. Loaders, or server functions, keep calling the API in process.
- **The render origin, the renderers, and map tiles.** These are a separate Worker.
- **The native apps and browser extension.** They use the API and the web share sheet's address, not the web app's internals.
- **D1, R2, and Durable Objects.** No storage changes.

## Hosting cost

The switch doesn't meaningfully change hosting cost. Both frameworks render on the same Worker, call the same API in process, and read the same rows from D1. Static assets are free on Workers in either case.

Prices on the Workers paid plan, at $5 a month:

| Item | Included each month | Beyond that |
|---|---|---|
| Worker requests | 10 million | $0.30 per million |
| Worker CPU time | 30 million ms | $0.02 per million ms |
| Static asset requests | Unlimited | Free |
| D1 rows read | 25 billion | $0.001 per million |

The differences are in how many Worker requests a page view makes:

- **React Router today:** one data request per navigation, split per route where a route has a client loader. A collection page refresh is two or three requests. Cached return visits make none until the background refresh.
- **TanStack Start:** each server function call is its own request, so a page that loads three pieces of shared data separately makes three. Query's cache and deduplication remove most repeats, and cached navigations make none.

A rough illustration, assuming 1 million page views a month, three Worker requests and 20 ms of CPU per view:

| | Requests | CPU | Monthly cost |
|---|---|---|---|
| Either framework | 3 million, within the plan | 20 million ms, within the plan | $5 |

At 10 million page views a month on the same assumptions, the total is 30 million requests and 200 million ms of CPU. That adds about $6 in requests and $3.40 in CPU, about $14.40 a month with the base plan, for either framework. A difference of one request per page view between them would move that by about $3 a month.

Caching matters more to cost than the framework choice. Every page served from the client cache is a request and a set of D1 reads that never happen. Option C's targeted invalidation keeps more of the cache alive after each write than today's clear-everything approach, so it should lower request counts slightly over time.

## Risks and how to contain them

- **Release-candidate bugs.** Pin exact versions, keep the budget test from plan 17 as a guard on the API side, and add end-to-end tests for the main flows before switching.
- **Losing forms that work without JavaScript.** List the forms that must work before hydration, mainly sign-in, the share sheet, and add. Build those as plain form posts to server routes.
- **Rendering and hydration differences on Workers.** Prove the stack on one route first: the collection page with its item dialog and view transition, deployed to a preview Worker.
- **Cache keys drifting from the API.** Define query keys in one module, next to the spec's generated types, so each write's invalidations live in one place.

## Shape of the move

1. Stand up TanStack Start in the existing Worker beside React Router, serving one route, behind a preview address.
2. Move the collection page, the item dialog, and Saved. Define the shared query keys and their invalidations.
3. Move the remaining pages and writes. Retire the hand-written cache and React Router.
4. Remove the old routes, compare page timings and Worker request counts against today, and update plan 17.

## Asks

- **Justin:** decide between options A, B, and C.
- **Klee:** check the technical claims, especially Start's readiness on Workers, progressive enhancement with server functions, and the router-and-Query integration.

## Sources

- [TanStack Start overview](https://tanstack.com/start/latest/docs/framework/react/overview), for release-candidate status and features
- [TanStack Router data loading](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading), for loader caching, invalidation, and Query integration
- [TanStack Start hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting) and [Cloudflare partnership](https://tanstack.com/partners/cloudflare)
- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [React Router RSC framework mode preview](https://remix.run/blog/rsc-framework-mode-preview) and the [Remix blog](https://remix.run/blog), for Remix 3
