import { test } from "node:test";
import assert from "node:assert/strict";
import { googleCssUrl, googleFamily, metaLine, parse, siteLine } from "../src/typeface.js";
import { geoOf, isRoute, isoSeconds, metersOf, parseRoute, routePoint, siteOf, statsLine } from "../src/route.js";

// Typefaces and routes as links (plans/43, 5): what the renderers read from
// a Typeface and a Route body, and what the map takes from a route.

const typeface = (body) => ({ media_type: "application/ld+json", subtype: "Typeface", body: JSON.stringify(body) });
const route = (body) => ({ media_type: "application/ld+json", subtype: "Route", body: JSON.stringify(body) });

test("a Google Fonts specimen names its family, and its stylesheet loads from googleapis", () => {
  assert.equal(googleFamily("https://fonts.google.com/specimen/Instrument+Sans"), "Instrument Sans");
  assert.equal(googleFamily("https://fonts.google.com/specimen/Noto+Sans+JP/about?query=noto"), "Noto Sans JP");
  assert.equal(googleFamily("https://klim.co.nz/retail-fonts/soehne/"), null);
  assert.equal(googleFamily("not a url"), null);
  assert.equal(googleCssUrl("Instrument Sans"), "https://fonts.googleapis.com/css2?family=Instrument+Sans&display=swap");
});

test("a Typeface reads its foundry, library, class, and styles", () => {
  const google = parse(typeface({ "@type": "Typeface", name: "Instrument Sans", url: "https://fonts.google.com/specimen/Instrument+Sans", creator: [{ "@type": "Person", name: "Rodrigo Fuenzalida" }, { "@type": "Person", name: "Jordan Egstad" }], publisher: { "@type": "Organization", name: "Google Fonts" }, typefaceClassification: "SansSerif", styleCount: 8 }));
  assert.equal(google.google, "Instrument Sans");
  assert.equal(siteLine(google), "Rodrigo Fuenzalida, Jordan Egstad · Google Fonts");
  assert.equal(metaLine(google), "Sans serif · 8 styles");
  const foundry = parse(typeface({ "@type": "Typeface", name: "Söhne", url: "https://klim.co.nz/retail-fonts/soehne/", creator: { "@type": "Organization", name: "Klim Type Foundry" }, image: "https://klim.co.nz/og/soehne.png", typefaceClassification: "artifact:SansSerif" }));
  assert.equal(foundry.google, null);
  assert.equal(foundry.image, "https://klim.co.nz/og/soehne.png");
  assert.equal(siteLine(foundry), "Klim Type Foundry");
  assert.equal(metaLine(foundry), "Sans serif");
  assert.equal(parse({ body: "{" }), null);
});

test("a Route reads its stats, its site, and its place", () => {
  const r = parseRoute(route({ "@type": "Route", name: "East Peak loop", url: "https://www.alltrails.com/trail/us/california/east-peak-loop", activity: "hike", distance: "12.4 km", elevationGain: { "@type": "QuantitativeValue", value: 640, unitCode: "MTR" }, duration: "PT3H10M", contentLocation: { "@type": "Place", geo: { "@type": "GeoCoordinates", latitude: 37.93, longitude: -122.58 } } }));
  assert.equal(r.site, "AllTrails");
  assert.equal(statsLine(r), "12.4 km · 640 m up · 3 h 10 · hike");
  assert.equal(statsLine(r, "mi"), "12.4 km · 2,100 ft up · 3 h 10 · hike");
  assert.deepEqual(r.geo, { lat: 37.93, lng: -122.58 });
  assert.equal(siteOf("https://www.komoot.com/tour/123"), "Komoot");
  assert.equal(siteOf("https://example.org/x"), "example.org");
  assert.equal(isoSeconds("PT1H5M"), 3900);
  assert.equal(isoSeconds("P1D"), 86400);
  assert.equal(isoSeconds("3 hours"), null);
  assert.equal(metersOf({ value: 1000, unitCode: "FOT" }), 304.8);
  assert.equal(metersOf({ value: "x" }), null);
  assert.equal(geoOf({ contentLocation: { geo: { latitude: 99, longitude: 0 } } }), null);
});

test("a route with a place is a pin on a collection's map; one without is not", () => {
  const item = { id: "e1", ...route({ "@type": "Route", name: "Hawk Hill", url: "https://www.strava.com/segments/229781", activity: "ride", distance: "2.4 km", contentLocation: { "@type": "Place", geo: { latitude: 37.83, longitude: -122.49 } } }) };
  assert.deepEqual(routePoint(item), { lat: 37.83, lng: -122.49, name: "Hawk Hill", stats: "2.4 km · ride" });
  assert.equal(routePoint(route({ "@type": "Route", name: "Thin", url: "https://www.komoot.com/tour/1" })), null);
  assert.equal(isRoute(item), true);
  assert.equal(isRoute({ media_type: "application/ld+json", body: JSON.stringify({ "@type": "artifact:Route" }) }), true);
  assert.equal(isRoute({ media_type: "application/ld+json", subtype: "Place", body: JSON.stringify({ "@type": "Place" }) }), false);
  assert.equal(isRoute({ media_type: "application/gpx+xml", body: "<gpx/>" }), false);
});
