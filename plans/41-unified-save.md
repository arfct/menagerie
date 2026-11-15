# One save surface: the content card and the options card

_Plan 41. 2026-10-11. The share sheet is built; the Add popover is proposed here. Siblings: [10](10-urls-layout-structure.md) (the Add flow), [16](16-web-share-sheet.md) (the share sheet), [25](25-marks.md) (marks), [40](40-share-sheet-saved.md) (save to Saved, then move)._

## Summary

The share sheet and the web's Add show the same things the same way: a floating card with the content above, and a separate floating card of options below. The options card holds where the thing goes, a note, and a row of what else to keep (Tags, the person's marks), each of which can add a row of its own. The buttons sit at the bottom of the visible area. On iOS, the content card opens the shared page inside the sheet.

## The share sheet (built)

- **Content card:** the link as the phone passed it in, drawn as iOS draws a link preview (plan 40). When the host says it can browse (`capabilities: ["browse"]` in the payload), the card is a button with a chevron: a tap sends `{type: "browse", url}` and the app shows the page over the sheet.
- **Options card:** one card in the web's standard rounding and shadow, rows divided by iOS's inset hairline:
  1. Collection: the iOS settings row; a tap opens a grid of the collections' covers, where a pick moves the thing and New collection makes one to move it to (plan 40).
  2. Note: a borderless field, "Add a note", in the margin voice.
  3. Tags, when asked for: a row with a tag icon and a comma-separated field.
  4. The chips row: Tags (shows or hides its row), then the person's marks in the thing's own words (Been, Want to go, Own, and the privacy lock), the same toggles the item view has.
- **Buttons:** Open in Menagerie and Done, held at the bottom of the sheet while the cards scroll above.
- **Before the save:** the Add flow runs bare (its progress, errors, and pick list only), since the sheet draws the rest.
- **Marks keep a thing in Saved** (plan 25). Marking a thing that was moved out of Saved puts it back in Saved as well; that is marks' rule, not the sheet's.

## Browsing inside the sheet (iOS, built)

`BrowseViewController` in the share extension: a navigation controller over the sheet with the page's title, a progress bar, Done to go back, and an Open in Safari button. Its web view has its own data store that keeps nothing, apart from the sheet's signed-in one, so the site never sees Menagerie's session or token and never reaches the bridge. Links that ask for a new window open in place; other schemes go to the system. Older app builds don't send the capability, so the web shows no browse affordance there. It needs a TestFlight build to reach phones.

## The browser extension (built)

The extension's toolbar popup shows the same sheet: it frames `/share` and speaks the same bridge, the payload going in by `postMessage` instead of by script. The popup reads the page through its content script (with the page's description now), adds a fresh access token, and announces `browse`, which opens the page in a new tab. `/share` alone may be framed, and only by the Menagerie extensions' origins; the page takes a payload only from its parent window and only from those origins, so no site can frame it to save into someone's account. The popup is 400 pixels wide, Chrome's limit, with its Open Menagerie, side panel, settings, and sign-out links under the frame. The side panel is the website too: a native bar with the name, Settings, and Sign out over the site's `/panel` page in a frame, which shows the tab in front (sent by the panel as tabs change) with Save, and the collections as the site draws them; a collection opens the site's own page in the frame, and the name goes back to `/panel`. Save points the frame at `/share` with that tab's payload, and Done comes back. Each bridge page says which it is in its `ready`, so tab changes reach the panel and never the share sheet, which saves what it is handed. Every page of the site may now be framed by the Menagerie extensions' origins and no other; only `/panel` and `/share` listen to their frame. A settings page chooses what the toolbar button opens (the sheet, or in Chrome the side panel) and whether the right-click items show, and the side panel has its own shortcut, ⌥⇧M.

**Safari is held to less (stated 2026-11-08).** Chrome's extension origin is fixed by the key pinned in the manifest, so `frame-ancestors` and the bridge name it exactly. Safari gives each install of a web extension its own random id (`safari-web-extension://<uuid>`), so neither the server nor the page can know Menagerie's in advance. Both accept the scheme instead: `frame-ancestors … safari-web-extension:` in `worker/workers/app.ts` and the `safari-web-extension://` prefix in `BRIDGE_SCRIPT` (`worker/app/lib/hostBridge.ts`). So any Safari web extension the person has installed can frame the site and hand `/share` a payload, which the sheet saves as it saves any payload whenever the frame has a session. No site can do this; another extension can. CSP names either an exact origin or a whole scheme, and with the id unknown only the scheme is left; nothing in the request tells Menagerie's install apart from another. The tighter check would bind a framed save to the payload's own token: the sheet would act only on a first-party extension token the payload carries, never on the frame's cookie alone, which another extension can't supply. That is not built; until it is, the guarantee above holds for Chrome only.

**Amended (#224, plan 62 decision 9): the check is built.** The bridge marks each payload with where it came from (`hostSourceOf`, `worker/app/lib/hostAuth.ts`). A payload from a `safari-web-extension://` frame is acted on only after the page exchanges the payload's token at `POST /api/auth/session` with `{ client: "extension" }`, which the server accepts only for a token issued to the first-party extension client; the frame's cookie alone is never enough. A token from another client, or none, leaves the sheet in its signed-out state; a token for a person other than the frame's session answers 409 and replaces nothing. The extension already sent its token and now renews it on each delivery, so a popup left open hands over a current one. Chrome and the native sheets are unchanged. Exit test: `cd worker && npx vitest run tests/host-bridge.test.ts`; by hand, the shipped Safari extension still saves a page.

The session comes from the token, exchanged in the frame as the iOS sheet does. It relies on Chrome treating a site framed in an extension page that has host permission for it as first-party for cookies; that needs checking in Chrome with the extension loaded.

## The Add popover: a two-section stack (proposed)

Yes, the Add popover can be the same stack. What changes:

- **The panel becomes two cards.** `AddPopover` places one panel today; it would place a flex column of two cards with a gap and no surface of its own, measured and positioned as a whole. On a phone it stays a bottom sheet, which then looks exactly like the share sheet: two floating cards and the buttons at the bottom.
- **The content card is the composer, then the thing.** Before anything resolves, it holds the type picker, the field, and Upload, Photo, and Paste. When a thing is settled, the field gives way to a preview of it: its picture, title, subtitle, and link line ("4.7★ (702) · maps.google.com", plan 38), with a way back to the field. Several matches show as the pick list in the same card. A maker (recipe, palette) fills the card, which scrolls inside itself so the options card stays in view.
- **The options card is shared.** The share sheet's options become one component, `SaveOptions`: the collection row (inside a collection it starts there; elsewhere Saved, with "New Recipes collection" when no collection of the type exists), the note, and the chips row. The popover would add one chip the sheet doesn't need: Section, inside a collection with sections.
- **Saving.** The recommendation is the share sheet's model on the web too: a settled thing saves at once (to the collection in view, else Saved), and the options act on the saved item, moving it, writing its note and tags, and setting marks. One model, one component, and no Save button to forget. The popover's Done (or a click outside) writes what's pending and closes. The other model, gathering the options first and saving on a Save button, needs its own code path for every option and would drift from the sheet.
- **Skin.** The structure is shared; the look follows the platform. In the share sheet the options card is drawn as iOS draws grouped rows; on the web it would use the product's own row and surface tokens, with the same order and the same chips.

### What it would take

1. Extract `SaveOptions` from `ShareSaved`, with the move, write, and marks logic, taking the saved result and a skin.
2. A `ThingPreview` for a settled candidate, from its title, subtitle, `entity_input.image` or stored preview, and `page`.
3. `AddFlow` exposes its phases to the popover: the composer and pick list in the content card, then `SaveOptions` after the save.
4. `AddPopover` places a two-card stack; its phone sheet gets the bottom-held buttons.

### Open questions

- Whether the web also saves on resolve, as recommended, or keeps an explicit Save.
- Whether the web's options card takes the iOS look too, for one visual language, or the product's own.
