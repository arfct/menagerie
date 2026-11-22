# Anchors: the links that define a thing

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): any web link can be added and is kept as not canonical, and the sources are rows in `link_source`, not a fixed list ([56](56-link-sources.md)); how anchors are shown is [55](55-link-previews.md)'s._

_Plan 50. 2026-10-21. Builds on [38](38-canonical-pages.md) (one canonical page per shared thing), [39](39-page-fetcher.md) (the page fetcher), [29](29-image-previews.md) (pictures referenced at their source), and [18](18-type-catalog.md) (identifiers). Source notes: [Google share links](../docs/sources/google-share-links.md)._

_As built 2026-11-15 (#228): an anchor is never an identifier, including a link someone adds that a source recognizes (plan 56 had let its identifier join the aliases)._

## Why

A thing in Menagerie is an aggregate: a film's title and picture, a place's rating, a book's description, gathered from pages other organizations publish. Plan 38 gave a shared thing one canonical page and showed it as a line of text. That hides where the aggregate came from, and it leaves the picture, often another site's link-preview image, looking like Menagerie's own.

An anchor is a canonical link that defines a thing and supplies its data: a Google Knowledge Graph page for a film or a book, a Google Maps page or a Yelp page for a place, a Wikipedia article, the thing's own page. A thing has one or more. Each is shown on the thing's page the way iOS shows a link preview: the image, the title, the description, and the site. That shows the provenance, and it is the justification for using those previews in the aggregate: the picture is shown as the source's, linked to the source, not copied as ours.

## What an anchor is

- **A link and its preview.** The canonical URL, the kind of source, and what its link preview said when it was last read: the site name, title, description, image, and a rating where the source gives one. Kept in `entity_anchor`, one row per thing and URL (migration 0018).
- **Not identity.** An anchor doesn't merge two records; identity stays with identifiers (plan 18). Its canonical URL is kept as an alias as well, so resolving the same link again finds the stored thing. A Knowledge Graph id is kept only inside its URL, never as an identifier of its own (decided 2026-10-21). A source whose id the type already declares adds it: `imdb:` for a film, `olwork:` for a book.
- **Ordered.** The first is the primary anchor. Plan 38's `page` stays as it is, for the lists, which show one line; the thing's page shows every anchor.
- **Who added it.** Anchors from the thing's own data have no adder. An anchor someone added by hand records them, and only they can take it off.

## Sources

| Kind | Canonical link | Identifier | Notes |
|---|---|---|---|
| `google-kg` | `https://www.google.com/search?kgmid={id}` | (the URL only) | Google's own `og:url` for it. `share.google` and `g.co/kgs` links are expanded once, at save. Films, books, shows, people, and most else. |
| `google-maps` | `https://maps.google.com/?cid={cid}` | (the cid is in the link) | Plan 38's place page, now an anchor. |
| `yelp` | `https://www.yelp.com/biz/{slug}` | | Query dropped. |
| `wikipedia` | `https://{lang}.wikipedia.org/wiki/{title}` | | |
| `imdb` | `https://www.imdb.com/title/{tt}/` | `imdb:{tt}` | |
| `openlibrary` | `https://openlibrary.org/works/{id}` or `/books/{id}` | `olwork:` for works | |
| `web` | the page's own URL | | A WebPage thing's anchor is itself. |

Adding a link by hand takes only these kinds, so a shared thing can't be anchored to an arbitrary page. More sources are a row in the table and a line in `anchorSource()`.

## Reading a source

Previews are read with the page fetcher (plan 39). Google's pages, and any page that walls off the Worker (Yelp and Wikipedia answer a 403), go through the fetcher on Netlify, whose Apple link-preview request gets the preview page. For a Knowledge Graph link that is Google's `/knowledgegraphshares` page, with a poster-shaped `twitter:image`. A preview is read when an anchor is added, refreshed after a week when the thing is stored or added again, and never crawled.

The primary anchor's image is offered as the thing's picture at the `page` rank (plan 29's ranking), as plan 38 does for places. The card under it says where it came from.

## Knowledge Graph links as things

A new resolver, before the places resolver, takes a Google link that names a Knowledge Graph entity and no place: a `search?kgmid=` link, or a short link that expands to one. Google's preview page doesn't say what kind of thing it is, so the type comes from the request: the type asked for, or the type of the collection it is being added to, which the add flow now sends as `hint.expect`. Without one, the resolver steps aside and the link is kept as a web page, anchored to Google. A Knowledge Graph link with a type of Place steps aside to the places resolver too.

## API

- `Entity.anchors`: on `GET /entities/{id}` only, so the lists keep their request budget.
- `POST /entities/{id}/anchors` `{url}` adds a link (MCP `add_anchor`, scope `write:collections`). The person must hold the thing in a collection of theirs. (Plan 69 proposes that a public record needs no collection.) The link must be a known source. Its preview is read before the answer, so the card shows at once. A link that already anchors another thing is refused (409), and the answer names that thing.
- `DELETE /entities/{id}/anchors?url=` takes off a link its adder added (MCP `remove_anchor`).

## On the thing's page

A "Links" section (plan 37 already calls an item's recommender its source) under the thing shows each anchor as an iOS link preview, reusing the share sheet's `.link-preview` card: the image, the title, two lines of description, and the site, with the rating where there is one. The card links to the source. Under the cards, a field adds a link ("Paste a Google, Yelp, Wikipedia, IMDb, or Open Library link") for someone who holds the thing. A card they added has a remove button.

## Not now

- Merging two records that turn out to share an anchor (plan 08's `merged_into`).
- Pulling structured data (a film's year or director) from a source into the bytes. Anchors show the source; they don't rewrite the thing.
- Refreshing anchors on a schedule.
- Sources that need an API key and terms of their own (Yelp Fusion, the Places API's photos). Their pages' link previews are what we show.
