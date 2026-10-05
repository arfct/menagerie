# Deploying Menagerie

Two Workers, one D1 database, two R2 buckets, and two Durable Object classes, all on one Cloudflare account on the Workers Paid plan (plans/02). Nothing else runs.

## Once

1. `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN`).
2. Database: `cd worker && npx wrangler d1 create collections`. Put the returned `database_id` in `worker/wrangler.jsonc` and `worker/wrangler.test.jsonc`.
3. Buckets: `npx wrangler r2 bucket create collections-bytes` and `npx wrangler r2 bucket create collections-tiles`.
4. Zone: add `menagerie.fyi` to the account, set its nameservers at the registrar, then uncomment the `routes` line in `worker/wrangler.jsonc`.
5. Secrets, from `worker/`: `npx wrangler secret put NAME` for `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `RESEND_API_KEY`, `GOOGLE_PLACES_API_KEY`. Vars in `wrangler.jsonc`: `PUBLIC_ORIGIN` (`https://menagerie.fyi`), `RENDER_ORIGIN` (the render Worker's URL), `SEND_FROM_EMAIL`, `OG_SVG_URL` (an og-svg deployment; unset serves SVG cards). For the apps and the ChatGPT app (plans/14): `APPLE_TEAM_ID` also publishes `/.well-known/apple-app-site-association`; `ANDROID_CERT_SHA256` (comma-separated signing certificate fingerprints) publishes `/.well-known/assetlinks.json`; `OPENAI_APPS_CHALLENGE` publishes `/.well-known/openai-apps-challenge`. Each file is a 404 until its var is set.
6. Basemap: upload a PMTiles extract as `tiles/basemap.pmtiles` in `collections-tiles` (see `plans/owner-tasks.md`). Set `FRAME_ANCESTORS` in `render/wrangler.jsonc` to the product origin.

## Every deploy

```
npm ci
npm run typecheck && npm run lint && npm test
npm run build
cd worker && npx wrangler d1 migrations apply collections --remote && npx wrangler deploy
cd ../render && npx wrangler deploy
```

The first deploy of the product Worker runs the Durable Object migrations for `CollectionCoordinator` and `TokenRateLimiter`.

## Checks after deploy

- `GET /api/health` answers `{ok: true, tables: 25}`.
- The render origin answers `/` with the frame CSP and `/tiles/3/2/3.mvt` with a tile or a 404 message.
- A collection shared by link opens logged out and its `og:image` renders.
- An MCP host discovers `/.well-known/oauth-protected-resource` and completes consent.
- `/clients/ios.json` answers with the app's client metadata, and `/oauth/userinfo` answers a bearer token with `sub` and `email`.
- `/llms.txt`, `/skill.md`, and `/openapi.yaml` answer with the production origin in their text, and `/mcp` opened in a browser shows the guide.
- Settings lists connected clients; revoking one makes its next tool call fail.

## What is logged

For link-shared and public pages: the path with the token replaced, status, duration, and a daily-keyed HMAC of address and user agent (plans/02, Logging). Not the token, the referer, or geolocation. Lines land in Workers observability; retention is the account's setting.
