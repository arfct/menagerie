# 12. Marbles

## Summary

A marble is a kind of thing a person can collect, drawn live from a color and a seed. The record is a few bytes of JSON; the renderer turns it into a glass sphere with swirls, vanes, or a ribbon core. The lab page at `/lab/marbles` draws them today. This plan covers what the type stores, how the renderer works, and what wiring remains.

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

Optional fields: `style` (`swirl`, `catseye`, or `ribbon`), `swirls` (1 or 2), and `second` (a hex color). The record stores only what a person chose. Everything else comes from the seed: the base glass, a partner color picked the way makers paired them (white, complement, analogous, a deep shade, or oxblood), the twist, the band widths, the vane count, the faint tint of the glass, and the axis. The same record always draws the same marble, so changing the generator changes every marble; the generator therefore needs a version once marbles ship (`"v": 1`, read as 1 when missing).

## The renderer

`worker/app/lib/marble/params.ts` turns a record into parameters with a seeded generator (mulberry32). It has no dependencies, so the render origin can share it.

`worker/app/lib/marble/scene.ts` draws every marble with one fragment shader on a plain sphere:

1. The view ray reflects off the glass (Fresnel, index 1.5) and refracts in.
2. Inside, it marches through a density field. An opaque core takes the swirl on its skin. Clear glass carries ribbons, threads, and a little absorption from its tint.
3. Cat's eye vanes are found exactly: the march watches the signed distance to each vane's plane and halves in on each crossing, so thin vanes stay crisp.
4. What leaves the back samples the same studio as the reflection, so clear marbles show the room upside down.
5. A shadow multiplies into the floor, and a clear marble focuses a little colored light inside it.

## What remains

1. **Type:** add the media type to `worker/src/entities/types.ts`, `typeMeta` (label Marble, icon to pick), the spec's examples, and `statusesFor` (own, want).
2. **Adding:** a "Marble" entry in the Add composer: a color picker, a shuffle for the seed, and an optional style. Agents create them through MCP with a color and a seed.
3. **Renderer:** a `renderers/scripts/marble.js` entry in `renderers/renderers.json`, with three.js vendored onto the render origin the way MapLibre is.
4. **Covers:** a still image per marble for grids and share cards, drawn in the browser on first view and saved as the entity's preview, or drawn by the renderer.
5. **Gallery:** a marble miniature for the hex field and an entry in `GALLERY_TYPES`, which makes it the twenty-first kind.
6. **Polish:** onionskins and micas as later styles, bubbles, and seams at the cut lines.
