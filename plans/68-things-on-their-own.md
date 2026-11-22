# Things on their own: made from links, shared without a collection

_Plan 68. 2026-11-21; decision 11, titles check joins that Wikidata can't make, added the same day at the owner's request. Proposed, not built. Asked for by the owner on 2026-11-21: "create and share aggregate entities without being in a collection, so a place, a person, a piece of media." Builds on [50](50-anchors.md) (a thing is an aggregate of the links that define it), [56](56-link-sources.md) (link sources as data), [58](58-public-people-and-credits.md) (`wikidata:` as an identity for any type), and [10](10-urls-layout-structure.md) (`/e/:id`). Amends 50's rule that only someone who holds a thing in a collection may anchor it._

## Summary

A place, a person, a film, a book, or an album is made from the links someone has for it, and shared by its own address, `/e/:id`, with no collection involved. Pasting four links to one film makes one film with four links on it, not four things. The links are joined through Wikidata, where each site's id is a statement on one item, and a person or a place that Wikidata lacks is joined on the id its own source gives (an IMDb `nm` id, a Google place id).

Only public records stand alone: the types whose catalog entry has `publicRecord: true` (place, person, film, album, track, book, product, app, typeface). Everyone already sees those (`canSeeEntity`), so standing alone grants nothing new. A note, a recipe, a contact, or a marble stays visible only through a collection, as plan 03 has it.

## The owner's test

Four links, one film, *That's Dancing!* (1985):

1. `https://share.google/EO7g2ZMaxvlCFdeBz`, which redirects to a Google search with `kgmid=/m/04jkjs`
2. `https://www.imdb.com/title/tt0090152/`
3. `https://www.rottentomatoes.com/m/thats_dancing`
4. `https://www.tcm.com/watchtcm/titles/2069`

All four are statements on one Wikidata item, Q7710886, instance of film (Q11424). Read from the Wikidata Query Service on 2026-11-21:

- P646 (Freebase ID, which Google's Knowledge Graph mids continue): `/m/04jkjs`
- P345 (IMDb ID): `tt0090152`
- P1258 (Rotten Tomatoes ID): `m/thats_dancing`
- P2631 (TCM Movie Database film ID): `2069`

## What happens today

Measured on `main` at 2026-11-21 against the local Worker (`vite dev`, signed in through `/api/auth/dev`). The local Worker has no `GOOGLE_PLACES_API_KEY` and no `OG_FETCHER_TOKEN`, so it fetches every page itself; production fetches Google's and walled pages through the fetcher (plan 39) and may answer links 1 and 2 differently. Production was not tested.

`POST /entities/resolve` with each link as `hint.url` and no `expect`:

1. share.google: a new **Place**, "That's Dancing!", no aliases, confidence 0.7. The Knowledge Graph resolver names the thing but has no type for it, and nothing reads the mid's Wikidata item.
2. IMDb: a new **WebPage**, `imdb.com/title/tt0090152`, confidence 0.5. The `imdb:` alias is read from `hint.uri` (`worker/src/resolvers/index.ts:52-53`) and never from an IMDb URL.
3. Rotten Tomatoes: a new **Movie**, "That's Dancing!", with only its URL as an alias, confidence 0.9. No `wikidata:` or `imdb:` id, so it would be a second film record.
4. TCM: a new **WebPage**, confidence 0.5.

Four links make three types of thing and four records.

The titles each link's page gives, fetched with a Safari user agent on 2026-11-21 (for the record; under decision 11 a Wikidata join doesn't compare them) (Wikidata's English label for Q7710886 is "That's Dancing!", with no aliases):

1. Google: "Google Search" as the page title. The name is only in the expanded URL's `q` parameter, `That's Dancing!`.
2. IMDb: no title; the page refused the request. Production reads IMDb through the fetcher, whose answer the IMDb row's `title_rating` pattern splits into title and rating.
3. Rotten Tomatoes: "That's Dancing! | Rotten Tomatoes", as both `<title>` and `og:title`.
4. TCM: "Watch That's Dancing! | TCM", as both.

Storing the film directly works without a collection. `POST /entities` with `wikidata:Q7710886` and `imdb:tt0090152` made a Movie, and the creator's Saved stayed empty. Signed out, `GET /api/entities/{id}` answered 200 and `/e/{id}` drew the film with `og:title` and `og:description`, `robots: noindex`, no Share button, and no Links tab (picture below). Anchoring it then failed: all four `POST /entities/{id}/anchors` answered 403, "Add the thing to a collection of yours first" (`holdsEntity`, `worker/src/entities/anchors.ts:480`, which counts only `member` rows from the person's own collections). The creator of the row was refused too.

![The film at /e/:id, signed out, on main](../docs/images/68-signed-out-thing.png)

The pieces that already exist:

- `create_entity` and `resolve_entity` (`/entities`, `/entities/resolve`); `add_anchor` and `list_anchors` (plan 50), with `list_anchors` open to signed-out readers.
- `link_source` rows for Google, Google Maps, Yelp, Tripadvisor, OpenTable, Wikipedia, IMDb, and Open Library (production, 2026-11-21). No row for Rotten Tomatoes or TCM, so links 3 and 4 would be kept as Unrecognized (plan 56).
- The Wikidata reader (`worker/src/wikidata/things.ts`) finds an item by a Wikipedia article or by `P345`, and it writes `wikidata:` and `imdb:` aliases. It does not read `P646`.
- `/e/:id` (`worker/app/routes/e.$id.tsx`) and `entityHead` in `worker/app/lib/meta.ts`.

## Decisions (Proposed)

1. **A public record stands alone.** Creating one, anchoring it, and sharing it need no collection. Personal-scope things and hash-identified types keep needing one, because a collection is still their only grant (plan 03: entities carry no grants).
2. **Links join through Wikidata.** Each link source row gains `wikidata_property`: `P646` on Google's Knowledge Graph row (from the `kgmid`), `P345` on IMDb, `P1258` on Rotten Tomatoes, `P2631` on TCM, and the property for each source added later. A recognized link becomes one statement lookup, and every link that answers the same item is one thing, stored under `wikidata:Q…` with the other ids as aliases. A link whose item disagrees with the others is reported back, not joined.
3. **Without a Wikidata item, the source's own id joins.** A place joins on `google-place:` (Maps, then Yelp, Tripadvisor, and OpenTable through the place they name, plan 38), and a person on `imdb:nm…`. A link that names no id is kept on the thing as an anchor and never joins two things.
4. **The type comes from the item, not the page.** Wikidata's `P31` maps to the catalog's class (film Q11424 → Movie, human Q5 → Person, and so on, a table in `spec/vocab/`), so a Knowledge Graph link is a film without the caller's `expect`, and an IMDb page that refuses the fetcher is still a film. A page's own JSON-LD comes second and the Knowledge Graph's subtitle third.
5. **Rotten Tomatoes and TCM become link sources**, as two rows (plan 56: data, no deploy): Rotten Tomatoes `/m/<slug>` and `/tv/<slug>`, TCM `/watchtcm/titles/<n>` and `/tcmdb/title/<n>/…`. TCM's second form is a guess until a page is read.
6. **Who may anchor a public record: anyone signed in.** `holdsEntity` widens for public records to the row's owner, anyone holding it in a collection, and anyone with a mark on it. Anchors already never change identity (#228, plan 50 as amended by 56), each carries its author, and only the author removes theirs. This is the decision most open to the owner (Open, 1).
7. **One call makes a thing from links.** `resolve_entity` takes `hint.urls` (up to 10) and answers one candidate with `anchors`: each link with `joined`, `unrecognized`, or `conflict` and the item it named. `create_entity` takes `anchors: [url]` and adds them in the same call, so an agent makes the film in two calls and the web in one round. This is generic over types, as plan 63 wants.
8. **The web gets "New thing from links".** On `/add`, pasting more than one link onto lines of their own offers "Make one thing from these" beside the existing save. It shows the candidate and each link's state, then creates the thing and opens `/e/:id`. No collection picker; "Add to a collection" stays on the thing's page.
9. **`/e/:id` is the share.** It gets the Share button (`shareLink` with its canonical URL), the Links tab signed out as well as signed in, and the share image the item pages already use (`entityHead` with the anchor's picture when the thing has none). A public record with a canonical anchor drops `noindex`; one without stays `noindex`.
10. **Things you made are found again by who made them, not through Saved.** Creating a standalone thing writes no `member` row. It is listed in a "Made by you" filter over `owner_id`, which needs no new table. A person who wants it in a list adds it.
11. **Titles check a join that Wikidata can't make.** Links that name the same Wikidata item join on that alone (decision 2); their titles are not compared. A join on a source's own id (decision 3: a place's `google-place:`, a person's `imdb:nm…`) also needs the link's title to match the thing's name, allowing small errors, because nothing outside the two pages confirms the id. Places are the main case: most cafes, shops, and restaurants have no Wikidata item.
    - **The thing's name** is the title of the first recognized link, or the name the source's own record gives (a Google place's `displayName`).
    - **A link's name** is its `og:title`, else its `<title>`, after the link source's own pattern. A new `title_pattern` column on `link_source` holds it as data, for example `^(?<title>.*?) - Yelp$`, or `^(?<title>.*?) \| Rotten Tomatoes$` should a film ever reach this path.
    - **Both sides are normalized** before comparing: Unicode NFKD with diacritics removed, lowercase, `&` read as "and", punctuation and apostrophes removed, whitespace collapsed, a leading "the", "a", or "an" dropped, and a trailing year in brackets dropped.
    - **A match** is either one name appearing as a whole run of words in the other, or an edit distance (Damerau-Levenshtein) of at most 1 per 8 characters of the shorter name, at least 1.
    - **Short names match exactly.** A normalized name of one word or under 5 characters matches only when the two are equal, so a cafe called "Mud" doesn't match "Mud Bay".
    - **A mismatch is reported, not joined.** The link comes back as `title_mismatch` with both names, and nothing is stored from it. Someone who still wants it on the thing adds it by hand as a link, under decision 6's rule, where it never touches identity.
    - **A page that gives no title**, on this path, comes back `title_unread` and does not join.
    - The owner settled this on 2026-11-21: "wikidata is good enough, titles useful for places where it's not possible." An earlier draft of this decision checked titles on every join.

## API

```yaml
/entities/resolve:
  post:
    requestBody:
      hint:
        urls: { type: array, maxItems: 10, items: { type: string, format: uri } }  # new; with url, at least one
    200:
      candidates: [Candidate]   # Candidate gains:
      # anchors: [{ url, state: joined | unrecognized | conflict | title_mismatch | title_unread, item: "wikidata:Q…" | null, site, title: string | null }]
      # name: the thing's name the titles were checked against
/entities:
  post:
    requestBody:
      EntityInput:
        anchors: { type: array, maxItems: 10, items: { type: string, format: uri } }  # new
/entities/{id}/anchors:
  post:
    description: "A public record: anyone signed in (decision 6). Anything else: someone who holds it in a collection of theirs, as now."
```

`link_source` gains `wikidata_property TEXT` and `title_pattern TEXT`, with a migration that fills the rows named in decisions 2 and 11 and adds Rotten Tomatoes and TCM. `entity_anchor` gains `title_checked INTEGER` (1, 0 for `title_unread`, null for links added by hand).

## Steps

1. **Measure production.** Run the four links through production's `resolve_entity` with the agent account's token, to learn what the fetcher changes about links 1 and 2. Record the answers here under Measured.
2. **Join through Wikidata.** The migration, `P646` and `P31` in `worker/src/wikidata/things.ts`, and the IMDb, Rotten Tomatoes, and TCM URL rules.
3. **Titles on source-id joins** (decision 11): a pure `titlesMatch(name, linkTitle)` in `worker/src/entities/`, unit-tested on its own, and `title_pattern` per source.
4. **`hint.urls` and `anchors`.** Spec first, then the resolver and `createEntity`; regenerate `spec/generated`.
5. **Anchoring a public record without a collection** (decision 6), after the owner's answer to Open 1.
6. **`/e/:id`:** Share, the Links tab signed out, `noindex` by decision 9, the share image.
7. **`/add`:** "Make one thing from these", and "Made by you".
8. **iOS and Android** open `/e/:id` in their web host; nothing native changes.

## Exit test

```sh
cd worker && npx vitest run tests/things-on-their-own.test.ts
```

With the four links from the owner's test as fixtures (their Wikidata answers recorded, no network), the test makes one Movie whose aliases include `wikidata:Q7710886` and `imdb:tt0090152`, with four anchors, all canonical (Google, IMDb, and, by step 2's rows, Rotten Tomatoes and TCM). The creator's Saved stays empty. Signed out, `/e/:id` answers 200 with `og:title` "That's Dancing!", an `og:image`, no `noindex`, and a Share button. A second person adds a fifth link and the thing's aliases don't change. A link to another film among the five comes back `conflict` and is not added. The four film links join with no title compared. The title check, in `titlesMatch.test.ts`, passes "That's Dancing! | Rotten Tomatoes" and "Watch That's Dancing! | TCM" after their patterns, passes "Thats Dancing" and "That's Dancin!" against "That's Dancing!", fails "That's Entertainment!", and fails "Mud Bay" against "Mud". A place from a Google Maps link and a Yelp page that name the same place id joins when the Yelp title matches, and a Yelp page for a same-id place under another name comes back `title_mismatch` and adds nothing. A person follows from two links, an IMDb `nm` page and a Wikipedia article, joined through Wikidata.

## Not in this plan

- Sharing a personal thing (a note, a recipe) by itself. It needs a grant on an entity, which plan 03 rules out.
- Correcting a shared record that is wrong (#228).
- Merging two existing records that turn out to be one (`same_as`, struck by plan 62, decision 8).
- Comments and hearts on a standalone thing. Both belong to items in collections (plans 22, 61).
- `thing_page` (plan 57); this plan's page is compatible with it.

## Open

The agent's recommendation for each, given in the thread on 2026-11-21, follows it.

1. **Who may anchor a public record** (decision 6): anyone signed in, or only its creator and the people who hold or marked it. The first lets a friend add the TCM link to your film; the second keeps the current rule's shape. Recommended: anyone signed in for links from a recognized source, which decision 11 and the conflict check already guard; the current rule for unrecognized links, which are any URL shown to everyone.
2. **Indexing** (decision 9): drop `noindex` on public records with a canonical anchor, or keep every `/e/:id` unindexed until there is a reason to be found by search. Recommended: keep `noindex`. Plan 05 refuses discovery, and link previews in Messages, Slack, and Discord work with `noindex`.
3. **Saved** (decision 10): "Made by you" as a filter, or every thing you make also lands in Saved, as a save from the share sheet does (plan 40). Recommended: Saved. It is private, so sharing `/e/:id` shows nothing of it; the thing is found again with no new screen; and the creator then passes the collection rule.

## Reopens when

- **Wikidata lacks the item for a kind of thing people make often** (local restaurants, small bands). Then decision 3's source ids carry the join for that type, and a source without an id stays an anchor.
- **Someone abuses open anchoring.** Then decision 6 narrows to Open 1's second answer.
