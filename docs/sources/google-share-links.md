# Google share links (`share.google`)

A source of entity data for films, books, shows, people, places, and most other things Google's Knowledge Graph knows. Read 2026-10-21 from one link, `https://share.google/jVQmRVtwbfKhBnZMr` (the film *Coyote vs. Acme*). Google documents none of this; it can change without notice. Plan 50 uses it as an anchor source.

## How the link resolves

1. `share.google/{code}` answers `302` to `https://www.google.com/share.google?q={code}`, marked `cache-control: private`. The code is 17 base62 characters (about 100 bits), random: it encodes nothing, and Google holds the mapping.
2. That answers `301`, `cache-control: public, max-age=2592000` (30 days), to a search URL. A code's target doesn't change once made.

The destination:

```
https://www.google.com/search?kgmid=/g/11lldwwgwt&hl=en-US&q=Coyote+vs.+Acme
  &shem=dlvs1,epsd1,esd2e,rimspwouoe,sdpie&shndl=17&source=sh/x/kp/osrp/m5/1
  &kgs=68c97b4fdc3bbca2&utm_source=dlvs1,epsd1,esd2e,rimspwouoe,sdpie,sh/x/kp/osrp/m5/1
```

| Parameter | Meaning |
|---|---|
| `kgmid` | The Knowledge Graph machine ID (`/g/…` or `/m/…`). The stable identity of the thing. |
| `q` | The readable query, the fallback if the ID doesn't resolve. |
| `hl` | The sharer's interface language. |
| `kgs` | 64-bit hex; likely a share or state signature. Inferred, not documented. |
| `source` | Where the share came from (`sh` share, `kp` knowledge panel, the rest opaque). Inferred. |
| `shem`, `shndl` | Opaque share-surface and experiment flags. |
| `utm_source` | `shem` and `source` joined, for attribution. |

No user identity, account, or timestamp is in any URL; Google can still log who made a code and who opened it. A plain `https://www.google.com/search?kgmid=/g/11lldwwgwt` loads without the share parameters.

## What link-preview bots get

The first hop is the same for every user agent (Slackbot, facebookexternalhit, Twitterbot, curl). At the destination, a bot is redirected to `https://www.google.com/knowledgegraphshares?…` (same parameters), a page made for previews, with Open Graph tags:

- `og:title`: the entity's name.
- `og:description`: a one-line summary.
- `og:url`: a clean search URL with only `kgmid`, `q`, `shem`, and `shndl`. The canonical form to store.
- `og:image`, 615 by 321: a collage composed on request by `dimg-pa.googleapis.com/ic/{payload}.png?sig=…`. The payload is URL-safe base64 of a protobuf: field 1 repeated, thumbnail URLs on `encrypted-tbn0.gstatic.com`; field 2, a layout (4); fields 4 and 5, height and width; field 6, a background color. The signature stops it being altered.
- `og:type` `website`, `og:site_name` `www.google.com`.

## Using it in Menagerie

- **Only the URL:** the canonical link is `https://www.google.com/search?kgmid={kgmid}`, Google's own `og:url` for the page, which loads without `q`. It is kept as the thing's anchor and as an https alias, so the same link resolves to the same thing. The `kgmid` is never stored as an identifier of its own. A `share.google` link is resolved to it once, at save; the short code is not kept.
- **A name check:** the `q` of the link as shared names the thing; a preview whose title doesn't match it (a wrong id shows something unrelated) or that is Google's generic "… - Google Search" is not taken.
- **Preview:** fetch with a bot user agent to get the Open Graph page. Show the title, description, and image as Google's, linked to Google, never copied into the entity's own fields without that attribution.
- **Not a crawl target:** fetch one link when a person adds it, and again only when they ask or the preview has gone stale (a week, as other page snapshots).
