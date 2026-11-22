# Title slugs in addresses

_Plan 68. 2026-11-21. Amends [10](10-urls-layout-structure.md) (the route table). Asked for in Discord #a-menagerie: "add title-slug structures to entities, lists, and more, just so they're cleaner."_

## Why

Lists and people already read: `/@ty/tokyo-ramen`, `/@ty`. A thing did not: `/e/01M7GWKVZS2SMXARPND7YV3FEJ` on its own, and `/@ty/tokyo-ramen/e/01M7GWKVZS2SMXARPND7YV3FEJ` open in a list. Those are the addresses people copy, send, and see in exports. A thing has no owner and its title is not unique, so the title can't replace the id the way a list's slug replaced its id; it can go in front of it.

## Settled

1. **A thing's segment is `{title-slug}-{id}`, id in lowercase.** `/e/ichiran-shibuya-01m7gwkvzs2smxarpnd7yv3fej`, and the same segment under a collection: `/@ty/tokyo-ramen/e/ichiran-shibuya-01m7…`, `/saved/e/…`. ULIDs are Crockford base32 and case-insensitive, so the lowercase id is the same id; the API and the database keep the uppercase form.
2. **The id is the address; the words are not.** A route reads the trailing 26-character id (`idOfSegment`) and ignores what comes before it. A bare id, an id in either case, and a segment carrying an older title all find the thing.
3. **One canonical form, by redirect.** When the segment asked for differs from the thing's current one (a bare id, a renamed thing), the loader redirects to the current one, keeping the query, with `replace` on the client and 301 on the server. Old links, renderer `open` messages, the apps' `menagerie://e/{id}` hand-offs to the site, and `/c/{id}/e/{id}` share links keep working.
4. **The slug.** The title folded to lowercase ASCII words joined by hyphens (accents dropped, everything else a separator), at most 60 characters, cut at a word. A thing with no title, or one with no Latin letters left (`一蘭`), is its id alone. Lists keep their own rule (80 characters, `list` as the fallback) through the same function, `titleSlug` in `worker/src/slug.ts`; a list title longer than 80 characters is now cut at a word for new slugs, and stored slugs don't change.
5. **One module for every address.** `worker/src/slug.ts` (`titleSlug`, `thingSegment`, `idOfSegment`) is used by the web app's routes and links (`worker/app/lib/urls.ts`: `entityPath`, `itemPathIn`, `canonicalThingPath`), the item share link, and the server's exports, so no caller composes `/e/${id}`.
6. **Server-written addresses.** CSV and Markdown exports link a thing with no URL of its own to `/e/{title-slug}-{id}`. The share email links the readable `/@{owner}/{slug}`, with `/c/{id}` only when the owner is gone.

## Not changed

- **Lists and people.** Already `/@{handle}/{slug}` and `/@{handle}` (plans/10); `/c/{id}` stays their permanent form.
- **JSON export's collection `url`** stays `/c/{id}`: an export is kept, and the permanent form outlives a renamed list or handle.
- **The API.** Entities still answer by id, and IDs in MCP tools and the embedding host's context (plans/67) are the API's.

## Open

1. **Link-share addresses.** "Anyone with the link" hands out `/c/{id}?key=…`, and an item shared by link is `/c/{id}/e/{thing}?key=…`. Proposed: hand out `/@{handle}/{slug}?key=…` and have the readable route exchange the key for the cookie and strip it, as `/c/{id}` does now. It touches the access path (the cookie is held per collection id), so it is its own change.
2. **An entity `url` in the API.** Collections carry `url` so no client composes one; entities don't. Proposed: add `url` (the `/e/` form above) to the Entity schema so the apps and agents link the same address.
3. **Sections.** A section has an id but no address. Proposed: `#{section-slug}` on the collection page when a section is linked.

## Exit test

`worker/tests/slug.test.ts`: the slug rules, the segment and its id read back from every form, the canonical-path rule, and closing an item back to its collection. `worker/tests/item-share.test.ts`: the share address and its `og:url` carry the title.
