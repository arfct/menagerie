# The page fetcher: a second source for link previews

_Plan 39. 2026-10-10. Built. Siblings: [10](10-urls-layout-structure.md) (the page snapshot), [16](16-web-share-sheet.md) (the phone reads a bare link), [38](38-canonical-pages.md) (places as rich links), and [issue #134](https://github.com/arfct/menagerie/issues/134)._

## Summary

Plan 38 left places pasted on the web, added by agents, or never shared from a phone without Google's photo and rating, because Google refuses Cloudflare. A small fetcher on Netlify now reads those pages the way Apple's link preview does. The phone stays the first source for anything it shares; the fetcher is the second, used only for what the Worker's own fetch can't get.

## What we found

- **Netlify isn't blocked.** From Netlify Functions (AWS Lambda, us-east-2) and Netlify Edge (Seattle), Google answered the link-preview request with full previews, ratings included, where Cloudflare got a 429.
- **Apple's full request**, captured from LinkPresentation on macOS: Host, `Sec-Fetch-Dest: document`, the link-preview user agent, `Upgrade-Insecure-Requests: 1`, `Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8`, `Sec-Fetch-Site: none`, `Sec-Fetch-Mode: navigate`, `Accept-Language: en-US,en;q=0.9`, `Priority: u=0, i`, `Accept-Encoding`, `Connection`. The icon and image fetches that follow use WebKit's networking user agent.
- **The rating needs a share's parameters.** Google gives a place's preview its rating, count, and category only when the page is asked for the way a share asks: the share marker `g_st` together with the `lucs` flag list a share link carries. `https://maps.google.com/?cid=…&g_st=ic&lucs=…` works for any place by customer id (Shukette, DeLaurenti, Google Sydney); without them the preview has the name, address, and photo only. The flag list is the same for every place.

## Decisions

**A generic fetcher** (`fetcher/`, a workspace). One Netlify function, `POST /fetch`, behind a shared token: it fetches any URL with Apple's headers in Apple's order (through Node's `https`, since `fetch` reorders them), follows redirects under an address guard, caps time and size, and answers the page's metadata and, when asked, its HTML. It knows nothing about Menagerie, so another product could use it.

**Where the Worker uses it** (`worker/src/pages/relay.ts`). `fetchSnapshot` sends Google Maps and Search pages straight to the fetcher, and any other page to it when the Worker's own fetch comes back walled or failing; the Worker's own result stands when it is fine. The fetcher's HTML is parsed by the same `snapshotFromHtml`, and the snapshot is cached as before, marked `source: "relay"`.

**Places.** For each place, in order: a preview the phone sent (checked as plan 38 checks it), one remembered within the week, then, for the top candidate only (one fetch per resolve), its Maps page through the fetcher, asked for with the share parameters, which counts only when it names the place; then an older remembered one, then the website picture. A place stored or added again with nothing read this week is brought up to its Maps page the same way. A server-read preview needs no signed-in sender.

**As built, 2026-11-15 (issue #107).** A JSON answer, asked for with `html`, comes back as `text`: the Google Maps list import asks the fetcher for Google's list call when Google refuses the Worker. Not live until the fetcher is redeployed.

**Secrets.** The token is the Netlify secret `FETCH_TOKEN` and the Worker secret `OG_FETCHER_TOKEN`; `OG_FETCHER_URL` is a var. Unset, the Worker fetches every page itself, as tests do.

## Not done

- Refreshing ratings on a schedule: the fetcher makes it possible (a cron trigger walking places whose rating is older than a week), but nothing runs it yet.
- Deploying the fetcher from CI: it deploys with `npm run deploy -w fetcher` from a machine signed in to Netlify, until an org secret for Netlify exists.
- A capture from an iPhone's Messages: the request was captured on macOS; Apple's docs and arfct/link-previews say the iPhone sends the same user agent.
- Google's terms on fetching its previews from a server are the open question in #134.
