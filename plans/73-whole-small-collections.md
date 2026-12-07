# Small collections load whole; unloaded things hold their place

_Plan 73. 2026-12-07. Built. Amends [24](24-pages-and-people.md) (pages as the reader scrolls) and [30](30-sections.md) (sections)._

## Summary

A collection's page arrives with its first 100 things, and the rest came as the reader scrolled to the foot of the list. With sections in hand order, every section after the first page's last thing drew as a bare header until the reader reached the foot, so a collection of 583 things in 18 sections read as one full section and seventeen empty ones. Now a small collection loads the rest at once, and a section's unloaded things draw as placeholders in its own grid or list.

## Decisions

- **Small loads whole.** A collection of at most 1,000 things (`LOAD_WHOLE` in `CollectionPage.tsx`) asks for each next page as soon as the last one lands, without waiting for a scroll. The first page still comes with the route, so the page shows as quickly as before. The API's page size stays 100; agents and the MCP tools are unchanged.
- **Placeholders from the section's count.** Each section's `item_count` says how many things it holds; the ones not loaded yet draw as placeholders after the loaded ones, in the same grid or list, so nothing moves when they arrive. A grid section's placeholders are cards at the section's display shape; other views' are rows. At most 200 stand for one section (`PLACEHOLDERS`), which bounds the page for large collections.
- **Unfiltered only.** A section's count is of all its things, so a tag, type, or mark filter draws no placeholders.
- **The next page is asked for where loading has reached.** Above 1,000 things, the first placeholder of the first section still waiting asks for the next page as it nears the screen, and the More button sits at the end of that section, not at the foot of the page under every placeholder.

## Not done

- Placeholders in a collection without sections, or in a sorted one: there the unloaded things all come after the loaded ones, at the foot, where the More button already is.
- A larger page size for small collections, which would load them in one call.
