import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatClimb, formatDistance, formatDuration, formatPace, formatStats, geojsonOf, haversine, parseGpx, parseXml, statsOf, unitsFor } from "../src/gpx.js";

// The GPX reader (plans/42, 5): three fixtures, a hike with elevation and
// no times, a ride with timestamps in two segments, and waypoints only.
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}.gpx`, import.meta.url), "utf8");
const near = (actual, expected, tolerance, what) => assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

test("the scanner reads tags, attributes in either quote, entities, CDATA, comments, and namespaced names", () => {
  const doc = parseXml(`<?xml version="1.0"?><!-- c --><a x="1" y='two &amp; three'><b>hi &lt;there&gt; &#65;&#x42;</b><ns:c/><d><![CDATA[<raw>]]></d></a>`);
  const a = doc.children[0];
  assert.equal(a.tag, "a");
  assert.deepEqual(a.attrs, { x: "1", y: "two & three" });
  assert.deepEqual(a.children.map((c) => c.tag), ["b", "c", "d"]);
  assert.equal(a.children[0].text, "hi <there> AB");
  assert.equal(a.children[2].text, "<raw>");
});

test("a hike reads as one track with its name, elevation, and no times", () => {
  const gpx = parseGpx(fixture("hike"));
  assert.equal(gpx.name, "Dipsea & Steep Ravine loop");
  assert.equal(gpx.tracks.length, 1);
  assert.equal(gpx.tracks[0].segments.length, 1);
  const pts = gpx.tracks[0].segments[0];
  assert.equal(pts.length, 15);
  assert.deepEqual(pts[0], { lat: 37.894, lon: -122.636, ele: 120, time: null, name: null, desc: null });
  assert.equal(pts[6].ele, 330);
  assert.equal(gpx.routes.length, 0);
  assert.equal(gpx.waypoints.length, 0);
});

test("a hike's stats: distance from the haversine, climb and descent past the jitter threshold, no duration", () => {
  const s = statsOf(parseGpx(fixture("hike")));
  near(s.distance, 2900, 300, "distance");
  // 120 → 150 → 210 → 260 → 330 up, then 300 → 240 → 180 → 130 → 118 down; the 1 m wobbles are ignored.
  assert.equal(s.climb, 210);
  assert.equal(s.descent, 212);
  assert.equal(s.duration, null);
  assert.equal(s.pace, null);
  assert.equal(s.points, 15);
});

test("a ride with timestamps: two segments sum their durations and give a pace", () => {
  const gpx = parseGpx(fixture("ride"));
  assert.equal(gpx.name, "Morning ride");
  assert.equal(gpx.tracks[0].segments.length, 2);
  assert.equal(gpx.tracks[0].segments[0][0].time, Date.parse("2026-10-04T14:00:00Z"));
  const s = statsOf(gpx);
  // Five legs of 0.02° of latitude, about 2,224 m each.
  near(s.distance, 11119, 20, "distance");
  assert.equal(s.climb, 55);
  assert.equal(s.descent, 60);
  assert.equal(s.duration, 3000);
  near(s.pace, 270, 1, "pace");
});

test("waypoints only: points with names, no lines, no distance", () => {
  const gpx = parseGpx(fixture("waypoints"));
  assert.equal(gpx.name, "Water on the ridge");
  assert.equal(gpx.waypoints.length, 3);
  assert.equal(gpx.waypoints[0].name, "Rock Spring");
  assert.equal(gpx.waypoints[0].desc, "Spring-fed trough; filter it.");
  assert.equal(gpx.waypoints[0].ele, 700);
  assert.equal(gpx.waypoints[1].desc, "Tap by the ranger station");
  assert.equal(gpx.waypoints[2].name, null);
  const s = statsOf(gpx);
  assert.deepEqual(s, { distance: 0, climb: 0, descent: 0, duration: null, pace: null, points: 0 });
  assert.equal(formatStats(s), "");
});

test("GeoJSON: a LineString per single-segment track and route, a MultiLineString for a track in segments, a Point per waypoint, extra properties on each", () => {
  const hike = geojsonOf(parseGpx(fixture("hike")), { entity_id: "e1" });
  assert.equal(hike.type, "FeatureCollection");
  assert.equal(hike.features.length, 1);
  assert.equal(hike.features[0].geometry.type, "LineString");
  assert.deepEqual(hike.features[0].geometry.coordinates[0], [-122.636, 37.894, 120]);
  assert.equal(hike.features[0].properties.name, "Dipsea & Steep Ravine loop");
  assert.equal(hike.features[0].properties.entity_id, "e1");

  const ride = geojsonOf(parseGpx(fixture("ride")));
  assert.equal(ride.features[0].geometry.type, "MultiLineString");
  assert.equal(ride.features[0].geometry.coordinates.length, 2);

  const wpts = geojsonOf(parseGpx(fixture("waypoints")));
  assert.deepEqual(wpts.features.map((f) => f.geometry.type), ["Point", "Point", "Point"]);
  assert.deepEqual(wpts.features[0].geometry.coordinates, [-122.596, 37.924, 700]);
  assert.deepEqual(wpts.features[1].geometry.coordinates, [-122.623, 37.908]);
  assert.equal(wpts.features[0].properties.address, "Spring-fed trough; filter it.");

  const rte = geojsonOf(parseGpx(`<gpx><rte><name>To the pier</name><rtept lat="1" lon="2"/><rtept lat="1.1" lon="2"/></rte></gpx>`));
  assert.equal(rte.features[0].geometry.type, "LineString");
  assert.equal(rte.features[0].properties.name, "To the pier");
  assert.equal(rte.features[0].properties.kind, "route");
});

test("points without coordinates, and text that is not GPX, are dropped", () => {
  assert.equal(parseGpx("{}"), null);
  assert.equal(parseGpx("<kml></kml>"), null);
  assert.equal(parseGpx(null), null);
  const gpx = parseGpx(`<gpx><trk><trkseg><trkpt lat="x" lon="1"/><trkpt lat="91" lon="1"/><trkpt lat="1" lon="1"/></trkseg></trk><wpt lon="3"/></gpx>`);
  assert.equal(gpx.tracks[0].segments[0].length, 1);
  assert.equal(gpx.waypoints.length, 0);
  assert.equal(gpx.name, null);
});

test("haversine: a degree of latitude is about 111 km, and a point is no distance from itself", () => {
  near(haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }), 111195, 5, "degree");
  assert.equal(haversine({ lat: 37.9, lon: -122.6 }, { lat: 37.9, lon: -122.6 }), 0);
});

test("formatters: metric by default, miles and feet for en-US readers only", () => {
  assert.equal(unitsFor("en-US"), "mi");
  assert.equal(unitsFor("en-us"), "mi");
  assert.equal(unitsFor("en-GB"), "km");
  assert.equal(unitsFor("fr"), "km");
  assert.equal(unitsFor(undefined), "km");
  assert.equal(formatDistance(850), "850 m");
  assert.equal(formatDistance(12400), "12.4 km");
  assert.equal(formatDistance(123456), "123 km");
  assert.equal(formatDistance(12400, "mi"), "7.7 mi");
  assert.equal(formatClimb(640), "640 m");
  assert.equal(formatClimb(640, "mi"), "2,100 ft");
  assert.equal(formatDuration(48 * 60), "48 min");
  assert.equal(formatDuration(3 * 3600 + 10 * 60), "3 h 10");
  assert.equal(formatDuration(3600 + 5 * 60 + 20), "1 h 05");
  assert.equal(formatPace(312), "5:12 /km");
  assert.equal(formatPace(312, "mi"), "8:22 /mi");
  assert.equal(formatStats({ distance: 12400, climb: 640, descent: 600, duration: 3 * 3600 + 10 * 60, pace: 11400 / 12.4 }), "12.4 km · 640 m up · 3 h 10 · 15:19 /km");
  assert.equal(formatStats({ distance: 2900, climb: 209, descent: 212, duration: null, pace: null }), "2.9 km · 209 m up");
  assert.equal(formatStats({ distance: 2900, climb: 0.4, descent: 0, duration: null, pace: null }), "2.9 km");
});

test("the registry sends a GPX to the map, in one and many, with the Map view's word", async () => {
  const { lookup } = await import("../src/registry.js");
  const registry = JSON.parse(readFileSync(new URL("../renderers.json", import.meta.url), "utf8"));
  const e = lookup(registry, "application/gpx+xml");
  assert.equal(e.matched, "application/gpx+xml");
  assert.equal(e.script, "/r/map.js");
  assert.equal(e.trust, "page");
  assert.deepEqual(e.modes, ["one", "many"]);
  assert.deepEqual(e.many, { label: "Map", icon: "map" });
});
