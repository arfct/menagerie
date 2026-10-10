# Canonical pages: places as rich links

_Plan 38. 2026-10-10. Built. Siblings: [29](29-image-previews.md) (pictures referenced at their source), [32](32-same-name-places.md) (branches of one place), [33](33-place-photos.md) (a place's website picture, now the fallback), [37](37-item-attribution.md) (an item's own fields), and [issue #134](https://github.com/arfct/menagerie/issues/134) (who may add to a shared thing)._

## Summary

A shared thing gets a canonical page: the web page its link preview comes from. For a Google place that is its Google Maps page, by customer id. The place is shown the way a rich link is: the picture and the rating that page's preview gives, with the page's domain beside the rating, so the rating reads as Google's. The canonical page's picture outranks a picture someone offered when they added the thing, which ends the first-come picture problem in #134 for places. A person who wants a different picture for their own item sets one on the item; the shared thing never changes for it.

## What we found

- **Google's preview depends on who asks.** A Maps page that names one place (`?cid=`, or a share link's `q=…&ftid=…`) gives a link-preview crawler (the request Messages and Facebook make) its photo, "Shukette · 4.8★(4981) · Middle Eastern restaurant", and its address. Our bot and phone Safari get "Google Maps" and a map tile or the Maps icon. A `/maps/place/Name/@lat,lng` URL with no id gives everyone the map tile.
- **Google refuses Cloudflare.** From the Worker, every Maps page, in every address form and with every user agent, answers 429 with Google's "unusual traffic" page. Short links still redirect from the Worker, and Google's photo hosts (lh3.googleusercontent.com) still serve.
- **So the preview is read on a device.** The iOS share sheet already reads a bare link's page from the phone (plan 16). It now asks Google the way a link preview does. The server checks what arrives before it counts.

## Decisions

**Google links of every form** (`worker/src/resolvers/google.ts`). Short links are `maps.app.goo.gl/…` (with any query, `?g_st=ic` included, and the old `?link=` form), `goo.gl/maps/…`, `g.co/kgs/…`, and `share.google/…`. They are expanded by reading redirects only: the first hop that is a Google URL naming a place ends it, so the Maps page itself is never loaded; Google's "sorry" page, a 404, or a hop leaving Google ends it with nothing. Long forms are read for the name and address (`/maps/place/Name`, `q=` split at the first comma when the rest reads as an address), the point (the data blob's `!3d!4d`, which is the place, before the `@` map center), and the ids: the Place id (`query_place_id`, `place_id`, `q=place_id:`), the customer id (`cid`, `ludocid`, the second half of `ftid` or of the data blob's `!1s0x…:0x…`), and the Knowledge Graph id (`kgmid`, `!16s/g/…`), on google.com or any country domain. A Search link counts only when it carries an id.

**Resolving.** A Place id is looked up. Otherwise the name and address are searched, and the hit whose Maps page has the link's customer id is the place, at confidence 1, whatever its name says. Without one, branches rank as plan 32 has them. Without the Places API, a Google link still makes a place from its own name, address, point, and preview. Every Google place carries its Maps page (`https://maps.google.com/?cid=…`) as an alias, so any link that leads there finds the same place.

**Checking a preview.** A device's read of a Maps page arrives as `hint.page`. It counts only for the place it names: the same name (or one a branch suffix longer), and the same customer id when the link had one. Its picture counts only if it is one of Google's own photos (googleusercontent or ggpht; Google's dimg proxy is unwrapped to the photo inside), never a map tile or the Maps icon. Only a signed-in person's preview is remembered.

**Remembering it.** A checked preview is kept in R2 by customer id, and applied to the stored place at once when there is one. A place stored or added later takes the last one remembered. The entity keeps the part that changes in new columns (migration 0013): `page_url`, `page_site`, `page_rating`, `page_rating_count`, and `page_fetched_at`. The bytes stay as stored. A place stored before this shows its Maps page from its data's `sameAs`, with no rating until someone shares it again.

**Pictures by origin.** `preview_origin` records where a picture came from, ranked: a drawn cover, then the thing's own data, then its canonical page, then its website (plan 33), then a client's offer. A picture is replaced only by one from higher up, so the Maps photo replaces a picture an agent offered first, and nothing replaces a thing's own. The same picture offered from higher up takes the better origin without being hashed again.

**An item's own picture.** `add_items` takes `image` on each input and `update_item` takes `image` (null puts the shared one back): an http or https image link on a public host. It shows for that item in place of the shared picture, travels when the item moves, and never touches the shared thing. The web item view has "Use another picture".

**How it shows.** The entity carries `page`: the URL, domain, site name, rating, count, and when it was read. Rows and cards add a line under the subtitle, "4.8★ (4,981) · maps.google.com". The item view shows the same line with the domain linked to the page, and the subtitle line names the page's domain. Resolve candidates carry `page` too.

**The share sheet.** For a Google Maps or Search link, short or long, `PageReader` sends the link-preview request and asks for English, so the server can read the title, and the phone's read now carries Google's photo, rating, and address.

## Not done

- The browser extension and the web add field can't read Google's preview: the extension's page has only Google's generic tags, and the web can't fetch Google. A link pasted there gets the place, and the photo and rating once anyone has shared that place from a phone.
- Ratings refresh only when someone shares the place again. The Worker can't read the page on a schedule.
- Other sites as canonical pages (Yelp, a shop's product page, a book's Open Library page) use the same columns and checks; only Google places are wired.
- Google's terms on showing its photos and ratings this way are unsettled; #134 keeps the question.
