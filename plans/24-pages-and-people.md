# 24. Pages and people

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the cursor carries the section ([30](30-sections.md)); the Person statuses below were replaced by marks ([25](25-marks.md))._

Status: decided, being built. Companion to plans 17 (speed), 20 (type display), and 23 (TanStack).

Two things a 1,943-person collection showed. The page loads 100 items and stops, with a caption that says 100. And people show as "things", square, with no fields of their own.

## Pages

**Today.** `GET /collections/{id}` returns 100 members and `next`, the last row's `position`. The web app never reads `next`. The cursor itself is broken for ranked collections: unslotted items have a null position, so `next` becomes `"null"`, which parses to nothing and hands back page one, and `position > ?` never reaches a null row.

**Decision: keyset pages through one cursor, loaded as the reader scrolls.**

- The cursor is the pair the list is ordered by: `position` and `id`, as `"{position}:{id}"` with an empty position for null. A page after `(p, id)` is `position > p`, or `position = p AND id > id`, or `position IS NULL`; after `(null, id)` it is `position IS NULL AND id > id`. A bare number still works as a cursor, as `(n, "")`, so agents holding an old `next` are not broken.
- `next` is the last row's pair when the page is full, else null. A tag filter narrows the same ordered list, so the cursor is the same.
- The web app keeps its first page in the route loader for SSR, and loads the rest from the client with `useInfiniteQuery` keyed under `["collection", …, "pages"]`, so a write's invalidation of `collection` refetches what has been loaded. A sentinel at the foot of the grid or list asks for the next page as it comes into view; a "More" button does the same for keyboards and readers.
- The page's `items` is the first page plus every page loaded, deduplicated by item id. Everything downstream (the dialog, prev and next, the known-items cache, the hero) reads that one list, so nothing else changes. Prev and next stop at the end of what is loaded.
- The caption counts the collection (`item_count`), not the loaded items. With a tag or type filter it counts what is loaded, with "+" while more may come.
- `get_collection` over MCP keeps paging by `cursor`; the fix to the cursor is what it gains. Saved pages the same way through the same hook.

## People

**Today.** `Person` has no catalog entry: it inherits `Thing`, so its cards say "Thing", a collection of them says "things", `describe()` has no card fields for a subtitle, and the picture is the square cover every type gets.

**Decisions.**

- A `Person` entry: label Person, plural People, icon `person`, statuses `want, recommend` (you do not "own" a person), card `jobTitle, birthDate`, Wikidata identity inherited. Captions, type lines, counts, and share cards then say "people" through `typeMeta`, as marbles and places already do.
- A `ratio` display field: the shape of a card's picture, as a CSS aspect ratio. The default stays square (`1 / 1`), set once in `DEFAULT_DISPLAY` rather than in the stylesheet; `Person` sets `4 / 5`, portrait. The field is a collection override like the others, offered in the view settings as Shape: Square, Portrait, Landscape, and saved with them. A collection card's mosaic stays square.
- Pictures never take their natural size. A grid is a grid: every cover in it has the type's ratio, cropped from the center (or the top left where the type says so). Whatever variation remains is the caption's lines.

## What the build settled

- The cursor lives in `store.ts` as `encodeCursor` and `decodeCursor`; `members()` takes the pair. A bare number decodes to the position with `"~"` for the id, which sorts after every ULID, so an old cursor still passes the row it named.
- The web page's pages are `collectionPagesQuery` in `queries.ts`, keyed `["collection", id, "pages", tag, token, firstNext]`, fetched through `getCollectionPage`; `LoadMore` is the sentinel, a plain button until the observer runs, with a 600px margin so a page arrives before the reader reaches the foot. The first page's `next` is in the key, so a reload of page one starts the pages over.
- `countOf(c, n)` in `lib/types.ts` is the one place for "12 people" / "12 things"; the page caption, the collection cards, the OpenGraph description, and the share-card SVG use the type's words.
- The variable heights with frames off were the cover itself, not the captions: a box with an `aspect-ratio` and visible overflow takes its content's minimum height, so a tall picture stretched it. `.cover` has `min-height: 0`, and keeps its ratio framed or not.
- Saved still loads its first page only; it has no `next` of its own in the page, and it is the one list a person prunes. Left for when it needs it.

## Share, Friends, and the October 6 design pass

- **Invite links.** Copy invite in the Share dialog makes a link that adds whoever opens it as a named person at the role chosen beside it (`invite_link`, migration 0006; `POST /collections/{id}/invite-link`, `POST /invites/{token}`, the web route `/i/{token}`). One link per collection and role, kept until regenerated, capped at edit, never lowering a role someone holds; revoke-all clears them. The general access row keeps its own Copy link: the key link for "anyone with the link", the collection's address for friends and the public.
- **Roles** read as verbs: View, Comment, Edit, Admin, Owner. Every choice in the dialog is as wide as the word chosen: the words are a span and the native select lies over them unseen.
- **Friends** replaces Following at `/friends` (`/following` redirects). The people first, with requests to accept; then each friend's collections you can see, what is shared with you, and what you follow; then what happened lately, by day, with a run of the same change to one collection told once ("added 12 people to Hot or Not") and its first six pictures. Sharing and housekeeping changes stay in the collection's own history. The feed carries `targets` for a bulk add so the pictures come with it.
- **Renderers** may answer `focus(id)` in many mode; the map centers the pin and rings it, and the collection page calls it as the pointer moves over the list beside the map.
- **Dimming.** With a pane fixed to the page's edge (the map, the comments), the page recedes behind a dialog by opacity alone; a transform would carry the pane with it.

