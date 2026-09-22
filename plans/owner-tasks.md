# Owner tasks

Things only the owner can do, collected as the steps in [07](07-implementation.md) reach them. Nothing here blocks the next step; each is done when the owner gets to it.

## Accounts and access

- [x] `npx wrangler login`: done 2026-09-22 (account Artifact).
- [x] Database `collections` (776c1fa5-bb72-499d-9671-fde74fcd6627), buckets `collections-bytes` and `collections-tiles`, migrations 0001 to 0003 applied remotely, both Workers deployed: done 2026-09-22. Product: https://collections.arfct.workers.dev. Render origin: https://collections-render.arfct.workers.dev. `SESSION_SECRET` set.
- [ ] Add the `collections.fyi` zone in the Cloudflare dashboard (Add a site, Free plan is fine for DNS) and set its two nameservers at Porkbun. The wrangler token lacks zone.create, so this is dashboard work. Then set `PUBLIC_ORIGIN` to `https://collections.fyi`, uncomment the `routes` line in `worker/wrangler.jsonc`, add the origin to `FRAME_ANCESTORS` in `render/wrangler.jsonc` (already listed), and redeploy.

## Credentials for `worker/.dev.vars` (copy from `.dev.vars.example`)

- [x] `SESSION_SECRET`: set in production 2026-09-22. For `.dev.vars` any string works.
- [ ] Google OAuth client id and secret, redirect URIs `https://collections.fyi/auth/google/callback` and `http://localhost:5173/auth/google/callback`.
- [ ] Sign in with Apple: Services ID, Team ID, Key ID, `.p8` private key.
- [ ] Resend API key, and the sending address once the domain's DNS records are added.
- [ ] Google Places API (New) key, restricted to that API.

Production copies go in with `wrangler secret put NAME` from `worker/`.

## Sign-in (step 4)

- [ ] Google: create the OAuth client in Google Cloud Console with redirect URIs `https://collections.fyi/api/auth/google/callback` and `http://localhost:5173/api/auth/google/callback`. Put id and secret in `.dev.vars`.
- [ ] Apple: create a Services ID with Sign in with Apple enabled, return URL `https://collections.fyi/api/auth/apple/callback`, and a key; put Services ID, Team ID, Key ID, and the `.p8` contents (with `\n` for newlines) in `.dev.vars`. Apple does not accept localhost return URLs; test Apple against a deployed preview.
- [ ] Resend: verify the sending domain (DNS records go in the Cloudflare zone), then put `RESEND_API_KEY` and `SEND_FROM_EMAIL` in `.dev.vars`.

## MCP (step 6)

- [ ] Connect Claude Code to the local server: copy `worker/.dev.vars.example` to `worker/.dev.vars` (it enables the localhost-only dev sign-in), run `npm run dev`, sign in at http://localhost:5173/login with any handle, create a personal access token under Settings, then `export COLLECTIONS_TOKEN=cfyi_...` and start Claude Code in this repo; `.mcp.json` points at http://localhost:5173/mcp.
- [ ] Report which protocol version Claude Code negotiates and whether it renders the `input_required` confirmation; the shape is unverified against a real host.

## Web UI (step 8)

- [ ] Open the app in a browser once: `npm run dev` in `worker/` and `npm run dev` in `render/`, sign in with the dev login, create a list, add an item, open it, and confirm the preview frame renders (the render origin must be running on port 8788). I verified the pages server-side with curl; the iframe handshake is unverified in a real browser.

## Types and map (step 9)

- [ ] Put the Google Places API (New) key in `worker/.dev.vars` as `GOOGLE_PLACES_API_KEY` and, for production, `wrangler secret put GOOGLE_PLACES_API_KEY` in `worker/`. Without it, place resolution by name or Maps URL returns no candidates; pasted JSON-LD still works.
- [ ] Decide the basemap region and upload the extract: `npx wrangler r2 bucket create collections-tiles`, then produce a PMTiles file (for example with `pmtiles extract https://build.protomaps.com/<date>.pmtiles basemap.pmtiles --bbox=<west,south,east,north>` for the regions you care about; the whole planet is over 100 GB) and upload it as `tiles/basemap.pmtiles` with `npx wrangler r2 object put collections-tiles/tiles/basemap.pmtiles --file basemap.pmtiles`. Until then the map shows pins on a plain background with a note.
- [ ] Google's Places terms allow caching Place IDs indefinitely and other fields for 30 days. Stored place entities keep name, address, coordinates, and type past that. Decide whether to refresh them on read, drop the coordinates, or accept it. This is the gray area plan 07 names.

## OAuth (step 12)

- [ ] Connect an MCP host over OAuth once deployed: point Claude Code or claude.ai connectors at `https://collections.fyi/mcp`; the host should discover `/.well-known/oauth-protected-resource`, register (by Client ID Metadata Document or RFC 7591), send you to the consent screen, and come back with a token. Report which registration path it used and whether the consent screen renders in its browser flow.

## Launch (step 13)

- [ ] OpenGraph PNGs: deploy [og-svg](https://github.com/arfct/og-svg) (its README says implementation has not started; check the repo) and set `OG_SVG_URL` in `worker/wrangler.jsonc`, or accept SVG `og:image`, which most unfurlers ignore.
- [ ] Follow `docs/deploy.md` once the account, database, buckets, zone, and secrets exist. Then run the five checks it lists.
- [ ] Set `FRAME_ANCESTORS` in `render/wrangler.jsonc` to `https://collections.fyi` and `RENDER_ORIGIN` in `worker/wrangler.jsonc` to the render Worker's workers.dev URL, or a domain if you register one.
- [ ] Webhook retries: deliveries are one attempt each with the status recorded. A retry sweep needs a Cron Trigger; decide whether to add one.
- [ ] Merge the stack, #2 through #16, in order; each is stacked on the previous. CI is green on each at the time of writing except where noted in the summary.
