# Item attribution: who added it, with what, and from where

_Plan 37. 2026-10-10. Built. Siblings: [02](02-technical.md) (the relation table, `via_client_id`), [06](06-agents-and-mcp.md) (agents and their tools), [14](14-apps-and-extensions.md) (the product's own OAuth clients), [20](20-tags-and-type-display.md) (an item's tags, which live beside these), [30](30-sections.md) (what an item carries when it moves)._

## Summary

An item, the link between one collection and one thing, now says three things about how it got there: who added it, the agent they used if any, and where the thing came from. The first was always stored. The second was stored as the OAuth client, which also counted Menagerie's own extension and apps as agents and missed personal tokens, which is how agents such as Claude Code connect. The third is new: an optional source with a name, a link, or both, such as an article, a newsletter, a shop, or a friend. All three are per item, like the note and tags, so the same restaurant can carry a different source in each collection.

## Decisions

**Where it lives.** The item's attrs JSON, beside `note` and `tags`: `agent` (a name) and `source` (`{name?, url?}`). No migration: attrs is already JSON, and nothing queries by these yet. Searching by source ("everything Sam pointed me to") would want an index later.

**Who added it.** `added_by`, the person whose token or session wrote the item, as before. It is the person, not the agent: an agent acts for its person (plans/03).

**The agent.** The viewer carries `agent`, worked out once from the token: a personal token's own name (as the person named it in settings, "Personal access token" when blank), an outside OAuth client's name, or null. Null for a browser session and for the product's own clients (the extension and the two apps, plans/14), because those are the person acting directly. The name is stored with the item when it is added, so it keeps saying who helped after the token is revoked. Items from before carry no name; they fall back to the client they were added through, with the same exception for the product's own. The old `via` field keeps its meaning (any client's name) for clients that read it, and is marked deprecated in favor of `agent`.

**The source.** A name up to 200 characters, a link that must be http or https, or both; either alone is enough. It is the credit for where the thing was found, not the thing's own website, which the entity already holds as an alias. `add_items` takes one per input, `update_item` sets or clears one item's, and `update_items` sets one source across many, the common case for an agent importing a list from an article. A link that is not http or https is refused with a 400, and on `add_items` the whole call is refused before anything is stored. The web form adds `https://` to a link typed without a scheme.

**Moving and duplicating.** The source travels with the item, like the note and tags. Who added it and the agent become the mover's: they added it to the new collection.

**Where it shows.** The item detail has one line under the note and tags: "Added by Ada 2 days ago with Claude · from Eater", the source linked when it has a link (opening in a new tab, `nofollow`). Editors get "Add source" or "Edit source" there, which opens a two-field form below the action row with Remove when a source is set. Exports carry the source: a `source` on each JSON list item, `source` and `source_url` in GeoJSON properties and as the last two CSV columns, a "via" line in KML descriptions, and "via [name](link)" on each Markdown line.

## Not done

- Filling the source in on its own. Saving a thing from another person's collection could credit them; the share sheet can't, because Messages doesn't tell a share extension who sent a link.
- A credit that is a Menagerie person, shown with their avatar. The source is text and a link for now.
- Showing attribution on list rows and cards. It is on the item detail only.
