# Framed by Hatch

_Plan 66. 2026-11-20. Builds on [41](41-unified-save.md) (the extensions frame the site, and the bridge listens only to them) and [13](13-editors-and-renderers.md) (the document's CSP)._

## Why

Hatch shows Menagerie pages in a frame on muse.ai and its previews. The site's `frame-ancestors` named only the Menagerie extensions, so every other frame was refused, and the session cookie was `SameSite=Lax`, so a framed page would have been signed out even where framing was allowed.

## What

1. **frame-ancestors.** The document's CSP (`worker/workers/app.ts`, built by `frameAncestors` in `worker/src/framing.ts`) names:
   - the extensions, as before: `chrome-extension://pkhcmlkoapoebkkppeiidhnbbhdjdffl` and `safari-web-extension:`;
   - Hatch's production origins: `https://muse.ai`, `https://production.museai.com`, `https://agent.meta.ai`. `www.muse.ai` only redirects, so it has no entry;
   - Hatch's PR previews: `https://*.preview.museai.com` and `https://*.preview.muse.ai`;
   - Hatch's local development: `http://localhost:*` (ports 3000 to 3005).

   The rest of the CSP is unchanged, and the site sends no `X-Frame-Options`. The sign-in pages and the types site keep their own `frame-ancestors 'none'`.
2. **Cookies a framed page needs are `SameSite=None; Secure`:** the session and each collection's link key (`lk_<id>`). On plain http (local dev) they stay `Lax`, because a browser refuses `None` without `Secure`. Apple's sign-in state cookie was already `None`.
3. **Old sessions.** A session cookie set before this plan is `Lax`, and a framed page can't see it. The first top-level page load on menagerie.fyi re-sets it as `None`, once, and sets `session_none=1` to mark it done. A sign-in sets both, and sign-out clears both. The cookie's 90-day lifetime only bounds when it is sent; the session's expiry stays in the `session` table.
4. **Writes from other sites.** `Lax` had kept another site's form or fetch from writing with the person's session. Now the Worker strips the session and link-key cookies from any `POST`, `PUT`, `PATCH` or `DELETE` whose `Sec-Fetch-Site` is `cross-site` or `same-site`, or, without that header, whose `Origin` is not the product's. The request goes on signed out. A framed Menagerie page's own requests are same-origin, so they keep the session. Requests with neither header (the apps, agents, servers) carry bearer tokens or nothing and are unaffected. Apple's sign-in callback, a cross-site post, keeps its state cookie.

## Not in this plan

- The bridge (`worker/app/lib/hostBridge.ts`) still takes payloads only from the extensions. Hatch frames pages to show them, not to hand them payloads.
- Signing in inside the frame. Google and Apple refuse to be framed; someone signed in to menagerie.fyi in the same browser is signed in inside the frame. Browsers that block third-party cookies (Safari by default, Chrome where the person has turned them off) show the framed page signed out.

## Tests

`worker/tests/framing.test.ts`: the directive's exact value; reads, same-origin and header-less writes pass while cross-site and same-site writes are caught; only `session` and `lk_*` are dropped; `None` over https and `Lax` on http; the old session re-set once, on a first-party page load over https only.
