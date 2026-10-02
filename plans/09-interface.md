# Interface: shell, pages, and a Material 3 token system

_Plan 09 of 09. 2026-10-02. Siblings: [00](00-summary.md) through [08](08-design-notes-review.md). Plan 05 holds the copy rules, the visual rules, and the homepage decision; this plan does not re-argue them. The reference is a widely used saved-items product the owner pointed at; its structure was analyzed from its documented behavior and the owner's description, not from a signed-in session, so the checklist at the end is for the owner to confirm in a browser. The current UI is the one plan 07 step 8 shipped: one column, a header strip, list rows, no navigation surface, no theme control._

## Summary

One shell with three anchors: a top bar holding search and the account, a left navigation surface that collapses from drawer to rail to bottom bar as the window narrows, and a content region with a page header and one view. Items open in a side sheet on wide windows and as a page on narrow ones. Material Design 3 supplies the token system (color roles, type scale, shape, elevation, motion, window size classes) and the component vocabulary; it is implemented as Tailwind 4 theme tokens and a small component layer in this repository, not as a component library dependency. Light and dark are two tonal palettes from one seed, with system as the default and a per-viewer override. Whitespace is a spacing scale and a rule about what a region may hold. Eleven pages are described, each with its header, its view, and its empty state.

## The reference does one thing the current UI does not: it gives everything saved one home

The current UI is a list of lists. A person signs in, sees "Your lists," opens one, sees rows. There is no search, no view of what they have saved across lists, no place where a type (every place they ever saved) is its own surface, and no visual cue that distinguishes a palette from a recipe until the row is opened. The reference puts a search bar over everything a person has saved, treats collections as the organizing unit, gives each type its own filtered view, and makes a collection legible from a distance with a cover built from its items. The thesis: **adopt the reference's anchoring structure and its calm, tonal surfaces, and let this product's typed renderers, notes, and sharing model fill the content region, where the reference has only image cards.**

## Analysis of the reference

What it does well, and what this plan takes:

- **One search over everything saved.** The bar sits in the top bar on every page. Results group by type and by collection. Taken as is; the API already has `search_entities` and `search_people`.
- **Collections as the organizing unit, with covers.** The library is a grid of collection cards; each cover is a mosaic of up to four item images, so a list reads at a glance. Taken, with the cover built from the renderer's preview when an item has no image: a palette's cover is its swatches, a places list's cover is its map thumbnail.
- **Type pages.** "All the places you have saved" is one surface, filterable by chips. Taken as the Saved page with a chip per type, each type opening in its own view.
- **Save is one gesture and one confirmation.** Save, then a snackbar reading "Saved to Tokyo · Change." Taken; `set_status` and `add_item` are the calls.
- **Collaborators are avatars in the header.** Who can edit a list is visible without opening a dialog. Taken; grants of `edit` and above show as avatars with an add button.
- **Calm surfaces.** Tonal containers instead of borders, generous padding, one accent, type doing the hierarchy. Taken; it is also plan 05's visual rule set.
- **A side sheet for the item.** On a wide window an item opens beside the grid, not over it, so the list stays in view. Taken.

What it does poorly or differently, and where this product departs:

- **Every item is an image card.** A recipe, a place, and a product look the same until opened. Here the type picks the renderer, so a palette shows swatches in the grid and a recipe shows its ingredients count and time. Cards remain for collections and for types that are images; other types use list items, swatch rows, map pins, or document flow (plan 05, visual rule 4).
- **Notes are hidden.** A note is a line revealed on open. Here the note is the point of a shared list, so it is visible in the item at list density and full in the sheet.
- **Suggestions and "for you."** Refused by plan 05. No recommendation surface anywhere.
- **Sharing is a toggle.** Link on or off, collaborators can edit or view. Here it is four presets and named grants with four roles ([03](03-social-fabric.md)); the dialog shows the preset first and the grant list second.
- **No export, no agents, no ranking.** Export is a menu item on every collection; connected agents are a settings page; ranking is a view and a comparison dialog.
- **Sign-in wall.** The reference shows nothing to a logged-out visitor. Here a shared link renders in full for someone who has never signed in (plan 01's success test), and the homepage is the type gallery (plan 05).

## Material Design 3, and how it is used here

Material 3 is used for five things: the color system, the type scale, the shape and elevation scales, the motion system, and the window size classes with the navigation component each one calls for. Google's own web component library for Material 3 is in maintenance and does not fit a React Router and Tailwind 4 stack, so the tokens are declared in `app.css` under Tailwind's `@theme` and the components are written in `worker/app/components/`. No library dependency; the token names follow Material's so a designer's reference reads the same as the code.

### Color

One seed, the current accent `#0f766e`. From it, Material's tonal palettes give the roles: `primary`, `on-primary`, `primary-container`, `on-primary-container`; `secondary` and `tertiary` likewise; `error`; `surface`, `surface-dim`, `surface-bright`, and the five `surface-container` tiers (`lowest`, `low`, default, `high`, `highest`); `on-surface`, `on-surface-variant`; `outline`, `outline-variant`; `inverse-surface`, `inverse-on-surface`. The neutral palette keeps the warm stone the current theme uses rather than Material's default gray, which is permitted and keeps the product's warmth (plan 05, visual rule 2).

Color carries meaning (plan 05, visual rule 1). Where it is used: `primary` for the one action on a page and for selected state; `tertiary` for provenance ("added by", "via agent"); `error` for destructive actions and for Public in the share dialog, since publishing is the action that cannot be unseen; `secondary-container` for chips and the selected navigation item. Type has no color of its own; a type is told by its renderer and its icon.

Light and dark are the two palettes Material derives from the same seed. Dark `surface` is tone 6, a near-black with the seed's hue, never `#000`. Elevation in dark is tonal: a raised surface is a lighter container tier, not a shadow. Light keeps shadows at level 1 for the floating action button and the side sheet only. The theme is `system` by default; the setting offers System, Light, Dark; the choice is stored per viewer and applied through the `data-theme` attribute that already exists, before first paint, so there is no flash. Every renderer in the sandboxed frame receives the resolved theme in `params` and must honor it; the existing renderers are audited for this.

### Type

Material's scale, five families of sizes: display, headline, title, body, label, each in large, medium, small. Used here: `headline-medium` for a page title, `title-large` for a collection title in its header, `title-medium` for a card title, `body-large` for a note, `body-medium` for descriptions, `label-large` for buttons and chips, `label-medium` for metadata. Figures are tabular in counts and scores. The family is a variable sans with a wide weight range, self-hosted; the default proposal is Inter, with Roboto Flex as the alternative if the owner wants the reference's voice. No serif, no display face.

### Shape and elevation

Material's shape scale: extra-small 4, small 8, medium 12, large 16, extra-large 28. Cards and sheets medium; chips and buttons full; the floating action button large; dialogs extra-large. Elevation levels 0 to 3; level 0 is the page, level 1 cards at rest and the top bar when scrolled, level 2 the side sheet and menus, level 3 the floating action button and dialogs.

### Motion

Material's emphasized easing for container changes and standard easing for everything else. Three transitions are built: container transform from a collection card to its page, shared axis between the grid and the side sheet, and fade-through between the Saved page's type chips. Durations 200 to 400 ms. `prefers-reduced-motion` turns every transition into a fade.

### Window size classes and navigation

| Class | Width | Navigation | Item detail | Grid columns |
| --- | --- | --- | --- | --- |
| compact | under 600 | navigation bar at the bottom, three destinations; floating action button for Add | full page | 2 |
| medium | 600 to 839 | navigation rail, labels under icons | modal side sheet | 3 |
| expanded | 840 to 1199 | navigation rail | standard side sheet, 360 wide | 3 |
| large | 1200 to 1599 | standard navigation drawer, 280 wide | standard side sheet, 400 wide | 4 |
| extra-large | 1600 and up | standard navigation drawer | standard side sheet | 5, content capped at 1440 |

## The shell

Three anchors on every signed-in page.

**Top bar.** Small top bar, 64 high. Left: the product mark, which is the word Collections in `title-large`, and on compact the navigation menu icon. Center, from medium up: the search bar, Material's search-bar component, 560 wide at most, placeholder "Search your things and lists." Right: the account avatar, which opens a menu with the profile, settings, theme, and sign out. The bar is `surface` at rest and `surface-container` once the content scrolls under it. On compact the search bar becomes an icon that opens the full-screen search view.

**Navigation.** Five destinations, in this order: Library, Saved, Following, People, and, as a header action rather than a destination, Add. On the drawer and rail the Add action is an extended floating action button at the top reading "Add" with a plus; on compact it is a floating action button over the content. The bottom bar on compact carries Library, Saved, and Following; People moves into the account menu. The selected destination uses `secondary-container` with `on-secondary-container` text, Material's active indicator.

**Content region.** Padding 24 on medium and up, 16 on compact. A page header at the top: title in `headline-medium`, an optional one-line description in `body-medium` `on-surface-variant`, and the page's actions at the right end of the same row. Below it one view. The content region is the only region that scrolls.

**Side sheet.** From expanded up, a standard side sheet at the right edge holds the open item; the grid reflows to the remaining width. On medium it is modal over the grid with a scrim. On compact the item is a page. The sheet has a header (type icon, title in `title-large`, close), the renderer frame at the top, then the sections the page description below lists.

## Whitespace

A spacing scale of 4, 8, 12, 16, 24, 32, 48, 64. Rules, not taste:

1. Page header top padding is 32 on medium and up; the title sits alone on its row with its actions, and nothing else shares the header.
2. Grid gaps are 16 on compact, 24 above. List item vertical padding is 12; between list sections, 32.
3. A card holds a cover, a title, and one line of metadata. A fourth element moves to the side sheet.
4. A note at list density is two lines then an ellipsis; the full note is in the sheet.
5. Body text measures at most 65 characters; a description that would exceed it wraps at the content's text column, not the grid's width.
6. Section headers inside a page use `title-medium` with 32 above and 12 below; no rules or borders between sections, the space is the separator.
7. Empty states are one icon at 48, one line in `body-large`, one action, centered in the content region with 96 above.

## Pages

Routes exist for most of these already; the plan says what each page holds and how it changes. Routes in parentheses are new.

### Home, logged out

Plan 05's homepage: one line, the type gallery, the interactive example, one sign-in action. The gallery moves from `/lab/gallery` to the index route when the visitor is logged out. The top bar on this page carries only the mark and Sign in. Dark mode: the gallery's floor and lighting take the theme.

### Library (`/`, signed in)

Header: "Library," action New list. View: the collection grid, cards with a mosaic cover of up to four item previews, title in `title-medium`, one metadata line reading count, visibility, and kind when not a plain list, and the owner's avatar when the list is someone else's. Order: most recently updated. Sections, in this order, each a `title-medium` header: Your lists; Shared with you (lists where the viewer holds a grant and is not the owner); Following. Empty state: "No lists yet," action New list, and a second line pointing at Saved.

### Saved (`/saved`)

Header: "Saved," with the count in `label-medium`. Below the header a row of filter chips, one per type the person has saved anything of, in plan 04's order, plus All. The view follows the selected chip: places open in a map-plus-list split (map above on compact, beside on expanded), palettes in a swatch grid, recipes and products in cards, everything else in list items. Each item shows its status (own, want, been, tried) as a chip and opens in the side sheet. The chip row scrolls horizontally on compact. Empty state per type: "Nothing saved here yet," with the Add action.

### Collection (`/c/:id`)

Header, two rows. Row one: title in `title-large`, editable in place for `edit` and above; at the right, the collaborators' avatars (grants of `edit` and above, overlapping, up to five then "+n") with an add-person button, then Share, then a menu holding Duplicate, Export (JSON, GeoJSON, KML, CSV, native, link), Follow, Rename, Delete. Row two: the description in `body-medium`, the visibility as a chip (Private, Link, Friends, Public, Custom), and the view switcher at the right end as segmented buttons. Views: List (the default; list items with note, status, and the adder when the list is shared), Grid (cards), Map (places only; the existing MapLibre renderer, full width, with the list as a sheet), Ranked (the ranked kind; the list with positions and the comparison action). An Add bar sits above the items for `contribute` and above: a single field that accepts a URL, a name, or pasted text, resolves through `resolve_entity`, and shows candidates with confidence as a menu under the field before committing. Items are reorderable by drag in List and Grid for `edit` and above. Comments, where the viewer holds `comment` or above, are a section at the end of the page, not in the sheet. The page carries h-feed and h-entry markup for link and public grants (plan 05).

### Item (`/e/:id`, and the side sheet)

The same content in both places. Header: type icon, title, close or back. The renderer frame first, at the sheet's width, with its own height. Then: the note, editable for the author; the status buttons; "In your lists," each a chip that navigates; "Saved by," the viewer's friends who hold it, as avatars, shown only when the viewer's grants already reveal those lists ([03](03-social-fabric.md), aggregates hold no grants); provenance as one `label-medium` line in `tertiary` ("added by @handle via Claude, 3 days ago"); Open source link when the entity has a URL; Export. A menu holds Remove from this list and Move to another list.

### Person (`/p/:handle`)

Header: avatar at 96, display name in `headline-medium`, handle and bio below, and the relationship action (Follow, Friend request, Friends, Blocked) at the right. View: the collection grid of what the viewer is permitted to see. Nothing else; no counts of followers, no activity. Own profile adds Edit profile.

### Following (`/following`, new)

Header: "Following." View: a reverse-chronological list of activity on lists the viewer follows or holds a grant on, each row an actor, a verb, a target, and a time, rendered as list items with the target's preview as the leading image; opening a row opens the item or the list. No grouping, no ranking, no unread badge (plan 05, refusals). This is `feed`.

### Search (`/search?q=`, new)

Opened from the top bar. A full-screen search view on compact, a results page otherwise. Results in sections: Lists, then one section per type with results, then People. Each section shows up to five results and a "More" link that filters the page to that section. Recent searches appear under the empty field. Everything shown passes `roleFor`, the same as any listing.

### Share (dialog)

Opened from Share on a collection. Row one: the preset as segmented buttons, Private, Link, Friends, Public; Public is styled `error` and asks once. Below: the link, with Copy, and an expiry menu (none, 7 days, 30 days) once link expiry exists ([08](08-design-notes-review.md), item 6). Then the grant list: avatar, name, role as a menu (view, comment, contribute, edit, admin), remove; and a field to add a person, group, or email, which becomes a pending grant. The dialog states who can see the list in one line at the top, per plan 05 copy rule 2.

### Add (floating action button and the Add bar)

One flow from either entry point. A field, autofocused. Pasting a URL or typing a name calls `resolve_entity`; candidates appear with their type icon, title, a confidence indicator as a `label-medium` word (exact, likely, possible), and the source. Choosing one asks for a list in a second step unless the flow started inside a list; the Saved list is the default and the most recent list is first. Confirmation is a snackbar: "Saved to Tokyo · Change," four seconds, with Change reopening the list step. A URL no resolver claims saves as a link ([08](08-design-notes-review.md), item 1); until that lands, the field says what it could not resolve.

### Settings (`/settings`)

Sections as list groups with `title-medium` headers: Account (handle, display name, sign-in methods); Appearance (theme as segmented buttons, System, Light, Dark); Connected (one row per agent or client with its name, scopes, last used, and Revoke; a Create token action); Export everything; Delete account, in `error`, two steps.

### Sign in (`/login`)

A single card centered in the content region, extra-large shape: the mark, one line, three buttons (Google, Apple, Email), and the email field revealed by the third. No navigation surface on this page.

### Collection, logged out (link and public grants)

The collection page's header and items with no Add bar, no reorder, and a top bar carrying the mark and Sign in. A line under the header: "Shared by @handle." Open Graph tags and `noindex` for link grants as plan 02 states. Save on an item prompts sign-in and returns to the item.

### Import (`/import`) and New list (`/new`)

Import: a field for a file or a pasted ephemeral link, a type menu, then a preview list of what will be created with each row's resolution result before committing. New list: title, description, kind (list, ranked, setup), visibility preset; creates and navigates to the collection.

## Components

Written in `worker/app/components/`, each a Material 3 component by name: `TopBar`, `SearchBar`, `NavigationDrawer`, `NavigationRail`, `NavigationBar`, `Fab`, `Chip` (filter and assist), `Card` (elevated and filled), `ListItem`, `SideSheet`, `BottomSheet`, `Dialog`, `Snackbar`, `Menu`, `SegmentedButtons`, `Avatar`, `AvatarGroup`. Existing: `RenderFrame` stays; `ItemRow` becomes `ListItem` with the item content; `ShareSheet` becomes the Share dialog; `StatusButtons` becomes a segmented-button group; `AddToList` becomes the Add flow. Icons are Material Symbols, the variable font, self-hosted and subset to the names used, under its Apache 2.0 license.

## Accessibility

Text contrast 4.5:1 and component contrast 3:1 in both palettes, checked by a test over the token file. Hit targets 48 by 48. Focus visible on every interactive element as a 2-pixel `primary` ring with 2-pixel offset. The grid is a list to assistive technology; the view switcher is a radio group; the side sheet traps focus when modal and returns it on close. Every renderer frame has a title.

## Build order

One pull request per step, stacked, as plan 07 did.

1. Tokens: the color roles for both palettes, type scale, shape, elevation, motion, spacing, in `app.css` under `@theme`; the theme attribute set before paint; the contrast test. Exit: every existing page renders in both palettes with no hard-coded color left in a route file.
2. Shell: top bar, navigation at each window size class, content region, account menu. Exit: every route sits inside the shell at every size class; the logged-out routes carry the reduced bar.
3. Library grid and collection covers. Exit: a list with four items of different types shows a four-part cover.
4. Collection page: header, view switcher, List and Grid, Add bar, drag reorder. Exit: the owner can add, reorder, and switch views without a page load.
5. Side sheet and the item page. Exit: an item opens beside the grid at expanded and as a page at compact, with identical content.
6. Saved with type chips and the per-type views, including the map split. Exit: each v1 type opens in its view.
7. Add flow and snackbar, from the floating action button and the Add bar. Exit: a pasted URL becomes an item in two steps or fewer.
8. Search. Exit: a query returns lists, items by type, and people, all permission-filtered.
9. Share dialog, Following, Person. Exit: every grant the dialog writes is one `roleFor` test already covers; the feed shows only what the viewer may see.
10. Settings with the theme control and connected clients; sign-in; the logged-out collection page; the gallery on the index route. Exit: plan 05's launch definition holds in both palettes.
11. Motion and the renderer theme audit. Exit: the three transitions run; every renderer honors the theme parameter; reduced motion holds.

## For the owner to confirm in a browser

The analysis above was written without a signed-in view of the reference. Six things to check, each of which changes one line here if wrong:

1. Whether the reference's left navigation lists types under Saved as separate destinations or as chips on one page. This plan uses chips.
2. Whether a collection's cover is a two-by-two mosaic or a single image; this plan uses up to four.
3. Whether the item opens in a side panel or a dialog on a wide window; this plan uses a side sheet.
4. Where the create action sits: in the navigation header or floating over content. This plan uses both, by size class.
5. Whether collaborators show as avatars in the collection header. This plan assumes they do.
6. Whether the reference offers a dark theme at all, and if so whether its dark surfaces are tinted or neutral. This plan tints them with the seed.

## Steelman: a component library

A Material 3 React library would supply every component with accessibility and theming done. It assumes the library tracks Material 3 and the stack; the maintained options either wrap an older Material or carry a styling runtime that fights Tailwind 4. The components here number seventeen, each small, and the token layer is the part that matters.

## Calibration

Gray: whether Inter or Roboto Flex is the better voice; whether tinted dark surfaces read well behind the colored renderers (a palette on a teal-tinted near-black); whether the map split holds at medium; whether the side sheet at 360 is wide enough for the recipe renderer. Not verified: the six browser checks above; Material Symbols subsetting in this toolchain. Certain: every page listed is a read or write the API already exposes, so no step adds a route to the spec.

## Reopens when

The owner's browser check changes the structure, not a detail. A renderer cannot honor the theme parameter. Material publishes a change to the color system or the size classes. A page needs an API operation the spec lacks.

Three anchors, one token system from one seed, two palettes, eleven pages; the reference supplies the structure and this product's renderers and sharing supply what fills it.
