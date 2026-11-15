# Deploying Menagerie

Two Workers, one D1 database, two R2 buckets, and two Durable Object classes, all on one Cloudflare account on the Workers Paid plan (plans/02). Nothing else runs.

## Once

1. `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN`).
2. Database: `cd worker && npx wrangler d1 create collections`. Put the returned `database_id` in `worker/wrangler.jsonc` and `worker/wrangler.test.jsonc`.
3. Buckets: `npx wrangler r2 bucket create collections-bytes` and `npx wrangler r2 bucket create collections-tiles`.
4. Zone: add `menagerie.fyi` to the account, set its nameservers at the registrar, then uncomment the `routes` line in `worker/wrangler.jsonc`.
5. Secrets, from `worker/`: `npx wrangler secret put NAME` for `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `RESEND_API_KEY`, `GOOGLE_PLACES_API_KEY`. Vars in `wrangler.jsonc`: `PUBLIC_ORIGIN` (`https://menagerie.fyi`), `RENDER_ORIGIN` (the render Worker's URL), `SEND_FROM_EMAIL`. Link-preview cards are drawn to PNG in the Worker itself (`worker/src/exports/og.ts`), so no card service is needed. For the apps and the ChatGPT app (plans/14): `APPLE_TEAM_ID` also publishes `/.well-known/apple-app-site-association`; `ANDROID_CERT_SHA256` (comma-separated signing certificate fingerprints) publishes `/.well-known/assetlinks.json`; `OPENAI_APPS_CHALLENGE` publishes `/.well-known/openai-apps-challenge`. Each file is a 404 until its var is set. The page fetcher (plans/39): `OG_FETCHER_URL` in `wrangler.jsonc` and the secret `OG_FETCHER_TOKEN`; the fetcher itself deploys to Netlify with `npm run deploy -w fetcher` (see `fetcher/README.md`). Optional: `ADMIN_TOKEN` (32 characters or more) opens the operator routes under `/admin/`, today only the anchors backfill (plans/55); leave it unset, or delete it after a run, and they answer 404.
6. Agents: in the zone's Rules, a Configuration Rule named "Agents skip Browser Integrity Check" sets Browser Integrity Check to Off for the agent and API paths. Cloudflare's check turns away some agent sandboxes by user agent (Muse sends `Python-urllib`, which got error 1010) before the Worker sees them; the pages keep the check, and the paths still need a token. Expression:

   ```
   (http.host eq "menagerie.fyi" and (starts_with(http.request.uri.path, "/mcp") or starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/oauth/") or starts_with(http.request.uri.path, "/.well-known/")))
   ```

7. Basemap: upload a PMTiles extract as `tiles/basemap.pmtiles` in `collections-tiles` (see `plans/owner-tasks.md`). Set `FRAME_ANCESTORS` in `render/wrangler.jsonc` to the product origin.

## Every deploy

Automatic. A push to `main` runs CI (`.github/workflows/ci.yml`); when the `check` job passes, the `deploy` job applies the D1 migrations, confirms none are left pending, deploys both Workers, and checks `/api/health`. Deploys run one at a time and are never cancelled. The job uses the org's `CLOUDFLARE_API_TOKEN` Actions secret, which needs Workers Scripts edit, D1 edit, and account read on the Artifact account.

Remote D1 calls sometimes fail with Cloudflare's code 7403, so the migration step retries, and the job stops before deploying unless `wrangler d1 migrations list` reports nothing pending.

By hand, only when Actions can't (a broken runner, a hotfix from a branch):

```
npm ci
npm run typecheck && npm run lint && npm test
cd worker && npx wrangler d1 migrations apply collections --remote
npx wrangler d1 migrations list collections --remote   # must say "No migrations to apply"
cd .. && npm run deploy
```

Run the migration as its own step and read its output: piped or chained, a failed migration can let the deploy run anyway. A deploy from a branch is overwritten by the next push to `main`, so merge it soon after.

A migration that changes or deletes rows follows plan 07's migration rule. Before merging it, from `worker/`:

```
npx wrangler d1 time-travel info collections --remote          # the bookmark; paste it in the PR
npx wrangler d1 execute collections --remote --json --command "select count(*) from relation where kind = 'like'"   # each count the migration changes, one statement per call
```

After the deploy, run the same counts and put both in the PR. To undo the migration's data change: `npx wrangler d1 time-travel restore collections --bookmark=<bookmark> --remote` (it restores the whole database, so later writes are lost too).

The first deploy of the product Worker runs the Durable Object migrations: `TokenRateLimiter` (v2), and the removal of `CollectionCoordinator` (v3, 2026-10-22), whose live updates were dropped in plan 02.

## Checks after deploy

- `GET /api/health` answers `{ok: true, tables: 30}` (the deploy job checks `ok`).
- The render origin answers `/` with the frame CSP and `/tiles/3/2/3.mvt` with a tile or a 404 message.
- A collection shared by link opens logged out and its `og:image` renders.
- An MCP host discovers `/.well-known/oauth-protected-resource` and completes consent.
- An agent's user agent reaches the Worker: `curl -s -o /dev/null -w "%{http_code}" -X POST https://menagerie.fyi/mcp -A "Python-urllib/3.12" -d '{}'` prints 401, not Cloudflare's 403.
- `/clients/ios.json` answers with the app's client metadata, and `/oauth/userinfo` answers a bearer token with `sub` and `email`.
- `/llms.txt`, `/skill.md`, and `/openapi.yaml` answer with the production origin in their text, and `/mcp` opened in a browser shows the guide.
- Settings lists connected clients; revoking one makes its next tool call fail.

## The 5xx alert

One alert on the Worker's 5xx rate. It cannot be set up in code: `wrangler.jsonc` has no field for an alert, Cloudflare's per-zone "Origin Error Rate" notification does not see responses the Worker itself makes, and there is no built-in Workers error-rate notification. A monitor in the dashboard is the supported route, and the account owner makes it once:

1. Cloudflare dashboard, Artifact account, Observability, Alerts, Monitors, Create a Monitor.
2. Detection method: Threshold. Dataset: the Workers invocations or HTTP requests dataset the picker offers for this account. Filter to the `collections` Worker (or the host `menagerie.fyi`) and to response status 500 and above.
3. Condition: more than 5 server errors in 5 minutes. The site is small, so a fixed count beats a ratio, and a ratio alerts on any single error at low traffic. Tighten the count after a month of data.
4. Destination: the owner's email. Repeat notification interval: 1 hour.
5. Name it "menagerie 5xx" and save. Use the monitor's preview to confirm it would have fired on a known past error; if there was none, note here that it is untested.

If the picker has no Workers dataset, use Notifications, Add, "Advanced Error Rate" for the `menagerie.fyi` zone, status codes 500 to 599, no grouping, which covers errors Cloudflare sees at the edge.

The steps are tracked in a GitHub issue labeled `user-action`. This page is the procedure; once the monitor exists, add its name and date here.

## Caching

Hashed build files under `/assets/` are served with `Cache-Control: public, max-age=31536000, immutable`, set by `worker/public/_headers` (Workers Assets copies it into the build). Pages and the unhashed files in `public/` keep the platform default and revalidate. `npm run build` fails if the rule is missing from the build or an asset has no content hash; `worker/tests/assets-headers.test.ts` pins the rule.

## What is logged

For link-shared and public pages: the path with the token replaced, status, duration, and a daily-keyed HMAC of address and user agent (plans/02, Logging). Not the token, the referer, or geolocation. Lines land in Workers observability; retention is the account's setting.
