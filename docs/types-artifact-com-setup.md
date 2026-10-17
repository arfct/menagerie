# Task: prepare types.artifact.com for the Menagerie Worker

You are setting up Cloudflare so `https://types.artifact.com` can be served by an existing Cloudflare Worker. **Prepare and verify only. Do not attach the hostname to the Worker.** Attaching it now would serve the whole Menagerie app on that hostname. The attachment ships in code (Menagerie plan 43, step 4), which also adds the hostname check.

## What exists

- **Cloudflare account:** `c0912e10eadeaa117b0067ab29b55da6`, the account the Menagerie Worker deploys to.
- **Worker:** `collections`, which serves `menagerie.fyi` and `collections.fyi` as Workers Custom Domains, declared in `routes` in `worker/wrangler.jsonc` of `github.com/arfct/menagerie`.
- **Deploys:** CI runs `npm run deploy` (wrangler) on every green push to `main`, using the repo secret `CLOUDFLARE_API_TOKEN`. Wrangler creates the custom domains listed in `routes` on deploy.
- **Target:** `types.artifact.com` will serve a public, read-only vocabulary: HTML term pages, JSON-LD, and `/context.jsonld` with open CORS. It needs HTTPS and nothing else: no Access, no WAF challenges, no bot fight mode.

## Step 1: find where artifact.com's DNS lives

- Run `dig NS artifact.com +short` and `dig types.artifact.com +short`.
- In the dashboard (or with `wrangler whoami` plus the API `GET /zones?name=artifact.com`), check whether `artifact.com` is a zone, in which account, and whether it is active.
- **Stop and report** if `types.artifact.com` already has a record. Do not overwrite it.

## Step 2: take one path, depending on what Step 1 found

### Path A: `artifact.com` is an active zone in account `c0912e10…`

This is the easy case, and nothing is created now. A Workers Custom Domain is created by wrangler on deploy, and wrangler creates the DNS record itself. Verify the following:

1. **The token's scopes.** CI's `CLOUDFLARE_API_TOKEN` must be allowed to edit routes and DNS on the `artifact.com` zone. Today it is likely scoped to `menagerie.fyi` and `collections.fyi` only.
   - In **My Profile → API Tokens**, find the token CI uses (ask the owner which one if more than one fits).
   - Add zone `artifact.com` to its Zone Resources, with **Zone: Read**, **DNS: Edit** and **Workers Routes: Edit**.
   - Do not create a new token or rotate the secret.
2. **Nothing conflicts.** There is no DNS record and no Worker route for `types.artifact.com`, and no Page Rule, Redirect Rule or Access application matching `artifact.com/*` that would catch the subdomain. List any that would.
3. **TLS.** Universal SSL is on. Universal SSL covers one level of subdomain, so `types.artifact.com` is covered. The SSL/TLS mode does not matter: it governs Cloudflare's connection to an origin, and a Workers Custom Domain has none, so Flexible (artifact.com's setting) is fine.

### Path B: `artifact.com` is on Cloudflare, but in a different account

Workers Custom Domains only work for zones in the Worker's own account. Report this and stop.

The owner chooses between two fixes:
- move the `artifact.com` zone into account `c0912e10…`;
- use Path C, with `artifact.com`'s account managing only the CNAME record.

### Path C: `artifact.com`'s DNS is outside Cloudflare

Use Cloudflare for SaaS (custom hostnames) on the `menagerie.fyi` zone:

1. In zone `menagerie.fyi`, go to **SSL/TLS → Custom Hostnames** and enable Cloudflare for SaaS. The free plan includes 100 hostnames; confirm there is no charge before enabling, and stop if there is one.
2. Set a fallback origin: a proxied `AAAA` record `saas-origin.menagerie.fyi → 100::`. That address is a placeholder; the Worker will answer requests. Make it the fallback origin.
3. Add custom hostname `types.artifact.com` with TXT validation for the certificate.
4. Give the owner the records to add at `artifact.com`'s DNS provider:
   - `types.artifact.com CNAME saas-origin.menagerie.fyi`
   - the `_cf-custom-hostname` TXT record
   - the `_acme-challenge` TXT record

   Wait until the hostname and the certificate both show **Active**.
5. Do not add a Worker route. Report that the Worker will need the route `types.artifact.com/*` on zone `menagerie.fyi` (not a Custom Domain), which the code change adds.

## Step 3: verify

- **Path A:** confirm `dig types.artifact.com` returns nothing yet. Then show the token's resource list with `artifact.com` included, as a screenshot or the API's `GET /user/tokens/{id}` with the policies only, never the token value.
- **Path C:** check that `curl -sI https://types.artifact.com` completes a TLS handshake with a valid certificate. Any HTTP status is fine before the Worker route exists, but the certificate must be valid for `types.artifact.com`.

## Report back

- The path taken and why, with the NS records found.
- Every change made: setting, zone and value.
- For Path A: confirmation that the token covers `artifact.com`. For Path C: the custom hostname's ID and status.
- Anything blocked, and the decision it needs from the owner.

## Rules

- Never print, paste or store an API token, key or certificate.
- Change nothing on `menagerie.fyi` or `collections.fyi` beyond what Path C lists. Do not touch the Worker, its routes or its secrets.
- Make no paid-plan changes without the owner's yes.
