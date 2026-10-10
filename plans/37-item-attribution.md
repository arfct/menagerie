# Item attribution: who added it, with what, and from where

_Plan 37. 2026-10-10. Built. Siblings: [02](02-technical.md) (the relation table, `via_client_id`), [06](06-agents-and-mcp.md) (agents and their tools), [14](14-apps-and-extensions.md) (the product's own OAuth clients), [20](20-tags-and-type-display.md) (an item's tags, which live beside these), [30](30-sections.md) (what an item carries when it moves)._

## Summary

An item, the link between one collection and one thing, now says three things about how it got there: who added it, the agent they used if any, and where the thing came from. The first was always stored. The second was stored as the OAuth client, which also counted Menagerie's own extension and apps as agents and missed personal tokens, which is how agents such as Claude Code connect. The third is new: an optional source with a name, a link, a Menagerie person, or any of them together, such as an article, a newsletter, a shop, or a friend. Saving a thing from someone else's collection fills it in on its own. All three are per item, like the note and tags, so the same restaurant can carry a different source in each collection.

## Decisions

**Where it lives.** The item's attrs JSON, beside `note` and `tags`: `agent` (a name) and `source` (`{name?, url?, person_id?}`). No migration: attrs is already JSON, and nothing queries by these yet. Searching by source ("everything Sam pointed me to") would want an index later.

**Who added it.** `added_by`, the person whose token or session wrote the item, as before. It is the person, not the agent: an agent acts for its person (plans/03).

**The agent.** The viewer carries `agent`, worked out once from the token: a personal token's own name (as the person named it in settings, "Personal access token" when blank), an outside OAuth client's name, or null. Null for a browser session and for the product's own clients (the extension and the two apps, plans/14), because those are the person acting directly. The name is stored with the item when it is added, so it keeps saying who helped after the token is revoked. Items from before carry no name; they fall back to the client they were added through, with the same exception for the product's own. The old `via` field keeps its meaning (any client's name) for clients that read it, and is marked deprecated in favor of `agent`.

**The source.** A name up to 200 characters, a link that must be http or https, or both; either alone is enough. It is the credit for where the thing was found, not the thing's own website, which the entity already holds as an alias. `add_items` takes one per input, `update_item` sets or clears one item's, and `update_items` sets one source across many, the common case for an agent importing a list from an article. A link that is not http or https is refused with a 400, and on `add_items` the whole call is refused before anything is stored. The web form adds `https://` to a link typed without a scheme.

**A person as the source.** A source can credit a Menagerie person: the API takes `person` as a handle, with or without the @, and refuses one that names no one; the web's source field takes "@sam" the same way. Items read back `source.person` as the full person, shown with their avatar and a link to their profile; a person who has left drops out of the source. Exports write them by handle.

**Credit from where it was found.** `add_items` takes `from_item_id` and `set_marks` takes the same: the item in another collection the thing was found in. With no source given outright, the new item (or, for a mark, the item that keeps the thing in Saved) credits whoever added that item, unless that was the viewer. Their collection is named and linked too, but only when it is public: the credit shows wherever the new item does, so a list shared with one person, or with friends, or by link, is never named in someone else's collection. The web sends it from "Add to" and the mark buttons on an item someone else added.

**Moving and duplicating.** The source travels with the item, like the note and tags. Who added it and the agent become the mover's: they added it to the new collection.

**Where it shows.** The item detail has one line under the note and tags: "Added by Ada 2 days ago with Claude · from Eater", the source linked when it has a link (opening in a new tab, `nofollow`), or "from Sam in Sam's pizza" with Sam's avatar when a person is credited. List rows and cards carry a quiet "via Eater" or "via Sam" under the tags. Editors get "Add source" or "Edit source" there, which opens a two-field form below the action row with Remove when a source is set. Exports carry the source: a `source` on each JSON list item, `source`, `source_url`, and `source_person` in GeoJSON properties and as the last three CSV columns, a "via" line in KML descriptions, and "via [name](link)" on each Markdown line.

## Not done

- The share sheet can't fill the source in, because Messages doesn't tell a share extension who sent a link.
- Searching by source ("everything Sam pointed me to") needs an index on the source's person.
