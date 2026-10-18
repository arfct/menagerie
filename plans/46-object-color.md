# Color as place: a spectrum for the Gallery's objects

_Plan 46. 2026-10-17. Prototyped; direction chosen, solid color with a white reveal on hover. Adopted 2026-10-18 for the Gallery (signed in and on the about page): `color=accent`, `span=wheel`, `axes=two`, each accent taking its seat's hue in a wheel around the mark, with the Gallery's own spacing, origin, labels, and dimming. Siblings: [05](05-brand-and-positioning.md) (visual rules), [11](11-brand-and-shell.md) (the signed-in Gallery), `worker/app/lib/gallery/models/STYLE.md` (how the objects are made), `worker/app/lib/gallery/scene.ts` (how they are shown)._

## Summary

The Gallery's miniatures follow one color rule today: every object is warm stone, except for its type's accent, and "the accent is the type." Tony Cragg's floor pieces from the late 1970s, such as *Spectrum*, suggest a different rule. In those works, found plastic fragments, each a single molded color, are sorted into a gradient across the floor, so each object's color comes from where it lies. This plan asks whether the Gallery's objects can take their color from their place in the field, and how. The answer is yes, cheaply: the accent pixels can be recolored at render time, first by matching their hue in the existing textures, then properly with a mask baked beside the texture. The open questions are aesthetic and about meaning, and an experiment on `/lab/gallery` settles them faster than argument.

## What to take from Cragg

What carries over to our objects:

- **One color per object.** Each fragment is a single molded color, through and through. Its color is its material, not a painted detail.
- **The arrangement is the image.** Sorted by hue, the fragments stop reading one by one and become marks in a color field. The objects recede and the gradient leads.
- **Even scatter, wide scale.** Pieces from a bottle cap to a crate keep a similar spacing, so density stays even while sizes vary.
- **Matte, used plastic.** Sun-faded, slightly dusty, no gloss. This matches our baked matte resin.
- **A slow gradient.** Hue moves gradually along the long axis, warm at one end and cool at the other. It never jumps.

What doesn't carry over: Cragg's objects are anonymous. Ours each stand for a type, and a person has to name it from across the room. So color can lead only where the shape still carries the type. `STYLE.md` already puts silhouette first, so that holds.

## The tension

`STYLE.md` says "color carries meaning or is absent," and makes the meaning type. Color by place gives color a different meaning: where the object sits in the field. Both can't hold in the same view. So each view chooses one, and this plan names which:

| View | Color means | Why |
|---|---|---|
| Signed-out homepage tour | Place (proposed) | A first look: the field is the impression, and the labels name the types |
| Signed-in Gallery, lit types | Type (unchanged) | Wayfinding: a person learns that place is red and book is blue |
| Signed-in Gallery, dimmed types | Neither | Already faded toward the floor |
| `/lab/gallery` | Switchable | The experiment |

## Options

**A. Accent by place.** Bodies stay stone, and only the accent takes the field's hue at the object's seat. This is the smallest change and keeps the set's restraint: 10 to 25 percent of each object is colored, and the whole floor reads as a spectrum of small notes.

**B. Whole object by place.** The accent takes the full hue, and the stone body takes a light tint of it, so each object reads as one material, like Cragg's plastic. This is stronger and more literal, and it's closest to the reference photograph. It risks the set looking like toys, which `STYLE.md` warns against, so the body tint needs to stay low (about 8 to 15 percent).

**C. A type spectrum.** Keep every type's own accent, and lay the types out in hue order, so the grid itself is a spectrum. This needs no shader work and color still means type. It's the most faithful to Cragg's method (sorting what exists by its color) and the least to his look (the hues are a fixed set, with gaps).

**D. Collections as spectra (later).** A person's own things, scattered on the floor and sorted by color, like a Cragg made of their saves. This depends on objects for individual things, not only for types, and isn't part of this plan.

Recommendation: try A and B in the lab with C's ordering available as a switch, and decide from screenshots. My guess is A for the homepage, because it keeps the set's restraint, with B's body tint as a hover state.

## The field

- **Perceptual steps.** Generate hues in OKLCH, holding lightness and chroma fixed per role and turning only hue, so no stretch of the gradient looks brighter or muddier than another. Tailwind's 500 step is close to L 0.64, C 0.2; start there and check contrast on `#eceee4` and on the dark surface.
- **Which way it runs.** In the grid, along depth: warm far, cool near, as in the photograph, so the gradient runs up the screen. On the phyllotaxis spiral, by angle around the mark, which makes a color wheel. In the infinite layout, along the scroll, with hue wrapping around the wheel so the field never ends on a seam.
- **Fixed to the seat, not the screen.** An object keeps its color as the camera moves or the field scrolls. Cragg's fragments don't change color when you walk around them.
- **Span.** A full wheel reads as a rainbow. A warm-to-cool half wheel (red through blue, as in the photograph) reads as a deliberate gradient. Try both.
- **The palette type** tints like the rest, its dabs as its accent, and shows its own several hues on hover: its subject is color.
- **The terminal's lit prompt** keeps its green glow: it's light, not paint.

## How to recolor baked models

Each model ships with one baked texture holding both its colors and its lighting, drawn unlit (`MeshBasicMaterial`). So recoloring means changing the right pixels, while keeping the light the bake put on them.

**Step 1: hue key (prototype, no rebake).** In the fragment shader, the same `onBeforeCompile` hook that `dim()` uses: convert the baked color to OKLCH. Pixels whose hue lies within about 25° of the type's accent, with chroma above the stone neutrals' (stone stays below about 0.02), are accent. Rotate their hue to the field's, keep their lightness (which holds the baked shading), and feather the edge by chroma. This works on today's files.
- Limits: anti-aliased seams between accent and stone may fringe, and warm stone could brush the red and orange keys. Bounce light that tinted nearby stone stays the old hue.

**Step 2: baked mask (the real version).** `build.py` bakes a second pass, with accent materials as white emission and everything else black, into the alpha channel of the same WebP. That adds no file and almost no size. The shader then recolors by mask, and takes the shading as the baked color divided by the type's known accent color. That's exact for direct and ambient light.
- For option B, a second mask level marks the body, or the body is everything the mask leaves out.
- During the light bake, set accents to a neutral gray, so the bounce they throw onto nearby stone takes the new hue at render time instead of the old one. That's optional, and worth judging from screenshots.

**Per seat, not per type.** In the infinite layout one type sits in many seats, each with its own hue. Each seat gets its own material instance with a `uTint` uniform, sharing the shader program. The reflection clone shares its seat's material, so it matches.

## Rules to settle

1. Which views use color by place. The table in "The tension" is the proposal.
2. Accent only, or accent plus body tint (A or B).
3. The span (full wheel or warm-to-cool), and the axis per layout.
4. OKLCH lightness and chroma for accent and body, in the light and dark themes.
5. Whether hover deepens the tint, as the one interaction that touches color.
6. If adopted: `STYLE.md` gains a section saying an accent is drawn in the type's token by default and in the field's hue where the view says so, and `build.py`'s accent tokens stay the source of the default.

## Steelman: keep type accents everywhere

Accents that always mean type are learnable. After a week, a person sees red and thinks "place" before reading anything, and the Gallery doubles as a legend for the rest of the product's type colors. A spectrum spends that learning on an impression. It's also a second color system to maintain beside the tokens. If the homepage tour is only ever seen once per person, the impression may be worth more than the legend, which is why the proposal limits color by place to the signed-out tour.

## The experiment

On `/lab/gallery`, add a color switcher beside the layout switcher (`?color=type|accent|object` and `?order=rank|hue`):

1. Hue-key recoloring (step 1) behind `accent` and `object`, with the field's span as a second switch.
2. Screenshots of each mode in each layout, light and dark, at desktop and phone sizes, committed under `plans/images/46/`.
3. Decide the rules above from the screenshots, then do step 2 (the baked mask) only for the mode chosen.

Step 1 is about a day, including the switcher and screenshots. Step 2 is about a day, plus a rebake of every model (about 20 seconds each).

## What the experiment showed

The prototype is on `/lab/gallery`, with `?color=type|accent|object|solid`, `?span=warm|wheel`, `?order=rank|hue`, and `?fill=on|off` (the code is `worker/app/lib/gallery/tint.ts`, wired in `scene.ts`).

- **The hue key works on today's bakes.** Accents turn cleanly, with no fringe at their seams with the stone, so the baked mask (step 2) isn't needed to try any mode. It still is for exactness before shipping, since warm stone near the red and amber keys could catch.
- **Accent only (A) is too quiet.** At gallery size, 10 to 25 percent of each object can't carry a field; the floor reads as stone with scattered notes.
- **A light body tint (B) reads as pastel**, which is close to the toy look `STYLE.md` warns against. Dark parts had to be held neutral, or they went muddy.
- **Solid color is the direction.** Every part takes the seat's hue as a mid-tone plastic, with lightness scaled from the bake so the light and shade still model each form and the accent a step deeper so the focal detail reads. Hovering an object crossfades it to the white model, so a person can see what each thing is, and the field holds until then. This is the closest to Cragg: one color per object, the arrangement as the image.
- **The field needs density.** Seventeen objects can't show a gradient, so the grid repeats its sequence outward to the view's edges, framed on the core grid; the core's seats set the field's ends, and the repeats beyond hold the end hues. In the infinite layout, the hues repeat a whole number of times per period, so one view spans red to blue and the wrap shows no seam.
- **Kept as they are:** the very dark parts, which stay near black at any hue.
- **The palette tints too.** Its accent is its paint dabs, in every hue, so for it any chromatic texel counts as accent, with its light read against a mid gray: the board takes the seat's paint and the dabs a deeper step of it, at varied lightness like tonal dabs. Hovered, it shows its own colored dabs, since its subject is color.
- **Painted, not tinted.** The first solid mode set a fixed mid-tone chroma, which read as pale. Now each part is painted: the bake's light is the baked color over the paint it was baked from (stone-100 for the body, the type's token for the accent), and the new paint takes that light. A part keeps its paint's full saturation in light and in shade, and dark parts stay darker in the same paint.
- **The paints are Quantum's Euclid palette** (arfct/quantum, `palette/euclid-palette.json`): each chromatic family's natural step, the one nearest its gamut cusp, spaced evenly along the field in spectrum order and blended in OKLab between neighbours. Warm runs red-600 through orange, amber, yellow, lime, green, emerald, teal, cyan, and sky to blue-750; the wheel goes on through indigo, violet, purple, fuchsia, pink, and rose. Chartreuse and slate are too gray to read as paint and are left out. Yellow-200 and lime-150 are Euclid's most saturated steps for those hues, and still read lighter than their neighbours.
- **Muted and matte, like used plastic.** The models carry no live light, so there is no material to switch to matte; the bake already holds diffuse light only. The look comes from the paint instead: each Euclid paint keeps 80 percent of its chroma and lifts 4 percent toward white, as plastic left in the sun fades, and a chalky white of up to 7 percent rises where the baked light is strongest, as a dusty surface scatters light. The hue stays.
- **Two axes, not one gradient** (`?axes=two`). A field whose hue follows one slant is still one gradient, turned. On the grid and spiral, the hue turns with the direction from the floor's center, measured on screen and clockwise from straight up: a color wheel laid on the floor. In the infinite field a direction would break at the wrap, so two gradients cross, down the rows and across them, each a whole number of times per period; their mean is stretched so red and blue get regions of their own rather than crowding to the middle of the span. The field is diamonds of color, and the wrap shows no seam.
- **No type within two seats of a copy of itself.** The infinite field and the grid's fill deal types rather than shuffle them: each seat takes the least-used type that no seat within two holds (hex distance on the infinite field's offset rows, counted across the wrap so it holds while scrolling; across or diagonally on the grid, whose own seventeen keep their order). Copies three apart need only seven types on hex rows and nine on a square grid, so with seventeen it never fails; a check over five field sizes found no near copies, and every type within one of equally common.
- **The infinite field packs closer** in the lab, at 70 percent of the homepage's spacing, with each object keeping its size.
- **Hover crossfades to the accent variant:** the white model with its accent in the seat's paint, rather than its type's own color, so the field's color stays with the object as it lifts.

Next: settle the rules above for solid mode (which views, the span, dark-theme values), then bake the accent mask, and decide whether the signed-out homepage takes it.

## Reopens when

- The objects start standing for individual things, not only types (option D).
- People say on the homepage that they can't tell the types apart.
