# The shell at every width, and the map above the list

_Plan 53. 2026-10-29. Built. Amends [11](11-brand-and-shell.md) (the 280-pixel column, now collapsible) and [34](34-map-on-mobile.md) (the map's place on a wide screen, now a choice). Sizes are Apple's published resolutions for iPhone Duo divided by its 3x scale; the inner screen at 626 × 890 and 890 × 626, the outer at 466 × 678 and 678 × 466. **Unverified** on the device itself: the shots are Chrome's emulation with touch and a coarse pointer, and the safe-area insets read 0 there._

## Summary

The shell was drawn for two shapes: a phone under 640 pixels and a desk well over 1000. A folding phone opened sideways (890 pixels), a folding phone's outer screen sideways (678 × 466), and a narrow window fall between them, and there the 280-pixel column took a third of the screen before the page and a side map split the rest. The column now collapses to its icons, by choice at any width and by default from 640 to 1023. A short window gets the phone's band height, and the column scrolls inside itself when it can't hold its rows. Separately, a collection's map (any type's own view of the whole collection) can stand above the list on a wide screen as it does on a phone, as a display setting the owner can keep.

## Decisions

### The column

- **Two states, one rule for which.** Open is 280 pixels with words; collapsed is 80 pixels of icons, each named by its tooltip. A person's choice is kept in `localStorage` (`rail`) and holds at every width. With no choice, the column is collapsed from 640 to 1023 pixels and open above. The effective state is `data-rail` on `<html>`, set by a head script before paint (`lib/rail.ts`, beside the theme's), so the page never lays out twice; with no stored choice the script follows the width as the window changes.
- **Where the controls are.** Open: a collapse button at the column's end of the band, shown on hover or focus with a mouse and always on touch. Collapsed: the mark takes the wordmark's place and opens the column again, the same mark that opens the push menu on a phone. The collapsed search icon opens the column and puts the cursor in the field.
- **What collapsing keeps.** Every destination, the plus, the person's collections, the bell, and the account stay in the column as icons; drops onto them still work (plans/52). The page keeps a 24-pixel gutter from the icons that the open column's own width gave it. A count rides on its icon's corner.
- **Short windows.** From 640 up and under 520 pixels tall, the band is 64 pixels, a phone's. The column's rows scroll inside it, and the account and bell keep its foot instead of sitting over the last rows.
- **Insets.** The column and the band's mark add `env(safe-area-inset-left)`, the page and the band's end `env(safe-area-inset-right)`, so a phone held sideways keeps its camera clear of the icons. The viewport already asks for `viewport-fit=cover`.

### The map above the list

- **A display field, `pane`: `side` or `top`** (spec `Display.pane`, default `side`). `side` is the plan 34 layout from 768 up: the map at the window's right edge, the full height. `top` puts it above the list at every width, at the phone's height (`clamp(240px, 45dvh, 480px)`), and Bigger map grows it to the window below the band. Under 768 the map was always above, so the field changes nothing there.
- **In View settings while the many view shows**, labelled with that view's own name ("Map sits: Beside the list / Above the list"). Like every display field it lasts for the visit, and the owner can keep it with Save as default; agents set it through `update_collection`'s `display`.

## Cases

| Size | Layout |
|---|---|
| 466 × 678, outer screen upright | Phone shell; map above the list. |
| 626 × 890, inner screen upright | Phone shell; grids three across. |
| 678 × 466, outer screen sideways | Collapsed column, 64-pixel band, column scrolls; map above (under 768). |
| 890 × 626, inner screen sideways | Collapsed column; side map 338 pixels, or above when the collection says. |
| 1440 × 900 | Open column unless the person collapsed it. |

## Reopens when

The device shows a layout the emulation didn't (the insets, the hinge on the inner screen); someone asks for the column's state to follow them across devices, which would move it from `localStorage` to Settings; or a third place for the map (below, or a full-screen map with the list as a sheet) is asked for.
