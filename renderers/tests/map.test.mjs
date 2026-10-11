import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HIT_RADIUS, ROUTE_COLORS, boundsOf, cooperative, gpxFeatures, isGpx, nearest, validLine } from "../src/map.js";

// Plans/34: an inline map on a touch screen must not swallow the one-finger
// swipe that scrolls the page; a full-page map, or a mouse, keeps plain gestures.
test("cooperative gestures only for an inline map on a touch screen", () => {
  assert.equal(cooperative({ display: "inline" }, true), true);
  assert.equal(cooperative({ display: "inline" }, false), false);
  assert.equal(cooperative({ display: "full" }, true), false);
  assert.equal(cooperative({}, true), false);
});

test("a pin's tap target is at least a finger wide", () => {
  assert.ok(HIT_RADIUS * 2 >= 44);
});

test("a tap among close pins picks the nearest", () => {
  const pin = (name, x, y) => ({ geometry: { type: "Point", coordinates: [x, y] }, properties: { name } });
  const project = ([x, y]) => ({ x, y });
  const a = pin("a", 0, 0);
  const b = pin("b", 10, 0);
  const c = pin("c", 30, 0);
  assert.equal(nearest([a, b, c], { x: 7, y: 1 }, project), b);
  assert.equal(nearest([a, b, c], { x: 2, y: 0 }, project), a);
  assert.equal(nearest([], { x: 0, y: 0 }, project), null);
});

// Plans/42, 5: a GPX body on the map is its lines plus waypoint pins, in
// `one` and among a collection's items; places and GeoJSON read as before.
test("a GPX body is known by its type, or by its first tag when an item has no type", () => {
  assert.equal(isGpx("application/gpx+xml", ""), true);
  assert.equal(isGpx(undefined, '<?xml version="1.0"?>\n<gpx version="1.1"></gpx>'), true);
  assert.equal(isGpx(null, "<gpx>"), true);
  assert.equal(isGpx("application/ld+json", '{"@type":"Place"}'), false);
  assert.equal(isGpx(undefined, "<kml></kml>"), false);
});

test("a GPX body becomes colored lines carrying the item's id and its stats, and waypoints become pins", () => {
  const body = readFileSync(new URL("./fixtures/ride.gpx", import.meta.url), "utf8");
  const g = gpxFeatures(body, "e7", "Ride", 1, "km");
  assert.equal(g.lines.length, 1);
  assert.equal(g.lines[0].properties.entity_id, "e7");
  assert.equal(g.lines[0].properties.name, "Morning ride");
  assert.equal(g.lines[0].properties.color, ROUTE_COLORS[1]);
  assert.match(g.lines[0].properties.stats, /^11\.1 km · 55 m up · 50 min · 4:30 \/km$/);
  assert.equal(g.pins.length, 0);
  assert.equal(g.gpx.name, "Morning ride");
  const w = gpxFeatures(readFileSync(new URL("./fixtures/waypoints.gpx", import.meta.url), "utf8"), "e8", "Water", 0, "km");
  assert.equal(w.lines.length, 0);
  assert.equal(w.pins.length, 3);
  assert.deepEqual(w.pins[0].geometry.coordinates, [-122.596, 37.924]);
  assert.equal(w.pins[0].properties.icon, "pin:place");
  assert.equal(w.pins[0].properties.entity_id, "e8");
  assert.equal(w.pins[2].properties.name, "Water");
  assert.equal(gpxFeatures('{"@type":"Place"}', "e9", null, 0, "km").gpx, null);
});

test("the frame takes in every pin and every point of every line", () => {
  const pin = (x, y) => ({ geometry: { type: "Point", coordinates: [x, y] } });
  const line = (...c) => ({ geometry: { type: "LineString", coordinates: c } });
  const multi = (...segs) => ({ geometry: { type: "MultiLineString", coordinates: segs } });
  assert.deepEqual(boundsOf([pin(1, 2)], []), [[1, 2], [1, 2]]);
  assert.deepEqual(boundsOf([pin(1, 2)], [line([-3, 0], [0, 5])]), [[-3, 0], [1, 5]]);
  assert.deepEqual(boundsOf([], [multi([[0, 0], [1, 1]], [[-2, 3], [4, -1]])]), [[-2, -1], [4, 3]]);
  assert.equal(boundsOf([], []), null);
});

test("a line draws only with two finite points somewhere in it", () => {
  assert.equal(validLine({ geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] } }), true);
  assert.equal(validLine({ geometry: { type: "LineString", coordinates: [[0, 0]] } }), false);
  assert.equal(validLine({ geometry: { type: "MultiLineString", coordinates: [[[0, 0]], [[1, 1], [2, 2]]] } }), true);
  assert.equal(validLine({ geometry: { type: "Point", coordinates: [0, 0] } }), false);
});
