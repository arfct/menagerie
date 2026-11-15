# Owner tasks

Things only the owner can do, collected as the steps in [07](07-implementation.md) reach them. Nothing here blocks the next step; each is done when the owner gets to it. Open items link their GitHub issue where one exists. Last checked against production 2026-10-16.

## Open

### Sign-in

- [ ] **Resend** (#23): verify the sending domain (its DNS records go in the `menagerie.fyi` Cloudflare zone), then set `RESEND_API_KEY` and `SEND_FROM_EMAIL` in `worker/.dev.vars` and with `wrangler secret put` in `worker/`. Until then email sign-in answers 503 and only Google signs in.
- [ ] **Sign in with Apple** (#22): create a Services ID with Sign in with Apple enabled, return URL `https://menagerie.fyi/api/auth/apple/callback`, and a key; set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` (the `.p8` contents, with `\n` for newlines). Apple does not accept localhost return URLs; test Apple against production or a deployed preview.

### Verify with a real host

- [ ] **MCP over a local server** (#27): copy `worker/.dev.vars.example` to `worker/.dev.vars` (it enables the localhost-only dev sign-in), run `npm run dev`, sign in at http://localhost:5173/login with any handle, create a personal access token under Settings, then `export MENAGERIE_TOKEN=mfyi_...` and start Claude Code in this repo; `.mcp.json` points at http://localhost:5173/mcp. Report which protocol version Claude Code negotiates and whether it renders the `input_required` confirmation.
- [ ] **MCP over OAuth**: point Claude Code or claude.ai connectors at `https://menagerie.fyi/mcp`. The host should discover `/.well-known/oauth-protected-resource` (live), register (by Client ID Metadata Document or RFC 7591), send you to the consent screen, and come back with a token. Report which registration path it used and whether the consent screen renders in its browser flow.
- [ ] **Preview frame in a browser**: create a list, add an item, open it, and confirm the preview frame from the render origin draws. The iframe handshake was verified with curl, not in a real browser.

### Hardening (#226)

- [ ] **After the deploy**: `curl -s -o /dev/null -w "%{http_code}" https://collections.arfct.workers.dev/api/health` reads 404 (`workers_dev` is off), and `curl -sI https://menagerie.fyi/ | grep -i strict-transport-security` shows the header (the Worker sends it; turning HSTS on at the zone too is optional).
- [ ] **Link keys**: run `POST /admin/backfill/link-tokens` with the `ADMIN_TOKEN` until `remaining` reads 0, so no key from before migration 0024 stays in clear. Links keep working either way.

### Decisions

- [ ] **OpenGraph PNGs** (#30): deploy [og-svg](https://github.com/arfct/og-svg) (its README says implementation has not started; check the repo) and set `OG_SVG_URL` in `worker/wrangler.jsonc`, or accept SVG `og:image`, which most unfurlers ignore.
- [ ] **Webhook retries** (#31): deliveries are one attempt each with the status recorded. A retry sweep needs a Cron Trigger; decide whether to add one.
- [ ] **Places caching**: Google's Places terms allow caching Place IDs indefinitely and other fields for 30 days. Stored place entities keep name, address, coordinates, and type past that. Decide whether to refresh them on read, drop the coordinates, or accept it. This is the gray area plan 07 names.

## Done

- [x] `npx wrangler login`: 2026-09-22 (account Artifact).
- [x] Database `collections` (776c1fa5-bb72-499d-9671-fde74fcd6627), buckets `collections-bytes` and `collections-tiles`, both Workers deployed, `SESSION_SECRET` set: 2026-09-22. Render origin: https://menagerie-render.arfct.workers.dev.
- [x] The stack, #2 through #16, merged: 2026-09-22.
- [x] `RENDER_ORIGIN` in `worker/wrangler.jsonc` and `FRAME_ANCESTORS` in `render/wrangler.jsonc` set (#17): 2026-09-22.
- [x] `menagerie.fyi` zone, `PUBLIC_ORIGIN`, and the `menagerie.fyi` and `collections.fyi` Custom Domains (#45): 2026-10-03. Deploys run from CI on every green push to `main` (`docs/deploy.md`).
- [x] Google OAuth: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set in production.
- [x] Google Places API (New): `GOOGLE_PLACES_API_KEY` set in production.
- [x] Basemap: the whole planet, zoom 0 to 15 (139 GB), uploaded as `collections-tiles/tiles/basemap.pmtiles`; the render origin serves tiles from it.
- [x] `types.artifact.com` (plan 43): the CI token "Cloudflare deploy" got Zone Read on `artifact.com`, and a Configuration Rule turns Browser Integrity Check off for the host; the Custom Domain went live with the deploy of 2026-10-12. See `docs/types-artifact-com-setup.md`.
- [x] Agents through Cloudflare: a Configuration Rule on `menagerie.fyi` turns Browser Integrity Check off for `/mcp`, `/api/`, `/oauth/`, and `/.well-known/`, after Muse's `Python-urllib` requests got error 1010: 2026-10-18. See `docs/deploy.md`.
