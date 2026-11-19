# Tags, type subtitles, and type display

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): fonts became `Typeface` links ([43](43-vocabulary.md)); the display fields gained `ratio` ([24](24-pages-and-people.md)) and `pane` ([53](53-responsive-shell.md))._

_Plan 20. 2026-10-05. Decided and built. Siblings: [15](15-typed-collections.md) (typed collections), [18](18-type-catalog.md) (the type catalog), [17](17-fast-by-default.md) (reads in fixed trips)._

## Summary

Three small additions that make collections read better. Items carry tags, which filter a collection. Each type names the fields that stand for it, so a book shows its author and year wherever it's listed. Each type also says how its items show by default, and a collection's owner can change that.

## Tags

**What a tag is.** A free-form label on an item, in one collection. It's an array in the member row's attributes, next to the note. The same thing can carry different tags in different collections, because a tag says why it's in this collection.

**Loosely coordinated.** Tags are normalized so that people's spellings meet: trimmed, lowercased, a leading `#` dropped, spaces turned into hyphens, at most 40 characters and 20 per item. "Sci Fi" and "sci-fi" become `sci-fi`. There's no vocabulary, hierarchy, or approval step.

**Where they show.**
- The collection summary lists its tags with counts, most used first, in the same batch as the rest of the summary.
- The collection page shows them as filters, in a menu beside the view settings (on a phone, a Tags submenu of the More menu; plans/53). `?tag=` filters on the server, so long collections filter correctly.
- Items show their tags under their names. The item dialog and the item's context menu edit them.
- The API takes tags on add and on update, and the MCP tools pick them up from the spec. Updating tags leaves the note alone, and the other way around.
- Moving or duplicating an item carries its tags. Changing them records a `tagged` activity entry.

**Later.** A tag index across a person's collections, at an address like `/@handle/tags/fantasy`, then across everyone's public collections. The JSON column can move to its own table when that index needs one.

## Type subtitles

**The problem.** Books stored their authors as schema.org data, but lists showed only the name. The card renderer showed the catalog's card fields, but only inside the full card.

**The decision.** No new renderer. The catalog already names each type's card fields, such as `author` and `datePublished` for books. `describe()` in the catalog turns an entity into a title, a subtitle from those fields, and a description. A book reads "Guy Gavriel Kay · 1990". Everything uses the same function:
- list rows and grid cards, under the name
- the card renderer
- page tags for an item or a thing: the page description and OpenGraph description, plus the picture as `og:image`

Films now include `actor` in their card fields, because the records people add carry actors more often than directors.

## Type display

**Fields.** A type's `display` in the catalog says how its items show. Each field merges up the type chain, over these defaults:

| Field | Values | Default |
|---|---|---|
| `view` | the view a collection of the type opens in | none, so the collection decides |
| `preview` | `image`, `text`, `icon`, `none` | `image` |
| `align` | `center`, `top-left` | `center` |
| `frame` | whether the picture sits on a tinted, rounded frame | on |
| `caption` | `start`, `center` | `start` |

**Defaults set so far:**
- **Marbles:** open as a grid, with no frames and centered captions.
- **Notes and texts:** show their name set as type instead of a picture.
- **Fonts:** a new `font/*` type whose specimens sit top left.

**Icon previews.** These use the entity's own `icon` field when it names a bundled icon, else the type's icon. This is the mode for things like mail filters, which have no picture. Icons outside the bundled set would need either adding them to the bundle or allowing the Material Symbols font in the site's security policy.

**Owner settings.** A collection's owner can override any field in the collection's edit dialog. Each field starts at "Type default". The collection stores only the fields set, and clearing them all returns to the type's defaults.

## What del.icio.us suggests next

Research on del.icio.us, the original social bookmarking service, points at a few next steps:
- **Original spelling.** Keep how a tag was typed for display, and match on the normalized form. Today the normalized form is all that's stored.
- **Suggestions.** Show your own tags apart from other people's tags for the same thing. What's suggested shapes everyone's vocabulary.
- **Personal tags.** Keep tags like `to-read` out of shared tag indexes, with a reserved prefix, the way del.icio.us used `for:`.
- **Intersections.** Make combining tags, such as `fantasy+italy`, the core filter, and give each tag page an address and a feed.
- **Bulk edits.** Let a person rename and merge their own tags in bulk.
