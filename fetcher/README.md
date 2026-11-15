# fetcher

The page fetcher Menagerie's Worker uses for link previews (plans/39): one Netlify function that fetches a URL the way Apple's link preview does and answers the page's metadata and HTML.

## Why it exists

Google answers the Worker's own fetch of any Maps page with a 429 from Cloudflare's network, and some other sites wall off Cloudflare too. From Netlify (AWS Lambda), Google answers Apple's link-preview request with the place's real preview: its photo, its rating and count, and its category. A person's phone stays the first source for a page they share; this is the second, for links pasted on the web, agent imports, and places the phone hasn't read.

## The request

`src/fetch-page.mjs` copies the request LinkPresentation sends for a page, captured on macOS on 2026-10-10: Host, then `Sec-Fetch-Dest`, `User-Agent` (Safari 9 plus `facebookexternalhit/1.1 Facebot Twitterbot/1.0`), `Upgrade-Insecure-Requests`, `Accept`, `Sec-Fetch-Site`, `Sec-Fetch-Mode`, `Accept-Language` (`en-US,en;q=0.9`), `Priority`, and `Accept-Encoding`, in that order. `src/transport.mjs` sends it through Node's `https` module, because the global `fetch` reorders headers. The TLS handshake is Node's, not Apple's. To recapture, point LinkPresentation at a local server that prints each request (see `docs/imessage.md` in arfct/link-previews), or load a capture URL from Messages on a phone.

Every redirect hop passes an address guard (no loopback, private, link-local, or metadata addresses, no credentials), at most six hops, one 8-second deadline, and a 2 MB cap on the body.

## The API

`POST /fetch` with `Authorization: Bearer <FETCH_TOKEN>` and `{"url": "…", "html": true}`. It answers `{url, final_url, status, content_type, fetched_at, title, description, site_name, canonical_url, meta, icons, jsonld, images}`, plus `html` when asked (and, for a JSON answer such as a Google Maps list's, its body as `text`; issue #107), or `{error, message}` with status 422. Without the token it answers 401, so it is never an open proxy.

## Deploy and secrets

- Netlify site `menagerie-fetch` on the Artifact team, at `https://menagerie-fetch.netlify.app`.
- Deploy: `npm run deploy -w fetcher` (Netlify CLI, signed in to the team).
- The shared token is the Netlify secret `FETCH_TOKEN` and the Worker secret `OG_FETCHER_TOKEN`; the Worker's `OG_FETCHER_URL` var names the function. Neither value lives anywhere else. To rotate: generate a new one (`openssl rand -hex 32`), set it with `netlify env:set FETCH_TOKEN … --secret --context production` from `fetcher/` and `npx wrangler secret put OG_FETCHER_TOKEN` from `worker/`, then redeploy the fetcher.
- Tests: `npm test -w fetcher`.
