# Google Maps shared lists

A source of places: a list a person made or follows in Google Maps, shared by link. Read 2026-11-15 from four public lists, signed out, with curl. Google documents none of this; it can change without notice. Used by the list import (issue #107, `worker/src/imports/google-list.ts`).

## How the link resolves

- A list's share link is `https://maps.app.goo.gl/{code}`, often with `?g_st=…`. It answers `302` to one of two forms, both carrying the list id:
  - `https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2s{id}!3e3?entry=tts&g_ep=…&skid=…`
  - `https://www.google.com/maps/placelists/list/{id}?g_ep=…&g_st=ic`
- Older links put a map centre in place of the bare `@` (`/maps/@46.88,0.11,6z/data=!4m3!11m2!2s{id}!3e3`). The id is 22 to 30 URL-safe base64 characters.
- The page at either form is drawn by JavaScript. To a link-preview crawler its HTML has the title and owner (`og:title`), the count and description (`og:description`), and a map image whose URL encodes up to 20 places' ids, but not their names. It is not used.

## The list call

`GET https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=en&gl=us&pb=!1m4!1s{id}!2e1!3m1!1e1!2e2!3e2!4i{max}!16b1` answers `application/json`: `)]}'`, a newline, then JSON. It needs no cookie or token; `!4i` is how many places to send.

- `[0][4]` the title, `[0][5]` the description, `[0][8]` the places, `[0][12]` the count.
- `[0][3]` is the owner: name, photo, Google account id. Never read.
- Each place: `[2]` the name, `[3]` the owner's note, `[1][2]` "name, address", `[1][4]` the address (empty in some lists), `[1][5][2..3]` latitude and longitude, `[1][6]` the feature id as two signed decimal int64s (the second, as unsigned, is the customer id in `maps.google.com/?cid=`; the first may be `"0"`), `[1][7]` the Knowledge Graph id when present.
- A private, deleted, or unknown list answers `[null,null,[4,"{id}"]]`.

## Using it in Menagerie

- The Worker reads only the short link's redirects and this one call, never the Maps page. Google refuses Cloudflare its Maps pages (plans/38); whether it refuses this call from Cloudflare is not yet known, so a refusal falls back to the page fetcher (plans/39).
- Each place resolves as a Maps link with its customer id, name, address, and point would; the customer id proves which search hit is the place.
- What is kept: the places, the list's notes on them, and the list's title and page as each item's source. Not the owner.
