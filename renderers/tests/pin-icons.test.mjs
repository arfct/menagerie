import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, pinColor, pinKind } from "../src/pin-icons.js";
import { PATHS } from "../src/pin-icons.generated.js";

const LD = "application/ld+json";
const place = (extra) => ({ "@type": "Place", name: "x", ...extra });

test("a schema.org type picks its kind through its ancestors", () => {
  assert.equal(pinKind({ "@type": "Restaurant" }, { media_type: LD, subtype: "Restaurant" }), "restaurant");
  assert.equal(pinKind({ "@type": "CafeOrCoffeeShop" }, { media_type: LD, subtype: "CafeOrCoffeeShop" }), "cafe");
  // BookStore is a Store; Hotel is a LodgingBusiness; Playground is a Park's sibling under CivicStructure.
  assert.equal(pinKind({ "@type": "BookStore" }, { media_type: LD, subtype: "BookStore" }), "shop");
  assert.equal(pinKind({ "@type": "Hotel" }, { media_type: LD, subtype: "Hotel" }), "hotel");
  assert.equal(pinKind({ "@type": "Park" }, { media_type: LD, subtype: "Park" }), "park");
  // The body's own @type counts when the stored subtype is the parent.
  assert.equal(pinKind({ "@type": "Museum" }, { media_type: LD, subtype: "Place" }), "museum");
});

test("a Google place reads its primary type, then its keywords", () => {
  assert.equal(pinKind(place({ additionalType: "coffee_shop" }), { media_type: LD, subtype: "Place" }), "cafe");
  assert.equal(pinKind(place({ additionalType: "ramen_restaurant" }), { media_type: LD, subtype: "Place" }), "restaurant");
  assert.equal(pinKind(place({ additionalType: "clothing_store" }), { media_type: LD, subtype: "Place" }), "shop");
  assert.equal(pinKind(place({ additionalType: "national_park" }), { media_type: LD, subtype: "Place" }), "park");
  assert.equal(pinKind(place({ additionalType: "subway_station" }), { media_type: LD, subtype: "Place" }), "transit");
  // An unmapped primary type falls through to the keywords; point_of_interest never hides the bar after it.
  assert.equal(pinKind(place({ additionalType: "food", keywords: ["point_of_interest", "bar"] }), { media_type: LD, subtype: "Place" }), "bar");
  assert.equal(pinKind(place({ additionalType: ["lodging"] }), { media_type: LD, subtype: "Place" }), "hotel");
});

test("a plain place is the location pin; a thing that is not a place takes the catalog's icon", () => {
  assert.equal(pinKind(place({}), { media_type: LD, subtype: "Place" }), "place");
  assert.equal(pinKind(place({ additionalType: "unheard_of" }), { media_type: LD, subtype: "Place" }), "place");
  assert.equal(pinKind(null, { media_type: LD, subtype: "Place" }), "place");
  assert.equal(pinKind({ "@type": "Product" }, { media_type: LD, subtype: "Product" }), "product");
  assert.equal(pinKind({ "@type": "MusicEvent" }, { media_type: LD, subtype: "MusicEvent" }), "event");
  assert.equal(pinKind({ "@type": "Person" }, { media_type: LD, subtype: "Person" }), "person");
  assert.equal(pinKind(null, { media_type: "text/markdown", subtype: null }), "text");
  assert.equal(pinKind(null, { media_type: "application/geo+json", subtype: null }), "place");
});

test("every kind has a glyph and a color", () => {
  for (const k of KINDS) {
    assert.ok(PATHS[k], `${k} has no path`);
    assert.match(pinColor(k), /^#[0-9a-f]{6}$/);
  }
  assert.equal(pinColor("nonsense"), pinColor("place"));
});
