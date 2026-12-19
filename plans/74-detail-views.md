# Detail views

_Plan 74. 2026-12-19. Built. Amends [09](09-interface.md) (Item) and [10](10-urls-layout-structure.md) (an open item's address)._

## Summary

An open item has two forms. Opened from its list, it is a dialog over the list, as before, with less around it. Opened by its address, it fills the window at that same address, with a button back to the list. A thing that reads as a document, a recipe first, opens on its picture edge to edge, then the recipe on the neutral background, then what is known about it. The layout follows itty.bitty's recipe view (`itty-bitty/docs/render/recipe.css`): the picture, the title, then the ingredients and steps, with the facts after.

## Decisions

- **Full screen by address.** An item URL loaded by the browser (`/@{handle}/{slug}/e/{title}-{id}`, a link from a message, a reload) renders the item full screen: no rail, no band, the page's surface, the content in a 760-pixel column (1200 for a map). The server renders it that way, so it paints before any script runs. Opening the same item from its list keeps the dialog and its view transition. `lib/arrival.ts` tells the two apart: true on the server and in the browser until the router's history first changes.
- **Expand.** The dialog has a Full screen button that shows the same item full screen at the address it already has; the button is hidden on a phone, where the dialog already fills the screen. Full screen is left by the back button, named for the collection (Saved for Saved), or Escape; both go to the list.
- **No title bar.** The dialog's header (type icon, title, collection and provenance line) is gone. Previous, next, Full screen, the menu and Close float at the top right on chips of the dialog's color, blurred behind. The title is the first line of the content, an `h2` in the dialog and an `h1` full screen and on `/e/{id}`.
- **Documents.** `readsAsDocument` names the types laid out as a document: `Recipe` for now. Their picture (the item's own in this collection, else the thing's, plans/65) leads, edge to edge in the dialog and on a phone, rounded in the column on a wide window, at most half the window tall at 1.618:1. The renderer draws with no card on the neutral surface (plans/71: `#fafafa` light, `#111111` dark), set on the dialog by the class `surface-neutral` and on `/e/{id}` by `holdNeutralPage`. A document has no Details and Links tabs; its links follow the facts.
- **Facts at the foot.** For every type, the tags, metadata (plans/72), the page line, who added it and from where, the provenance line, and the record's size, type and hash move below the note, the action row and the thread, under a rule. `/e/{id}` adds its ephemeral link to that last line and drops its own header and footer.
- **Printing.** Printing an open item prints the item alone, from the dialog, full screen, or `/e/{id}`: no list, rail, controls, action row, thread, or Links, on white in one column across as many pages as it takes. The page switches to the light palette for the print (`printInLight`, on `beforeprint`) and back after, because the dark palette's text is pale on paper. A renderer drawn in the page grows to its content; one that draws a canvas keeps its box. A document's picture prints at most 3.5 inches tall.
- **Nothing under the item.** An item that covers the window (full screen, and the dialog on a phone) is the only thing drawn: the page under it is hidden until it closes, so an overscroll, a pull to dismiss, or the phone's toolbar moving shows the plain surface, not the list. A dialog that draws its own map hides the page's map behind it, so one map is on screen. Full screen on a wide window fills it; the dialog's 1120-pixel width no longer applies there.

## Not done

- The blurred full-bleed picture behind the column that itty.bitty uses past 1200 pixels.
- Other document types (articles, how-tos) beyond `Recipe`.
- iOS and Android keep their own detail views.
