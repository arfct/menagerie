# Item metadata

_Plan 72. 2026-12-06. Built. Amends [20](20-tags-and-type-display.md) (what an item carries in a collection)._

## Summary

An item carries a note, tags, a source, and a picture in its collection. It now also carries metadata: a JSON object of custom attributes, such as `{"condition": "mint", "year": 1972}`. Metadata belongs to the item in one collection, as tags do, so the same record can be mint on one shelf and worn on another.

## Decisions

- **Stored on the item.** Metadata lives in the relation's `attrs` as `metadata`, beside the note and tags. No migration: `attrs` is already JSON.
- **Any JSON values, bounded.** Names are 1 to 64 characters, at most 50 of them, and the whole object is at most 8 KB as JSON. The spec checks names and count; the server checks the size after any merge. Menagerie stores and returns the values and never reads them: no schema per collection, no sort or filter by a name yet.
- **Always present on read.** `Item.metadata` is an object, empty when the item has none, so a client never checks for its absence.
- **Set on add.** `add_items` takes `metadata` on each item.
- **Replace or merge.** `update_item` and `update_items` take `metadata`, which replaces the whole object (null or `{}` clears it), or `merge_metadata`, a JSON Merge Patch (RFC 7396): names given are set, names set to null are removed, the rest stay. One call sends one of them; both is a 400. `update_items` with `merge_metadata` lets an agent set one name on many items and keep each item's others.
- **Copies carry it.** Copying, moving, and duplicating a collection carry metadata with the note and tags.
- **Exports carry it.** The JSON-LD export puts `metadata` on each `ListItem` that has any.
- **Activity.** A change records `described` with the names set, not the values.
- **In the page.** The item's detail shows its metadata under the tags as names and values; strings show as written, anything else as compact JSON. Metadata, in the item's actions beside Tag, edits it as one JSON object and checks it parses and fits before sending.

## Not done

- Sorting, filtering, or grouping by a metadata name.
- A per-collection schema: names, types, or a form in place of JSON.
- Showing metadata on cards or in the table view.
- The CSV export.
