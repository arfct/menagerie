// Generated from spec/openapi.yaml by spec/scripts/build.mjs. Do not edit.
export type paths = {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness and schema check */
        get: operations["health"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The signed-in person */
        get: operations["getMe"];
        put?: never;
        post?: never;
        /**
         * Delete the account
         * @description Hard-deletes owned collections and annotations, tombstones comments on others' lists, deletes every row naming the person, releases the handle (plans/03, Safety).
         */
        delete: operations["deleteAccount"];
        options?: never;
        head?: never;
        /** Change handle, display name, avatar, or bio */
        patch: operations["updateProfile"];
        trace?: never;
    };
    "/types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The type catalog, with inheritance applied
         * @description Every type the product describes (plans/18, plans/43), each once, by both of its names: its class in the vocabulary (`schema:Recipe`, `artifact:Palette`) and the media types it is stored as. For each: what to `write` now (media type and subtype), whether the product can make one, its schema page, a one-line `shape` for types with an Artifact shape, its name, icon, marks, the fields its card shows, its ancestors, and the identifiers it may carry (scheme, pattern, example). Call `get_type_schema` for a type before writing it the first time: it gives the properties, a JSON Schema, and an example.
         */
        get: operations["listTypeCatalog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/types/{type}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * One type's schema, by its class or any of its media types
         * @description Everything needed to write a thing of a type (plans/43). `type` is any name the type has: a class (`Recipe`, `Palette`, `artifact:Palette`, `https://schema.org/Book`), a media type (`text/markdown`, `text/vcard`, `image/png`), JSON-LD with its subtype (`application/ld+json;Palette`), or a media type the type was stored as before. URL-encode a media type's slash in the path (`text%2Fmarkdown`). The answer says what to `write` now (media type and subtype), the class chain, the identifiers the type may carry, and for JSON-LD types each property with its meaning, its range (enumeration members inline), whether it is required or shown on cards, a JSON Schema (draft 2020-12) to check a body against, an example body, and the `@context` to use. Types from schema.org list their common and card properties; their page lists the rest. A body that misses an Artifact type's schema is still stored, and the write answers with `problems`.
         */
        get: operations["getTypeSchema"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/renderers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The renderer registry, with script URLs made absolute
         * @description Which renderer draws each media type and what it can do: modes one, many, preview, and edit; trust page or frame (plans/13). Public, so any client can draw what the product draws.
         */
        get: operations["getRenderers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/nav": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * The viewer's own collections, newest change first, for navigation
         * @description One statement with no summaries, so the shell's column can list a person's collections on every page without the cost of the full collection list.
         */
        get: operations["getNav"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Which of the viewer's collections changed since a cursor
         * @description For a client that keeps its own copy of a person's collections (plans/76).
         *     The collections are those they own (Saved too), those shared with them by
         *     name, through a group, or with the Friends of someone who added them, and
         *     the public ones they follow.
         *
         *     Call it first with no cursor: `changed` is empty and `collections` names
         *     everything to read. Then call it with the last `cursor`, and while `more`
         *     is true call again at once. Read again each collection in `changed`. On the
         *     last page `collections` names every one the person can open now: read any
         *     the copy lacks, and drop any it holds that isn't named. A collection that
         *     was deleted, or that the person can no longer open, is only left out, never
         *     named, and why is not said. Store the cursor once its page is applied.
         *
         *     A collection counts as changed when activity is recorded on it: its items,
         *     their order, notes, tags, metadata, sources, and pictures, its own title and
         *     settings, sharing, comments, and new hearts. Not counted: an edit to a
         *     thing's own record, picture, or links; a heart, comment, comparison, or
         *     ranking taken back; a heart's emoji changed; a tier given in ranking; an
         *     email invitation cancelled or a request for access declined; a private
         *     note; what a deleted account leaves behind;
         *     a person's new name or handle; a role that changes with a group or
         *     Friends while the collection stays open to them.
         */
        get: operations["listChanges"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/types": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * How many distinct things the viewer keeps, by media type and subtype, across the collections they own
         * @description Feeds the Gallery, which lights the types a person keeps (plans/11, plans/13).
         */
        get: operations["getTypes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/saved": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The implicit Saved collection, with the viewer's marks */
        get: operations["getSaved"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/feed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Activity from the people you added to Friends, newest first */
        get: operations["feed"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Notifications, unread first */
        get: operations["notifications"];
        put?: never;
        /** Mark notifications read */
        post: operations["markNotificationsRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/friends": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your Friends, and who shares with you
         * @description Your Friends are the people you added, who see what you share with friends; each is `mutual` when they added you too (plans/48). `shares_with_you` are people who added you whom you haven't added, newest first, each `new` if added since you last looked at Sharing. Blocked people are left out.
         */
        get: operations["listFriends"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/friends/seen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Mark who shares with you as seen
         * @description Clears Sharing's count of new adds (plans/48).
         */
        post: operations["markSharingSeen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/seen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that a one-time line or card has been seen
         * @description The onboarding lines (plans/38, item 3; #127) show once per account, and the Save from anywhere card (#128) until it is dismissed. GET /me lists what has been seen as `seen`.
         */
        post: operations["markSeen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/known": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * People you already share a collection with, not in your Friends
         * @description Only people with a grant on a collection you own, or who own one you have a grant on (plans/48); never strangers. Offered on Sharing with Add to Friends.
         */
        get: operations["listKnownPeople"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/tokens": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Personal access tokens and connected clients */
        get: operations["listTokens"];
        put?: never;
        /**
         * Create a personal access token
         * @description The secret is returned once. Used by MCP hosts before OAuth exists and by scripts.
         */
        post: operations["createToken"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/friend-invites": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Addresses you added that haven't joined yet */
        get: operations["listFriendInvites"];
        put?: never;
        /**
         * Add someone to your Friends by their email address
         * @description An address already on an account, the one it signed up with or one added later, adds that person to your Friends now (kind `added`, plans/48). Any other address waits in your Friends (kind `invite`): nothing is sent, and it becomes an add when the address joins or is added to an account. Only you see the address.
         */
        post: operations["inviteFriend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/friend-invites/{invite_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                invite_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove an address that hasn't joined yet */
        delete: operations["withdrawFriendInvite"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/invited-by": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Who invited you, from the invites you took up this week
         * @description The senders of the email invites you accepted, or claimed by signing up, in the last seven days, newest first, each with where you stand with them and whether the invite was to a collection or to be friends (plans/45). Read from the invites, never from a link, so the welcome page can suggest only people who really invited you.
         */
        get: operations["listInvitedBy"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/emails": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Your email addresses and how each signs in
         * @description From a signed-in browser only. An address only email sign-in uses, such as one an accepted invite added (plans/44), is `removable`; one a Google or Apple sign-in carries is not, and neither is your last way to sign in.
         */
        get: operations["listEmails"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/emails/{email}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                email: string;
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove an address from your account
         * @description It stops signing you in, and invites to it no longer reach you. Refused for an address a Google or Apple sign-in carries, and for your last way to sign in.
         */
        delete: operations["removeEmail"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/tokens/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description A token id or a client id. */
                id: string;
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke a token or every token of a connected client */
        delete: operations["revokeToken"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/deleted": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Recently deleted
         * @description Collections deleted and items removed in the last 30 days, newest first: those you deleted, and those anyone removed from a collection you own. Nothing here shows anywhere else, to anyone. `restore` puts one back; after 30 days it goes for good.
         */
        get: operations["listDeleted"];
        put?: never;
        post?: never;
        /**
         * Empty Recently deleted, for good
         * @description Purges every entry the person could restore. It cannot be undone, so it is done in the web app: no MCP tool, and a token other than a signed-in browser's is refused (plans/62, decision 4).
         */
        delete: operations["emptyDeleted"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/deleted/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Delete one entry of Recently deleted for good
         * @description A collection takes the items removed from it with it. Web app only, as emptyDeleted.
         */
        delete: operations["purgeDeleted"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/deleted/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Restore from Recently deleted
         * @description Give the id from list_deleted: a collection's id puts it back with its items, sharing, and link (under a new address if its own was taken meanwhile); an item's id puts it back in its collection, with its note, comments, and hearts. An item whose collection is also deleted needs the collection restored first.
         */
        post: operations["restoreDeleted"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/{provider}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Start sign-in with google or apple */
        get: operations["authStart"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/{provider}/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Provider redirect target */
        get: operations["authCallback"];
        put?: never;
        /** Apple posts the callback with form_post */
        post: operations["authCallbackPost"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Send a magic link */
        post: operations["authEmailStart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/email/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Magic link target
         * @description Answers a page whose button posts the token; opening the link uses nothing up, so a mail scanner that follows it cannot spend it.
         */
        get: operations["authEmailVerify"];
        put?: never;
        /**
         * Use a magic link and sign in
         * @description The page's button. Uses the token once, sets the session cookie, and redirects to where sign-in was headed. A post from another origin is refused.
         */
        post: operations["authEmailVerifyPost"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/invite/{token}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Sign in as an emailed invite's address and accept it
         * @description The invite's token reached the invited inbox, so it signs in as that address the way a magic link does (plans/44): the person with the address, or a new one. Then it accepts the invite and redirects to the welcome page (plans/45), which goes on to the collection or to Sharing.
         */
        post: operations["authInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/unsubscribe/{token}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        /**
         * Whether an unsubscribe link is valid and already used
         * @description Changes nothing, so a link scanner can't unsubscribe anyone.
         */
        get: operations["unsubscribeStatus"];
        put?: never;
        /**
         * Stop invite emails to an address
         * @description The one-click target of an invite email's List-Unsubscribe header (RFC 8058), and the unsubscribe page's button. The token is a signed hash of the address. Collection invites to the address stop being emailed; they still wait, and resolve if the address signs up. Sign-in links, which a person requests, are unaffected.
         */
        post: operations["unsubscribe"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/dev": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Development sign-in by handle, only when DEV_LOGIN is set and the origin is localhost
         * @description Creates the person if needed and sets a session cookie. Never available in production; the route answers 404 unless the Worker runs with DEV_LOGIN=1 on a localhost origin.
         */
        post: operations["authDev"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End the session */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start a browser session from a first-party client's token
         * @description The share sheets' web views (plans/16) hold an OAuth token, not a cookie. A token issued to one of the product's own clients (plans/14) exchanges for the session cookie of its person; any other token is refused, because a session is wider than a scoped token. `client` names the one first-party client the token must belong to: the share page framed by a Safari web extension sends `extension`, so only a token from Menagerie's own extension lets it act (plans/41, #224). When the request already carries a session for another person, nothing changes and the answer is 409.
         */
        post: operations["authSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Turn messy input into candidate entities with confidence
         * @description Accepts a name, a URL, pasted bytes, or an alias URI, and returns
         *     candidates. Does not write. An importer calls this per row, then
         *     `add_items` with the chosen ids (plans/02, Resolvers).
         *
         *     The surest hint is an identifier (`hint.uri`); a candidate carries its
         *     own as `aliases`. Per type: places (Place, Restaurant,
         *     FoodEstablishment) take google-place:, osm:, or wikidata:; books
         *     isbn: or olwork:; movies imdb:; products gtin:, asin:, or upc:;
         *     music isrc: (recordings) or upc: (albums); games igdb: (and
         *     nintendo: for video games); apps bundle:; anything wikidata:. The
         *     full list, with patterns and examples, is GET /types.
         *
         *     A Google Maps or Search link of any form works as `hint.url`,
         *     short links included (maps.app.goo.gl, goo.gl/maps, g.co/kgs,
         *     share.google): it is expanded and read for the place's name,
         *     address, point, and ids (plans/38). A place candidate carries
         *     `page`, its Google Maps page with the rating and count Google
         *     gives. If you read that page's link preview yourself (as a link
         *     preview crawler gets it), send its og: tags in `hint.page`; when its
         *     name matches, its photo and rating become the place's.
         *
         *     For a place, a name alone can match several branches. Candidates
         *     that share a name carry `same_name` (how many) and a confidence
         *     too low for `add_items` to store one unasked (plans/32). Give what
         *     you have apart from the name: `hint.address` (a Takeout row's
         *     address) or `hint.neighborhood` is searched with the name, and an
         *     address that matches one branch's own settles it; `hint.near`
         *     ({lat, lng}) settles it when one branch is clearly the nearest.
         *     Then check each candidate's address. When two inputs resolve to
         *     the same place, `add_items` reports the second as a duplicate
         *     rather than adding it.
         *
         *     A candidate not stored yet carries `entity_input`, with `image` when
         *     a picture was found (a page's og:image; for a place, its Google Maps
         *     photo when one was read, else its website's og:image);
         *     adding it, or `add_items` with `resolve`, keeps that image as the
         *     preview.
         *
         *     Several links to one thing (plans/69): send them as `hint.urls`, up
         *     to 10, and the answer is one candidate with `anchors`, what became
         *     of each link. Links whose ids name the same Wikidata item are one
         *     thing (a Google share link, an IMDb page, a Rotten Tomatoes page,
         *     and a TCM page of one film), stored under `wikidata:Q…` with the
         *     other ids as aliases, and the type comes from the item. A link
         *     Wikidata can't place (most cafes and shops) joins on its source's
         *     own id only when its page's title names the thing (`name`). Then
         *     create_entity with the candidate's `entity_input` and `anchors` set
         *     to the links whose state is `joined` or `unrecognized`.
         */
        post: operations["resolveEntity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * What pasted text or a link would be saved as, for someone not signed in yet
         * @description The paste field on the signed-out Gallery (plans/62, decision 5;
         *     #126). Public on purpose, and narrow: it reads only what was pasted
         *     and, for a link, the page itself, with no paid lookup (no Google
         *     Places call), no search of what anyone has saved, and no write of
         *     any kind, the page cache included. A Maps link becomes a place from
         *     the link alone; an address becomes a place by its words; colors
         *     become a palette; JSON-LD keeps its type; anything else is a note.
         *     Limited per address to 10 a minute and 100 a day. Signed in, use
         *     resolveEntity, which does all of this and more.
         */
        post: operations["previewEntity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Store typed bytes, idempotent on (media type, content hash)
         * @description Before writing a type for the first time, call get_type_schema: it says which media type and subtype to write, the properties a body takes and what each means in that type, and an example. A Recast (subtype DreamCast) is written this way too. A body that misses an Artifact type's schema is stored anyway and the answer carries `problems`. A marble (plans/12, plans/43) is application/ld+json with subtype Marble and a body such as {"@context": "https://types.artifact.com/context.jsonld", "@type": "Marble", "baseColor": "#2563eb", "seed": 7}: a hex color and a whole-number seed from 0 to 4294967295, plus optional "marbleStyle" (SwirlMarble, CatseyeMarble, or RibbonMarble), "swirlCount" (1 or 2), "secondColor" (a hex color), and "name"; get_type_schema for Marble gives the whole schema. The seed draws everything else. Without a name or a title, it is named by color and style, such as "Blue swirl". The former media types (text/vnd.menagerie.colors, application/vnd.menagerie.marble+json, text/vnd.menagerie.prompt) are still accepted and stored as their JSON-LD class. Storing a shared record (a place, film, book) that already exists answers that record as it is: aliases sent with it are not added, and the response header `X-Aliases-Not-Added` names them. A public record (a place, person, film, book, album, track, product, app, typeface) stands alone: it needs no collection, and it lands in your Saved when you hold it in no collection of yours (plans/69). `anchors` adds links to it in the same call, each checked as add_anchor and resolve_entity's `hint.urls` check them; the answer's `links` says what became of each.
         */
        post: operations["createEntity"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Prefix match on title plus exact match on alias */
        get: operations["searchEntities"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Search the things, notes, and collections you keep
         * @description Issue #120. Words in titles, in descriptions and text, in the notes on items, and in collection titles and headers, over the collections the viewer reaches: their own, those shared with them by name, group, or Friends, and public ones they follow. Every word must match, each as a prefix. Ranked: a title equal to the query, then one that starts with it, then by relevance. Without `in`, the collections and one section per type (in order of each type's best match) with the first five each and a total; with `in` (a type key such as place, or collections), that section alone, 50 at a time, paged by `cursor`. Needs sign-in.
         */
        get: operations["search"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** An entity's record without its bytes */
        get: operations["getEntity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/anchors": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The links that define a thing, with what each one's preview says
         * @description Plans/55. Links the thing's data names (its Maps page, its own website, sameAs links) that aren't kept or read yet are read first, within a short budget; `syncing` is true when some are still being read, and a second read a few seconds later has them.
         */
        get: operations["listAnchors"];
        put?: never;
        /**
         * Anchor a thing to a link that defines it
         * @description Plans/50, plans/56, plans/69. Who may: for a public record (a place, person, film, book, album, track, product, app, or typeface), anyone signed in may add a link from a known source, and its owner, someone who holds it in a collection, or someone who marked it may add any other link; for anything else, someone who holds the thing in a collection of theirs. Takes any web link. A link from a known source that may anchor the thing's type (Google Knowledge Graph and share.google links, Google Maps, Yelp, Tripadvisor, OpenTable, Wikipedia, IMDb, Open Library, Rotten Tomatoes, TCM, and any the service adds) is kept in its canonical form; any other is kept as given with canonical false, shown to everyone marked as such, and upgraded when a source comes to recognize it (where its page redirects is tried at once). The preview is read before the answer. A link is not an identifier: adding one never changes the thing's aliases. 409 when a canonical link anchors another thing, or names a Wikidata item other than the thing's.
         */
        post: operations["addAnchor"];
        /**
         * Take off a link you anchored a thing to
         * @description Plans/50. Only a link the viewer added; the anchors a thing's own data names stay.
         */
        delete: operations["removeAnchor"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/credits": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * Who did what on a creative work, cast with the characters they played first
         * @description Plans/58. For any creative work with a Wikidata item (found by its `wikidata:` alias, or by its `imdb:` id): Wikidata's cast (P161, with the character role P453), director (P57), author (P50), performer (P175), and composer (P86), and for a film or series the character names from the English Wikipedia article's Cast section, in the article's order. Cast members Wikidata has and the article lacks follow the article's rows, marked `uncredited`. Each person with a Wikidata id has a shared Person record, named by `person.sameAs`: a read that may create shared records. It finds them, or creates up to 30 per read as the service (no person owns them); past that a person is credited by name and id without a record. `source` links where the row came from. Empty when the work has no Wikidata item. Cached for 30 days per work. The work must be stored first, since this takes its entity id: resolve_entity (hint.uri `wikidata:Q…` or `imdb:tt…`, or its Wikipedia link), then use the candidate's `entity_id`, or create_entity with its `entity_input` when it has none.
         */
        get: operations["getCredits"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/people": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The shared records a Recast names, for drawing it
         * @description Plans/60. For a Recast (DreamCast): the shared records its body's `wikidata:` and `imdb:` ids name (each actor and director, and the film or series), keyed by the id as the body writes it, each with the record's entity id and its picture (`preview`, with a ThumbHash to draw until it loads). Found by alias in one query; an id with no record is absent. The product's renderer draws these in place of the body's own image URLs and links each person to `/e/{id}`. Empty for any other thing. For an agent, the body already names everyone; this is for pictures and links. No MCP tool.
         */
        get: operations["getEntityPeople"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/share-links": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The addresses the viewer can send a thing at
         * @description Plans/69. `standalone` is the thing's own address when it is a public record, which anyone may open, else null. `collections` are the collections holding it that would open for whoever is sent the link, each with the thing's address inside it: public ones, and link-shared ones with their key, given to an admin or to a visitor who came with it. Only collections the viewer owns, was given, or opened by link are listed. The link opens the whole collection, with the thing full screen. No MCP tool.
         */
        get: operations["getShareLinks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Shared records of a class by name, for an editor's suggestions
         * @description Plans/58, decision 6. Wikidata items whose name matches `q` and whose class is one the catalog lists for `class` (a Person is a human, Q5), with a picture where Wikidata has one. A renderer in edit mode asks through `port.post({ lookup })`; the product answers with this list. A chosen result is written into a body as `{ "@type": class, "sameAs": "wikidata:Q…", "name": … }`; the record is made when the body is saved. For an agent: a search by name for a public figure or a film, series, book, or album (class Person, Movie, TVSeries, Book, MusicAlbum), with the `wikidata:` id to pass to resolve_entity as hint.uri. Better than resolve_entity's text hint when the name is known and the thing is a shared record.
         */
        get: operations["lookupRecords"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The preview image, when the entity has one
         * @description Passes roleFor. A copy of the image the entity's bytes name, stored under preview/{id}; for an image entity, the image itself. 404 when there is none. A collection's link key, as the lk_{collection id} cookie or `token`, opens the things in that collection (plans/62, 2.4).
         */
        get: operations["getEntityPreview"];
        /**
         * Store a drawn cover for a type no server can draw
         * @description Owner only, and only for types whose cover the browser draws (marbles, plans/12). The body is a PNG of at most 1 MB, stored under preview/{id}; a second call replaces it.
         */
        put: operations["setEntityPreview"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/bytes": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The bytes, as an attachment with nosniff
         * @description Passes roleFor. Answers Content-Disposition attachment and X-Content-Type-Options nosniff; the render origin fetches through this route. A collection's link key, as the lk_{collection id} cookie or `token`, opens the things in that collection (plans/62, 2.4).
         */
        get: operations["getEntityBytes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The entity in a portable format, including the ephemeral link
         * @description `text` is the type's own plain-text export, for a type whose renderer has one (a Recast's is a line naming the film and one line per role); other types answer 400.
         */
        get: operations["exportEntity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/marks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set or clear the viewer's marks on many things
         * @description The bulk form of set_marks: the same change to each thing, up to 100 at a time, one write against the rate limit (its things count against the hourly budget). Each of want, done, and own is true to set it or false to clear it; leave one out to keep it. Things the viewer can't see are skipped. It takes no like (a body with like answers 400): a heart is given on an item in a collection, with heart (plans/62 decision 6).
         */
        put: operations["markThings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/marks": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The viewer's marks on a thing, and the friends' marks they may see
         * @description Marks are what a person has with a thing (plans/25): want, done, own, like. The type's words for each are in the type catalog.
         */
        get: operations["getMarks"];
        /**
         * Set or clear the viewer's marks on a thing
         * @description Each of want, done, and own is true to set it or false to clear it; leave one out to keep it. Done set again counts another time. Setting done clears want unless want is set in the same call; want can be set again after. A like is a heart, given in a collection with `heart` (plans/61), not here. `private` keeps this thing's marks, its like included, to the viewer. A thing the viewer marks is kept in their Saved. Answers the marks, and the type's words for them in `words`.
         */
        put: operations["setMarks"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * Deprecated (plans/25): the viewer's status on a thing, read from their marks
         * @description One lookup for one thing, for the item sheet; the whole Saved collection is not needed for it.
         */
        get: operations["getStatus"];
        /**
         * Deprecated: use set_marks. Sets the mark a status stands for
         * @description Kept for one release (plans/25). been sets done, want sets want, own sets own, recommend sets like; null clears all four. Adds the entity to Saved when a status is set.
         */
        put: operations["setStatus"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/override": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        /**
         * The viewer's own title for a shared record, seen by no one else
         * @description For a shared record (a place, film, or book everyone who saved it sees) whose title is wrong for the viewer: the title given here is what the viewer sees on the thing and in their lists; everyone else keeps the record's. Null takes it back. 400 for a thing of the viewer's own, which is edited instead (replace_item_entity). No MCP tool.
         */
        put: operations["setEntityOverride"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entities/{id}/note": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        /** Set or clear the viewer's private note on an entity */
        put: operations["annotate"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Collections the viewer may see, mine by default */
        get: operations["listCollections"];
        put?: never;
        /** Create a collection */
        post: operations["createCollection"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/imports/google-maps-list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Turn a shared Google Maps list into a collection, from its link
         * @description Give the link a Google Maps list is shared by (maps.app.goo.gl/…,
         *     google.com/maps/@/data=…!11m…, or google.com/maps/placelists/list/…).
         *     The list's public page is read on the server, and each place in it is
         *     resolved the way add_items resolves a place (plans/32, plans/38): by
         *     its name, address, and point, proven by its Maps customer id. The
         *     places go into a new collection titled as the list (or `title`), in
         *     the list's order, each with the list's note and the list as its
         *     source; or into `collection_id`, appended. The list's owner is not
         *     recorded. At most 100 places are read (`truncated` says the list had
         *     more) and about 25 seconds are spent resolving; places not reached
         *     come back `not_reached`, and sending the same link with the
         *     `collection_id` the first call made picks them up, the places already
         *     there coming back `already`. Places that could not be settled come
         *     back `unresolved` with their candidates: add the right one with
         *     add_items. Only a list its owner shared by link or made public can be
         *     read; any other answers 404. Counts against the hourly budget as one
         *     write per place.
         */
        post: operations["importGoogleMapsList"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** A collection with its items */
        get: operations["getCollection"];
        put?: never;
        post?: never;
        /**
         * Delete a collection and its items
         * @description The collection, its items, its sharing, and its link move to Recently deleted for 30 days and vanish for everyone who could see it. `restore` brings it all back; after 30 days it goes for good.
         */
        delete: operations["deleteCollection"];
        options?: never;
        head?: never;
        /** Change title, description, cover, region, or ordering */
        patch: operations["updateCollection"];
        trace?: never;
    };
    "/collections/{id}/items": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add one or many entities, resolving hints inline
         * @description The bulk path for imports. Up to 500 items per call; one write against the rate limit, and its items count against the hourly budget. `results` says what happened to each input, in order: added, already in the collection, the same thing as an earlier input (`same_as`; the first input's note, tags, and place win), or unresolved. A place whose name matches several branches is never stored from the name alone: it comes back unresolved with the branches as candidates, each marked `same_name` (plans/32). Give `hint.address`, `hint.neighborhood`, a `near`, or the place's identifier to tell them apart, or add the chosen candidate by its `entity_input`. Two inputs that still resolve to the same thing come back as a duplicate. An `entity_id` naming someone else's own thing (a note, a contact, a marble you see through their collection) adds a copy in your name, whose id the result gives; a person's profile cannot be added (plans/62, 1.4). When the things came from somewhere worth crediting (an article, a list, a friend), give each input a `source` with a name and, if there is one, a link; the item records who added it and through which agent on its own. An input given as `entity` of a type you have not written before: call get_type_schema first; a body that misses the type's schema is added anyway, and its result carries `problems`; one missing an identifier its type declares carries `warnings`.
         */
        post: operations["addItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/move": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move items to another collection
         * @description Adds the entities to the target collection the viewer may edit and removes them from this one, as one operation with one activity row on each side.
         */
        post: operations["moveItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/copy": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Copy items to another collection
         * @description Adds the items' things to a target collection the viewer may edit and leaves them here (plans/52). From a collection the viewer can edit, each copy carries the item's note, tags, metadata, source, and picture; from one they only view, it credits whoever added the thing there. Comments, reactions, and likes stay with the original. Things already in the target are skipped.
         */
        post: operations["copyItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/remove": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Remove many items
         * @description The bulk form of remove_item; one activity row. Each item goes to Recently deleted for 30 days, where `restore` puts it back.
         */
        post: operations["removeItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/update": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Change many items' notes, tags, metadata, or source
         * @description The bulk form of update_item: the same change to each item, one activity row, and one write against the rate limit (its items count against the hourly budget). `tags` replaces each item's tags; `add_tags` and `remove_tags` change them and leave the rest, so they can't be sent with `tags`. `source` credits every item to one source, such as the article they all came from; null clears it. `metadata` replaces each item's metadata; `merge_metadata` patches it (RFC 7396), so one call can set `{"condition": "mint"}` on every item and keep the rest; send one, not both. Fields left out stay as they are. To move items between sections, use move_items.
         */
        post: operations["updateItems"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/{item_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Remove an item
         * @description The item, with its note, comments, and hearts, goes to Recently deleted for 30 days, where `restore` puts it back (plans/62). The thing stays in Saved and in any other collection.
         */
        delete: operations["removeItem"];
        options?: never;
        head?: never;
        /**
         * Change an item's note, tags, metadata, source, or picture, or make it the cover
         * @description Fields left out stay as they are. Tags replace the item's tags; an empty list clears them. Metadata replaces the item's metadata; null or an empty object clears it. merge_metadata changes it as a JSON Merge Patch (RFC 7396) and leaves the rest; a name set to null is removed. Send one of metadata and merge_metadata, not both. Source replaces the item's source; null clears it. Image gives the item its own picture; null puts the thing's shared one back. Link gives the item the picture of one of the thing's links, in this collection only; null puts the thing's own back. Image and link replace each other. Cover true makes the item the collection's picture in place of the mosaic; false clears it if it was this item.
         */
        patch: operations["updateItem"];
        trace?: never;
    };
    "/collections/{id}/items/{item_id}/entity": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        /**
         * Put a changed thing in an item's place
         * @description Editing a thing makes a new entity, since bytes are content-addressed (plans/13, Edit). This stores the new bytes and points the item at them; the note, the status, and the position stay. The old entity stays too, for anyone else who holds it.
         */
        put: operations["replaceItemEntity"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/reorder": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Move one item
         * @description Writes one row, the moved item's fractional position (plans/02).
         */
        post: operations["reorder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/order": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Put many items in an order
         * @description The bulk form of reorder: the items come first, in the order given, and the items not named keep their order after them. With `section`, the items move into that section and start it; without, each starts its own section. One activity row; one write against the rate limit. This is the hand order; each person's rank is kept apart, so a collection sorted by rank keeps both (plans/54).
         */
        post: operations["setOrder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/duplicate": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Copy a collection you can view into one you own
         * @description Provenance is kept as a `derived_from` relation, so a page can show "via person".
         */
        post: operations["duplicateCollection"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/follow": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        /** Keep a collection in your library, live */
        put: operations["followCollection"];
        post?: never;
        /** Stop following */
        delete: operations["unfollowCollection"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The collection as JSON, GeoJSON, KML, CSV, markdown, or an ephemeral link
         * @description Markdown is the collection as a page to read (plans/30): each section's header as written, then its things as a list with a link each. JSON carries the sections; CSV and GeoJSON name each item's section when the collection has any.
         */
        get: operations["exportCollection"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/og.png": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** The OpenGraph image, a stored cover or a synthesized card */
        get: operations["collectionOgImage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/activity": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** Who changed what, newest first */
        get: operations["collectionActivity"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The viewer's ranking of the collection, whole
         * @description Everything a client needs to run the search itself (plans/54): the tier the collection implies, the viewer's placed things by tier, what they haven't placed (with a tier when they gave one), their answers, and the things. Needs the comment role.
         */
        get: operations["getRanking"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking/next": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The next question while placing a thing in the viewer's ranking
         * @description Asks for the tier first (`ask: tier`) when the thing has none and the collection implies none; then a pair, until done. Needs the comment role.
         */
        get: operations["nextComparison"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking/tier": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Put a thing in a tier of the viewer's ranking
         * @description liked, fine, or disliked; a change of tier drops its place, to be found again within the new tier. null removes the thing from the viewer's ranking.
         */
        post: operations["rankTier"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking/compare": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that one thing beats another in the viewer's ranking
         * @description The raw answer is stored as a `beats` relation by the viewer; order and score derive from the stored answers. `tie: true` is too close to call: the thing being placed goes right after the other. An answer between two unplaced things places neither and returns `{ done: false }`; its bounds count when either is asked about next.
         */
        post: operations["compare"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking/items/{entity_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                entity_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Rank a thing again
         * @description Takes the thing out of the viewer's ranking and deletes the viewer's answers about it in this collection, so the next question places it afresh, tier first unless the collection implies one. Other people's rankings are untouched.
         */
        delete: operations["rerank"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/ranking/last": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Undo the viewer's latest answer
         * @description A thing that answer placed loses its place again, so the next question is the one undone.
         */
        delete: operations["undoComparison"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/comments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Comment on a collection, an item, or an entity
         * @description Requires the `comment` role on the collection. Threaded one level. Entity-level comments are visible to friends.
         */
        post: operations["comment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/comments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /**
         * Delete your comment, or any comment on a collection you admin
         * @description A comment with replies becomes a tombstone that holds its thread open; one without replies goes.
         */
        delete: operations["deleteComment"];
        options?: never;
        head?: never;
        /** Edit your comment within fifteen minutes of writing it */
        patch: operations["editComment"];
        trace?: never;
    };
    "/comments/{id}/like": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        /**
         * Like a comment
         * @description Deprecated alias for `heart` with `target.comment` and the heart (plans/61); goes after one release.
         */
        put: operations["likeComment"];
        post?: never;
        /** Take back your like on a comment */
        delete: operations["unlikeComment"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/comments": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /**
         * The comments on a collection and on its items
         * @description Each thread is in order of writing, replies among the comments they answer (plans/22). With item_id, only that item's thread.
         */
        get: operations["listComments"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/items/{item_id}/like": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        /**
         * Like an item
         * @description Needs the comment role on the collection. One like per person. Deprecated alias for `heart` with `target.item` (plans/61); goes after one release.
         */
        put: operations["likeItem"];
        post?: never;
        /** Take back your like on an item */
        delete: operations["unlikeItem"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/hearts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Heart something in a collection, or react with another emoji
         * @description One reaction per person per target (plans/61): an item, a part of an item (a casting in a Recast, by its key from the item's `parts`), a comment, or the collection itself. Without `emoji`, or with ♥, it is the heart; any single emoji replaces the person's reaction there. Items, parts and comments need the comment role on the collection; a collection, the view role. Makers may heart their own. Answers the target's reactions.
         */
        put: operations["heart"];
        post?: never;
        /**
         * Take back your heart or reaction on something in a collection
         * @description Same target as heart; any emoji given is ignored. Answers the target's reactions.
         */
        delete: operations["unheart"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reactions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * Set or clear your reaction on an item
         * @description Deprecated alias for `heart` with `target.item` and the emoji, or `unheart` when emoji is null (plans/61); goes after one release.
         */
        put: operations["react"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/acl": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** The grant list, for admins */
        get: operations["getAcl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/grants": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add or change a grant
         * @description A `public` grant shows the collection to anyone, search engines included; taking it away hides it again, though what was seen while public stays seen (plans/62, decision 4).
         */
        post: operations["grant"];
        /**
         * Remove one grant, or all of them
         * @description Give `principal_kind`, with `principal_id` (a person id or handle, or a group id) for a person or group. `all: true` removes every grant and the link, which ends the old link for good, so it is done in the web app: the MCP tool does not take it, and a token other than a signed-in browser's is refused.
         */
        delete: operations["revoke"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/owner": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Hand the collection to another person
         * @description Only the owner, and only to a person who already holds a grant on it. The slug moves with the collection (suffixed when the new owner already uses it) and the old address keeps redirecting; the old owner stays on as admin. Not an MCP tool: a person does this by hand.
         */
        post: operations["transferOwnership"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/link": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Create or regenerate the link token and its view grant */
        post: operations["createLink"];
        /** Remove the link grant and its token */
        delete: operations["revokeLink"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/invites/{invite_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                invite_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Withdraw an email invite that has not been claimed */
        delete: operations["withdrawInvite"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/friend-link": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A link to your profile that offers Add to Friends
         * @description Your profile's address with the link's token, so whoever opens it sees who sent it, with Add to Friends: their own act, which tells you, so you can add them back (plans/48). Opening it shares nothing of yours. One link per person, kept until `regenerate` replaces it.
         */
        post: operations["createFriendLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/invites": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Grant to an email address; attaches when they sign up */
        post: operations["invite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/invite-link": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A link that adds whoever opens it as a person with access
         * @description Opening the link while signed in gives the opener a named grant at `role`, so they join the people listed (plans/24). It never lowers a role they already hold. One link per role, kept until `regenerate` replaces it. Unlike the collection's general link (create_link), it does not let anyone look without being listed.
         */
        post: operations["createInviteLink"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invites/{token}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        /**
         * What an invite link is for, without opening it
         * @description The person whose friend link it is, the collection it invites to, or, for an emailed invite's own link (kind `email`, plans/44), what it invites to and who sent it, so a page can say who is asking before the opener acts (plans/26). The invited address is never part of it. Nothing changes; opening an emailed invite never spends it.
         */
        get: operations["peekInvite"];
        put?: never;
        /**
         * Open an invite link
         * @description A collection's link adds the opener to its people (plans/24). A person's friend link changes nothing: it says whose it is and where you stand, and the page offers Add to Friends, the opener's own act (plans/48). An emailed invite's own link (plans/44) grants the collection to the viewer in the inviter's name, or makes the two friends, and adds the invited address to the viewer's account, once; it answers 409 when another account already has the address.
         */
        post: operations["acceptInvite"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/requests": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** Open access requests, for admins */
        get: operations["listAccessRequests"];
        put?: never;
        /** Ask for a role, or for a named grant when you hold a link */
        post: operations["requestAccess"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/collections/{id}/requests/{request_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                request_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Grant or deny a request */
        post: operations["resolveAccessRequest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Find people by handle or name */
        get: operations["searchPeople"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people/{handle}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        /** A person's public profile and your relationship to them */
        get: operations["getPerson"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people/{handle}/collections/{slug}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
                slug: components["schemas"]["Slug"];
            };
            cookie?: never;
        };
        /**
         * A collection by its owner's handle and its slug
         * @description Resolves old handles and old slugs through their redirect tables; the response carries the current ones.
         */
        get: operations["getCollectionBySlug"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people/{handle}/friend": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Add someone to your Friends
         * @description At once and one way (plans/48): they see what you share with friends, and nothing of theirs is shared with you. They're told in the app, with the way to add you back; nothing is emailed. When they had already added you, you're friends.
         */
        post: operations["addFriend"];
        /**
         * Take someone out of your Friends
         * @description Quietly: they stop seeing what you share with friends, and aren't told. Your place in their Friends, if they added you, doesn't change (plans/48).
         */
        delete: operations["removeFriend"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people/{handle}/block": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        get?: never;
        /**
         * Block, hiding each of you from the other everywhere
         * @description Deletes every other edge between the two (plans/03, Graph).
         */
        put: operations["block"];
        post?: never;
        /** Unblock */
        delete: operations["unblock"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/people/{handle}/overlap": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        /** Things you have both marked, with each side's marks */
        get: operations["overlap"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/groups": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Groups you own or belong to */
        get: operations["listGroups"];
        put?: never;
        /** Create a group */
        post: operations["createGroup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/groups/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        /** A group and its members */
        get: operations["getGroup"];
        put?: never;
        post?: never;
        /** Delete a group you own; its grants go with it */
        delete: operations["deleteGroup"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/groups/{id}/members": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Add members */
        post: operations["addToGroup"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/groups/{id}/members/{handle}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Remove a member, or leave */
        delete: operations["removeFromGroup"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Report a person, a collection, or an item in a collection
         * @description An item is reported by its id, which a person can see only in a collection they can see. Reports reach a person.
         */
        post: operations["report"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/webhooks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Your webhooks */
        get: operations["listWebhooks"];
        put?: never;
        /** Receive signed activity deliveries */
        post: operations["createWebhook"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/webhooks/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete a webhook */
        delete: operations["deleteWebhook"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/.well-known/oauth-authorization-server": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** RFC 8414 metadata */
        get: operations["oauthAuthorizationServerMetadata"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/.well-known/oauth-protected-resource": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** RFC 9728 metadata */
        get: operations["oauthProtectedResourceMetadata"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth/authorize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Consent screen; PKCE S256 and a resource indicator are required */
        get: operations["oauthAuthorize"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth/token": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Exchange a code or refresh token */
        post: operations["oauthToken"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** RFC 7591 dynamic registration, for hosts without a Client ID Metadata Document */
        post: operations["oauthRegister"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/oauth/revoke": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** RFC 7009 revocation */
        post: operations["oauthRevoke"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
};
export type webhooks = Record<string, never>;
export type components = {
    schemas: {
        /** @description An entry of Recently deleted. */
        Deleted: {
            /** @description The collection's id or the item's; pass it to restore. */
            id: components["schemas"]["Id"];
            /** @enum {string} */
            kind: "collection" | "item";
            /** @description The collection's title, or the thing's. */
            title: string | null;
            /** @description The item's thing. */
            entity_id: string | null;
            collection: {
                id: components["schemas"]["Id"];
                title: string | null;
                /** @description True when the collection itself is deleted. */
                deleted: boolean;
            };
            /** @description A collection's items. */
            count: number | null;
            /** Format: date-time */
            deleted_at: string;
            /**
             * Format: date-time
             * @description When it goes for good.
             */
            purge_at: string;
        };
        /** @description ULID. */
        Id: string;
        Handle: string;
        Slug: string;
        /**
         * @description A collection's items by hand (position, the default), newest added first, most recently changed first, by name, or by rank (plans/54): the viewer's own (rank_mine), the owner's (rank_owner, also plain rank), or everyone's (rank_everyone). Rank needs the items to share one type.
         * @enum {string}
         */
        ItemSort: "position" | "added" | "updated" | "name" | "rank" | "rank_mine" | "rank_owner" | "rank_everyone";
        /**
         * @description Collections newest first, most recently changed first, or by name.
         * @enum {string}
         */
        CollectionSort: "added" | "updated" | "name";
        /**
         * @description many is the type's own view of the whole collection, when every item shares a type whose renderer has one (a map of places, a tray of marbles; plans/13). map is the older name for it and still means it. stack draws each thing by its own renderer at its own height, inline, as a page to read (plans/30).
         * @enum {string}
         */
        View: "list" | "grid" | "map" | "many" | "ranked" | "stack";
        /** @description A section of a collection (plans/30): a markdown header, then its things, shown its own way. The first section is the default; a member whose section is null is in it. Sections are anchors on the collection's page, not things of their own. Always has an id when read; one is made when a write leaves it out. */
        Section: {
            /** @description Short and stable: the anchor on the page and the value in a member's section. Made by the server when absent on a write. */
            id?: string;
            /** @description Markdown. */
            header?: string | null;
            /** @description This section's view; null follows the collection's. */
            view?: components["schemas"]["View"] | null;
            display?: components["schemas"]["Display"] | null;
            /** @description What this section holds, over the collection's declared type. */
            item_type?: components["schemas"]["MediaType"] | null;
            item_subtype?: string | null;
            /** @description The things in this section, when read. A member with no section, or one no longer there, counts in the first. */
            readonly item_count?: number;
        };
        Preview: {
            entity_id: components["schemas"]["Id"];
            media_type: components["schemas"]["MediaType"];
            subtype?: string | null;
            title?: string | null;
            /**
             * Format: uri
             * @description The thing's picture: its source, sized for a card, or the product's copy of a drawn cover or upload.
             */
            preview_url?: string | null;
            /** @description A ThumbHash of the preview, base64: draw it as a placeholder until preview_url loads, and keep it if that fails (plans/29). */
            preview_hash?: string | null;
            /** @description The preview image's width in pixels */
            preview_width?: number | null;
            /** @description The preview image's height in pixels */
            preview_height?: number | null;
        };
        /** Format: date-time */
        Timestamp: string;
        /** @description A media type such as application/ld+json. Collections are application/vnd.menagerie+json. */
        MediaType: string;
        /** @enum {string} */
        Role: "view" | "comment" | "edit" | "admin";
        /** @enum {string} */
        PrincipalKind: "person" | "group" | "friends" | "link" | "public";
        /** @enum {string} */
        Status: "been" | "want" | "recommend" | "own";
        /**
         * @description ranked is accepted on create for older clients and makes a list sorted by rank (plans/54); no collection reports it.
         * @enum {string}
         */
        CollectionKind: "list" | "ranked" | "saved" | "setup";
        RankStep: {
            done: boolean;
            /**
             * @description The thing needs a tier first.
             * @enum {string}
             */
            ask?: "tier";
            against?: components["schemas"]["Entity"];
            /** @description Upper bound on comparisons left. */
            remaining?: number;
            /** @description Final zero-based position across tiers when done. */
            position?: number;
        };
        /**
         * @description The first answer when ranking a thing, as Beli asks it: liked (scores 6.7 to 10), fine (3.4 to 6.6), disliked (0 to 3.3).
         * @enum {string}
         */
        RankTier: "liked" | "fine" | "disliked";
        Scopes: ("read" | "write:collections" | "write:social" | "share")[];
        Error: {
            /** @description A stable code such as not_found, forbidden, invalid, rate_limited. */
            error: string;
            /** @description With rate_limited: when to try again, the same as the Retry-After header. */
            retry_after_seconds?: number;
            /**
             * @description With rate_limited: the limit that was reached.
             * @enum {string}
             */
            limit?: "minute" | "hour" | "day";
            message?: string;
            details?: unknown;
        };
        /**
         * @description What a person has with a thing (plans/25): means to, has, has it, would vouch for it.
         * @enum {string}
         */
        MarkKind: "want" | "done" | "own" | "like";
        /** @description One person's marks on one thing (plans/25). */
        Marks: {
            want: boolean;
            done: {
                times: number;
                last_at: components["schemas"]["Timestamp"];
            } | null;
            own: boolean;
            like: {
                /** @description An item the viewer hearted the thing on, the newest, in a collection they can open; a heart belongs to its item, so the same thing in two collections has two (plans/62 decision 6). */
                item_id: components["schemas"]["Id"] | null;
            } | null;
            /** @description Only the person sees these marks. */
            private: boolean;
        };
        /** @description How a type says each mark, or null where the type doesn't have it. `verb` tells it in activity; `again` is want's label once done is on too. */
        MarkWords: {
            want: {
                label: string;
                verb: string;
                again: string;
            } | null;
            done: {
                label: string;
                verb: string;
            } | null;
            own: {
                label: string;
                verb: string;
            } | null;
        };
        Person: {
            id: components["schemas"]["Id"];
            handle: components["schemas"]["Handle"];
            display_name: string;
            avatar?: string | null;
            bio?: string | null;
            /**
             * @description Yours only: who sees your marks, friends (the default) or only you (plans/25).
             * @enum {string}
             */
            marks_visibility?: "friends" | "me";
            /**
             * @description Yours only: who sees a new collection when you don't say, only you (the default) or your Friends (plans/48).
             * @enum {string}
             */
            default_visibility?: "private" | "friends";
            /** @description Yours only: the order your Collections page opens in, when you saved one. */
            collections_sort?: components["schemas"]["CollectionSort"] | null;
            /** @description Yours only: the one-time lines and cards already seen (POST /me/seen). */
            seen?: components["schemas"]["SeenLine"][];
        };
        /**
         * @description A one-time line: at the first save, the first collection, and the first person to add you to their Friends; save_anywhere is the Save from anywhere card, dismissed.
         * @enum {string}
         */
        SeenLine: "first_save" | "first_collection" | "first_friend_request" | "save_anywhere";
        /** @description Where you and a person stand (plans/48). */
        Relationship: {
            /** @description You added them to your Friends; they see what you share with friends. */
            you_share: boolean;
            /** @description They added you to their Friends; you see what they share with friends. */
            shares_with_you: boolean;
            /** @description Both. */
            friends: boolean;
            blocked: boolean;
        };
        PersonWithRelationship: components["schemas"]["Person"] & {
            relationship: components["schemas"]["Relationship"];
        };
        Token: {
            id: string;
            client_id: string;
            client_name: string;
            name?: string | null;
            scopes: components["schemas"]["Scopes"];
            created_at: components["schemas"]["Timestamp"];
            last_used_at?: components["schemas"]["Timestamp"] | null;
            expires_at?: components["schemas"]["Timestamp"] | null;
        };
        /** @description An identifier URI, scheme:value, or a canonical https URL. Which schemes a type may carry (google-place: for places, isbn: for books, nintendo: and igdb: for video games, wikidata: for anything) is in GET /types; an alias with a scheme the entity's type does not declare is refused with the valid ones named. */
        Alias: string;
        EntityInput: {
            media_type: components["schemas"]["MediaType"];
            /** @description schema.org @type for JSON-LD. */
            subtype?: string;
            /** @description The bytes as text. Exactly one of body or bytes_base64. */
            body?: string;
            bytes_base64?: string;
            title?: string;
            aliases?: components["schemas"]["Alias"][];
            /**
             * Format: uri
             * @description An https image to keep as the preview after the save, referenced at its source (plans/29): a page's og:image, or a place's website image. Ignored when the bytes name their own image.
             */
            image?: string;
            /** @description Links that define the thing, added in the same call (plans/69): a link whose Wikidata item is the thing's, or whose title names it, is kept in its source's canonical form; a link no source recognizes is kept as given, marked; a link to something else is not added. The answer's `links` says which. */
            anchors?: string[];
        };
        /** @description What the caller already has of the page at the hint's url (plans/10): the extension, the share sheet, or an agent that read it. Used when the Worker cannot fetch the page or need not; never cached for others. */
        PageHint: {
            /** Format: uri */
            url?: string;
            title?: string;
            description?: string;
            site_name?: string;
            /** Format: uri */
            canonical_url?: string;
            /** @description og:, twitter:, product:, and article: meta fields by property. */
            og?: {
                [key: string]: string;
            };
            /** @description Each application/ld+json block, as text or parsed. */
            jsonld?: unknown[];
            /** Format: uri */
            image?: string;
        };
        Entity: {
            id: components["schemas"]["Id"];
            media_type: components["schemas"]["MediaType"];
            subtype?: string | null;
            content_hash: string;
            size: number;
            title?: string | null;
            /**
             * Format: uri
             * @description The thing's picture: its source, sized for a card, or the product's copy of a drawn cover or upload.
             */
            preview_url?: string | null;
            /** @description A ThumbHash of the preview, base64: draw it as a placeholder until preview_url loads, and keep it if that fails (plans/29). */
            preview_hash?: string | null;
            /** @description The preview image's width in pixels */
            preview_width?: number | null;
            /** @description The preview image's height in pixels */
            preview_height?: number | null;
            aliases?: components["schemas"]["Alias"][];
            /** @description The thing as a rich link (plans/38): the canonical page its picture and rating come from, such as a place's Google Maps page. Null for a thing without one. */
            page?: components["schemas"]["LinkPreview"] | null;
            /** @description On get_entity only: the links that define the thing and supply its data, primary first (plans/50). Show each as a link preview, so the picture and words read as the source's. */
            anchors?: components["schemas"]["Anchor"][];
            /** @description Present when the bytes are small and either JSON or a type whose renderer draws every item at once (a `many` view, such as a wall of palettes); otherwise fetch /bytes. */
            body?: string | null;
            created_at: components["schemas"]["Timestamp"];
            /** @description On create only: what would make the thing better, such as an identifier its type declares. */
            warnings?: string[];
            /** @description On create only: where the body misses its type's schema (get_type_schema). Stored anyway. */
            problems?: components["schemas"]["BodyProblem"][];
            /** @description On create with `anchors` only: what became of each link (plans/69). Links in state joined or unrecognized were added. */
            links?: components["schemas"]["LinkJoin"][];
        };
        /** @description What became of one link given with others for one thing (plans/69): `joined`, it names the thing (the same Wikidata item, or its title matched on a join Wikidata can't make); `unrecognized`, no source knows it, so it is kept as a plain link and never joins; `conflict`, it names another thing (another Wikidata item, another id of the same kind, or a source that can't anchor the type); `title_mismatch`, its page's title doesn't name the thing; `title_unread`, its page gave no title to check. */
        LinkJoin: {
            /**
             * Format: uri
             * @description The link as it is kept: its source's canonical form, else as given.
             */
            url: string;
            /** @enum {string} */
            state: "joined" | "unrecognized" | "conflict" | "title_mismatch" | "title_unread";
            /** @description The Wikidata item the link names, `wikidata:Q…`. */
            item: string | null;
            /** @description The source's name, or the host of a link no source recognizes. */
            site: string;
            /** @description The title read from the link's page for the check; null when none was read (a Wikidata join compares no titles). */
            title: string | null;
        };
        ShareLinks: {
            /** Format: uri */
            standalone: string | null;
            collections: {
                id: components["schemas"]["Id"];
                title: string;
                /** Format: uri */
                url: string;
            }[];
        };
        EntityPeople: {
            /** @description Shared records by the id a body names (`wikidata:Q…`, `imdb:…`). */
            people: {
                [key: string]: {
                    id: components["schemas"]["Id"];
                    /** @description The record's picture, sized for a card, or null when it has none. */
                    preview: {
                        /** Format: uri */
                        url: string;
                        hash: string | null;
                        width: number | null;
                        height: number | null;
                    } | null;
                };
            };
        };
        /** @description One credit on a work (plans/58): who did it, in which role, and for an actor the character's name as the source gives it. */
        Credit: {
            /** @enum {string} */
            role: "actor" | "director" | "author" | "performer" | "composer";
            /** @description The character an actor played, from the Wikipedia article's Cast section or Wikidata's character role. Absent when no source names one. */
            characterName?: string;
            person: {
                name: string;
                /** @description The shared Person record's id, `wikidata:Q…`; null for a name no source links. */
                sameAs: string | null;
                /**
                 * Format: uri
                 * @description A portrait from Wikimedia Commons, when Wikidata has one.
                 */
                image?: string | null;
            };
            /** @description In Wikidata's cast but not the article's: an uncredited part or a cameo. */
            uncredited?: boolean;
            /** @description Credit order within the role. */
            order: number;
            /**
             * Format: uri
             * @description Where the row came from: the article's Cast section or the work's Wikidata item.
             */
            source: string;
        };
        LookupResult: {
            name: string;
            /** @description `wikidata:Q…` */
            sameAs: string;
            /** Format: uri */
            image: string | null;
            description: string | null;
        };
        /** @description A link that defines a thing and supplies its data (plans/50), with what its link preview said when last read. Show it as the source's: the image, the title, the description, and the site, linked to the url. */
        Anchor: {
            /**
             * Format: uri
             * @description The canonical link.
             */
            url: string;
            /** @description The source, one of the link sources the service knows (plans/56), which can grow without a release: google-kg, google-maps, yelp, tripadvisor, opentable, wikipedia, imdb, openlibrary, rottentomatoes, and tcm to begin with. "web" is the thing's own page, or a link no source recognizes. */
            kind: string;
            domain: string;
            site_name: string | null;
            title: string | null;
            description: string | null;
            /**
             * Format: uri
             * @description The preview's image, at its source, sized for a card.
             */
            image_url: string | null;
            /** @description The image's width, to show it whole at its own shape. For a Google composite, read from its URL. */
            image_width: number | null;
            image_height: number | null;
            /** @description The picture's ThumbHash, base64 (plans/29), kept for the thing's primary link with a picture: paint it before the picture loads and when it fails (plans/64). */
            image_hash: string | null;
            /** @description When the image is a matrix of other pictures, such as Google's 2x2 composite of a film's posters and stills: its rows and columns. */
            image_grid: {
                rows: number;
                cols: number;
            } | null;
            /** @description The source's rating, on its own scale. */
            rating: number | null;
            rating_count: number | null;
            /** @description When the preview was last read; null before the first read. */
            read_at: string | null;
            /** @description Whether the viewer added this link and so may take it off. */
            removable: boolean;
            /**
             * Format: uri
             * @description The site's icon at 64 pixels, from Google's favicon service, to draw beside the site's name. Google answers 404 with a plain globe when it has none.
             */
            favicon_url: string | null;
            /** @description False for a link someone added that no known source recognized (plans/56): kept as given and shown to everyone, marked as such, until a source recognizes it and it is upgraded to that source's canonical link. */
            canonical: boolean;
            /** @description The top of the source's rating scale: 10 for IMDb, 5 for the rest. */
            rating_scale: number;
            /** @description Where this source's description ranks for describing the thing, lowest first; null when it never does (Google Maps). */
            about_rank: number | null;
        };
        /** @description A thing's canonical page and what it says that changes (plans/38). The rating and its count are the site's, so show them with its name. */
        LinkPreview: {
            /**
             * Format: uri
             * @description The canonical page.
             */
            url: string;
            /** @description The page's host without www, to show: maps.google.com. */
            domain: string;
            /** @description The site as it names itself: Google Maps. */
            site_name: string | null;
            /** @description The site's rating, on its own scale (Google's is 1 to 5). */
            rating: number | null;
            /** @description How many ratings the site counts. */
            rating_count: number | null;
            /** @description Whether the page's own headers allow it in a frame on another site (no X-Frame-Options, no frame-ancestors), read when the page was last fetched; null when not read (plans/41). */
            embeddable: boolean | null;
            /** @description When the page was last read; null when it has only been named. */
            read_at?: string | null;
        };
        Candidate: {
            entity_id?: components["schemas"]["Id"];
            media_type: components["schemas"]["MediaType"];
            title?: string;
            /** @description Address, author, or other disambiguator. */
            subtitle?: string;
            aliases?: components["schemas"]["Alias"][];
            confidence: number;
            /** @description How many candidates share this display name: branches of one place a name alone cannot tell apart, each kept below the confidence add_items stores unasked (plans/32). */
            same_name?: number;
            /** @description The candidate as a rich link (plans/38), when it has a canonical page. */
            page?: components["schemas"]["LinkPreview"];
            /** @description What createEntity would store, when no entity exists yet; its image, when set, is the picture the candidate was found with. */
            entity_input?: components["schemas"]["EntityInput"];
            /** @description For `hint.urls` only: each link, in order, and what it came to (plans/69). */
            anchors?: components["schemas"]["LinkJoin"][];
            /** @description For `hint.urls` only: the thing's name, which a link joined by title was checked against. */
            name?: string;
        };
        CollectionInput: {
            /** @description At most 80 characters (plans/10). */
            title: string;
            /** @description Defaults to a slug made from the title */
            slug?: components["schemas"]["Slug"];
            default_view?: components["schemas"]["View"];
            default_sort?: components["schemas"]["ItemSort"];
            /** @default list */
            kind: components["schemas"]["CollectionKind"];
            /** @description At most 280 characters (plans/10). */
            description?: string;
            cover_entity_id?: components["schemas"]["Id"];
            region?: string;
            /** @description Declares what the collection holds (plans/15). */
            item_type?: components["schemas"]["MediaType"];
            /** @description The schema.org type for JSON-LD items, such as Place or Recipe. */
            item_subtype?: string;
            /** @description Ranking category, such as coffee. */
            category?: string;
            rank_tier?: components["schemas"]["RankTier"];
            display?: components["schemas"]["Display"];
            /** @description The sections in order (plans/30); ids are made when absent. A description given alongside becomes the first header when that is empty. */
            sections?: components["schemas"]["Section"][];
            /**
             * @description Preset written as grants. Left out, it's the maker's `default_visibility`: private unless they chose Friends (plans/48).
             * @enum {string}
             */
            visibility?: "private" | "link" | "friends" | "public";
        };
        CollectionPatch: {
            /** @description At most 80 characters (plans/10). */
            title?: string;
            /** @description The old slug keeps redirecting. */
            slug?: components["schemas"]["Slug"];
            /** @description Replaces the sections (plans/30): rename, reorder, add (no id needed), or drop empty ones. A section with things is dropped only through remove_section. */
            sections?: components["schemas"]["Section"][];
            /** @description Removes one section and says where its things go: moved to the end of `to` (null for the default), or removed from the collection (plans/30). The first section cannot be removed. */
            remove_section?: {
                id: string;
                /** @enum {string} */
                things: "move" | "remove";
                to?: string | null;
            };
            default_view?: components["schemas"]["View"] | null;
            default_sort?: components["schemas"]["ItemSort"] | null;
            /** @description At most 280 characters (plans/10). */
            description?: string | null;
            /** @description The thing in this collection whose picture is the collection's (plans/51); null returns to the mosaic. update_item's cover does the same by item. */
            cover_entity_id?: components["schemas"]["Id"] | null;
            region?: string | null;
            /** @description null returns the collection to inference from its items (plans/15). */
            item_type?: string | null;
            item_subtype?: string | null;
            category?: string | null;
            /** @description null returns to the type's defaults. */
            display?: components["schemas"]["Display"] | null;
            /**
             * @description For older clients: the same as default_sort rank_owner (plans/54).
             * @enum {string}
             */
            kind?: "ranked";
            /** @description The tier rankings here take without asking; null asks. */
            rank_tier?: components["schemas"]["RankTier"] | null;
        };
        /** @description A free-form label, lowercased, with spaces as hyphens and no leading #. */
        Tag: string;
        /** @description Custom attributes on an item in this collection (plans/72): any JSON values under names of 1 to 64 characters, at most 50 names and 8 KB as JSON. The same thing can carry different metadata in another collection. Menagerie stores and returns them and never reads them. */
        Metadata: Record<string, never>;
        /** @description Labels for the item. Each is trimmed, lowercased, stripped of a leading #, and has spaces turned into hyphens; duplicates drop. */
        Tags: string[];
        /** @description How a collection's items show (plans/20). Each type has defaults in the catalog; a collection's settings override them field by field. */
        Display: {
            view?: components["schemas"]["View"];
            /**
             * @description What a card shows above its caption: the picture, the name set as type, the type's icon, or nothing.
             * @enum {string}
             */
            preview?: "image" | "text" | "icon" | "none";
            /**
             * @description Where a picture sits in its frame: centered and cropped, or anchored top left, as for type specimens.
             * @enum {string}
             */
            align?: "center" | "top-left";
            /** @description Whether a card's picture sits on a tinted, rounded frame. */
            frame?: boolean;
            /**
             * @description How a card's caption aligns.
             * @enum {string}
             */
            caption?: "start" | "center";
            /**
             * @description The shape of a card's picture: square, portrait, landscape, wide (an OpenGraph picture), or tall (a cover) (plans/24, plans/41).
             * @enum {string}
             */
            ratio?: "1 / 1" | "4 / 5" | "3 / 2" | "1.91 / 1" | "2 / 3";
            /**
             * @description How big a grid's cards are on a desktop-wide screen: five across when small, four when medium, three when large. Narrower screens keep their own columns.
             * @enum {string}
             */
            size?: "small" | "medium" | "large";
            /**
             * @description Where the type's own view of the whole collection (a map of places) stands on a wide screen: beside the list at the window's right edge, or above the list. A phone always puts it above (plans/53).
             * @enum {string}
             */
            pane?: "side" | "top";
            /**
             * @description The page's background while the collection shows: the theme's tinted surface, or neutral #fafafa in light and #111111 in dark, for collections whose colors must read true (plans/71). A viewer's own Neutral setting turns every page neutral regardless.
             * @enum {string}
             */
            surface?: "tinted" | "neutral";
        };
        CatalogType: {
            /** @description The schema.org type for JSON-LD, else the media type. */
            type: string;
            media_type: components["schemas"]["MediaType"];
            subtype: string | null;
            /** @description The vocabulary key types of a kind share. */
            key: string;
            label: string;
            plural: string;
            icon: string;
            about?: string | null;
            /** @description Deprecated: derived from marks (plans/25). */
            statuses: components["schemas"]["Status"][];
            marks: components["schemas"]["MarkWords"];
            /** @description The JSON-LD fields shown under the name, in lists, on cards, and as the page description (plans/20). */
            card: string[];
            ranked: boolean;
            /** @description How items of the type show by default, every field filled. */
            display: components["schemas"]["Display"];
            /** @description Identifiers the type may carry as aliases, nearest declared first. */
            identity: {
                scheme: string;
                label: string;
                /** @description A regular expression the value after the colon must match. */
                pattern?: string;
                example: string;
            }[];
            /** @description The type and its ancestors, nearest first. */
            chain: string[];
            known: boolean;
            /** @description The type's class in the vocabulary (plans/43): `schema:Recipe`, `artifact:Palette`; null for a media type the vocabulary has not placed. */
            class?: string | null;
            /**
             * Format: uri
             * @description The class's page: on schema.org, or on types.artifact.com for Artifact's own.
             */
            schema_url?: string | null;
            /** @description What to write for a thing of the type now: the media type and subtype the product draws it as. */
            write?: components["schemas"]["TypeRef"] | null;
            /** @description Media types things of the type are stored as; application/ld+json for JSON-LD types. */
            media_types?: string[];
            /** @description Media types still read but no longer written. */
            former_media_types?: string[];
            /** @description For a type with an Artifact shape, a one-line outline: `name, colors[]: {colorValue, name}, description?`. Optional properties end in ?. */
            shape?: string | null;
            /** @description Whether the product has an editor that makes one. */
            makeable?: boolean;
        };
        /** @description One type, as an agent reads it before writing (plans/43). */
        TypeSchema: {
            class: string | null;
            /** @description The class's bare name, or the media type when there is no class. */
            name: string;
            label: string;
            /** @description What the class means, from its vocabulary. */
            comment: string;
            /** @enum {string|null} */
            source: "schema.org" | "artifact" | null;
            /** Format: uri */
            schema_url: string | null;
            /** @description What to write now. */
            write: components["schemas"]["TypeRef"] | null;
            media_types: string[];
            former_media_types: string[];
            /** @description The class and its ancestors, nearest first. */
            chain: string[];
            identity: {
                scheme: string;
                label: string;
                pattern?: string;
                example: string;
            }[];
            card: string[];
            /** @description Whether bodies of the type are checked against `json_schema`. */
            shaped: boolean;
            properties: {
                name: string;
                id: string | null;
                label: string;
                comment: string;
                /** @description The classes or data types a value may be: Text, URL, Integer, Person, Color. */
                range: string[];
                /** @description For an enumeration, the values it takes. */
                members: string[];
                /** @enum {string} */
                source: "schema.org" | "artifact";
                url: string | null;
                required: boolean;
                /** @description Shown on the type's cards, so worth filling. */
                recommended: boolean;
                /** @description Its values are a list whose order matters. */
                ordered: boolean;
            }[];
            /** @description A JSON Schema (draft 2020-12) for a body of the type; null for types stored as their own bytes. */
            json_schema: Record<string, never> | null;
            /** @description One body that fits, for types with an Artifact shape; null otherwise. */
            example: unknown;
            /** @description The `@context` to put in a JSON-LD body. */
            context: string | null;
            /** @description Anything to know before writing, such as a type moving to JSON-LD and what to write until it has. */
            note: string | null;
        };
        /** @description Where a body misses its type's schema (plans/43). The thing is stored anyway; fix the body and write it again to replace it. */
        BodyProblem: {
            /** @description JSON Pointer into the body: /colors/1/colorValue. */
            path: string;
            expected: string;
            found: string;
            type: string;
            schema_url: string | null;
            message: string;
        };
        TypeRef: {
            media_type: components["schemas"]["MediaType"];
            subtype: string | null;
        };
        TypeCount: components["schemas"]["TypeRef"] & {
            count: number;
        };
        CollectionSummary: {
            id: components["schemas"]["Id"];
            owner: components["schemas"]["Person"];
            kind: components["schemas"]["CollectionKind"];
            title: string;
            /** @description Readable address under the owner's handle: /@{handle}/{slug}. Set from the title at creation. */
            slug: components["schemas"]["Slug"];
            /**
             * Format: uri
             * @description The collection's page, the link to give a person: https://menagerie.fyi/@{handle}/{slug} (Saved is /saved). Use it as is rather than composing one; it follows a renamed slug. /c/{id} also always works.
             */
            url: string;
            /** @description The view the collection opens in; null follows the kind. The default section's view (plans/30). */
            default_view?: components["schemas"]["View"] | null;
            /** @description The order the items open in; null is hand order. */
            default_sort?: components["schemas"]["ItemSort"] | null;
            /** @description The tier every ranking here puts things in without asking, such as liked for a list of favourites; null asks (plans/54). */
            rank_tier?: components["schemas"]["RankTier"] | null;
            /** @description The first section's header as one line: its first paragraph as plain text, cut at 280 (plans/30). */
            description?: string | null;
            /** @description In order; always at least one. A collection that never had sections reports one, with an empty id, made from its description and default view. */
            sections?: components["schemas"]["Section"][];
            /** @description The item chosen as the collection's picture (plans/51); null when none is, or when it has left the collection. */
            cover_item_id?: components["schemas"]["Id"] | null;
            /** @description The cover item's picture: its own (plans/38), else its thing's. */
            cover_url?: string | null;
            /** @description What the collection's picture shows: the cover item alone when one is chosen (plans/51), else the first items with a preview, for the mosaic. */
            previews: components["schemas"]["Preview"][];
            region?: string | null;
            /** @description The declared type's media type. */
            item_type?: string | null;
            item_subtype?: string | null;
            /** @description What the collection holds (plans/15): the declared type, or the one type every item shares; null when mixed or empty and undeclared. */
            type: components["schemas"]["TypeRef"] | null;
            /** @enum {string|null} */
            type_source: "declared" | "items" | null;
            /** @description What it holds, by type, most first. */
            types: components["schemas"]["TypeCount"][];
            category?: string | null;
            item_count: number;
            /** @description The viewer's role. */
            role: components["schemas"]["Role"];
            /** @enum {string} */
            visibility?: "private" | "link" | "friends" | "public" | "custom";
            /** @description Named people and groups holding a grant. */
            shared_with: number;
            derived_from?: components["schemas"]["Id"] | null;
            /** @description The owner's display settings, over the type's defaults (plans/20). */
            display?: components["schemas"]["Display"] | null;
            /** @description Comments on the collection and on its items (plans/22). */
            comment_count?: number;
            /** @description The tags its items carry, most used first. */
            tags?: {
                tag: components["schemas"]["Tag"];
                count: number;
            }[];
            created_at: components["schemas"]["Timestamp"];
            updated_at: components["schemas"]["Timestamp"];
        };
        Collection: components["schemas"]["CollectionSummary"] & {
            items: components["schemas"]["Item"][];
            next?: string | null;
            /** @description The order these items came in. */
            sort?: components["schemas"]["ItemSort"];
            /** @description Hearts and reactions on the collection itself (plans/61). */
            reactions?: components["schemas"]["Reactions"];
            /** @description With a rank sort, everyone who has ranked something here (plans/54). */
            rankers?: components["schemas"]["Person"][];
            /** @description On a first page: what the collection is missing over all its things, not just this page. Each entry counts them and names the first 100 items, so one read answers whether an import is done. */
            coverage?: {
                without_picture?: components["schemas"]["Coverage"];
                without_link?: components["schemas"]["Coverage"];
                without_note?: components["schemas"]["Coverage"];
            };
        };
        Coverage: {
            count: number;
            item_ids: components["schemas"]["Id"][];
        };
        /** @description Where the thing came from (plans/37): who or what pointed to it, such as an article, a newsletter, a shop, or a friend's name, with an optional http or https link. Either field alone is enough. Set it when the item was found somewhere worth crediting; it is not the thing's own website. */
        ItemSource: {
            /** @description Who or what to credit, as shown: "Eater", "Sam", "The Infatuation". */
            name?: string | null;
            /** @description An http or https link to the source. */
            url?: string | null;
            /** @description A Menagerie person to credit, by handle, with or without the @. Shown with their avatar and a link to their profile. */
            person?: string | null;
        };
        /** @description An item's source as read back (plans/37). */
        ItemSourceView: {
            name: string | null;
            url: string | null;
            /** @description The Menagerie person credited; null when none */
            person: components["schemas"]["Person"] | null;
        };
        /** @description Exactly one of entity_id, resolve, or entity. */
        ItemInput: {
            entity_id?: components["schemas"]["Id"];
            resolve?: {
                type: components["schemas"]["MediaType"];
                subtype?: string;
                hint: Record<string, never>;
            };
            entity?: components["schemas"]["EntityInput"];
            note?: string;
            tags?: components["schemas"]["Tags"];
            metadata?: components["schemas"]["Metadata"];
            source?: components["schemas"]["ItemSource"];
            /** @description The item's own picture, an http or https image link (plans/38). It shows for this item in place of the thing's shared picture, which it never changes. */
            image?: string;
            /** @description The item in another collection this thing was found in. Without a source of its own, the new item credits whoever added it there, and names and links their collection when it is public. */
            from_item_id?: components["schemas"]["Id"];
            status?: components["schemas"]["Status"];
        };
        Item: {
            id: components["schemas"]["Id"];
            entity: components["schemas"]["Entity"];
            /** @description Within its section (plans/30). */
            position: number;
            /** @description The section the item is in; null is the default section, whatever its id (plans/30). */
            section?: string | null;
            note?: string | null;
            /** @description Free-form labels on this item in this collection, lowercased (plans/20). */
            tags?: components["schemas"]["Tag"][];
            /** @description The item's custom attributes in this collection (plans/72); an empty object when it has none. */
            metadata?: components["schemas"]["Metadata"];
            /** @description Deprecated: the status the viewer's marks stand for (plans/25). */
            status?: components["schemas"]["Status"] | null;
            /** @description The viewer's marks on the thing; null signed out (plans/25). */
            marks?: components["schemas"]["Marks"] | null;
            /** @description With a rank sort, 0 to 10 with one decimal from the rank asked for; null when that ranking hasn't placed it (plans/54). */
            score?: number | null;
            /** @description With a rank sort, the viewer's own score for it. */
            my_score?: number | null;
            /** @description With a rank sort, how many people's rankings the score is from. */
            ranked_by?: number;
            /** @description Who added the thing to this collection. */
            added_by: components["schemas"]["Person"];
            /** @description Who made the thing, when it is personal (a Recast, plans/59); null for shared records and pages. */
            made_by?: components["schemas"]["Person"] | null;
            /** @description The agent the person added it through (plans/37); null when they added it themselves, including through the Menagerie apps and extension. */
            agent?: {
                /** @description The agent's name: an OAuth client's, or a personal token's. */
                name: string;
            } | null;
            /** @description Where the thing came from, when the item records it. */
            source?: components["schemas"]["ItemSourceView"] | null;
            /** @description The item's own picture, sized for a card, when one was set for it (plans/38) or one of the thing's links was chosen for it (plans/65); show it in place of entity.preview_url. */
            image?: string | null;
            /** @description The ThumbHash of the chosen link's picture, base64 (plans/29); paint it before the picture loads and when it fails. Null for a picture set by its address. */
            image_hash?: string | null;
            /** @description The chosen link's picture's width, when its source gave one. */
            image_width?: number | null;
            image_height?: number | null;
            /** @description The url of the thing's link whose picture is the item's in this collection (plans/65); null when none is chosen or the chosen link is gone, and the thing's own picture shows. */
            link?: string | null;
            /** @description Deprecated: the OAuth client's name, any client, including the Menagerie apps. Use agent. */
            via?: string | null;
            reactions?: components["schemas"]["Reactions"];
            /** @description For a type with parts (a Recast's castings, plans/61): reactions by part key, for the parts that have any. */
            parts?: {
                [key: string]: components["schemas"]["Reactions"];
            };
            /** @description Deprecated: reactions.total (plans/61). */
            likes?: number;
            /** @description Deprecated: whether reactions.mine is set. */
            liked?: boolean;
            /** @description Comments on this item in this collection. */
            comment_count?: number;
            created_at: components["schemas"]["Timestamp"];
        };
        /** @description The reactions on one target (plans/61): how many of each emoji, ♥ for the heart, the total, and the viewer's own. */
        Reactions: {
            /** @description By emoji; ♥ is the heart. */
            counts: {
                [key: string]: number;
            };
            total: number;
            /** @description The viewer's emoji here, ♥ for the heart; null when they haven't reacted. */
            mine: string | null;
        };
        HeartInput: {
            /** @description The collection the heart is given in. */
            collection: components["schemas"]["Id"];
            /** @description Exactly one of item, comment, or collection. */
            target: {
                item?: components["schemas"]["Id"];
                comment?: components["schemas"]["Id"];
                collection?: components["schemas"]["Id"];
            };
            /** @description With target.item: the part's key, from the item's `parts` (a casting in a Recast). */
            part?: string;
            /** @description One emoji grapheme, at most 16 bytes; ♥ or absent is the heart. */
            emoji?: string | null;
        };
        Comment: {
            id: components["schemas"]["Id"];
            /** @description Null when tombstoned. */
            author: components["schemas"]["Person"] | null;
            /** @description Client name when written by an agent. */
            via?: string | null;
            body: string;
            /** @description The thread's first comment */
            parent_id?: components["schemas"]["Id"] | null;
            /** @description The comment this answered */
            reply_to?: components["schemas"]["Id"] | null;
            /** @description A tombstone holding its thread open. */
            deleted?: boolean;
            reactions?: components["schemas"]["Reactions"];
            /** @description Deprecated: reactions.total (plans/61). */
            likes?: number;
            /** @description Deprecated: whether reactions.mine is set. */
            liked?: boolean;
            edited_at?: components["schemas"]["Timestamp"] | null;
            created_at: components["schemas"]["Timestamp"];
        };
        GrantInput: {
            principal_kind: components["schemas"]["PrincipalKind"];
            /** @description Person id or handle, or group id. */
            principal_id?: string;
            role: components["schemas"]["Role"];
        };
        Grant: {
            principal_kind: components["schemas"]["PrincipalKind"];
            principal?: components["schemas"]["Person"] | components["schemas"]["Group"] | null;
            role: components["schemas"]["Role"];
            created_at: components["schemas"]["Timestamp"];
        };
        PendingGrant: {
            id: components["schemas"]["Id"];
            /** @description The invited address, only on invites the viewer sent; an address is shown only to whoever typed it (plans/44). */
            email: string | null;
            role: components["schemas"]["Role"];
            created_at: components["schemas"]["Timestamp"];
            invited_by?: components["schemas"]["Person"];
        };
        FriendInvite: {
            id: components["schemas"]["Id"];
            email: string;
            created_at: components["schemas"]["Timestamp"];
            expires_at: components["schemas"]["Timestamp"];
        };
        AccessRequest: {
            id: components["schemas"]["Id"];
            requester: components["schemas"]["Person"];
            role: components["schemas"]["Role"];
            /** @enum {string} */
            status: "open" | "granted" | "denied";
            created_at: components["schemas"]["Timestamp"];
        };
        Group: {
            id: components["schemas"]["Id"];
            owner: components["schemas"]["Person"];
            name: string;
            members_can_add: boolean;
            members: components["schemas"]["Person"][];
        };
        Activity: {
            seq: number;
            collection?: components["schemas"]["CollectionSummary"] | null;
            actor: components["schemas"]["Person"] | null;
            /** @description Client name when the write came through an agent. */
            via?: string | null;
            /** @description added, removed, reordered, noted, tagged, described (attrs.names: the metadata names set, plans/72), changed (attrs.was: the thing an item held before; attrs.fields: the item's source, image, or link), marked (attrs.kind: want, done, own), commented, edited_comment, liked, reacted, granted, revoked, transferred, renamed, changed_cover (attrs.cover_entity_id, null for the mosaic), created, deleted, followed, compared. */
            verb: string;
            target?: components["schemas"]["Entity"] | null;
            /** @description For a change to many things at once, the first few of them (plans/24). */
            targets?: components["schemas"]["Entity"][];
            attrs?: Record<string, never>;
            at: components["schemas"]["Timestamp"];
        };
        Notification: {
            id: components["schemas"]["Id"];
            activity: components["schemas"]["Activity"];
            read: boolean;
            created_at: components["schemas"]["Timestamp"];
            /** @description For a heart notice (activity verb liked), the day's tally in this collection (plans/62 decision 7a): how many people hearted what the person made and how many hearts; the activity is the newest. Null for any other notice. */
            hearts?: {
                people: number;
                hearts: number;
            } | null;
        };
        Webhook: {
            id: components["schemas"]["Id"];
            /** Format: uri */
            url: string;
            collection_id?: components["schemas"]["Id"] | null;
            created_at: components["schemas"]["Timestamp"];
            disabled_at?: components["schemas"]["Timestamp"] | null;
        };
    };
    responses: {
        /** @description An error. */
        Error: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description A person. */
        Person: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Person"];
            };
        };
        /** @description An entity. */
        Entity: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Entity"];
            };
        };
        /** @description A page of entities. */
        EntityPage: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": {
                    items: components["schemas"]["Entity"][];
                    next?: string | null;
                };
            };
        };
        /** @description A collection with a page of its items. */
        Collection: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["Collection"];
            };
        };
        /** @description A page of collections without items. */
        CollectionPage: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": {
                    items: components["schemas"]["CollectionSummary"][];
                    next?: string | null;
                };
            };
        };
        /** @description A page of activity. */
        ActivityPage: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": {
                    items: components["schemas"]["Activity"][];
                    next?: string | null;
                };
            };
        };
    };
    parameters: {
        /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
        idempotencyKey: string;
        id: components["schemas"]["Id"];
        handle: components["schemas"]["Handle"];
        /** @description Opaque page cursor from a previous response's `next`. */
        cursor: string;
        /** @description Only the items carrying this tag (plans/20). */
        tag: components["schemas"]["Tag"];
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
};
export type $defs = Record<string, never>;
export interface operations {
    health: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The Worker is up and the schema is applied. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                        tables: number;
                    };
                };
            };
        };
    };
    getMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["Person"];
            401: components["responses"]["Error"];
        };
    };
    deleteAccount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    updateProfile: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    handle?: components["schemas"]["Handle"];
                    display_name?: string;
                    /** Format: uri */
                    avatar?: string | null;
                    bio?: string | null;
                    /** @enum {string} */
                    marks_visibility?: "friends" | "me";
                    /** @description The order your Collections page opens in; null is newest first. */
                    collections_sort?: components["schemas"]["CollectionSort"] | null;
                    /**
                     * @description Who sees a new collection when you don't say: only you, or your Friends (plans/48).
                     * @enum {string}
                     */
                    default_visibility?: "private" | "friends";
                    /** @description Whether a collection shared with you is also emailed, to every address on your account. The same list an email's unsubscribe link writes. */
                    share_emails?: boolean;
                };
            };
        };
        responses: {
            200: components["responses"]["Person"];
            400: components["responses"]["Error"];
            409: components["responses"]["Error"];
        };
    };
    listTypeCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The catalog. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        types: components["schemas"]["CatalogType"][];
                    };
                };
            };
            /** @description The copy whose ETag was sent in If-None-Match is current. */
            304: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getTypeSchema: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description The type's class or media type, as above. */
                type: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The type's schema. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TypeSchema"];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    getRenderers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The registry. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /**
                         * Format: uri
                         * @description The render origin.
                         */
                        origin: string;
                        renderers: {
                            [key: string]: {
                                /** Format: uri */
                                script: string;
                                /** @description A frame-trusted entry's page-trusted modules for edit and preview (plans/42): the drawing runs content in the frame, the editor and the tile do not. */
                                scripts?: {
                                    /** Format: uri */
                                    edit?: string;
                                    /** Format: uri */
                                    preview?: string;
                                };
                                /** Format: uri */
                                style?: string;
                                modes: ("one" | "many" | "preview" | "edit")[];
                                /** @enum {string} */
                                trust: "page" | "frame";
                                label?: string;
                                make?: string;
                                many?: {
                                    label?: string;
                                    icon?: string;
                                };
                                inline?: boolean;
                            };
                        };
                    };
                };
            };
            /** @description The copy whose ETag was sent in If-None-Match is current. */
            304: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getNav: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Up to fifty collections. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description What's new on Sharing (plans/48): people who added the viewer to their Friends since the viewer last looked, whom the viewer hasn't added. And what the bell holds unread (plans/49). */
                        waiting: {
                            friends: number;
                            /** @description Unread notifications that ask for attention: collections shared with the viewer, and requests for access to theirs. */
                            inbox: number;
                        };
                        collections: {
                            id: components["schemas"]["Id"];
                            title: string;
                            kind: components["schemas"]["CollectionKind"];
                            slug: string | null;
                            item_type: string | null;
                            item_subtype: string | null;
                            updated_at: components["schemas"]["Timestamp"];
                        }[];
                    };
                };
            };
            401: components["responses"]["Error"];
        };
    };
    listChanges: {
        parameters: {
            query?: {
                /** @description The `cursor` of the previous response. Without it */
                cursor?: string;
                /** @description How many changed collections to a page. */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page of changed collections, least recently changed first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Collections the person can open that changed after the cursor, each once however often it changed. One that changes again comes back on a later call. */
                        changed: components["schemas"]["Id"][];
                        /** @description On the last page, every collection the copy should hold; null while `more` is true. */
                        collections: components["schemas"]["Id"][] | null;
                        /** @description What to send next. Always present. */
                        cursor: string;
                        /** @description Whether more changed collections are waiting. */
                        more: boolean;
                    };
                };
            };
            400: components["responses"]["Error"];
            401: components["responses"]["Error"];
        };
    };
    getTypes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Counts, largest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        types: {
                            media_type: string;
                            subtype: string | null;
                            count: number;
                        }[];
                    };
                };
            };
        };
    };
    getSaved: {
        parameters: {
            query?: {
                /** @description A media type, or media type;Subtype, as the type chips use (plans/15). */
                type?: string;
                /** @description Only the things the viewer has this mark on (plans/25). */
                mark?: components["schemas"]["MarkKind"];
                /** @description Deprecated: use mark. */
                status?: components["schemas"]["Status"];
                /** @description Items per page; 0 for the collection alone, when only its name and count are needed. */
                limit?: number;
                /** @description Only the items carrying this tag (plans/20). */
                tag?: components["parameters"]["tag"];
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
                /** @description The order the items come in. Without it, the collection's default_sort, else hand order. */
                sort?: components["schemas"]["ItemSort"];
                /** @description With a rank sort, rank by this person (a handle or id) instead (plans/54). */
                ranker?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["Collection"];
        };
    };
    feed: {
        parameters: {
            query?: {
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["ActivityPage"];
        };
    };
    notifications: {
        parameters: {
            query?: {
                unread?: boolean;
                /** @description Only what asks for the person's attention, as the bell shows it (plans/49): a collection shared with them or handed to them as owner, requests for access to theirs, and the day's hearts on what they made in a collection, one notice per collection per day (plans/62 decision 7a). */
                attention?: boolean;
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description A page of notifications. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Notification"][];
                        next?: string | null;
                    };
                };
            };
        };
    };
    markNotificationsRead: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @description Omit to mark all read. */
                    ids?: components["schemas"]["Id"][];
                };
            };
        };
        responses: {
            /** @description Marked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listFriends: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Friends and who shares with you. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        friends: (components["schemas"]["Person"] & {
                            mutual: boolean;
                        })[];
                        shares_with_you: (components["schemas"]["Person"] & {
                            added_at: components["schemas"]["Timestamp"];
                            new: boolean;
                        })[];
                    };
                };
            };
        };
    };
    markSharingSeen: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Marked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    markSeen: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    line: components["schemas"]["SeenLine"];
                };
            };
        };
        responses: {
            /** @description Everything seen so far. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        seen: components["schemas"]["SeenLine"][];
                    };
                };
            };
            400: components["responses"]["Error"];
        };
    };
    listKnownPeople: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description People. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        people: components["schemas"]["Person"][];
                    };
                };
            };
        };
    };
    listTokens: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Tokens, never the secret. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Token"][];
                    };
                };
            };
        };
    };
    createToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    name: string;
                    scopes: components["schemas"]["Scopes"];
                };
            };
        };
        responses: {
            /** @description The token, with its secret. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Token"] & {
                        secret: string;
                    };
                };
            };
        };
    };
    listFriendInvites: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Open invites, newest first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        invites: components["schemas"]["FriendInvite"][];
                    };
                };
            };
        };
    };
    inviteFriend: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    email: string;
                };
            };
        };
        responses: {
            /** @description The person with that address, added to your Friends. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        kind: "added";
                        person: components["schemas"]["PersonWithRelationship"];
                    };
                };
            };
            /** @description An invite emailed to the address. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        kind: "invite";
                        invite: components["schemas"]["FriendInvite"];
                    };
                };
            };
            400: components["responses"]["Error"];
            409: components["responses"]["Error"];
            429: components["responses"]["Error"];
        };
    };
    withdrawFriendInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                invite_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed; it won't become an add. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    listInvitedBy: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description People. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        people: (components["schemas"]["PersonWithRelationship"] & {
                            /** @enum {string} */
                            via: "collection" | "friend";
                        })[];
                    };
                };
            };
        };
    };
    listEmails: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Addresses. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description Whether a collection shared with you is also emailed; off when every address unsubscribed. */
                        share_emails: boolean;
                        emails: {
                            email: string;
                            sign_in: ("google" | "apple" | "email")[];
                            removable: boolean;
                        }[];
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    removeEmail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                email: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    revokeToken: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description A token id or a client id. */
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Revoked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listDeleted: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The entries. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Deleted"][];
                    };
                };
            };
        };
    };
    emptyDeleted: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Emptied. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            403: components["responses"]["Error"];
        };
    };
    purgeDeleted: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Purged. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    restoreDeleted: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Restored. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        kind: "collection" | "item";
                        collection_id: components["schemas"]["Id"];
                    };
                };
            };
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
            409: components["responses"]["Error"];
        };
    };
    authStart: {
        parameters: {
            query?: {
                /** @description Path to return to after sign-in. */
                next?: string;
            };
            header?: never;
            path: {
                provider: "google" | "apple";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Redirect to the provider. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    authCallback: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                provider: "google" | "apple";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Session cookie set; redirect to next. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    authCallbackPost: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                provider: "apple";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Session cookie set; redirect to next. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    authEmailStart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    email: string;
                    next?: string;
                };
            };
        };
        responses: {
            /** @description Sent if the address is deliverable. Same response whether or not an account exists. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            429: components["responses"]["Error"];
        };
    };
    authEmailVerify: {
        parameters: {
            query: {
                token: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The page with the sign-in button. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description The link has expired or was already used. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
        };
    };
    authEmailVerifyPost: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/x-www-form-urlencoded": {
                    token: string;
                };
            };
        };
        responses: {
            /** @description Session cookie set; redirect to next. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
        };
    };
    authInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Session cookie set; redirect to the collection. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    unsubscribeStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The link's state. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        unsubscribed: boolean;
                    };
                };
            };
            400: components["responses"]["Error"];
        };
    };
    unsubscribe: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unsubscribed. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        unsubscribed: boolean;
                    };
                };
            };
            400: components["responses"]["Error"];
        };
    };
    authDev: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    handle: components["schemas"]["Handle"];
                    next?: string;
                };
            };
        };
        responses: {
            /** @description Session cookie set; redirect to next. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cookie cleared. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    authSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /**
                     * @description The first-party client the token must belong to.
                     * @enum {string}
                     */
                    client?: "extension" | "ios" | "android";
                };
            };
        };
        responses: {
            /** @description Session cookie set */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            401: components["responses"]["Error"];
            403: components["responses"]["Error"];
            409: components["responses"]["Error"];
        };
    };
    resolveEntity: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    type: components["schemas"]["MediaType"];
                    /** @description schema.org type for JSON-LD, such as Place, Recipe, Product. Sniffed from the hint when omitted. */
                    subtype?: string;
                    /** @description At least one of the fields. */
                    hint: {
                        /** @description A name or free text. */
                        text?: string;
                        /** Format: uri */
                        url?: string;
                        /** @description Several links to one thing, joined into one candidate with `anchors` (plans/69). `url`, when sent too, comes first. */
                        urls?: string[];
                        /** @description An identifier URI such as google-place:ChIJ..., isbn:978..., or nintendo:AGB-BPEE-USA; the schemes each type accepts are in GET /types. */
                        uri?: string;
                        /** @description The bytes as text, for hash-identified types. */
                        body?: string;
                        page?: components["schemas"]["PageHint"];
                        /** @description A point to search near; for a place, picks a branch of the same name only when it is clearly the nearest (plans/32). */
                        near?: {
                            lat: number;
                            lng: number;
                        };
                        /** @description For a place: its street address, held apart from the name. Searched with the name, and a branch whose address matches is chosen over others of the same name (plans/32). */
                        address?: string;
                        /** @description For a place: a neighborhood or town, when that is all the caller has apart from the name. Searched with the name (plans/32). */
                        neighborhood?: string;
                        /** @description The type the caller expects, such as the type of the collection it is adding to, for a link that doesn't say what it is: a Google Knowledge Graph link is kept as that type (plans/50). Unlike subtype, it never stops another resolver. */
                        expect?: {
                            subtype: string;
                        };
                    };
                };
            };
        };
        responses: {
            /** @description Candidates, best first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        candidates: components["schemas"]["Candidate"][];
                    };
                };
            };
            400: components["responses"]["Error"];
        };
    };
    previewEntity: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description What was pasted: a link, an address, colors, JSON-LD, or text. */
                    text: string;
                };
            };
        };
        responses: {
            /** @description At most one candidate, never with an entity_id. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        candidates: components["schemas"]["Candidate"][];
                    };
                };
            };
            400: components["responses"]["Error"];
            429: components["responses"]["Error"];
        };
    };
    createEntity: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["EntityInput"];
            };
        };
        responses: {
            200: components["responses"]["Entity"];
            201: components["responses"]["Entity"];
            400: components["responses"]["Error"];
            413: components["responses"]["Error"];
        };
    };
    searchEntities: {
        parameters: {
            query: {
                q: string;
                type?: components["schemas"]["MediaType"];
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["EntityPage"];
        };
    };
    search: {
        parameters: {
            query: {
                q: string;
                /** @description One section: a type key (place, book, ...) or collections. */
                in?: string;
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The matches, in sections. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        q: string;
                        /** @description Null when `in` names a type. */
                        collections: null | {
                            items: components["schemas"]["CollectionSummary"][];
                            total: number;
                            next: string | null;
                        };
                        sections: {
                            /** @description The catalog type key the section holds. */
                            type: string;
                            total: number;
                            /** @description The cursor for the section's next page; only with `in`. */
                            next: string | null;
                            items: {
                                entity: components["schemas"]["Entity"];
                                /** @description The note on the item that matched */
                                note: string | null;
                                collection_id: components["schemas"]["Id"];
                            }[];
                        }[];
                    };
                };
            };
            401: components["responses"]["Error"];
        };
    };
    getEntity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["Entity"];
            404: components["responses"]["Error"];
        };
    };
    listAnchors: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The anchors, primary first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        anchors: components["schemas"]["Anchor"][];
                        syncing: boolean;
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    addAnchor: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uri */
                    url: string;
                };
            };
        };
        responses: {
            /** @description The anchor. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Anchor"];
                };
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
            409: components["responses"]["Error"];
        };
    };
    removeAnchor: {
        parameters: {
            query: {
                url: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Taken off. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    getCredits: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The credits, actors first in credit order, then the other roles. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Credit"][];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    getEntityPeople: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The records by id. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EntityPeople"];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    getShareLinks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The addresses. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ShareLinks"];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    lookupRecords: {
        parameters: {
            query: {
                class: string;
                q: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Up to ten matches, best first. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        q: string;
                        results: components["schemas"]["LookupResult"][];
                    };
                };
            };
            400: components["responses"]["Error"];
        };
    };
    getEntityPreview: {
        parameters: {
            query?: {
                /** @description A collection's link token; opens only the things in that collection. */
                token?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The image. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/*": string;
                };
            };
            404: components["responses"]["Error"];
        };
    };
    setEntityPreview: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    png_base64: string;
                };
            };
        };
        responses: {
            /** @description Stored. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
            413: components["responses"]["Error"];
        };
    };
    getEntityBytes: {
        parameters: {
            query?: {
                /** @description A collection's link token; opens only the things in that collection. */
                token?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The bytes under their media type. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            404: components["responses"]["Error"];
        };
    };
    exportEntity: {
        parameters: {
            query: {
                format: "link" | "json" | "native" | "text";
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description For `link`, a JSON body with the URL; for `text`, UTF-8 plain text; otherwise the bytes. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                    };
                    "*/*": string;
                };
            };
        };
    };
    markThings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    entity_ids: components["schemas"]["Id"][];
                    want?: boolean;
                    done?: boolean;
                    own?: boolean;
                    private?: boolean;
                };
            };
        };
        responses: {
            /** @description What changed. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        marked: number;
                        /** @description Entity ids the viewer can't see. */
                        skipped: components["schemas"]["Id"][];
                    };
                };
            };
            429: components["responses"]["Error"];
        };
    };
    getMarks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The marks. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Marks"] & {
                        friends: {
                            person: components["schemas"]["Person"];
                            kinds: components["schemas"]["MarkKind"][];
                        }[];
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    setMarks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    want?: boolean;
                    done?: boolean;
                    own?: boolean;
                    /** @description The item the thing was marked from. When marking keeps it in Saved, the saved item credits whoever added that item (plans/37). */
                    from_item_id?: components["schemas"]["Id"];
                    private?: boolean;
                };
            };
        };
        responses: {
            /** @description The marks after the change. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Marks"] & {
                        words: components["schemas"]["MarkWords"];
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    getStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The status, or null. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        status: components["schemas"]["Status"] | null;
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    setStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    status: components["schemas"]["Status"] | null;
                };
            };
        };
        responses: {
            /** @description The saved item. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Item"];
                };
            };
        };
    };
    setEntityOverride: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    title: string | null;
                };
            };
        };
        responses: {
            200: components["responses"]["Entity"];
            400: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    annotate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    body: string | null;
                };
            };
        };
        responses: {
            /** @description Saved. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listCollections: {
        parameters: {
            query?: {
                /** @description Another person's handle. */
                owner?: components["schemas"]["Handle"];
                kind?: components["schemas"]["CollectionKind"];
                /** @description Collections the viewer follows. */
                followed?: boolean;
                /** @description Collections others own that the viewer holds a named grant on */
                shared?: boolean;
                /** @description Newest first, most recently changed first, or by name. Without it, a person's collections are newest first, shared ones most recently changed first, and followed ones in the order they were followed. */
                sort?: components["schemas"]["CollectionSort"];
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["CollectionPage"];
        };
    };
    createCollection: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CollectionInput"];
            };
        };
        responses: {
            201: components["responses"]["Collection"];
            400: components["responses"]["Error"];
        };
    };
    importGoogleMapsList: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description The list's share link. */
                    url: string;
                    /** @description Add to this collection, which the caller can edit, instead of making a new one. */
                    collection_id?: components["schemas"]["Id"];
                    /** @description The new collection's title; the list's own title when omitted. */
                    title?: string;
                };
            };
        };
        responses: {
            /** @description The collection and what happened to each place, in the list's order. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        collection_id: components["schemas"]["Id"];
                        list: {
                            title: string;
                            description?: string;
                            /** @description How many places Google says the list has. */
                            count: number;
                            /** @description How many were read: at most 100. */
                            read: number;
                            truncated: boolean;
                            /** @description The list's own page, kept as each item's source. */
                            url: string;
                        };
                        results: {
                            index: number;
                            name: string;
                            address?: string;
                            /** @enum {string} */
                            status: "added" | "already" | "duplicate" | "unresolved" | "not_reached";
                            entity_id?: components["schemas"]["Id"];
                            item_id?: components["schemas"]["Id"] | null;
                            /** @description With duplicate: the earlier place's index. */
                            same_as?: number;
                            /** @description With unresolved: what the place might be. */
                            candidates?: components["schemas"]["Candidate"][];
                        }[];
                    };
                };
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
            502: components["responses"]["Error"];
        };
    };
    getCollection: {
        parameters: {
            query?: {
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
                /** @description The order the items come in. Without it, the collection's default_sort, else hand order. */
                sort?: components["schemas"]["ItemSort"];
                /** @description With a rank sort, rank by this person (a handle or id) instead (plans/54). */
                ranker?: string;
                /** @description Only the items carrying this tag (plans/20). */
                tag?: components["parameters"]["tag"];
                /** @description Link token */
                token?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["Collection"];
            404: components["responses"]["Error"];
        };
    };
    deleteCollection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            403: components["responses"]["Error"];
        };
    };
    updateCollection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CollectionPatch"];
            };
        };
        responses: {
            200: components["responses"]["Collection"];
            403: components["responses"]["Error"];
        };
    };
    addItems: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    items: components["schemas"]["ItemInput"][];
                    /** @description Item id to insert after; omit to append. The new items join that item's section. */
                    after?: string | null;
                    /** @description The section to append to (plans/30); omit or null for the default. Ignored with `after`. */
                    section?: string | null;
                };
            };
        };
        responses: {
            /** @description What was added and what was skipped. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        added: components["schemas"]["Item"][];
                        /** @description Entity ids already in the collection. */
                        skipped: components["schemas"]["Id"][];
                        unresolved: {
                            index: number;
                            candidates: components["schemas"]["Candidate"][];
                        }[];
                        /** @description One per input, in the order given. */
                        results?: {
                            index: number;
                            /** @enum {string} */
                            status: "added" | "already" | "duplicate" | "unresolved";
                            entity_id?: components["schemas"]["Id"];
                            /** @description The item the input is now, whether added, already here, or a duplicate. */
                            item_id?: components["schemas"]["Id"] | null;
                            /** @description With duplicate: the earlier input's index. */
                            same_as?: number;
                            /** @description For an input given as `entity`, as `body` or `bytes_base64`: where its body misses its type's schema (get_type_schema). Added anyway. */
                            problems?: components["schemas"]["BodyProblem"][];
                            /** @description For an input given as `entity`: what would make the thing better, such as an identifier its type declares, as create_entity reports. */
                            warnings?: string[];
                        }[];
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    moveItems: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_ids: components["schemas"]["Id"][];
                    /** @description The target collection. The same collection, with `section`, moves the items between its sections (plans/30). */
                    to: components["schemas"]["Id"];
                    /** @description The target's section, appended in the order given; null for the default. */
                    section?: string | null;
                    /** @description Places the items, in the order given, after this item in the target (they join its section), or with null at the start of `section` (plans/52). Omit to append. */
                    after?: string | null;
                };
            };
        };
        responses: {
            /** @description What moved. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description The new items in the target. */
                        moved: components["schemas"]["Item"][];
                        /** @description Entity ids already in the target; still removed from the source. */
                        skipped: components["schemas"]["Id"][];
                    };
                };
            };
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    copyItems: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_ids: components["schemas"]["Id"][];
                    /** @description The target collection; not this one. */
                    to: components["schemas"]["Id"];
                    /** @description The target's section; null for the default. */
                    section?: string | null;
                    /** @description Places the copies after this item in the target (joining its section), or with null at the start of `section`. Omit to append. */
                    after?: string | null;
                };
            };
        };
        responses: {
            /** @description What was copied. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description The new items in the target. */
                        copied: components["schemas"]["Item"][];
                        /** @description Entity ids already in the target. */
                        skipped: components["schemas"]["Id"][];
                    };
                };
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    removeItems: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_ids: components["schemas"]["Id"][];
                };
            };
        };
        responses: {
            /** @description How many went. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: number;
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    updateItems: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_ids: components["schemas"]["Id"][];
                    note?: string | null;
                    tags?: components["schemas"]["Tags"];
                    add_tags?: components["schemas"]["Tags"];
                    remove_tags?: components["schemas"]["Tags"];
                    metadata?: components["schemas"]["Metadata"] | null;
                    /** @description A JSON Merge Patch (RFC 7396) over each item's metadata. */
                    merge_metadata?: Record<string, never>;
                    source?: components["schemas"]["ItemSource"] | null;
                };
            };
        };
        responses: {
            /** @description What changed. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        updated: number;
                        /** @description Item ids not in this collection. */
                        skipped: components["schemas"]["Id"][];
                    };
                };
            };
            400: components["responses"]["Error"];
            429: components["responses"]["Error"];
        };
    };
    removeItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    updateItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    note?: string | null;
                    tags?: components["schemas"]["Tags"];
                    metadata?: components["schemas"]["Metadata"] | null;
                    /** @description A JSON Merge Patch (RFC 7396) over the item's metadata: names given are set, names set to null are removed, the rest stay. */
                    merge_metadata?: Record<string, never>;
                    source?: components["schemas"]["ItemSource"] | null;
                    /** @description The item's own picture, an http or https image link, in place of the thing's shared one (plans/38); null puts the shared one back. */
                    image?: string | null;
                    /** @description Moves the item to the end of that section (plans/30); null for the default. */
                    section?: string | null;
                    /** @description true makes this item the collection's cover, replacing any other; false clears the cover if it is this item (plans/51). Needs admin. */
                    cover?: boolean;
                    /** @description The url of one of the thing's links (list_anchors) whose picture is this item's picture in this collection only, recognized or not; null goes back to the thing's own picture (plans/65). Clears image. Needs admin. */
                    link?: string | null;
                };
            };
        };
        responses: {
            /** @description The item. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Item"];
                };
            };
        };
    };
    replaceItemEntity: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    entity: components["schemas"]["EntityInput"];
                };
            };
        };
        responses: {
            /** @description The item, with its new entity. When the entity given is the one the item already holds (the same bytes and aliases), nothing changes and `unchanged` is true. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Item"] & {
                        unchanged?: boolean;
                    };
                };
            };
            400: components["responses"]["Error"];
            404: components["responses"]["Error"];
            /** @description The collection already holds that thing as another item. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    reorder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_id: components["schemas"]["Id"];
                    /** @description Item to place it after; null for first. The item joins the anchor's section. */
                    after: components["schemas"]["Id"] | null;
                    /** @description With after null: first in this section (plans/30); null for the default. Omitted: first in its own section. */
                    section?: string | null;
                };
            };
        };
        responses: {
            /** @description The item with its new position. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Item"];
                };
            };
        };
    };
    setOrder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description First to last. */
                    item_ids: components["schemas"]["Id"][];
                    /** @description The section they start; null for the default (plans/30). */
                    section?: string | null;
                };
            };
        };
        responses: {
            /** @description What moved. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ordered: number;
                        /** @description Item ids not in this collection. */
                        skipped: components["schemas"]["Id"][];
                    };
                };
            };
            400: components["responses"]["Error"];
            429: components["responses"]["Error"];
        };
    };
    duplicateCollection: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    title?: string;
                };
            };
        };
        responses: {
            201: components["responses"]["Collection"];
        };
    };
    followCollection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Following. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    unfollowCollection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Not following. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    exportCollection: {
        parameters: {
            query: {
                format: "json" | "geojson" | "kml" | "csv" | "markdown" | "link";
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The export. Cached in R2 under the collection's activity sequence. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": unknown;
                    "application/geo+json": unknown;
                    "application/vnd.google-earth.kml+xml": string;
                    "text/csv": string;
                    "text/markdown": string;
                };
            };
        };
    };
    collectionOgImage: {
        parameters: {
            query?: {
                token?: string;
                /** @description Ignored. The page's tag carries the cover item's id here, so share sites that cache by address fetch again when the cover changes. */
                v?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description PNG when og-svg is configured, otherwise SVG. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "image/png": string;
                    "image/svg+xml": string;
                };
            };
        };
    };
    collectionActivity: {
        parameters: {
            query?: {
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
                /** @description Entries per page, 50 at most and by default. */
                limit?: number;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["ActivityPage"];
        };
    };
    getRanking: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The viewer's ranking. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        implied_tier: components["schemas"]["RankTier"] | null;
                        tiers: {
                            liked?: components["schemas"]["Id"][];
                            fine?: components["schemas"]["Id"][];
                            disliked?: components["schemas"]["Id"][];
                        };
                        unplaced: {
                            entity_id: components["schemas"]["Id"];
                            tier: components["schemas"]["RankTier"] | null;
                        }[];
                        answers: {
                            winner: components["schemas"]["Id"];
                            loser: components["schemas"]["Id"];
                            at: string;
                            tie?: boolean;
                        }[];
                        entities: {
                            [key: string]: components["schemas"]["Entity"];
                        };
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    nextComparison: {
        parameters: {
            query: {
                entity_id: components["schemas"]["Id"];
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The tier question, a pair, or done with the final position. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankStep"];
                };
            };
        };
    };
    rankTier: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    entity_id: components["schemas"]["Id"];
                    tier: components["schemas"]["RankTier"] | null;
                };
            };
        };
        responses: {
            /** @description The next step for the thing. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankStep"];
                };
            };
        };
    };
    compare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    winner: components["schemas"]["Id"];
                    loser: components["schemas"]["Id"];
                    tie?: boolean;
                };
            };
        };
        responses: {
            /** @description The next step, as nextComparison returns it. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankStep"];
                };
            };
        };
    };
    rerank: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                entity_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Taken out */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    undoComparison: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The answer undone. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        undone?: {
                            winner?: string;
                            loser?: string;
                        };
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    comment: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    target_kind: "collection" | "item" | "entity";
                    target_id: components["schemas"]["Id"];
                    /** @description At most 2,000 characters (plans/22). */
                    body: string;
                    /** @description The comment this answers. A reply to a reply joins the same thread, one level deep, and records which comment it answered. */
                    parent_id?: components["schemas"]["Id"];
                };
            };
        };
        responses: {
            /** @description The comment. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Comment"];
                };
            };
            403: components["responses"]["Error"];
        };
    };
    deleteComment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    editComment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description At most 2,000 characters (plans/22). */
                    body: string;
                };
            };
        };
        responses: {
            /** @description The comment. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Comment"];
                };
            };
            403: components["responses"]["Error"];
        };
    };
    likeComment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Liked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    unlikeComment: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unliked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listComments: {
        parameters: {
            query?: {
                item_id?: components["schemas"]["Id"];
                /** @description Link token */
                token?: string;
            };
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The threads. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description The thread on the collection itself. */
                        collection: components["schemas"]["Comment"][];
                        /** @description Threads by item id. */
                        items: {
                            [key: string]: components["schemas"]["Comment"][];
                        };
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    likeItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Liked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            403: components["responses"]["Error"];
        };
    };
    unlikeItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                item_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unliked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    heart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HeartInput"];
            };
        };
        responses: {
            /** @description The target's reactions after the change. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Reactions"];
                };
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    unheart: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HeartInput"];
            };
        };
        responses: {
            /** @description The target's reactions after the change. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Reactions"];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    react: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    item_id: components["schemas"]["Id"];
                    emoji: string | null;
                };
            };
        };
        responses: {
            /** @description Saved. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getAcl: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Grants and whether a link exists. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        grants: components["schemas"]["Grant"][];
                        /**
                         * Format: uri
                         * @description The link URL when a link grant exists.
                         */
                        link: string | null;
                        pending?: components["schemas"]["PendingGrant"][];
                        /** @description Open requests for access, oldest first (plans/26). */
                        requests?: components["schemas"]["AccessRequest"][];
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    grant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GrantInput"];
            };
        };
        responses: {
            /** @description The grant. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Grant"];
                };
            };
            403: components["responses"]["Error"];
        };
    };
    revoke: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    principal_kind?: components["schemas"]["PrincipalKind"];
                    /** @description Person id or handle, or group id. */
                    principal_id?: string;
                    /** @description Remove every grant and the link. */
                    all?: boolean;
                };
            };
        };
        responses: {
            /** @description Revoked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    transferOwnership: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description Person id or handle. */
                    person_id: string;
                };
            };
        };
        responses: {
            /** @description The collection under its new owner. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CollectionSummary"];
                };
            };
            400: components["responses"]["Error"];
            403: components["responses"]["Error"];
            404: components["responses"]["Error"];
        };
    };
    createLink: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @default false */
                    regenerate?: boolean;
                    /** @default view */
                    role?: components["schemas"]["Role"];
                };
            };
        };
        responses: {
            /** @description The link URL. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                    };
                };
            };
        };
    };
    revokeLink: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Revoked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    withdrawInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                invite_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Withdrawn. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            404: components["responses"]["Error"];
        };
    };
    createFriendLink: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** @default false */
                    regenerate?: boolean;
                };
            };
        };
        responses: {
            /** @description The friend link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                    };
                };
            };
        };
    };
    invite: {
        parameters: {
            query?: never;
            header?: {
                /** @description Any unique string, such as a UUID, made once per thing you mean to create. A retry with the same key from the same person within 24 hours returns the first answer and creates nothing; the same key on a different request is refused (422), and a retry while the first is still running gets 409. */
                "Idempotency-Key"?: components["parameters"]["idempotencyKey"];
            };
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    email: string;
                    role: components["schemas"]["Role"];
                };
            };
        };
        responses: {
            /** @description The pending grant, or the grant if the address already belongs to a person. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PendingGrant"] | components["schemas"]["Grant"];
                };
            };
            429: components["responses"]["Error"];
        };
    };
    createInviteLink: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /**
                     * @default view
                     * @enum {string}
                     */
                    role?: "view" | "comment" | "edit";
                    /** @default false */
                    regenerate?: boolean;
                };
            };
        };
        responses: {
            /** @description The invite link. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** Format: uri */
                        url: string;
                        /** @enum {string} */
                        role: "view" | "comment" | "edit";
                    };
                };
            };
        };
    };
    peekInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where the link leads. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        kind: "collection" | "person" | "email";
                        collection?: {
                            id: components["schemas"]["Id"];
                            title: string;
                        };
                        /** @description Who made a collection's link */
                        by?: components["schemas"]["Person"];
                        person?: components["schemas"]["Person"];
                        /**
                         * @description For an emailed invite: whether it invites to a collection or to be friends with `by`.
                         * @enum {string}
                         */
                        invite?: "collection" | "friend";
                        /**
                         * @description An emailed collection invite's role.
                         * @enum {string}
                         */
                        role?: "view" | "comment" | "edit" | "admin";
                    };
                };
            };
            404: components["responses"]["Error"];
        };
    };
    acceptInvite: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Where the link leads, as the viewer now sees it. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        kind: "collection" | "person";
                        collection?: components["schemas"]["CollectionSummary"];
                        person?: components["schemas"]["PersonWithRelationship"];
                        /** @description For an emailed invite: whether the invited address was added to the viewer's account. */
                        email_added?: boolean;
                    };
                };
            };
            404: components["responses"]["Error"];
            409: components["responses"]["Error"];
        };
    };
    listAccessRequests: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requests. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["AccessRequest"][];
                    };
                };
            };
        };
    };
    requestAccess: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    role: components["schemas"]["Role"];
                    /** @description The link token, when asking to be named. */
                    token?: string;
                };
            };
        };
        responses: {
            /** @description The request. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccessRequest"];
                };
            };
        };
    };
    resolveAccessRequest: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                request_id: components["schemas"]["Id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    decision: "granted" | "denied";
                };
            };
        };
        responses: {
            /** @description The resolved request. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AccessRequest"];
                };
            };
        };
    };
    searchPeople: {
        parameters: {
            query: {
                q: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Matches. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Person"][];
                    };
                };
            };
        };
    };
    getPerson: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The person. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PersonWithRelationship"];
                };
            };
            404: components["responses"]["Error"];
        };
    };
    getCollectionBySlug: {
        parameters: {
            query?: {
                /** @description Opaque page cursor from a previous response's `next`. */
                cursor?: components["parameters"]["cursor"];
                /** @description The order the items come in. Without it, the collection's default_sort, else hand order. */
                sort?: components["schemas"]["ItemSort"];
                /** @description With a rank sort, rank by this person (a handle or id) instead (plans/54). */
                ranker?: string;
                /** @description Only the items carrying this tag (plans/20). */
                tag?: components["parameters"]["tag"];
                /** @description Link token */
                token?: string;
            };
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
                slug: components["schemas"]["Slug"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            200: components["responses"]["Collection"];
            404: components["responses"]["Error"];
        };
    };
    addFriend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The relationship after the call. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Relationship"];
                };
            };
        };
    };
    removeFriend: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Done. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    block: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Blocked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    unblock: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Unblocked. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    overlap: {
        parameters: {
            query?: {
                type?: components["schemas"]["MediaType"];
            };
            header?: never;
            path: {
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The overlap. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            entity: components["schemas"]["Entity"];
                            mine: components["schemas"]["MarkKind"][];
                            theirs: components["schemas"]["MarkKind"][];
                        }[];
                    };
                };
            };
            403: components["responses"]["Error"];
        };
    };
    listGroups: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Groups. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Group"][];
                    };
                };
            };
        };
    };
    createGroup: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    name: string;
                    /** @default false */
                    members_can_add?: boolean;
                    members?: components["schemas"]["Handle"][];
                };
            };
        };
        responses: {
            /** @description The group. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Group"];
                };
            };
        };
    };
    getGroup: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The group. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Group"];
                };
            };
        };
    };
    deleteGroup: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    addToGroup: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    members: components["schemas"]["Handle"][];
                };
            };
        };
        responses: {
            /** @description The group. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Group"];
                };
            };
        };
    };
    removeFromGroup: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
                handle: components["parameters"]["handle"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Removed. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    report: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    target_kind: "person" | "collection" | "item";
                    target_id: string;
                    reason: string;
                };
            };
        };
        responses: {
            /** @description Recorded. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listWebhooks: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Webhooks. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Webhook"][];
                    };
                };
            };
        };
    };
    createWebhook: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: uri */
                    url: string;
                    collection_id?: components["schemas"]["Id"];
                };
            };
        };
        responses: {
            /** @description The webhook with its signing secret, returned once. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Webhook"] & {
                        secret: string;
                    };
                };
            };
        };
    };
    deleteWebhook: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: components["parameters"]["id"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Deleted. */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthAuthorizationServerMetadata: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Metadata JSON. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthProtectedResourceMetadata: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Metadata JSON. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthAuthorize: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The consent page. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Redirect back with a code. */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Token response. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthRegister: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Client registered. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    oauthRevoke: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Revoked. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
}
