# The map on a phone

_Plan 34. 2026-10-09. Built. Takes up issue #100 ("Make maps work well on mobile web") for the map renderer of [13](13-editors-and-renderers.md) and the pane of [11](11-brand-and-shell.md). Siblings: [28](28-renderer-harness.md) (`update`, `resize`), [31](31-base-ui-surfaces.md) (the item overlay that a pin tap opens). The basemap tiles are the owner's upload (owner task 25); nothing here depends on them._

_Amended by [53](53-responsive-shell.md): on a wide screen the map can stand above the list too (`display.pane: top`); beside it stays the default._

## Summary

The map was built for a desk: a square beside the list that a mouse wheels through. On a phone it is a 240-pixel strip above the list that takes the thumb's swipe for itself, hides a third of its pins under the attribution, and asks a finger to land on a twelve-pixel dot. This plan is the audit at 390 × 844 with touch, and the decisions that came out of it. The rule throughout: the page scrolls with one finger and the map moves with two, a pin is a finger wide, and nothing a renderer draws sits under what its host draws.

## The audit

Chrome with an iPhone viewport (390 × 844, device scale 2, touch emulation, coarse pointer), a collection of eight places in San Francisco, the map view, then one place's detail. What was wrong:

1. **The swipe trap.** MapLibre sets `touch-action: none` on its canvas, so a one-finger swipe over the map pans the map and the page does not move. The map is the first thing under the band; a reader swiping up to reach the list drags San Francisco off the screen instead. Nothing told them two fingers would have scrolled.
2. **A pin is a 12-pixel target.** The click handler listened on the `pins` layer, a circle of radius 6. A tap sixteen pixels from a pin did nothing; a tap on it had to be exact. Apple and Material both ask for 44.
3. **Two fingers rotate and tilt.** `dragRotate`, `touchPitch`, and rotation on pinch were on. A pinch to zoom in on a phone set the map a few degrees off north, and there was no compass to put it back (the control was added with `showCompass: false`).
4. **The pane was 240 pixels tall,** a quarter of the screen, with eight pins and their labels in it. The attribution opens expanded on load and sits over the bottom row of pins until the first interaction; the zoom buttons at the top right sat on top of the pane's own Wider button, which on a phone did nothing anyway (it widens the fixed side pane that only exists from 768 up).
5. **The zoom buttons are 29 pixels.**
6. **The "no basemap yet" note never showed.** MapLibre reads a 404 tile as an empty tile and fires no error, so the renderer's `error` listener, which the note waited on, never ran. Pins drew on plain grey with no word why. The note's place was also the bottom left, where the attribution goes.
7. **Every update reframed the map.** `update` called `fitBounds` on every change of items, so a page loaded by "More" while the reader was looking at one corner yanked the view back out to fit everything.
8. **The dead CSS.** `.many-split.expanded` and `.many-split.stacked` rules, from the pre-side-pane layout of plan 11, still applied to a class the page no longer sets, and would have fired on the desktop the moment the phone layout used `expanded`.

What was fine: popups keep themselves inside the map (MapLibre picks the anchor), the item overlay opens full-screen on a pin tap so the popup is moot there, the detail box of 320 to 420 pixels is a fair map on a phone, and eight pins or eighty cost nothing next to the 500 KB worker and the style; load time is the worker fetch and the style, about 300 ms warm.

## Decisions

- **Cooperative gestures on a touch screen, inline.** `cooperativeGestures` is on when `params.display` is `inline` and the pointer is coarse: one finger scrolls the page, two move the map, and MapLibre's own screen says so when one finger tries. A full-page map (an ephemeral link, `display: full`) keeps plain gestures, and so does a mouse, where the side pane's wheel zoom is the point and a modifier would be a nuisance. The renderer decides from `matchMedia("(pointer: coarse)")`, the way `isDark` reads the colour scheme; the host passes nothing new.
- **A hit layer a finger wide.** An invisible circle layer of radius 22 over the pins takes the tap; among the features under it, the nearest to the point wins, so a cluster of three close pins picks the one the finger meant. The visible pins are untouched, which keeps this out of the way of the pin icons being drawn on another branch.
- **North up.** No rotate, no pitch, no rotation on pinch. A pin map has no use for either, and a phone sets them off by accident.
- **The pane is just under half the screen** (`clamp(240px, 45dvh, 480px)`, with a `vh` fallback), so the pins read and the list still shows below. The pane's button, Wider beside the list, is **Bigger map** above it: the pane grows to the screen below the band and scrolls up to meet it, and the map refits its pins to the new box unless the reader has already moved it. One button, one icon, neutral words.
- **Controls keep to corners the host does not use.** Zoom at the bottom right, above the attribution, 44 pixels on a coarse pointer; the note at the top left, stopping short of the right edge; the top right is the host's. The frame's padding leaves 64 pixels at the bottom and 56 at the right so no pin lands under either control.
- **The note asks for itself.** One `HEAD /tiles/0/0/0.mvt` per page, cached in a module promise like the worker fetch: 204 or 200 means the archive is there; 404 means the owner has not uploaded it, and the note says so. MapLibre is never asked to report what it hides.
- **Reframe until the reader moves.** `movestart` with an `originalEvent` marks the map as the reader's; after that, new items join the pins without moving the view, and a pane that resizes does not refit. Before it, both do.
- **Dead CSS goes.** The pre-side-pane grid rules are removed rather than carried under a class they would now fight.

## Not in this plan

Clustering pins at low zoom; a bottom sheet in place of the popup; a geolocate control; the basemap itself (owner task 25) and the glyph and sprite hosts, which still come from Protomaps' asset host; the detail box growing with the map (`frameHeight` stays the floor the renderer harness gives it).

## What the build settled

- The three pure pieces of the renderer, `cooperative(params, coarse)`, `nearest(features, point, project)`, and `HIT_RADIUS`, are named exports with tests in `renderers/tests/map.test.mjs`; `map.js` imports in Node (MapLibre's module does not touch the window at import), so the tests need no DOM.
- The phone pass used Chrome's device emulation with touch, which has one trap for the next audit: a background tab gets no animation frames, and MapLibre does all its work in them, so the map looks stuck until `Page.bringToFront`. Not a bug in the map.
- The tap target was proven both ways: a tap 16 pixels from a pin opened that place; a tap on empty map opened nothing. A one-finger swipe scrolled the page 200 pixels and left the map where it was; a pinch zoomed the map and left the page.
- The desktop was checked at 1280 × 1000 without touch: no cooperative gestures, the Wider button still at the top right alone, zoom at the bottom right.
