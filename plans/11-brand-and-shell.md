# Brand and shell: the herbarium set in type, a column, and the gallery as home

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): map pins are glyphs by place type, not numbers ([36](36-map-pin-icons.md)); "Following" in the nav is Sharing ([24](24-pages-and-people.md), [26](26-friends-and-notifications.md)); an item's `via` is replaced by `agent` ([37](37-item-attribution.md))._

_Plan 11 of 11. 2026-10-04. Siblings: [00](00-summary.md) through [10](10-urls-layout-structure.md). Amends [05](05-brand-and-positioning.md) (visual rules, the homepage), [09](09-interface.md) (type, the shell, the pages), and [10](10-urls-layout-structure.md) (the one top bar). Designed in five rounds on the brand canvas, a private Claude Design artifact at https://claude.ai/artifact/RZhLhXghs4VCWgP47NEsJB; each round is a page there. Round 3 shipped on 2026-10-04. Rounds 4 and 5 were built the same day on the `brand-round-3` branch and are not yet deployed._

_Amended by [53](53-responsive-shell.md): the column collapses to 80 pixels of icons, by choice or by default from 640 to 1023._

## Summary

> From [plan 13](13-editors-and-renderers.md) on, "kind" in this plan reads as "type": a thing's type. A collection's `kind` (list, ranked, saved, setup) keeps its name.


The brand is a herbarium sheet set entirely in type: a printed label for what a thing is, and a note in the keeper's hand for why it was kept. Three typefaces carry that split. Libre Baskerville sets the name upright and every title in italic, Instrument Sans sets the record and the interface, and Lora Italic sets what a person wrote. Green is the anchor color. The list is renamed the collection, and the library is renamed Collections. The shell moves from a top bar to a 240-pixel column on desktop, under an 80-pixel band that holds the name, the view's title, and the account. On a phone, a menu pushes the page aside. The signed-in landing page is the Gallery: the twenty kinds of thing, with the kinds a person keeps lit and the rest dimmed. Agents are curators: they write and check the label, people write the note, and anything an agent does is signed. The homepage says "collect anything."

## The thesis: the record and the note are two hands

A herbarium sheet holds three things: the specimen, a printed label (name, place, date, catalog number), and the collector's handwriting about where and why. The label is canonical and anyone could have written it. The note is personal and only the collector could have. Menagerie stores exactly that split: an entity that is the same for everyone, and a membership that carries one person's note. The brand makes the split visible everywhere it appears, so a reader can always tell what a thing is from what someone thinks of it.

## Vocabulary

- **Collection**, not list, in every surface and in copy. "New collection", "Delete collection", and "Collection · 6 places" on a page. Decided 2026-10-04. The API and code already say collection; the Worker, database, and buckets keep the collections name.
- **Collections**, not Library, for the page of a person's collections.
- **Gallery** for the new landing page ([Gallery](#gallery-the-landing-page)).
- **Saved** keeps its name for the things a person keeps before they belong to a collection. Decided 2026-10-04, after Finds and Favorites were tried on the boards and set aside.
- "List" survives only as the name of a layout, the List view beside Grid and Map.
- "Things" stays the plain word for items in copy ("8 things").

## Identity

**Name.** "menagerie." in lowercase upright Libre Baskerville with a green full stop (round 4; it was italic before). The full stop is the only color in the name. It nods to the `me.nager.ie` reading of the domain.

**Two sizes of the name.** The large form is the word alone, without the mark. It heads the desktop column and the open menu on a phone. The small form is the mark alone: the drawn upright "m." in `brand/menagerie-logo.svg`, green with a dark full stop that follows the theme. It stands in for the name where width is short: the phone's top bar and the gallery floor. The app icon, `brand/menagerie-icon.svg`, sets the same glyphs in white with a bright green full stop on the green tile, and every favicon and app icon renders from it.

**Color.** Green anchors the brand because of what a menagerie is: living things, kept with care. The seed is `#1f5a3f` on the gallery's floor `#eceee4`, with ink `#23241f` and dark-theme green `#8fd2a8`. These are plan 09's Material 3 tokens, unchanged. Other colors belong to kinds of thing (a place's red, a recipe's orange), never to the chrome.

## Type: three voices

| Voice | Face | Used for |
| --- | --- | --- |
| The name and titles | Libre Baskerville, upright for the name, italic for titles | the wordmark (upright); the view's title in the top band; collection titles on a page and on cards; homepage headlines |
| The record | Instrument Sans, variable 400 to 700 | the interface, item names, labels, metadata, buttons, body copy |
| The margin | Lora Italic | a person's note on an item, a collection's description, anything signed by a person or an agent |

Rules:

1. The view's title in the top band is green and lowercase ("gallery", "collections"), with no chevron after it. Every other title is ink and keeps its case.
2. Item names stay in Instrument Sans. An item's name is part of the record, not a title someone chose.
3. The three faces are self-hosted under the SIL Open Font License (`worker/public/fonts`), Latin and Latin Extended only.

## Labels, notes, and icons

**Labels set as type, never boxed.** Above an item's name sits a label in tracked capitals: the kind, then whatever the record knows ("No. 1 · Place · Capitol Hill"). Collection pages open with the same kind of label in green ("Collection · 6 places"). Cards drop the redundant word and show the count ("6 places", "Ranked · 10 places"). Status and score join the label line instead of sitting in chips.

**Notes in the margin.** An item's note sits under its name, indented to the text column, in Lora Italic. Notes by someone other than the viewer, or by an agent, are signed with a small avatar and a name.

**Icons.** Material Symbols Outlined at weight 100, the thinnest the family draws (`worker/scripts/material-symbols.mjs`). Sidebar icons are 32 pixels, actions 28, inline icons 20 to 24.

## Open canvas

Round 5 replaces surfaces with type hierarchy:

1. No vertical rule between the column and the content; alignment does the dividing.
2. Where you are is shown by color, never by a fill. The current destination's icon and label turn green. View switches are icons whose current one is green.
3. Actions on a page are green icon-and-label links, not tonal buttons. The primary action on a signed-out page is the one filled pill.
4. Thumbnails and collection covers are square. A cover is a two-by-two mosaic of squares, which divides more evenly than the 4:3 cover plan 09 described.
5. Activity on a collection is hidden by default behind "Show activity · 12 changes."

## The shell

This replaces plan 09's top bar and bottom bar, and plan 10's one-top-bar layout. Plan 10's addressing (routes, modes as routes, the item as a child route) is unchanged.

**Desktop, from expanded up.** A 240-pixel column at the left and the content to its right, under an 80-pixel band that spans both. Everything in the band is centered vertically, whichever column it sits in: the large name over the column, the view's title at the start of the content, and the account avatar at the far right. Below the name, the column stacks:

1. Search, first, as a row with its icon that becomes a field in place.
2. Gallery, Collections, Saved, Following, as rows with 32-pixel icons; the current one green.
3. A plus on a line of its own, for a new collection.

Support, Terms, and Privacy leave the column and live in the account menu.

**Account menu.** Name and handle; Profile, Settings; Support, Terms, Privacy; Sign out. Theme leaves the menu and follows the system; a choice can return to Settings if anyone asks.

**Phone.** A top bar of 64 pixels: the small mark at the left, which opens the menu; the view's title centered in green lowercase italic; the avatar at the right. The menu opens from the left at about 290 pixels and pushes the page over rather than covering it. It holds the large name, the same stack as the desktop column, and the person's collections by title. The bottom tab bar and the floating Add button go away. Back is unchanged from plan 09: the browser's back and a swipe from the left edge.

## Pages

### Gallery, the landing page

Signed in, a person lands on the Gallery (decided 2026-10-04). It is the isometric scene of the twenty kinds from plan 04's rubric, set on the open page with no border, its floor painted the page's own surface color so it works in dark mode, and adapted to the person:

- Kinds they save are lit, each labeled in type with the kind and a count ("Places 41"). Counts come from `GET /me/kinds`, distinct things across the collections the person owns.
- Kinds they haven't saved yet are faded toward the floor color and named in small muted type. Each one opens a short card about that kind: what a record of it holds, what the note is for, and a link to learn more. As a kind gains a resolver, its card gains a way to start keeping it.
- On a phone the scene opens cropped to the lit kinds, can be dragged, and lists the counts below.
- A new account sees every kind dimmed; the cards are how a first save starts. Not drawn yet.

### Collections

The view's title is "collections". A count and a sort at the top, then a grid of square covers, five across at 1440, with the label line and the title in italic under each. Collections shared with the person follow under a "Shared with you" label, each with the owner's avatar.

### A collection

The view's title stays "collections", the way out. The page opens with the green label line, the title in Libre Baskerville Italic, the description in Lora, and one line saying who shared it (when it isn't the viewer's) and when it changed. Then Share and Add as green links, a menu, and the view icons. Item rows follow as labels with notes ([Labels, notes, and icons](#labels-notes-and-icons)).

When a collection has places, the list takes the left and the map takes the right as a square that stays in place while the list scrolls. Pins are numbered to match the "No." on each row. The square expands to fill the content column, where a small key lists the places and the selected place shows its label and note. On a phone the map sits above the list as a wide strip with the same expand control.

### Homepage, signed out

Copy, as built 2026-10-04 (`/about` always shows this page; `/` shows it signed out):

> **collect / any / thıng.**
> curate together, / with your friends / and agents.
>
> **Collect:** Anything, from anywhere. Your agent can fill in the details.
> **Curate:** Show why it matters to you.
> **Share:** With anyone, privately or by link.
> **Save:** Open source. Export everything, anytime.

The page takes the Gallery's form: the copy sits in the 280-pixel column and the hex field runs behind it at full color, fading under the column. The headline is three lines in the green italic at a line height of 0.94, with a dotless ı in "thıng" so the descender of the y above stands in for its dot. The steps sit at the foot of the column, and the one button fits its label: "Start collecting" signed out, "Go to your gallery" signed in. The column scrolls as one piece. Below 640 pixels the headline and subline sit side by side, the steps in two columns, with the full wordmark in the bar. The facepile, the margin notes, and the band caption were tried and dropped. The copy avoids the word "list," and there is no "no ads, no feed" line; the owner found it contrived.

### Share previews and icons

The homepage and `/about` share `public/og.png`, a 1200-by-630 card that sets the about page's headline beside the gallery. A collection's card is drawn per request and returned as a PNG: the Worker renders its SVG with resvg (WebAssembly) and the brand's own TTFs, bundled from `src/exports/fonts/`. `scripts/brand-images.mjs` draws the static images with the same renderer: the preview card, `favicon.ico` (16 and 32), `apple-touch-icon.png` (full bleed), the rounded 192 and 512 icons, and a maskable 512 for `manifest.webmanifest`. Pages carry canonical links, OpenGraph and Twitter tags, and a `theme-color` per scheme.

## Agents as curators

In a herbarium, the curator writes the label and the collector writes the note. Menagerie gives agents the curator's work:

1. **The label is theirs to fill and check:** the kind, the name, the place, the hours, the edition. This is resolver work today and agent work through MCP ([06](06-agents-and-mcp.md)).
2. **The note is the person's.** An agent writes in the margin only when it signs the note ("Found the bake times and a version in grams. · Priya's agent").
3. **Signed, never silent.** Anything an agent adds or changes carries its name. Items already record who added them and through what (`added_by`, `via`).
4. **Suggestions, not edits, for arrangement.** An agent proposes ("Split this into dinners and coffee?", "Two of these have closed") and a person accepts or dismisses. This matches the confirm step the MCP tools already use for removals.
5. **Care, not taste.** Agents label, check, and suggest; people choose. Agent work must never read as a recommendation feed.

In practice people, friends, and agents each collect, curate, and share. The copy names everyone once ("together, with friends and agents") and gives the likely helper per verb without claiming they are the only one.

## What shipped, and what is designed

**Shipped 2026-10-04 (round 3).** The three typefaces, labels set as type, notes in Lora, the round 3 homepage ("collect things, make lists, share them."), Material Symbols at weight 100, the typeset favicon, and share cards in the brand's paper and ink. Deployed to `menagerie.fyi` from the local branch `brand-round-3`, which is not yet merged to `main`. A deploy from `main` before the merge rolls the site back.

**Built 2026-10-04, not yet deployed (rounds 4 and 5).** The vocabulary changes, the column shell and the 80-pixel band, the phone menu, the Gallery as landing page with `GET /me/kinds`, titles in italic, open canvas, square covers, the map beside the list, hidden activity, the account menu, and the new homepage copy. Collections moved from `/` to `/collections`. Later the same day: the 280-pixel column (40 of inset, 240 of rhythm), the band's title, caption, and action slots, the hex field as the Gallery, live search, the composer for Add, squircle corners (from arfct/squircle), the about page, and PNG share cards. Not built: numbered pins on the map (the map renderer draws plain pins), the key and selected-place label on the expanded map, and a first-day view of the Gallery beyond its empty-state line.

**2026-10-07.** The column reads Search, Gallery, Sharing (Friends renamed; the address stays `/friends`), Saved, Collections, a plus that opens New collection and Add something, then the 8 most recently changed collections. Order lives in View settings, beside the view, and behaves like it: a choice lasts for the visit in `?sort=`, and is kept only when saved as a default. Collections sorts by date added (newest first, the default and the order before), date updated, or name, and a saved order goes on the person's account (`collections_sort`, migration 0011). A collection's items sort by hand (the default), date added, date updated, or name, and a saved order goes on the collection as `default_sort`, beside `default_view`; Reorder always works in hand order. The API's `GET /collections?sort=`, `GET /collections/{id}?sort=`, and `GET /me/saved?sort=` order and page by the same keys, and a cursor from one order is refused by another.

## Build order

1. Vocabulary: collection everywhere, Collections for the library. Copy only; the routes stay as plan 10 set them.
2. The shell: the 80-pixel band, the 240-pixel column, the phone top bar and push menu. Remove the bottom bar and the floating Add button. Move Support and the legal pages into the account menu, and remove Theme.
3. Titles: the view's title in green lowercase italic; collection titles and card titles in italic.
4. Open canvas: drop selected-state fills, make actions green links, make covers square, hide activity by default.
5. The collection map: the list beside a sticky square map, and the expanded map.
6. The Gallery as landing page: lit and dimmed kinds from the person's counts, the per-kind cards, the phone crop. This needs a count of items by kind, which the API can derive from the person's collections.
7. The homepage copy and layout.

## Steelman: keep the top bar

A top bar leaves the full width to content, is what plan 09 and 10 built, and works at every size with one component. Against it: the product's navigation is a short, stable list (search, four destinations, new) that reads better stacked, and a column gives the name and the type hierarchy a fixed place to stand. The phone keeps a top bar anyway. The column wins on desktop because the canvas is open and the hierarchy is typographic; a top bar with tabs pulls back toward chrome.

## Calibration

Gray: whether the dimmed gallery reads as "not yet" rather than "disabled"; whether green lowercase titles beside a black name read as one header; whether the push menu feels slow on small phones; whether five square covers across at 1440 are too small for a mosaic. Not verified: rounds 4 and 5 with a large real library, and the map renderer inside the new layout, because the built-in browser blocks the render origin in frames. Checked in a browser on 2026-10-04: desktop and phone, light and dark, signed in and out. Certain: every surface described reads or writes data the API already exposes, except the per-kind counts the Gallery needs, which are derivable.

## Reopens when

- The owner draws the m-and-full-stop join; the favicon and the small mark switch to it.
- A kind gains a resolver; its Gallery card gains a way to start keeping it.
- Agent suggestions ship; the curator rules above become an interface.
