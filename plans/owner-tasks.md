# Owner tasks

Things only the owner can do, collected as the steps in [07](07-implementation.md) reach them, and since 2026-11-15 as [62](62-review-and-next-steps.md) names them. Open items link their GitHub issue where one exists. Last checked 2026-11-15, against the repo at commit 629cd78 and one signed-out request to production; secrets cannot be read from the repo, so each item about a secret says what is known and what the owner has to confirm. The decisions that gate plan 62's first phase are listed there, not here.

## Open

### Sign-in

- [ ] **Resend** (#23): probably done; confirm and move to Done. `worker/wrangler.jsonc` says `menagerie.fyi` is verified in Resend and sets `SEND_FROM_EMAIL`, and emailed invites (plan 44) are built on it. What the repo cannot show is whether the `RESEND_API_KEY` secret is set in production. To confirm: `npx wrangler secret list` in `worker/` names it, and a sign-in by email at `https://menagerie.fyi/login` delivers a link. While the secret is missing, email sign-in answers 503 and only Google signs in.
- [ ] **Sign in with Apple** (#22): create a Services ID with Sign in with Apple enabled, return URL `https://menagerie.fyi/api/auth/apple/callback`, and a key; set `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` (the `.p8` contents, with `\n` for newlines). Apple does not accept localhost return URLs; test Apple against production or a deployed preview.

### Production runs

Both backfills are built and tested, and neither has been run on production. Each needs the `ADMIN_TOKEN` secret, which is set for the run and deleted after it; while it is unset the operator routes answer 404.

- [ ] **`ADMIN_TOKEN`**: from `worker/`, `export ADMIN_TOKEN=$(openssl rand -hex 32)` then `echo "$ADMIN_TOKEN" | npx wrangler secret put ADMIN_TOKEN`. It must be at least 32 characters. After both runs below: `npx wrangler secret delete ADMIN_TOKEN`.
- [ ] **`OG_FETCHER_TOKEN`**: confirm with `npx wrangler secret list` that it is set (plan [39](39-page-fetcher.md)). The anchors backfill reads Maps pages only through the page fetcher, so without it those anchors stay unread.
- [ ] **Anchors backfill** (plan [55](55-link-previews.md), "Running it on production"): take the counts in its step 1, then from `worker/` run `node scripts/backfill-anchors.mjs --origin https://menagerie.fyi --dry`, then the same without `--dry`, then the counts and `--dry` again. Plan 55 measured 534 of 588 places without an anchor before the run. Whether a batch of 10 fits the Worker's subrequest limit is unmeasured; `--limit` lowers it.
- [ ] **Recast people backfill** (plan [60](60-recast-pictures-and-hearts.md), "Built", item 6): the count statement there before, `node scripts/backfill-recast-people.mjs --origin https://menagerie.fyi --dry`, the same without `--dry`, and the count again, which should read 0.

### Verify with a real host

- [ ] **MCP over a local server** (#27): copy `worker/.dev.vars.example` to `worker/.dev.vars` (it enables the localhost-only dev sign-in), run `npm run dev`, sign in at http://localhost:5173/login with any handle, create a personal access token under Settings, then `export MENAGERIE_TOKEN=mfyi_...` and start Claude Code in this repo; `.mcp.json` points at http://localhost:5173/mcp. Report which protocol version Claude Code negotiates and whether it renders the `input_required` confirmation.
- [ ] **MCP over OAuth**: point Claude Code or claude.ai connectors at `https://menagerie.fyi/mcp`. The host should discover `/.well-known/oauth-protected-resource` (live), register (by Client ID Metadata Document or RFC 7591), send you to the consent screen, and come back with a token. Report which registration path it used and whether the consent screen renders in its browser flow.
- [ ] **Preview frame in a browser**: create a list, add an item, open it, and confirm the preview frame from the render origin draws. The iframe handshake was verified with curl, not in a real browser.

### Hardening (#226)

- [ ] **After the deploy**: `curl -s -o /dev/null -w "%{http_code}" https://collections.arfct.workers.dev/api/health` reads 404 (`workers_dev` is off), and `curl -sI https://menagerie.fyi/ | grep -i strict-transport-security` shows the header (the Worker sends it; turning HSTS on at the zone too is optional).
- [ ] **Link keys**: the daily cron hashes keys from before migration 0024, up to 200 a run. After its first run, check that the `daily` log line's `linkKeys.remaining` reads 0. Links keep working either way.

### Decisions

- [ ] **OpenGraph PNGs** (#30): likely closable. The Worker now renders share images to PNG itself (`worker/src/exports/og.ts`, plan [11](11-brand-and-shell.md)), and no `OG_SVG_URL` exists in the code. Confirm one unfurl in a chat app, then close the issue.
- [ ] **Webhook retries** (#31): deliveries are one attempt each with the status recorded. A retry sweep needs a Cron Trigger; decide whether to add one. Plan 62 puts this in its phase 6 and its decision 9.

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
