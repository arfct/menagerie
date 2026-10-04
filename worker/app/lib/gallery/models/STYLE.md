# Gallery models: style

The type gallery is the homepage's visual tour ([plan 05](../../../../../plans/05-brand-and-positioning.md), "Homepage"). Each entity type gets one object on the floor. This guide keeps the set consistent, and keeps any type added later from looking like it came from a different set.

## Intent

Refined miniatures: the objects on a model-maker's shelf, not toys and not icons. Each one is a small, well-made thing you could pick up. It reads as its type from across the room, and it rewards a closer look with one or two quiet details.

Plan 05's visual rules apply directly:

- **A type keeps its own shape.** A place looks like a place and a recipe like a recipe. Choose the object a person would name before they read the label.
- **Color carries meaning or is absent.** Every object is neutral except for its type's accent. The accent is the type.

## Form

- **Silhouette first.** The gallery views each object at about 120 px from a fixed isometric angle. Name the type from the outline alone, then add detail.
- **Lightly rounded primitives.** Build from beveled boxes, beveled cylinders, spheres, tori, lathes, and extruded outlines. Avoid sculpted or organic meshes. Every hard edge gets a bevel, so edges catch the light as a thin highlight.
- **Three bevel sizes.** Use about 0.03 for bodies larger than 0.3, 0.015 for parts from 0.1 to 0.3, and 0.006 for details. Sizes in between make the set look inconsistent.
- **Chunky, not fragile.** No part is thinner than 0.02, and no detail is smaller than 0.03, because smaller features disappear at gallery size.
- **Detail budget.** Use 4 to 12 parts and one focal detail. Leave out stitching, text, screws, and textures.
- **Grounded.** Every object stands flat on the floor or on its own small plinth. Nothing floats, and parts meet each other cleanly or interpenetrate.
- **Similar visual weight.** Each object fits a 0.9 × 0.9 footprint and stands 0.3 to 0.75 tall. Low objects sit on a plinth or tile so they hold their place in the grid.
- **Front faces the camera.** The camera looks from the front-right, so put the focal detail on the front or top face.
- **Smooth curves.** Use at least 48 segments on cylinders and 40 × 20 on spheres, so outlines stay round at large sizes.

## Color

Use Tailwind tokens only (v3 hex values in `build.py`). While building, name each material after its token, such as `stone-200` or `red-500`. The bake flattens them into one texture per model.

**Neutrals.** The stone family is warm, and it sits well on the gallery's `#eceee4` floor. Each object uses about three values:

- **Body:** stone-50 to stone-200, for most of the surface
- **Structure:** stone-300 to stone-500, for secondary parts, seams, and plinths
- **Anchor:** stone-700 to stone-900, for small dark parts that give the form contrast

Don't use pure white or pure black.

**Accent.** Each type has one accent hue, shown in the table. It covers 10 to 25 percent of the visible surface, on the focal detail. Don't mix in a second hue, and don't use gradients. The color palette type is the one exception: its content is color, so its paint dabs use several hues.

| Type | Object | Accent |
|---|---|---|
| Place | City block with a map pin | red-500 |
| Film | Clapperboard | amber-400 |
| Music | Turntable | rose-500 |
| Color palette | Painter's palette and brush | several hues |
| Recipe | Dutch oven | orange-500 |
| Book | Stack of three books | blue-700 |
| Trail | Terraced hill with a trail and a summit flag | emerald-600 |
| Prompt / agent config | Speech bubbles | sky-400 |
| Product | Boxed product with a hang tag | indigo-500 |
| App | App tile with a badge | violet-500 |
| Wine | Bottle and glass | rose-800 |
| Bookmark | Bookmark ribbon in a stand | pink-500 |
| Small HTML site | Browser window on feet | cyan-500 |
| Terminal config | Retro computer with a lit prompt | green-400 (lit) |
| Contact | Bust on a plinth | teal-500 |
| Font | Letter A on a baseline plate | fuchsia-500 |
| Keyboard config | Keyboard | yellow-400 |
| Gmail filter | Mail sorter with a sealed envelope | purple-500 |
| Workout | Dumbbell | lime-400 |
| Chrome search | Magnifying glass in a stand | blue-500 |
| Marble | Four marbles stacked in a shallow dish | sky-700 |

Every accent differs from the others in hue or by a clear step in value. Every hue was taken by the time the marble arrived, so it uses sky-700, a deep step below the prompt's sky-400. `GALLERY_TYPES.color` in `../types.ts` should adopt these tokens when the scene loads the models.

## Materials

- **Default finish:** matte painted resin, roughness 0.5, metallic 0.
- **Lighter matte:** paper, cardboard, and wood parts use roughness 0.7 to 0.9.
- **Metal:** only parts that are metal in life, such as a pot, a bar, or a tonearm. Use metallic 0.4 to 0.7 and roughness 0.3.
- **Gloss:** glossy surfaces such as vinyl, a bottle, or a screen use roughness 0.2 to 0.3.
- **No transparency.** The gallery composites faded objects through offscreen targets, and transparent parts double-blend. A glass is opaque, like the glass in a resin model.
- **Emission:** only on lit screen details, at strength 1.5 or less.
- **Metal is baked as matte.** The bake records diffuse light only, so metallic parts bake as their base color, and gloss doesn't survive. Choose metal colors that read without reflections.

## Avoid

- Logos, brand colors, and brand shapes, including Gmail's envelope and Chrome's ball. A filter is a mail sorter, and a search is a magnifier.
- Letters or words, except the font type's single glyph
- Faces or characters
- Busy patterns, except where the pattern is the object, like a clapperboard's stripes or keyboard keys
- A second accent hue added only for decoration

## Lighting

The gallery shows each model unlit, with its lighting baked by Cycles. A soft sun comes from the upper left (three's `(-6, 7, 3)`), so camera-facing sides read light on the left and shaded on the right, and shadows fall to the right where the isometric camera sees them. A sky the color of the floor fills the shadows. The bake includes bounce light from the floor and between parts.

- **Floor match:** the lights are calibrated so the open floor bakes to the gallery background (`#eceee4`). Objects then sit on the page's flat floor without a seam. If you change the floor color or the lights, recalibrate until the `floor` value `build.py` prints matches its target.
- **Highlights:** they roll off above a linear value of 0.8 instead of clipping, so white faces toward the sun keep their form.
- **Floor shadows aren't baked.** The gallery casts them live as hard shadows from a directional light aimed along the same sun. The light is infinitely distant, so a model that lifts on hover keeps its baked shading, and its shadow slides across the floor without changing shape. Models cast shadows but never receive them, so the baked texture is all you see on an object. If you move the sun, change `SUN` in `build.py` and `SUN_DIR` in `../scene.ts` together.

## Files

- **Output:** `build.py` is the only source. It writes `<key>.glb`, one per `IconKind` in `../types.ts`. Each file holds the model, named for its type, with one baked 1024 px WebP texture.
- **Placement:** each model is centered on X and Z, with its base at y=0 in glTF's Y-up space.
- **Regenerate:** run `npm run gallery:models` in `worker/`, or pass type keys after `--` to rebuild only those types. Each model takes about 20 seconds to bake on an M4 GPU. Then run `npm run gallery:preview` to render `preview.jpg` from the exported files.
