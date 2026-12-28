# Things on their own: made from links, shared without a collection

_Plan 69. 2026-11-21. Drafted as plan 68 and renumbered on merge, because [68](68-title-slugs.md) reached `main` first; the thing's address is `/e/{title-slug}-{id}` by that plan, and the Share button sends that form; decision 11, titles check joins that Wikidata can't make, added the same day at the owner's request, and decisions 6, 9, and 10 settled by the owner the same day. Built 2026-11-21 on branch `things-on-their-own`, except step 1; see As built. Asked for by the owner on 2026-11-21: "create and share aggregate entities without being in a collection, so a place, a person, a piece of media." Builds on [50](50-anchors.md) (a thing is an aggregate of the links that define it), [56](56-link-sources.md) (link sources as data), [58](58-public-people-and-credits.md) (`wikidata:` as an identity for any type), and [10](10-urls-layout-structure.md) (`/e/:id`). Amends 50's rule that only someone who holds a thing in a collection may anchor it._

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

![The film at /e/:id, signed out, on main](../docs/images/69-signed-out-thing.png)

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
6. **Who may anchor a public record** (settled by the owner, 2026-11-21). A link from a recognized source: anyone signed in. Decision 11 and the conflict check guard it, and anchors never change identity (#228, plan 50 as amended by 56). An unrecognized link: the row's owner, anyone holding it in a collection, or anyone with a mark on it, because it is any URL and everyone sees it. Each anchor carries its author, and only the author removes theirs.
7. **One call makes a thing from links.** `resolve_entity` takes `hint.urls` (up to 10) and answers one candidate with `anchors`: each link with `joined`, `unrecognized`, or `conflict` and the item it named. `create_entity` takes `anchors: [url]` and adds them in the same call, so an agent makes the film in two calls and the web in one round. This is generic over types, as plan 63 wants.
8. **The web gets "New thing from links".** On `/add`, pasting more than one link onto lines of their own offers "Make one thing from these" beside the existing save. It shows the candidate and each link's state, then creates the thing and opens `/e/:id`. No collection picker; "Add to a collection" stays on the thing's page.
9. **`/e/:id` is the share.** It gets the Share button (`shareLink` with its canonical URL), the Links tab signed out as well as signed in, and the share image the item pages already use (`entityHead` with the anchor's picture when the thing has none). Every `/e/:id` keeps `noindex` (settled by the owner, 2026-11-21): plan 05 refuses discovery, and link previews in Messages, Slack, and Discord work with it.
10. **A thing you make lands in your Saved** (settled by the owner, 2026-11-21), as a save from the share sheet does (plan 40). Saved is private, so sharing `/e/:id` shows nothing of it, and the thing is found again with no new screen. Sharing still needs no collection: the address is the thing's own, and a reader needs no grant.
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
    description: "A public record: anyone signed in for a link from a recognized source; its owner, a holder, or someone who marked it for any other link (decision 6). Anything else: someone who holds it in a collection of theirs, as now."
```

`link_source` gains `wikidata_property TEXT` and `title_pattern TEXT`, with a migration that fills the rows named in decisions 2 and 11 and adds Rotten Tomatoes and TCM. `entity_anchor` gains `title_checked INTEGER` (1, 0 for `title_unread`, null for links added by hand).

## Steps

1. **Measure production.** Run the four links through production's `resolve_entity` with the agent account's token, to learn what the fetcher changes about links 1 and 2. Record the answers here under Measured.
2. **Join through Wikidata.** The migration, `P646` and `P31` in `worker/src/wikidata/things.ts`, and the IMDb, Rotten Tomatoes, and TCM URL rules.
3. **Titles on source-id joins** (decision 11): a pure `titlesMatch(name, linkTitle)` in `worker/src/entities/`, unit-tested on its own, and `title_pattern` per source.
4. **`hint.urls` and `anchors`.** Spec first, then the resolver and `createEntity`; regenerate `spec/generated`.
5. **Anchoring a public record without a collection** (decision 6).
6. **`/e/:id`:** Share, the Links tab signed out, the share image.
7. **`/add`:** "Make one thing from these", saving into Saved.
8. **iOS and Android** open `/e/:id` in their web host; nothing native changes.

## Exit test

```sh
cd worker && npx vitest run tests/things-on-their-own.test.ts
```

With the four links from the owner's test as fixtures (their Wikidata answers recorded, no network), the test makes one Movie whose aliases include `wikidata:Q7710886` and `imdb:tt0090152`, with four anchors, all canonical (Google, IMDb, and, by step 2's rows, Rotten Tomatoes and TCM). The creator's Saved holds it. Signed out, `/e/:id` answers 200 with `og:title` "That's Dancing!", an `og:image`, `noindex`, and a Share button. A second person adds a fifth link and the thing's aliases don't change. A link to another film among the five comes back `conflict` and is not added. The four film links join with no title compared. The title check, in `titlesMatch.test.ts`, passes "That's Dancing! | Rotten Tomatoes" and "Watch That's Dancing! | TCM" after their patterns, passes "Thats Dancing" and "That's Dancin!" against "That's Dancing!", fails "That's Entertainment!", and fails "Mud Bay" against "Mud". A place from a Google Maps link and a Yelp page that name the same place id joins when the Yelp title matches, and a Yelp page for a same-id place under another name comes back `title_mismatch` and adds nothing. A person follows from two links, an IMDb `nm` page and a Wikipedia article, joined through Wikidata.

## As built

Built 2026-11-21 on branch `things-on-their-own`, steps 2 to 7. Not merged or deployed.

- **Step 1 (measuring production) was not run.** No production token was on the machine. The fixtures were recorded from this machine instead (`worker/tests/fixtures/things/thats-dancing.json`): Wikidata's item Q7710886, share.google's two redirects, and the Rotten Tomatoes and TCM page heads. Not checked: what Cloudflare's egress and the Netlify fetcher get from share.google, IMDb (which refuses non-browser requests), Rotten Tomatoes, and TCM in production. The film joins without reading any of those pages, but its link previews do read them.
- **Step 2.** Migration 0034 adds `link_source.wikidata_property` and `title_pattern` and `entity_anchor.title_checked`. `entity_anchor.kind` has had no CHECK since 0021, so no table rebuild. A rule's new `id` template is the value Wikidata states. google-kg is P646 (the kgmid), imdb is P345, rottentomatoes (`/m/` and `/tv/`) is P1258, tcm is P2631, and openlibrary is P648. Open Library's own resolver keeps single links, because it gives a book the `isbn:` ids that dedupe editions. IMDb also gained a `/name/nm…` rule. TCM's `/tcmdb/title/<n>/…` rule is a guess, because no page of that form was read. The P31 to catalog table is `spec/vocab/wikidata-classes.json`, read through `wikidataType`, and a class it lacks falls back to plan 58's SPARQL lookup. `itemForStatement` caches each (property, value) answer in BYTES for a month. A single IMDb or share.google link now resolves through Wikidata, ahead of the KG and places resolvers. A Wikidata item that is a Place, reached from a Google link, is left to the places resolver so the Google place id stays.
- **Step 3.** `worker/src/entities/titles-match.ts` holds `titlesMatch` and `titleByPattern`, unit-tested in `tests/titlesMatch.test.ts`. Title patterns are set for Yelp, Rotten Tomatoes, and TCM only. For a place's review page (Yelp, Tripadvisor, OpenTable), the source id is found with a Places Text Search on the page's title and JSON-LD address. That needs `GOOGLE_PLACES_API_KEY`. Without the key, such a page joins on its title alone. The id it finds must equal the thing's `google-place:` id; a different one is `conflict`.
- **Step 4.** The joining lives in `worker/src/entities/joins.ts`. The thing is the first link's Wikidata item that has a catalog type. With none, it is the first recognized link resolved alone, which for a place is its Maps link. Joined links' aliases (an IMDb `imdb:tt…`) are added when the type has no alias of that scheme. A stored thing found under any of the candidate's aliases comes back with `entity_id`. `create_entity` answers `links` with each link's state. A link no source recognizes is added only when the maker may add one (decision 6). A canonical link already anchoring another thing is `conflict`.
- **Step 5.** `mayAnchor` in `anchors.ts`. "A mark" means any of want, done, own, or like. `add_anchor` also answers 409 when a canonical link names another Wikidata item.
- **Step 6.** `/e/:id` sends `${PUBLIC_ORIGIN}/e/:id` from Share and sets `og:url`. A thing without a preview uses its first anchor's picture as `og:image`, skipping Google composites, and the page keeps `noindex`. The Links tab already showed signed out when a thing has links; `GET /entities/:id` carries them.
- **Step 7.** On /add, two to ten lines that are all links show "Make one thing from these" beside Add, which is unchanged. That button shows the candidate with each link's site and state, then makes the thing with the links that joined or that no source recognizes, and opens `/e/:id`. A thing that already exists is saved to Saved and given the links through `add_anchor`. `create_entity` puts a public record in Saved whenever the maker holds it in no collection, whether it is new or already stored.
- **Differs from the exit test.** The film has the four links first, plus the Wikipedia article its Wikidata item names, which plan 50's `syncAnchors` adds. The test checks the first four. The fifth link added by a second person is TCM's database page. The page itself (200 signed out, `og:title`, `og:image`, `noindex`, Share) was checked in a browser against `vite dev`. The vitest test checks `GET /entities/:id` signed out and `entityHead`, because the suite has no server-render harness.
- **Step 8** (iOS and Android) needed nothing.

## Sharing in a collection

_Settled by the owner, 2026-12-28._ A thing that is no public record (a recipe, a note) has a page at `/e/:id` that opens for no one else, so its Share button sent an address that answered Not found. It is shared in the context of a collection instead: Share sends `/@{handle}/{slug}/e/{title-slug}-{id}`, with the link key where access is by link, and the address opens with that thing selected and full screen (plan 74).

- **Which collections.** `GET /entities/{id}/share-links` lists the ones that would open for whoever is sent the link: public, or shared by link. It names only collections the viewer owns, was given, or opened by link, because plan 05 refuses discovery. A key goes to an admin, or to a visitor who came with it.
- **One** makes the button "Share in {collection}", since the link opens the whole collection. **Several** make it a menu. **None** leaves no Share button.
- **iOS** sends the address in the collection the item was opened from, else the thing's own when it is a public record.

## Not in this plan

- Sharing a personal thing (a note, a recipe) by itself. It needs a grant on an entity, which plan 03 rules out.
- Correcting a shared record that is wrong (#228).
- Merging two existing records that turn out to be one (`same_as`, struck by plan 62, decision 8).
- Comments and hearts on a standalone thing. Both belong to items in collections (plans 22, 61).
- `thing_page` (plan 57); this plan's page is compatible with it.

## Open

None. The owner settled the three open questions on 2026-11-21, one at a time: who may anchor (decision 6), indexing (decision 9), and Saved (decision 10).

## Reopens when

- **Wikidata lacks the item for a kind of thing people make often** (local restaurants, small bands). Then decision 3's source ids carry the join for that type, and a source without an id stays an anchor.
- **Someone abuses open anchoring.** Then decision 6 narrows recognized links to the owner, holders, and markers too.
