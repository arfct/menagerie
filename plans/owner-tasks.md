# Owner tasks

Things only the owner can do, collected as the steps in [07](07-implementation.md) reach them. Nothing here blocks the next step; each is done when the owner gets to it.

## Accounts and access

- [ ] Run `npx wrangler login` on this machine, or set `CLOUDFLARE_API_TOKEN`. Needed to create the D1 database, the R2 bucket, the zone, and to deploy.
- [ ] After login: `cd worker && npx wrangler d1 create collections`, then replace the placeholder `database_id` in `worker/wrangler.jsonc` and `worker/wrangler.test.jsonc`. Then `npx wrangler r2 bucket create collections-bytes`.
- [ ] Add the `collections.fyi` zone to the Cloudflare account and set its two nameservers at Porkbun. Registered 2026-09-22; no nameservers were delegated at that check.

## Credentials for `worker/.dev.vars` (copy from `.dev.vars.example`)

- [ ] `SESSION_SECRET`: any 32+ random bytes, base64.
- [ ] Google OAuth client id and secret, redirect URIs `https://collections.fyi/auth/google/callback` and `http://localhost:5173/auth/google/callback`.
- [ ] Sign in with Apple: Services ID, Team ID, Key ID, `.p8` private key.
- [ ] Resend API key, and the sending address once the domain's DNS records are added.
- [ ] Google Places API (New) key, restricted to that API.

Production copies go in with `wrangler secret put NAME` from `worker/`.

## Sign-in (step 4)

- [ ] Google: create the OAuth client in Google Cloud Console with redirect URIs `https://collections.fyi/api/auth/google/callback` and `http://localhost:5173/api/auth/google/callback`. Put id and secret in `.dev.vars`.
- [ ] Apple: create a Services ID with Sign in with Apple enabled, return URL `https://collections.fyi/api/auth/apple/callback`, and a key; put Services ID, Team ID, Key ID, and the `.p8` contents (with `\n` for newlines) in `.dev.vars`. Apple does not accept localhost return URLs; test Apple against a deployed preview.
- [ ] Resend: verify the sending domain (DNS records go in the Cloudflare zone), then put `RESEND_API_KEY` and `SEND_FROM_EMAIL` in `.dev.vars`.
