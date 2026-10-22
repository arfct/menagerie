# The share sheet saves to Saved, then moves

_Plan 40. 2026-10-10. Built. Siblings: [16](16-web-share-sheet.md) (the share sheet is the Add flow), [25](25-marks.md) (Saved), [38](38-canonical-pages.md) (link previews)._

## Summary

The share sheet saved a thing straight to the collection the person had open last, before they could choose. It now works the way a browser bookmark does: the thing lands in Saved at once, and the sheet shows where it is with a collection picker, a note, and tags. Picking a collection moves it there, note and tags with it. Above it, the sheet draws the link the way iOS draws a link preview, from exactly what the phone passed in.

## Decisions

**Saved first.** The share page hands the Add flow Saved as its collection, so a clear match saves there with no choice to make first. A shared thing that needs a pick (several matches) still asks before saving.

**Moving.** The saved view keeps each thing with its item and whether this share put it there. Picking a collection moves what this share added (`POST /collections/{id}/items/move`): out of where it is, into the new place. A thing that was already in Saved before the share stays in Saved and is added to the new place too, since the share didn't put it there. A thing the new place already held is not this share's there, so moving on adds it to the next place rather than taking it out. Picking Saved again moves it back. The row shows where it is now, and Open in Menagerie opens it there.

**Where it sits.** Right under the link preview, an iOS settings row: "Collection" at the left, the collection at the right in the secondary color with a menu's up-and-down chevrons. The row is a button: a tap opens a popover of the collections as a grid of tiles, three across in a phone's sheet, each the collection's cover mosaic over its name, Saved first, the current one ringed and checked; it scrolls inside the room the sheet has. A pick closes it and moves the thing. (It was a native select laid over the row, which showed names only.) The row and the preview take the web's standard card rounding (the medium radius, a squircle where supported) and its card shadow.

**A new collection.** The grid's first tile, New collection (first, as iOS's Add to Album puts New Album), turns into a name field across its row, the placeholder as its prompt. Create makes a private collection (`POST /collections`), declaring the thing's type when everything shared is one type, adds it to the grid, and moves the thing there as a pick does. A failure shows under the card as the sheet's other errors do, and the typed name waits in the grid for another try.

**A note and tags.** Under the picker, a note and tags (comma-separated) for the thing where it is now. They are written when a field is left and before Done or Open in Menagerie closes the sheet, through `update_items`. What this share added takes them as given; a thing that was already there keeps its own tags and gains these, and takes the note only when one was written. A move carries them, since a move carries an item's note and tags; a thing added to a new place rather than moved there gets them written again.

**One save per share.** The Add flow resolves the shared link once per flow; an effect run twice (React's development check, a remount) no longer saves the same thing twice. In the share sheet the Add flow's own notice is off, since the sheet says what happened.

**The link preview.** A card at the top shows the shared link as iOS's link previews do: the picture full width at 1.91:1, the title in two lines, the description in two lines, and the site name with the domain, in the system font on the system's gray, light and dark. It draws from the payload, og: tags first, then the page's plain title and description, so it shows what the phone read, not what the server resolved.

## Not done

- The picker lists Saved and the collections the person can edit, Saved first, then by last change; it doesn't rank collections of the thing's type first, as the web Add flow does.
