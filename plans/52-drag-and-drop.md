# Drag and drop, and the clipboard

_Plan 52. 2026-10-25. Built 2026-10-25 except as "What the build settled" says (steps 1 to 5; step 0 by headless Chrome only, step 6 not started). Builds on [10](10-urls-layout-structure.md) ("drag in place as the shortcut", decided but not built), [30](30-sections.md) (moving between sections), [40](40-share-sheet-saved.md) (Saved as the place things land first), [37](37-item-attribution.md) (what an item carries), [29](29-image-previews.md) (pictures referenced at their source), and [16](16-web-share-sheet.md) (the Add flow's file pipeline). Platform behavior marked **unverified** has not been tried and is what phase 0 settles._

## Summary

Things move around Menagerie only through menus today: Move to…, Add to…, and a full-screen Reorder mode where rows can be dragged. This plan makes drag and drop the main way to arrange things on a desktop. A thing can be dragged within a section, between sections, onto a collection in the rail, out of the browser into other apps, and in from them. The clipboard does the same jobs from the keyboard: copy, cut, and paste use the same representations as a drag. One model decides what every drop means. It has defaults a person can predict, and modifier keys that work the way they do in the Finder. Every drop that changes something can be undone.

## Thesis

A collection is a place, and arranging things is most of what a person does there. Menus are fine for one thing at a time, but they're slow for tidying a trip plan or sorting a pile out of Saved. Drag is direct, and it's what desktop people already do with files, photos, and mail. The bar is the Finder and Photos, not a typical web app: things move under the pointer, the target shows where they'll land, the modifier keys mean what they mean elsewhere, and an Undo follows. Whatever a person can drag, they can also copy and paste, because some people use the keyboard and some drags have nowhere to go on screen.

## Decisions

### What a drop means

| From | To | Default | ⌥ (Ctrl on Windows and Linux) | ⌘ (Shift on Windows and Linux) |
|---|---|---|---|---|
| A section | the same or another section, same collection | Move | Move (a collection holds a thing once) | Move |
| Saved | another collection | **Move** | Copy | Move |
| A collection | another collection | **Copy** | Copy | Move |
| A collection you can only view | anywhere | Copy | Copy | Copy (Move not offered) |
| Another Menagerie tab or window | a collection | the same rules, by source | | |
| Outside the browser | a collection or section | Add | | |
| A collection | outside the browser | Copy (always) | | |

- **Between collections, copying is the default.** A collection is an album, not a folder: a thing can be in many at once, and Add to… already exists. Photos and Music behave this way (dragging to an album adds), and this makes the drop that loses nothing the default.
- **Saved is the exception.** Saved is where things land before they're sorted (plan 40), so dragging out of it moves, the way Mail files a message from the inbox.
- **The modifiers follow the platform's file manager.** On macOS, ⌥ copies and ⌘ moves. On Windows and Linux, Ctrl copies and Shift moves. The cursor shows the result as the browser draws it (`dropEffect`: a green + for copy). The target's hint states it in words, for example "Copy to Dinner".
- **A copy carries what a move carries.** The note, tags, source (plan 37), and the item's own picture (plan 38) all go with it, with the person dropping recorded as the adder. Comments, reactions, and likes stay with the original item. A move loses them, as Move to… does today. The drop hint says "Comments stay behind" when there are any.
- **No permission, no target.** A collection where the person lacks edit doesn't light up, and the cursor shows not-allowed. Dropping into a ranked collection adds things unranked, as moving does today. Dropping on the collection you're dragging from does nothing.

### Within a collection

- **Drag in place, in List and Grid**, for edit and above, without entering Reorder mode (plan 10). Reorder mode stays, for keyboards and touch.
- **Where it lands is shown before the drop:** a 2-pixel line in the brand green between rows, or a caret between cards in a grid. Hovering a section's title targets the end of that section. An empty section shows a drop band during a drag and nothing otherwise, following plan 30's rule that an empty section shows only its title.
- **Hand order only.** Under another sort (added, name), a drag can still change a thing's section, landing at the section's end with the whole section highlighted, but it can't reorder.
- **Several things at once.** On a desktop, ⌘-click and Shift-click select in place; dragging a selected thing drags all of them. The drag image is a stack of up to three pictures with a count.
- **The page scrolls** while a drag is held near its top or bottom edge, faster the closer it is. Esc cancels the drag.

### Collections in the rail

- **Every collection in the rail is a target**, along with Saved and "All N". Hovering "All N" for a moment opens the Collections page, and the drag carries on there.
  - As built (2026-11-15): "All N" is a drop target that takes nothing itself; held over, it opens the Collections page, where every collection the viewer can add to is a target like a rail row (a ring on its cover, and springs open after a moment). Checked in Chrome with synthetic drag events: drag an item, hold over "All N", drop on a collection card, and the item is copied there.
- **Spring loading:** holding a drag over a collection for 800 ms opens it under the pointer, so the drop can land in a particular section and position. Moving off before then cancels the open.
- **Dropping on the rail's plus** makes a new collection holding what was dropped, titled from the first thing and selected for renaming. Things dragged from Saved move into it.

### Undo

Every drop that changes a collection ends with a snackbar saying what happened ("Moved 3 things to Dinner", "Copied Tigana to Books"), with Undo. A move's Undo moves the things back to their section and position. A copy's Undo removes the items the copy added. Screen readers hear the same sentence through a polite live region.

### Out of the browser

One function writes what a set of items becomes outside Menagerie. A drag and ⌘C both use it.

| Type | What's written |
|---|---|
| `text/uri-list` | one address per item: the item's Menagerie page; for a web-page thing (plan 42), the page itself |
| `text/plain` | a line per item: the name, then the address. A note thing gives its text, a palette its hex codes, a contact its vCard text |
| `text/html` | a small card per item: the picture, the name linked to its address, and its subtitle, so Mail, Docs, and Notion paste something that reads as a link card |
| `application/vnd.artifact.menagerie+json` | the item ids, entity ids, source collection, what each item carries, and the origin. Read only by Menagerie, so a drag or paste between two tabs is an exact copy or move, not a re-resolve |
| `DownloadURL` (Chrome only, **unverified**) | for a thing with bytes of its own (a picture, a contact, a route), a file named for the thing, so dropping on the desktop or in Finder saves it |

- **A picture thing** also drags as its image, so dropping it into Messages or a document gives the picture itself.
- **A whole collection** (dragged from the rail or by its title) gives its address, and the HTML card of its cover (plan 51). Through `DownloadURL`, it can also be dropped as a JSON export.
- **Private addresses stay private:** the address is the one the person already sees. A link-shared collection's token isn't added to it.

### Into the browser

One function sorts what arrives, from a drop or from ⌘V, and acts by kind. The first kind present wins:

1. **Menagerie's own type:** an exact copy or move under the rules above, carrying the note and tags, with no fetching.
2. **Files:** the existing Add flow file pipeline (images, `.vcf`, `.gpx`, exports, `.webloc` and `.url` files), sent to the section dropped on.
3. **URLs** (`text/uri-list`, or a link in `text/html`): resolved as a pasted link is, and saved straight to the target. If the link yields several candidates, the snackbar offers "Choose…", which opens the picker.
4. **An image dragged from a web page:** saved as an image thing by its URL, referenced at its source (plan 29). **Unverified:** whether the page it came from arrives with it, as `text/html` or not at all.
5. **Plain text:** opens the Add composer at the target, prefilled, rather than guessing. Text is often a name to search for ("Ramiro, Lisbon") and sometimes a note.

URLs and files save without a step because they're unambiguous. Text is the one kind that asks. The page-wide "Drop to add" veil from the composer becomes this sorter: during a drag from outside, sections and rail collections light up as targets, and anywhere else on a collection page means the section in view.

### The clipboard

- **⌘C** copies the selected things, or the one under focus, in the representations above.
- **⌘X** cuts from a collection where the person can edit. The things dim until they're pasted, or until Esc. Pasting them anywhere else moves them, and Undo is offered.
- **⌘V** on a collection page goes through the same sorter, into the section in view, or the focused one. On any other page it opens the Add composer, as pasting a file does today.
- **⌘V into a text field** stays the browser's own. Nothing is intercepted while a field has focus.
- **The async Clipboard API** (`navigator.clipboard.write`) is used only for the menus' Copy items. It can't write custom types except as `web `-prefixed formats, which only Chrome reads (**unverified** in Safari and Firefox). The keyboard path writes in the `copy` event, where custom types can be set.

### Phones, tablets, and the apps

- **Phones keep the modes.** On a phone, Reorder mode and Select with Move cover arranging things. Touch drag in place fights scrolling and the long-press menu.
- **Tablets and foldables** (iPad, the Galaxy Z Fold8 unfolded) get drag in place and the rail targets if phase 0 shows the browsers deliver drag events reliably there. Dragging between apps in split screen is the reason to: from Chrome on Android into another app, and from another app into Chrome (**unverified**).
- **The apps.** The iOS and Android apps are share targets that host the web Add flow (plans 14, 16), so they get nothing new now. A later plan can let the Android app take drops in split screen, and can give the iOS share extension the custom type, so a drag from Safari to the app lands exactly. Both platforms are planned together when that comes.

### Framework

**Pragmatic drag and drop** (`@atlaskit/pragmatic-drag-and-drop`, Apache-2.0), not dnd-kit.

- **It is built on the browser's own drag and drop.** Dragging out to other apps and in from them, files, `text/uri-list`, `text/html`, the custom type between tabs and windows, `DownloadURL`, and the OS cursor for copy or move with ⌥ and ⌘ (`dropEffect`) only work through native HTML drag events. dnd-kit, including the 0.5 rewrite (`@dnd-kit/react` on `@dnd-kit/dom`), simulates drags with pointer events inside the page. Nothing it drags can leave the window, and nothing from outside reaches it, so the plan's "out" and "in" sections would need a second system beside it.
- **One system for both directions.** Its element adapter drags our own items, and its external adapter (`dropTargetForExternal`, with `containsFiles`, `getFiles`, `getText`, `getURLs`) takes drops from other windows and apps. The same drop targets (sections, rows, rail collections) accept both.
- **The pieces the plan needs exist as small optional packages:** auto-scroll near edges (`/auto-scroll`), closest-edge hit testing for the line between rows and cards (`/hitbox`), and drop indicators (`/react-drop-indicator`). The core is a few kB, isn't tied to React, and leaves the look to us.
- **Atlassian runs it in Jira, Confluence, and Trello**, across the browsers we support.
- **What it doesn't give, and dnd-kit would:** a keyboard drag and a smooth, animated reorder where other things shift out of the way during the drag. The keyboard path is the menus, Reorder mode, and ⌘X/⌘V, which this plan needs anyway. Rows will show a drop line rather than sliding apart, as the Finder's list view does. On touch, Pragmatic has no long-press handling of its own: a drag starts only when the browser starts a native one, which on iOS and iPadOS is the system's long press (no delay to set, and it competes with the long-press menu on links and images). Atlassian lists iOS and Android as supported; what Chrome on Android does with a long press on a `draggable` element is **unverified**. That's why phones keep the modes.
- **Reopens if** step 0 finds native drag unusable on tablets we care about. Then dnd-kit takes touch drag in place on coarse pointers only, and Pragmatic keeps the desktop and everything crossing the window's edge.

### API

Moves within a collection and between collections already exist (`reorder`, `items/move` with `section`). The drop model needs two additions:

- **`after` on `items/move`:** an item id to land after in the target, or null for the start of the target section. This lets a spring-loaded drop land in an exact position.
- **`POST /collections/{id}/items/copy`:** the same body as move (`item_ids`, `to`, `section`, `after`). It adds the things to `to` carrying note, tags, source, and picture, and leaves the source alone. It needs view on the source and edit on the target. Agents get `copy_items`. Undo of a copy uses `items/remove` with the ids it returns.

Every drop records the activity rows move and add already write. A copy records `added` with `copied_from`.

## Cases

- **Sorting Saved after a weekend:** select six things in Saved, drag them onto "Lisbon trip" in the rail, and hold until it opens. They drop under Dinner and leave Saved. The snackbar reads "Moved 6 things to Lisbon trip · Dinner", with Undo.
- **A book in two lists:** drag Tigana from "Kay" onto "To lend" in the rail. It's copied with its note, and stays in "Kay". With ⌘ held, it's moved.
- **A trip plan:** drag a restaurant from Day 2 to Day 1, between two others. The green line shows where, and it lands there.
- **Sending a list to a friend:** select three places and press ⌘C, then paste into Messages. That gives three Menagerie links, each unfurling as its card. Pasting into Mail gives three picture-and-name cards.
- **From another tab:** drag a recipe's link from the address bar onto the Desserts section. It's resolved and saved there.
- **Between two windows:** drag from one Menagerie window to another, each showing a different collection. It's an exact copy, with the note and tags, because the custom type is read.
- **A photo from the desktop:** drop it on a section. It's uploaded as an image thing into that section.

## Steelman: no drag, better menus

Drag is invisible until someone tries it. It fights text selection, links, and touch scrolling, and it's the part of a web UI most likely to break between browsers. Move to… and Add to… already work on every device, for agents too, and are easy to test. A command palette ("Move to… Dinner") would cover the keyboard at a tenth of the work. The answer: arranging things is the core activity, and the menus stay as the fallback and the touch path. The breakage is why phase 0 measures the browsers first, and why one drop model sits under every surface, so only one thing needs testing.

## Calibration

**Certain:**
- HTML drag and drop with `text/uri-list`, `text/plain`, and `text/html` works for drags within a page and to and from other apps in desktop Chrome, Safari, and Firefox.
- The move, reorder, and section APIs already exist.
- The Add flow already takes dropped and pasted files.

**Uncertain:**
- Whether custom types survive between two tabs in Safari and Firefox.
- `DownloadURL` outside Chrome (believed Chrome-only).
- Whether Chrome on Android and Safari on iPad deliver drag events to pages well enough for drag in place.
- Whether copy-by-default between collections matches what people expect, or whether they'll expect the Finder's move.

**Unknown:** how often people will use drag compared with the menus.

## Steps

0. **Measure the browsers.** Build a scratch page that logs every `DataTransfer` and `ClipboardEvent` it gets. Run it in Chrome, Safari, and Firefox on macOS, Chrome on the Fold8, and Safari on an iPad. Drag to and from Finder, Photos, Messages, Mail, Notes, Docs, Slack, and another tab. Exit: `docs/sources/drag-and-drop.md`, a table of what each pair delivers, with the payloads saved as fixtures for step 4's tests.
1. **Drag in place.** Add Pragmatic drag and drop with its hitbox, auto-scroll, and drop-indicator packages. List and Grid, between sections, the indicator, auto-scroll, Esc, and Undo, on the existing APIs. The placement logic is a pure module (`app/lib/drop.ts`: pointer and layout in, target and index out). Exit: unit tests for placement across rows, cards, section titles, and empty sections, and a headless-Chrome screenshot of the line mid-drag.
2. **The API.** `after` on move, `items/copy`, `copy_items`, and the carried fields. Exit: worker tests for copy carrying note and tags, permission on each side, undo by remove, and `after` placement.
3. **The rail and modifiers.** Rail targets, spring loading, the plus making a collection, the defaults table, the modifier keys, and multi-select drag. Exit: unit tests of the drop model's table (source, target, keys → effect), and a manual run on macOS and Windows.
4. **Out and in.** The writer and the sorter, both shared by drag and the clipboard. Exit: the writer's output snapshot-tested per type, and the sorter tested against step 0's fixtures, including a drag from the second tab.
5. **The keyboard.** ⌘C, ⌘X, ⌘V on collection pages, with focus rules and the dimmed cut state. Exit: tests that a focused field is never intercepted, and that cut-then-paste moves.
6. **Tablets.** Only if step 0 says yes: enable drag in place on coarse pointers above the compact width. Exit: a recorded drag on the Fold8 and an iPad.

Steps 1 and 2 can run in parallel. Step 4 needs step 0's fixtures.

## What the build settled

- **Where it lives.** `app/lib/drop.ts` is the model, pure and tested (`tests/drop.test.ts`): `effectFor` (the table), `anchorFor` and `arrange` (where a drop lands, and the list as it will look), `outgoing` (what's written for a drag and ⌘C), `incoming` (what's read from a drop and ⌘V). `app/lib/dropActions.ts` makes the calls and returns their Undo. `components/ItemDnd.tsx` wires them to Pragmatic: `useItemDnd` (an item as source and target), `DropSection`, `useRailTarget`, `useCollectionDrops` (a page's own drops), and `DndProvider` in the shell (the rail, Saved, the plus, window auto-scroll, the Add flow opened at a drop).
- **API.** `items/move` takes `after` (null: the start of `section`), within a collection and between them; `items/copy` (`copy_items`) is new. From a collection the person only views, a copy credits whoever added the thing there and leaves their note and tags behind; from one they can edit, it carries note, tags, source, and picture. Tests in `tests/move-copy.test.ts`.
- **A drop shows at once.** The page lays the arranged list over the loaded one until the server's comes back, so a reorder doesn't wait on a round trip.
- **Links from outside save the way the Add flow settles them**: one candidate saves even below the auto-add confidence, none keeps it as a link, and several offer "Choose…", which opens the Add flow at the drop. Files and text open the Add flow anchored to the section they were dropped on (files save at once; text waits in the field). Only another tab's items land beside a thing; anything else lands at a section's end, and the section lights instead of a line.
- **Spring loading waits 800 ms**, not 600: in testing, 600 opened collections the pointer was only passing over.
- **Several at once** works from Select mode: dragging a selected thing carries the selection. ⌘-click and Shift-click selection in place is not built yet.
- **Not built yet:** `DownloadURL` (drag a picture or contact out as a file), dragging a whole collection out, a picture thing dragging as its image, a cut's ⌥⌘V, and tablets (step 6). The modifier keys are tested in the model and in headless Chrome on macOS only; Windows, Firefox, and Safari are untried.
- **Checked** with real native drags in headless Chrome driven over CDP (`Input.setInterceptDrags` and `dispatchDragEvent`): reorder in a list and a grid, between sections, into an empty section, onto the rail (copy, and move with ⌘), spring-loaded into another collection and dropped at a place, onto the plus, three selected things at once, a link, text, and a photo from outside, ⌘C then ⌘V into another collection, and Undo.

## Reopens when

- People drop between collections expecting a move and are surprised. Then make move the default and keep ⌥ for copy, as the Finder does within a volume.
- Safari or Firefox can't carry the custom type between tabs. Then match by address and re-resolve, and accept losing the note and tags across tabs in that browser.
- The apps grow their own lists (beyond the share target). Then native drag and drop for iOS and Android becomes its own plan, done together.
