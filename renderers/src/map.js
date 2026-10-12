// Map renderer: one Place (a pin), a GeoJSON FeatureCollection, a GPX route
// (its lines, its waypoints as pins, and a stats line under the map), or,
// in many mode, every Place and every route in a collection on one map: a
// GPX track as its line, a Route kept as a link (plans/43) as a pin where
// its page puts it. One such Route alone draws as its card (./route.js).
// MapLibre GL over Protomaps vector tiles served from the render origin's
// /tiles route (decision: MapLibre plus Protomaps on R2, plans/07). Without
// tiles the pins and lines still show over a plain background, and a note
// says so. MapLibre 6 ships an ES module with named exports only, no default.
import * as maplibregl from "maplibre-gl";
import MAPLIBRE_CSS from "./generated/maplibre-css.js";
import { el, ensureStyle, isDark } from "./el.js";
import { formatStats, geojsonOf, parseGpx, statsOf, unitsFor } from "./gpx.js";
import { defineRenderer } from "./harness.js";
import { KINDS, PIN_SIZE, pinColor, pinImage, pinKind } from "./pin-icons.js";
import { drawRouteOne, drawRoutePreview, isRoute, routePoint } from "./route.js";

// Controls and the note keep out of each other's way and out of the host's
// corner (plans/34): zoom at the bottom right above the attribution, the
// note at the top left, and the top right free for the pane's own button.
// On a touch screen the zoom buttons grow to a finger's width. A route's
// stats sit in a strip under the canvas, inside the same box.
const CSS = `
.r-map { position: relative; width: 100%; height: 100%; min-height: 240px; }
.r-map .canvas { position: absolute; inset: 0; }
.r-map .note { position: absolute; left: 8px; top: 8px; right: 64px; width: fit-content; font: 12px system-ui; background: rgba(255,255,255,.85); color: #111; padding: 4px 8px; border-radius: 6px; display: none; }
.r-map .popup strong { display: block; } .r-map .popup .address { color: #666; }
.r-map .maplibregl-popup-content { font: 14px/1.3 system-ui; max-width: min(260px, 70vw); }
.r-map .stats { position: absolute; left: 0; right: 0; bottom: 0; height: 30px; display: none; align-items: center; padding: 0 12px; font: 13px system-ui; color: #1c1917; background: #fafaf9; border-top: 1px solid rgba(0,0,0,.08); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r-map.routed .canvas { bottom: 30px; } .r-map.routed .stats { display: flex; }
.r-map.dark .stats { color: #f5f5f4; background: #1c1917; border-top-color: rgba(255,255,255,.1); }
@media (pointer: coarse) { .r-map .maplibregl-ctrl-group button { width: 44px; height: 44px; } }
`;

/** Half the width of a finger: the radius, in CSS pixels, a tap may land from a pin and still hit it (44 px targets). */
export const HIT_RADIUS = 22;

/**
 * Whether the map should ask for two fingers to pan and a modifier to
 * wheel-zoom (MapLibre's cooperative gestures). Only inline on a touch
 * screen: there the map sits in a page the reader scrolls with one finger,
 * and a map that swallows that swipe traps the page. A full-page map, or
 * one driven by a mouse (the side pane on a desk, where the wheel zooming
 * is the point), keeps plain gestures.
 */
export function cooperative(params, coarse) {
  return params.display === "inline" && coarse;
}

/** Of the features under a tap, the one nearest the point, so a cluster of close pins picks what the finger meant. */
export function nearest(features, point, project) {
  let best = null;
  let bestD = Infinity;
  for (const f of features) {
    const p = project(f.geometry.coordinates);
    const d = (p.x - point.x) ** 2 + (p.y - point.y) ** 2;
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

/** The image id for a pin: its kind, and a feature's own color when it names one (plans/36). Prefixed so the basemap's sprite never answers for it. */
const pinId = (kind, color) => `pin:${kind}${color ? `#${color.replace(/^#/, "")}` : ""}`;

/** A Place body as a pin, or null when it has no coordinates. */
function placeFeature(body, ref, id, title) {
  try {
    const ld = JSON.parse(body);
    const lat = Number(ld.geo?.latitude);
    const lng = Number(ld.geo?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const kind = pinKind(ld, ref);
    return { type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { name: ld.name ?? title ?? "Place", address: typeof ld.address === "string" ? ld.address : ld.address?.streetAddress, entity_id: id, icon: pinId(kind), color: pinColor(kind) } };
  } catch {
    return null;
  }
}

/** A GeoJSON feature keeps its own `icon` when it names a kind, and its own `color`. */
function geoFeature(f) {
  const p = f.properties ?? {};
  const kind = KINDS.includes(p.icon) ? p.icon : "place";
  const color = typeof p.color === "string" && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : null;
  return { ...f, properties: { ...p, icon: pinId(kind, color), color: color ?? pinColor(kind) } };
}

/** Whether a body is a GPX document: by its media type, or by its first tag when an item carries no type. */
export function isGpx(mediaType, body) {
  return mediaType === "application/gpx+xml" || (typeof body === "string" && /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<gpx[\s>]/i.test(body));
}

/** Route lines take turns through these, so a trip's hikes tell apart on one map (plans/42, 5). Each reads on the light and the dark basemap. */
export const ROUTE_COLORS = ["#dc2626", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2"];

/**
 * A GPX body as what the map draws: `lines` (a feature per track and
 * route, named, colored by `index`, carrying the item's id and its stats
 * line for the popup), `pins` (its waypoints), and the parsed `gpx` for
 * the stats strip. Empty when the body is not GPX.
 */
export function gpxFeatures(body, id, title, index, units) {
  const gpx = parseGpx(body);
  if (!gpx) return { lines: [], pins: [], gpx: null };
  const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
  const stats = formatStats(statsOf(gpx), units);
  const all = geojsonOf(gpx, { entity_id: id, color }).features;
  const lines = all.filter((f) => f.geometry.type !== "Point").map((f) => ({ ...f, properties: { ...f.properties, name: f.properties.name ?? title ?? "Route", stats } }));
  const pins = all.filter((f) => f.geometry.type === "Point").map((f) => ({ ...f, geometry: { type: "Point", coordinates: f.geometry.coordinates.slice(0, 2) }, properties: { ...f.properties, name: f.properties.name ?? title ?? "Waypoint", icon: pinId("place"), color: pinColor("place") } }));
  return { lines, pins, gpx };
}

/** The pins and lines a params object asks for; `gpx` is the one route of a `one` drawing, for its stats. */
function featuresOf(p, units) {
  if (p.mode === "many") {
    const pins = [];
    const lines = [];
    let routes = 0;
    for (const it of p.items ?? []) {
      if (isGpx(it.media_type, it.body)) {
        const g = gpxFeatures(it.body, it.id, it.title, routes++, units);
        pins.push(...g.pins);
        lines.push(...g.lines);
      } else if (isRoute(it)) {
        // A route kept as a link has no track; it is a pin where the page says it is, when it says.
        const r = routePoint(it, units);
        if (r) pins.push({ type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] }, properties: { name: r.name, stats: r.stats, entity_id: it.id, icon: pinId("trail"), color: pinColor("trail") } });
      } else {
        const f = placeFeature(it.body, it, it.id, it.title);
        if (f) pins.push(f);
      }
    }
    return { pins, lines, gpx: null };
  }
  if (isGpx(p.media_type, p.body)) return gpxFeatures(p.body, null, p.title, 0, units);
  try {
    const data = JSON.parse(p.body);
    if (data.type === "FeatureCollection") return { pins: (data.features ?? []).map(geoFeature), lines: [], gpx: null };
    if (data.type === "Feature") return { pins: [geoFeature(data)], lines: [], gpx: null };
  } catch {
    return { pins: [], lines: [], gpx: null };
  }
  const one = placeFeature(p.body, p, null, p.title);
  return { pins: one ? [one] : [], lines: [], gpx: null };
}

/** The box around every pin and every line, as `[[west, south], [east, north]]`, or null with nothing to frame. */
export function boundsOf(pins, lines) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const take = ([lng, lat]) => { if (lng < w) w = lng; if (lng > e) e = lng; if (lat < s) s = lat; if (lat > n) n = lat; };
  for (const p of pins) take(p.geometry.coordinates);
  for (const l of lines) {
    if (l.geometry.type === "LineString") l.geometry.coordinates.forEach(take);
    else l.geometry.coordinates.forEach((seg) => seg.forEach(take));
  }
  return Number.isFinite(w) ? [[w, s], [e, n]] : null;
}

let workerReady = null;
// Whether the render origin has basemap tiles. MapLibre reads a 404 tile as
// an empty one and fires no error, so the renderer asks once itself.
let tilesReady = null;
const valid = (f) => f.geometry?.type === "Point" && f.geometry.coordinates.every((n) => Number.isFinite(n));
const finite = (c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]);
/** A line with somewhere to go: two finite points in a LineString, or in some segment of a MultiLineString. */
export const validLine = (f) => (f.geometry?.type === "LineString" && f.geometry.coordinates.filter(finite).length >= 2) || (f.geometry?.type === "MultiLineString" && f.geometry.coordinates.some((seg) => seg.filter(finite).length >= 2));
const coarsePointer = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const LINE_LAYOUT = { "line-join": "round", "line-cap": "round" };

// One and many draw the same way: pins and lines on a map; the harness
// keeps this drawing across updates since it answers `update` itself.
function draw(host, params, port) {
  ensureStyle("map", MAPLIBRE_CSS);
  const base = (params.base ?? location.origin).replace(/\/$/, "");
  const root = el("div.r-map");
  const canvas = el("div.canvas");
  const note = el("div.note");
  const stats = el("div.stats");
  root.append(canvas, note, stats);
  host.replaceChildren(root);
  // The reader's locale picks the units (miles for en-US); the pure functions never read it.
  const units = unitsFor(typeof navigator !== "undefined" ? navigator.language : undefined);

  let dark = isDark(params);
  let pins = [];
  let lines = [];
  let map = null;
  let disposed = false;
  let focused = null;
  // Once the reader has moved the map, later items (a page loaded while
  // they read) join the pins without yanking the view back to fit them.
  let moved = false;

  // A one-route drawing wears its stats under the map; a full page, with no title of its own above, names the route too.
  const read = (p) => {
    const f = featuresOf(p, units);
    pins = f.pins.filter(valid);
    lines = f.lines.filter(validLine);
    root.classList.toggle("routed", f.gpx !== null);
    root.classList.toggle("dark", dark);
    if (f.gpx) stats.textContent = [p.display === "inline" ? null : f.gpx.name, formatStats(statsOf(f.gpx), units)].filter(Boolean).join(" · ");
  };
  read(params);

  const styleFor = async (isDarkNow) => {
    const style = await (await fetch(`${base}/vendor/basemap-${isDarkNow ? "dark" : "light"}.json`)).json();
    for (const source of Object.values(style.sources)) source.tiles = source.tiles?.map((t) => (t.startsWith("/") ? base + t : t));
    return style;
  };

  // The attribution sits in the bottom corner and the zoom above it; the
  // padding keeps pins out from under both.
  const frame = () => {
    if (lines.length === 0 && pins.length === 1) map.jumpTo({ center: pins[0].geometry.coordinates, zoom: 14 });
    else {
      const b = boundsOf(pins, lines);
      if (b) map.fitBounds(b, { padding: { top: 40, left: 40, right: 56, bottom: 64 }, maxZoom: 15, duration: 0 });
    }
  };
  const collection = (features) => ({ type: "FeatureCollection", features });
  const layers = () => {
    map.addSource("routes", { type: "geojson", data: collection(lines) });
    // A route is a colored line on a pale casing; the one the reader points at in the list glows wider under it.
    map.addLayer({ id: "routes-focus", type: "line", source: "routes", filter: ["==", ["get", "entity_id"], focused ?? ""], layout: LINE_LAYOUT, paint: { "line-color": ["get", "color"], "line-width": 14, "line-opacity": 0.35 } });
    map.addLayer({ id: "routes-casing", type: "line", source: "routes", layout: LINE_LAYOUT, paint: { "line-color": dark ? "#0c0a09" : "#fafaf9", "line-width": 7, "line-opacity": 0.8 } });
    map.addLayer({ id: "routes", type: "line", source: "routes", layout: LINE_LAYOUT, paint: { "line-color": ["get", "color"], "line-width": 4 } });
    // What a tap lands on along a line: an invisible band a finger wide.
    map.addLayer({ id: "routes-hit", type: "line", source: "routes", paint: { "line-width": HIT_RADIUS * 2, "line-opacity": 0 } });
    map.addSource("pins", { type: "geojson", data: collection(pins) });
    // The pin the reader is pointing at in the list: a ring around it, in its color.
    map.addLayer({ id: "pins-focus", type: "circle", source: "pins", filter: ["==", ["get", "entity_id"], focused ?? ""], paint: { "circle-radius": PIN_SIZE / 2 + 4, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 2.5, "circle-stroke-color": ["get", "color"] } });
    // Each pin is a glyph for what the place is on a disc colored by family (plans/36); the missing-image resolver draws each image as the layer first asks for it.
    map.addLayer({ id: "pins", type: "symbol", source: "pins", layout: { "icon-image": ["get", "icon"], "icon-allow-overlap": true } });
    map.addLayer({ id: "labels", type: "symbol", source: "pins", layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1.4], "text-anchor": "top", "text-font": ["Noto Sans Regular"] }, paint: { "text-color": dark ? "#f5f5f4" : "#1c1917", "text-halo-color": dark ? "#0c0a09" : "#fafaf9", "text-halo-width": 1.2 } });
    // What a tap lands on: an invisible disc a finger wide around each pin.
    map.addLayer({ id: "pins-hit", type: "circle", source: "pins", paint: { "circle-radius": HIT_RADIUS, "circle-opacity": 0 } });
  };
  // A pin image is drawn the first time a style asks for it (MapLibre's missing-image resolver), so a theme swap (a new style, no images) draws them again.
  const pinImageFor = async (id) => {
    if (!id.startsWith("pin:") || map.hasImage(id)) return;
    const [kind, color] = id.slice(4).split("#");
    const { image, pixelRatio } = pinImage(kind, color ? `#${color}` : undefined);
    map.addImage(id, image, { pixelRatio });
  };
  const popup = (p, at) => {
    const content = el("div.popup", [el("strong", p.name ?? ""), p.address ? el("span.address", p.address) : p.stats ? el("span.address", p.stats) : null]);
    new maplibregl.Popup({ closeButton: false }).setLngLat(at).setDOMContent(content).addTo(map);
    if (p.entity_id) port.post({ select: p.entity_id });
  };

  (async () => {
    // MapLibre's worker comes from the render origin as one classic script
    // (build.mjs bundles it), started from a blob. MapLibre's own module
    // worker won't start inside the render origin's sandboxed frame, whose
    // origin is opaque, nor from a bundler's pre-bundled copy of the library,
    // where import.meta.url no longer points at the worker file.
    if (!workerReady) {
      workerReady = fetch(`${base}/vendor/maplibre-gl-worker.cjs`).then((r) => r.text()).then((source) => {
        maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([source], { type: "text/javascript" })) + "#maplibre-gl-worker.cjs");
      });
    }
    tilesReady ??= fetch(`${base}/tiles/0/0/0.mvt`, { method: "HEAD" }).then((r) => r.ok, () => false);
    await workerReady;
    const style = await styleFor(dark);
    if (disposed) return;
    // A pin map stays north-up: no rotate or pitch, which two fingers on a
    // phone set off by accident.
    map = new maplibregl.Map({ container: canvas, style, center: [0, 20], zoom: 1, attributionControl: { compact: true }, cooperativeGestures: cooperative(params, coarsePointer()), dragRotate: false, pitchWithRotate: false, touchPitch: false });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.setMissingStyleImageResolver(pinImageFor);
    map.on("error", (e) => console.warn("map renderer", e?.error ?? e));
    map.on("movestart", (e) => { if (e.originalEvent) moved = true; });
    // A pane that grows (the phone's bigger map) refits the pins unless the reader has taken the view somewhere.
    map.on("resize", () => { if (!moved && map.getLayer("pins")) frame(); });
    tilesReady.then((ok) => {
      if (ok || disposed) return;
      note.textContent = lines.length ? "Basemap tiles are not set up on this server yet; the route is shown without a map." : "Basemap tiles are not set up on this server yet; pins are shown without a map.";
      note.style.display = "block";
      canvas.style.background = dark ? "#1c1917" : "#e7e5e4";
    });
    map.on("load", () => {
      layers();
      map.on("click", "pins-hit", (e) => {
        const f = nearest(e.features ?? [], e.point, (c) => map.project(c));
        if (f) popup(f.properties ?? {}, f.geometry.coordinates);
      });
      // A tap on a line, unless a pin was under it too (the pin's handler answers that one).
      map.on("click", "routes-hit", (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["pins-hit"] }).length) return;
        const f = e.features?.[0];
        if (f) popup(f.properties ?? {}, e.lngLat);
      });
      for (const id of ["pins-hit", "routes-hit"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }
      frame();
      port.post({ rendered: true });
    });
  })();

  return {
    update(next) {
      const nextDark = isDark(next);
      const themed = nextDark !== dark;
      dark = nextDark;
      read(next);
      if (!map) return;
      if (themed) {
        // A whole new style, not a diff: the diff keeps the basemap and drops the pin layers without ever firing `style.load` to put them back.
        styleFor(dark).then((style) => { if (!disposed) { map.setStyle(style, { diff: false }); map.once("style.load", layers); } });
      } else {
        map.getSource("pins")?.setData(collection(pins));
        map.getSource("routes")?.setData(collection(lines));
        if (!moved) frame();
      }
    },
    focus(id) {
      focused = id;
      if (!map?.getLayer("pins-focus")) return;
      map.setFilter("pins-focus", ["==", ["get", "entity_id"], id ?? ""]);
      map.setFilter("routes-focus", ["==", ["get", "entity_id"], id ?? ""]);
      // A route centers on the middle of its box; a place on its pin; the zoom stays.
      const b = id ? boundsOf([], lines.filter((x) => x.properties?.entity_id === id)) : null;
      const f = !b && id ? pins.find((x) => x.properties?.entity_id === id) : null;
      if (b) map.easeTo({ center: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], duration: 400 });
      else if (f) map.easeTo({ center: f.geometry.coordinates, duration: 400 });
    },
    dispose() {
      disposed = true;
      map?.remove();
    },
  };
}

const units = () => unitsFor(typeof navigator !== "undefined" ? navigator.language : undefined);

// A Route kept as a link (plans/43) shares this module so a collection of
// routes and GPX tracks has one map; one route alone is its card.
export default defineRenderer({
  style: ["map-renderer", CSS],
  one: (host, params, port) => (isRoute(params) ? drawRouteOne(host, params, units()) : draw(host, params, port)),
  many: draw,
  preview: (host, params) => drawRoutePreview(host, params, units()),
});
