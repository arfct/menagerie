# 12. Marbles

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the record below is the old shape. A marble is now `application/ld+json` of class `Marble` with `baseColor`, `seed`, `marbleStyle`, `swirlCount`, `secondColor` ([43](43-vocabulary.md)); its code lives in `renderers/src/marble/` ([28](28-renderer-harness.md))._

## Summary

> From [plan 13](13-editors-and-renderers.md) on, "kind" in this plan reads as "type": a thing's type. A collection's `kind` (list, ranked, saved, setup) keeps its name.


A marble is a kind of thing a person can collect, drawn live from a color and a seed. The record is a few bytes of JSON; the renderer turns it into a glass sphere with swirls, vanes, or a ribbon core. Built 2026-10-04 on the `marbles` branch: the type, the Add composer's marble maker, drawn covers, the renderer on the render origin, and the Gallery's twenty-first kind. The lab page at `/lab/marbles` shows a tray of them.

## Why marbles

Marbles are one of the oldest collecting hobbies, and collectors still sort them by maker, style, and condition. The vocabulary is rich: aggies, cat's eyes, onionskins, corkscrews, sulphides, and shooters. The Marble Collectors Society of America has run since 1975, and the National Marbles Tournament for children has run since 1923, for most of that time on the beach at Wildwood, New Jersey. For Menagerie, a marble is also the first kind that exists only here: it has no source page, so it shows what a native record looks like.

## How marbles are made

Three families cover most traditional marbles, and the renderer draws one style from each.

| Style | Made | Structure |
|---|---|---|
| Swirl | Machine-made, 1920s on (Akro Agate, Vitro Agate, Peltier) | Colored glass fed into a stream of base glass, sheared off, and rolled between turning rollers. The rolling twists the colors from one cut line to the other. Usually an opaque milky base with one or two colors on its skin. |
| Cat's eye | Machine-made, 1950s on (Japan, Mexico) | Clear glass with three or four colored vanes injected through the middle. Face on, each vane is a lens, the eye the style is named for. |
| Ribbon | Handmade, Germany, 1840s to 1920s | A cane of clear glass with a colored ribbon core, often inside a cage of white threads (latticinio), twisted and cut off with marble scissors. |

Every style has two cut lines, where the shears separated it from the stream or cane. The colors converge there, which is why the renderer twists everything around one axis.

## The record

Media type `application/vnd.menagerie.marble+json`, identity mode `personal` (each marble is someone's own; there is no global record to share):

```json
{ "color": "#2563eb", "seed": 7 }
```

Optional fields: `style` (`swirl`, `catseye`, or `ribbon`), `swirls` (1 or 2), and `second` (a hex color). The server checks the record and stores it in normal form (`src/entities/store.ts`, using `parseMarble`): lowercase six-digit colors and `"v": 1`. A record that isn't a marble is refused with the reason. The record stores only what a person chose. Everything else comes from the seed: the base glass, a partner color picked the way makers paired them (white, complement, analogous, a deep shade, or oxblood), the twist, the band widths, the vane count, the faint tint of the glass, and the axis. The same record always draws the same marble, so a change to how seeds draw needs a new `v`, with the old generator kept for version 1.

## The renderer

`worker/app/lib/marble/params.ts` turns a record into parameters with a seeded generator (mulberry32). It has no dependencies, so the render origin can share it.

`worker/app/lib/marble/scene.ts` draws every marble with one fragment shader on a plain sphere:

1. The view ray reflects off the glass (Fresnel, index 1.5) and refracts in.
2. Inside, it marches through a density field. An opaque core takes the swirl on its skin. Clear glass carries ribbons, threads, and a little absorption from its tint.
3. Thin things are found exactly rather than sampled. For cat's eye vanes and ribbon cores, the march watches the signed distance to each vane's plane and halves in on each crossing. For the thread cage, it watches for the crossing of the cage's sphere. Both stay crisp at any size.
4. What leaves the back samples the same studio as the reflection, so clear marbles show the room upside down.
5. A shadow multiplies into the floor, and a clear marble focuses a little colored light inside it.

## What was built

1. **Type:** `application/vnd.menagerie.marble+json` in `src/entities/types.ts`, personal mode. Without a title, the server names it by color and style ("Blue swirl"). The `create_entity` tool's description tells agents the format.
2. **Adding:** a Marble action in the Add composer opens the marble maker: the marble turning live, a color picker with starter colors, Shuffle for a new seed, and an optional style. `/add?make=marble` opens it directly, and the Gallery's marble card links there.
3. **Covers:** no server can draw a marble, so the owner's browser draws a 512-pixel still on a clear background and stores it with `PUT /entities/{id}/preview` (owner only, PNG, at most 1 MB, only for types in `DRAWN_COVERS`). The Add flow stores it after saving; a grid that shows the owner's marble without a cover draws one in place and stores it, which covers marbles agents make.
4. **Renderer:** `renderers/src/marble.js`, bundled with three.js by `renderers/build.mjs` into `/r/marble.js` (about 140 KB gzipped). It shares the product's generator and shader.
5. **Gallery:** a baked miniature, four marbles stacked in a shallow dish, built by `npm run gallery:models -- marble`. Every accent hue was taken, so it uses sky-700, a clear step below the prompt's sky-400.

## What remains

1. **Share cards:** a collection whose chosen cover is a marble serves that cover as its share image, and the cover's background is clear. Social sites fill clear pixels with black or white, so the share route should lay it on the card's paper first.
2. **Styles:** onionskins and micas, bubbles, and seams at the cut lines.
3. **Edit:** changing a saved marble's color or seed makes a new record, since records are content-addressed. An edit flow could swap the item to the new marble.
