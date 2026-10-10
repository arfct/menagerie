# Map pins with icons

_Plan 36. 2026-10-09. Built, for [issue #98](https://github.com/arfct/menagerie/issues/98). Siblings: [13](13-editors-and-renderers.md) (the map renderer and its modes), [18](18-type-catalog.md) (a type's icon and its schema.org parent), [20](20-tags-and-type-display.md) (icon previews in the interface), [28](28-renderer-harness.md) (renderers depend on nothing in the product)._

## Summary

Every pin on the map is the same green dot, so a collection of twenty places reads as twenty dots: a reader has to click each to learn which is the restaurant and which the park. This plan gives each pin a glyph that says what kind of thing it is, colored by family, so the map is scannable at a glance. The kind comes from what the place's own data already says (its schema.org type, Google's `primaryType`, its keywords) and falls back to the type catalog's icon for anything that is not a place; nothing new is stored and nothing new crosses from the product to the renderer.

## What a pin receives

In `many` mode the product hands the map `items`, each with `id`, `title`, `media_type`, `subtype`, and `body` (the JSON-LD bytes). A place saved through the Google resolver is `application/ld+json;Place` whose body carries `additionalType: <primaryType>` (`restaurant`, `coffee_shop`, `park`) and `keywords: [<types>]`; a place pasted or added by an agent may be typed `Restaurant` or `Park` directly. That is enough to pick a glyph in the renderer, so the host sends nothing extra, and a `one` drawing (a single place, or a GeoJSON file) reads the same fields from `body`. The renderer already imports `spec/catalog` (the card does), so schema.org ancestry comes from the catalog's `chain`, the same tree the interface uses for labels and icons.

## The kind of a pin

`pinKind(ld, ref)` in `renderers/src/pin-icons.js` answers one word, in this order, taking the first that maps:

1. **The schema.org type and its ancestors**, nearest first: `Restaurant` and `FastFoodRestaurant` are `restaurant`; `CafeOrCoffeeShop` is `cafe`; `Bar`, `BarOrPub`, `Brewery`, `Winery` are `bar`; `Bakery`, `IceCreamShop` are `bakery`; `GroceryStore` is `grocery`; `Store` (so `BookStore`) is `shop`; `Park`, `Playground` are `park`; `Beach` is `beach`; `Campground` is `camp`; `Mountain`, `Landform` are `trail`; `LodgingBusiness` (so `Hotel`, `Hostel`, `BedAndBreakfast`) is `hotel`; `Museum` is `museum`; `TouristAttraction`, `TouristDestination`, `LandmarksOrHistoricalBuildings` are `attraction`; `MovieTheater` is `theater`; `Stadium`, `SportsActivityLocation` are `stadium`; `AdministrativeArea` (so `City`, `Country`) is `city`; `Residence`, `Accommodation` are `home`. `Place` itself maps to nothing, so a Google place falls through to its own data.
2. **Google's `primaryType`** in `additionalType`, then each of **`keywords`** in order: the token's family by name (`*_restaurant`, `meal_takeaway`, `cafe`, `coffee_shop`, `bar`, `pub`, `wine_bar`, `brewery`, `night_club`, `bakery`, `ice_cream_shop`, `dessert_shop`, `grocery_store`, `supermarket`, `market`, `*_store`, `shopping_mall`, `park`, `national_park`, `garden`, `hiking_area`, `beach`, `campground`, `hotel`, `lodging`, `motel`, `hostel`, `museum`, `art_gallery`, `tourist_attraction`, `historical_landmark`, `monument`, `zoo`, `aquarium`, `amusement_park`, `movie_theater`, `performing_arts_theater`, `concert_hall`, `stadium`, `arena`, `golf_course`, `gym`, `fitness_center`, `spa`, `library`, `school`, `university`, `church`, `mosque`, `synagogue`, `hindu_temple`, `airport`, `*_station`, `bus_stop`, `ferry_terminal`, `hospital`, `pharmacy`, `doctor`, `locality`, `administrative_area_level_*`). A token nobody maps is skipped, so `point_of_interest` never hides the `cafe` after it.
3. **The catalog's icon for the type**, for anything with coordinates that is not a place: a product pin shows the tag, an event the star, a person the person, a recipe the fork and knife, and so on through the catalog's icon names (`tag`, `star`, `person`, `recipe`, `text`, `image`, `link`, `code`, `game`, `map`, `palette`, `marble`).
4. **`place`**, the location pin, when nothing above answered: a Place with no primary type, a GeoJSON feature with no `icon` property, a body that does not parse.

A GeoJSON feature may name its own `icon` (one of the kinds above) and `color`; those win, as `color` already did.

## Glyphs, shape, color

- **Glyphs** are Material Symbols Rounded, filled, weight 400, pulled by `renderers/pin-icons.mjs` into the committed `src/pin-icons.generated.js`, the way `worker/scripts/material-symbols.mjs` feeds the interface. The interface's weight-100 outlines are right at 24 px on paper and vanish at 13 px in white on a disc, so the pins use the filled cut of the same family; the names match the interface where both have one (`location_on`, `sell`, `star`, `person`, `restaurant`, `article`).
- **Shape**: a 26 px disc (drawn at 2× for retina) in the kind's color under a 2 px white ring, with the glyph in white at 15 px, centered. The three circle layers of today (halo, dot, focus ring) become one symbol layer for the pin and the same focus ring; the name label moves down to clear the larger pin. `icon-allow-overlap` is on, so a pin never disappears when two are close, as the dots never did.
- **Color** says the family, so a map reads at two distances: by color from afar, by glyph up close. Food and drink (`restaurant`, `cafe`, `bar`, `bakery`, `grocery`) are burnt orange `#c2410c`; shops violet `#6d28d9`; the outdoors (`park`, `trail`, `beach`, `camp`) green `#15803d`; lodging blue `#1d4ed8`; culture and leisure (`museum`, `attraction`, `theater`, `stadium`, `worship`, `school`) pink `#be185d`; getting there (`airport`, `transit`) slate `#475569`; health and fitness teal `#0f766e`; `city` and `home` stone `#44403c`; `place`, the fallback, keeps today's `#1f5a3f` so a map of untyped places looks as it did. Non-place kinds: `product` amber `#b45309`, `event` and `person` the culture pink, `recipe` the food orange, the rest stone. The same discs sit on the light and the dark basemap; the white ring separates them from either.
- **Hover** keeps the pointer cursor. **Selected** (the item the reader points at in the list, `focus(id)`) keeps the ring around the pin, now 17 px and in the pin's own color. The popup on click is unchanged.

## How it reaches the map

MapLibre draws a symbol layer from images registered with `map.addImage`. `pinImage(kind)` rasterizes one pin per kind on a canvas (`Path2D` from the glyph's path data, scaled from the 960-unit box) the first time a style loads and again after a theme swap, since `setStyle` drops images. The feature's `properties.icon` is the kind; the layer's `icon-image` reads it, and a kind with no image falls back to `place` so a stale feature never renders blank.

## Steps

1. `renderers/pin-icons.mjs` and the generated path data.
2. `renderers/src/pin-icons.js`: `pinKind`, `pinColor`, `KINDS`, `pinImage`; tests in `renderers/tests/pin-icons.test.mjs` for the kind choice (schema.org ancestry, Google tokens, the catalog fallback, the `place` default, a feature's own `icon`).
3. `renderers/src/map.js`: features carry `icon` and `color`; the symbol layer replaces the two circle layers; images register on every style load; the label offset and the focus ring grow.
4. Check in the page and in the frame (`?trust=frame`), light and dark.

## Not in this plan

Clustering close pins, a legend, per-collection pin colors, the interface's list rows showing the same place-kind glyph (they show the type's icon, `place`, today), and basemap tiles in development. A place's kind is read, never stored: if a later plan wants to filter a collection by kind, the catalog gets `FoodEstablishment` and friends as entries and the kind becomes a type.

## What the build settled

- **MapLibre 6 wants a resolver, not the event.** `styleimagemissing` fires after the library has already given up on an image, so adding one from that handler is too late and the warning prints anyway. `map.setMissingStyleImageResolver` is the supported hook: the pin is drawn and registered inside it, and the resolver survives a style swap because the map, not the style, keeps it.
- **A theme swap lost every pin, before this plan.** `map.setStyle(newStyle)` diffs by default: it kept the basemap, removed the pin source and layers the new style does not name, and never fired `style.load`, so the `once("style.load", layers)` that was meant to put them back never ran. The swap now passes `{ diff: false }`, which builds a whole style and fires the event; the pin images come back through the resolver.
- **The glyph set is its own file, not the interface's.** Weight-100 outlines at 15 px in white were unreadable on a disc, so the pins take the filled, rounded cut; `renderers/pin-icons.mjs` pulls them the way `worker/scripts/material-symbols.mjs` does and `src/pin-icons.generated.js` is committed, since nothing in `renderers/` should need the network at install.
- **Place kinds stay in the renderer.** `FoodEstablishment`, `Store`, and the rest are in the catalog's `parents` table already, so ancestry comes from `chain()`; no catalog entries were added, and nothing crosses from the product to the renderer that did not before (`items` carry `media_type` and `subtype` since plan 28).
- **Checked in the page and in the frame** (`?trust=frame` against this worktree's render origin), light and dark, with the focus ring from the list. The pins draw the same in both hosts; the frame's `many` box is short, which is its own matter.
- **A background tab never loads a map.** MapLibre schedules its style load on `requestAnimationFrame`, which a hidden tab never gets; the automation browser had to bring the tab to the front before anything appeared. Noted for whoever checks the map by script next.
