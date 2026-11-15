# Brand, domain, and positioning

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the homepage is [11](11-brand-and-shell.md)'s, with no interactive example._

_Plan 05 of 06. 2026-09-21, amended 2026-09-28 ([08](08-design-notes-review.md)): homepage shape, visual rules, and "a wiki of things" as a candidate line. Amended 2026-10-04 by [11](11-brand-and-shell.md): the identity, the three typefaces, open canvas, and the "collect anything" homepage. Amended 2026-11-15 by [62](62-review-and-next-steps.md), decision 7: the refusals rewritten to match what is built. Siblings: [01](01-intent-and-strategy.md), [02](02-technical.md), [03](03-social-fabric.md), [04](04-entity-types.md), [06](06-agents-and-mcp.md)._

## Summary

The product is called Menagerie and lives at `menagerie.fyi` (renamed 2026-10-03 from Collections at `collections.fyi`, registered 2026-09-22 through Porkbun after a check on 2026-09-20 found it free at $8.47 the first year and $16.90 renewal ([naming.md](../naming.md), [check log](../domain-availability.md)). It is a project of Artifact: open source, non-commercial, friends-first. It promises portability and refuses ads, growth loops, engagement optimization, and public discovery; the feed, the bell, hearts, and a shared rank are kept inside those refusals on terms set once (Promises and refusals). User content renders from a second registrable domain that still needs a name.

## The brand is the promises a link keeps

For a foundation project, name, domain, and positioning are one decision about promises, not three about appeal. **Every entity and collection can leave**: export is a tool, and any item exports to a link that renders with no server.

## Name

Menagerie in prose; the domain said in full only where someone types it. The word is a proper noun for a kept, mixed company of things, which is accurate here. The folder stays `brooklyn`; the URI scheme follows `menagerie.fyi`. No UI copy spells out "for your information"; the TLD carries that meaning or it does not.

itty-bitty, an earlier tool from the same org, contributes two things: a class of renderers keyed by media type, shared through one registry, and the ephemeral link format. The nod is one attribution line beside the Foundation's. Not a rename, not co-branding.

## Promises and refusals

Promises: export is a tool (JSON, GeoJSON, KML, CSV, native formats, ephemeral link); the API is the product; import takes formats that already exist; the product states what it logs for shared pages ([02](02-technical.md)).

Refusals, as built (rewritten 2026-11-15; the first list refused engagement optimization while a feed, a bell, a notice on every heart, and a mean score across people were built, and nobody said which of them the refusal allowed):

- **Ads.** None, and nothing is sold. No pricing. No growth targets.
- **Growth loops.** An invite is a pending grant. No referral reward, no contact import. Inviting an address to a collection sends that address one email, from the person who named it, with an unsubscribe link ([44](44-email-invites.md)); adding an address as a friend sends nothing.
- **Engagement optimization.** The friends feed is reverse-chronological, grouped by person and collection, never ranked ([26](26-friends-and-notifications.md)). The bell states what happened and stops ([49](49-the-bell.md)): no streaks, no counts to chase, no push. Email goes out for a share or an invite, not to bring anyone back.
- **Public discovery.** No explore page, no trending list, no recommendations. Public collections and people's public pages exist, reached by a link someone sent ([58](58-public-people-and-credits.md)). Search, people search, resolve, and lookup need sign-in ([62](62-review-and-next-steps.md), decision 5).

Each extra the product grew is decided once (decision 7):

- **Heart notices are batched** (7a): the maker gets one bell line per collection per day, however many hearts. Until that ships, each heart is its own line.
- **The "everyone's" rank stays** (7b), shown only on shared collections, computed from the people who ranked there, with the number of rankers beside it ([54](54-ranking-as-a-sort.md)). Until that ships, it is offered on any collection with a ranking.
- **The full emoji picker stays** (7c). A reaction is a heart by default; picking another emoji is a choice, not a prompt.
- **Marbles as karma** ([21](21-marbles-as-currency.md), #99) is scheduled after the people test, phase 4 of [62](62-review-and-next-steps.md) (7d). Earned, never bought; it reopens this list when it ships.

## Four types, unranked in copy

Places, recipes, colors, setups. Positioning copy names them together. Build order is [04](04-entity-types.md)'s.

## Friends-first

A person arrives holding a collection sent by someone they know. No explore page, no trending list. The front page describes what the visitor was sent and points to the repository.

For a cold arrival, the front page is sparse and demonstrative (added 2026-09-28): one plain line saying what the product is; the type gallery; one small interactive example, a pasted URL becoming a typed thing in a list; one sign-in action. No feature wall. "A wiki of things" is a candidate second line, held back until entities are editable ([08](08-design-notes-review.md), A), because a wiki that cannot be edited sets the wrong expectation.

The type gallery is the isometric page built as a side project (#32, #33, `worker/app/routes/lab/gallery`): one 3D object per entity type from plan 04 on a mirrored floor, the four v1 types at full strength and the rest dimmed, labels on hover, drag to look around, nothing moving on its own. Decided 2026-09-28: it is the homepage's visual tour, not a lab page. It is the index into the system the notes ask for, it shows the inventory and the build order without a word of copy, and a type lights up when it ships, so the page reports progress by itself. It replaces the tour of renderer screenshots; the renderers are shown by the interactive example and by following a lit object to a sample collection.

## Visual rules

Added 2026-09-28. Calm and infrastructural; typography, spacing, and the shape of each type do the work.

1. Color carries meaning (type, provenance, state, visibility) or is absent.
2. Warmth comes from type, spacing, proportion, and the content, not from gloss.
3. A type keeps its own shape: a place looks like a place, a color like a color, a person like a profile, a recipe like a recipe. A person's space is a lens on what they keep, not a themed skin.
4. Cards preview and compose. They are not the interface; a document flow, map, table, gallery, or profile is used when the type or view calls for it.

## Domains

The API and MCP server live on subdomains of `menagerie.fyi`. User content renders from a separate registrable domain ([02](02-technical.md) says why a subdomain is not enough). That domain reads as a render origin, not a product, costs under $70 a year, and carries no personal name. Unchecked candidates: `rendered.fyi`, `inflated.fyi`, `usercontent.fyi`. Holding `entities.fyi` defensively is the owner's call at $5.66 a year.

## Microformats

Decided 2026-09-21: h-feed and h-entry on every public and link-shared collection page, with a parser test in the build. View-source on a collection returns the collection.

As built (2026-11-15): the list row and the grid card each carry `h-entry` with `p-name`, `u-url`, `p-summary`, and the note as `e-content`, inside the page's `h-feed`; `worker/tests/microformats.test.tsx` server-renders them and reads them back with a microformats2 parser, and fails on any other `h-*` root (a utility class such as `h-full` reads as one, so the app uses `size-full`). The stack view's items are not yet entries.

## Copy rules

1. Name the object, not the feeling. Save, Add to list, Copy link. No praise, no exclamation marks.
2. Say who can see it whenever that changes: Private, Link, Friends, Public.
3. No urgency. Notifications state what happened and stop.

## Launch

The repository is public under Artifact with a license; `menagerie.fyi` serves one collection with h-entry markup; one import bridge round-trips; one entity exports to an ephemeral link that renders. The README is the announcement.

## Steelman

A wedge-shaped name (`shortlist.place`, $18.02 flat) is understood faster. It assumes a cold arrival that friends-first removes, and it has to survive four types on day one.

## Calibration

Gray: whether `.fyi` carries meaning; whether a common noun works as a name; whether places and setups export to an ephemeral link without loss (recipes and colors have renderers today). Certain: `menagerie.fyi` is registered as of 2026-09-22, per the .fyi registry's RDAP record, registrar Porkbun.

## Reopens when

Any naming.md condition fires. Artifact's stance changes. Public discovery enters scope. A feature is built that the refusals do not already decide. A v1 type cannot export losslessly. The render origin is registered, and its name is recorded in naming.md.

Name the render origin, add the two attribution lines, mark up collection pages, hold copy to the three rules.
