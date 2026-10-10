// Map renderer: one Place (a pin), a GeoJSON FeatureCollection, or, in
// many mode, every Place in a collection as pins in order. MapLibre GL over
// Protomaps vector tiles served from the render origin's /tiles route
// (decision: MapLibre plus Protomaps on R2, plans/07). Without tiles the
// pins still show over a plain background, and a note says so.
// MapLibre 6 ships an ES module with named exports only, no default.
import * as maplibregl from "maplibre-gl";
import MAPLIBRE_CSS from "./generated/maplibre-css.js";
import { el, ensureStyle, isDark } from "./el.js";
import { defineRenderer } from "./harness.js";
import { KINDS, PIN_SIZE, pinColor, pinImage, pinKind } from "./pin-icons.js";

const CSS = `
.r-map { position: relative; width: 100%; height: 100%; min-height: 240px; }
.r-map .canvas { position: absolute; inset: 0; }
.r-map .note { position: absolute; left: 8px; bottom: 8px; font: 12px system-ui; background: rgba(255,255,255,.85); color: #111; padding: 4px 8px; border-radius: 6px; display: none; }
.r-map .popup strong { display: block; } .r-map .popup .address { color: #666; }
`;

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

function featuresOf(p) {
  if (p.mode === "many") return (p.items ?? []).map((it) => placeFeature(it.body, it, it.id, it.title)).filter(Boolean);
  try {
    const data = JSON.parse(p.body);
    if (data.type === "FeatureCollection") return (data.features ?? []).map(geoFeature);
    if (data.type === "Feature") return [geoFeature(data)];
  } catch {
    return [];
  }
  const one = placeFeature(p.body, p, null, p.title);
  return one ? [one] : [];
}
let workerReady = null;
const valid = (f) => f.geometry?.type === "Point" && f.geometry.coordinates.every((n) => Number.isFinite(n));

// One and many draw the same way: pins on a map; the harness keeps this
// drawing across updates since it answers `update` itself.
function draw(host, params, port) {
  ensureStyle("map", MAPLIBRE_CSS);
  const base = (params.base ?? location.origin).replace(/\/$/, "");
  const root = el("div.r-map");
  const canvas = el("div.canvas");
  const note = el("div.note");
  root.append(canvas, note);
  host.replaceChildren(root);

  let dark = isDark(params);
  let features = featuresOf(params).filter(valid);
  let map = null;
  let disposed = false;
  let focused = null;

  const styleFor = async (isDarkNow) => {
    const style = await (await fetch(`${base}/vendor/basemap-${isDarkNow ? "dark" : "light"}.json`)).json();
    for (const source of Object.values(style.sources)) source.tiles = source.tiles?.map((t) => (t.startsWith("/") ? base + t : t));
    return style;
  };

  const frame = (f) => {
    if (f.length === 1) map.jumpTo({ center: f[0].geometry.coordinates, zoom: 14 });
    else if (f.length > 1) {
      const b = new maplibregl.LngLatBounds();
      for (const x of f) b.extend(x.geometry.coordinates);
      map.fitBounds(b, { padding: 40, maxZoom: 15, duration: 0 });
    }
  };
  const layers = () => {
    map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features } });
    // The pin the reader is pointing at in the list: a ring around it, in its color.
    map.addLayer({ id: "pins-focus", type: "circle", source: "pins", filter: ["==", ["get", "entity_id"], focused ?? ""], paint: { "circle-radius": PIN_SIZE / 2 + 4, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 2.5, "circle-stroke-color": ["get", "color"] } });
    // Each pin is a glyph for what the place is on a disc colored by family (plans/36); the missing-image resolver draws each image as the layer first asks for it.
    map.addLayer({ id: "pins", type: "symbol", source: "pins", layout: { "icon-image": ["get", "icon"], "icon-allow-overlap": true } });
    map.addLayer({ id: "labels", type: "symbol", source: "pins", layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1.4], "text-anchor": "top", "text-font": ["Noto Sans Regular"] }, paint: { "text-color": dark ? "#f5f5f4" : "#1c1917", "text-halo-color": dark ? "#0c0a09" : "#fafaf9", "text-halo-width": 1.2 } });
  };
  // A pin image is drawn the first time a style asks for it (MapLibre's missing-image resolver), so a theme swap (a new style, no images) draws them again.
  const pinImageFor = async (id) => {
    if (!id.startsWith("pin:") || map.hasImage(id)) return;
    const [kind, color] = id.slice(4).split("#");
    const { image, pixelRatio } = pinImage(kind, color ? `#${color}` : undefined);
    map.addImage(id, image, { pixelRatio });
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
    await workerReady;
    const style = await styleFor(dark);
    if (disposed) return;
    map = new maplibregl.Map({ container: canvas, style, center: [0, 20], zoom: 1, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.setMissingStyleImageResolver(pinImageFor);
    let tileFailures = 0;
    map.on("error", (e) => {
      if (!(e?.error?.status === 404 || /tiles/.test(e?.error?.url ?? ""))) return console.warn("map renderer", e?.error ?? e);
      {
        tileFailures++;
        if (tileFailures === 1) {
          note.textContent = "Basemap tiles are not set up on this server yet; pins are shown without a map.";
          note.style.display = "block";
          canvas.style.background = dark ? "#1c1917" : "#e7e5e4";
        }
      }
    });
    map.on("load", () => {
      layers();
      map.on("click", "pins", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties ?? {};
        const content = el("div.popup", [el("strong", p.name ?? ""), p.address ? el("span.address", p.address) : null]);
        new maplibregl.Popup({ closeButton: false }).setLngLat(f.geometry.coordinates).setDOMContent(content).addTo(map);
        if (p.entity_id) port.post({ select: p.entity_id });
      });
      map.on("mouseenter", "pins", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "pins", () => (map.getCanvas().style.cursor = ""));
      frame(features);
      port.post({ rendered: true });
    });
  })();

  return {
    update(next) {
      const nextDark = isDark(next);
      features = featuresOf(next).filter(valid);
      if (!map) return;
      if (nextDark !== dark) {
        dark = nextDark;
        // A whole new style, not a diff: the diff keeps the basemap and drops the pin layers without ever firing `style.load` to put them back.
        styleFor(dark).then((style) => { if (!disposed) { map.setStyle(style, { diff: false }); map.once("style.load", layers); } });
      } else {
        map.getSource("pins")?.setData({ type: "FeatureCollection", features });
        frame(features);
      }
    },
    focus(id) {
      focused = id;
      if (!map?.getLayer("pins-focus")) return;
      map.setFilter("pins-focus", ["==", ["get", "entity_id"], id ?? ""]);
      const f = id ? features.find((x) => x.properties?.entity_id === id) : null;
      if (f) map.easeTo({ center: f.geometry.coordinates, duration: 400 });
    },
    dispose() {
      disposed = true;
      map?.remove();
    },
  };
}

export default defineRenderer({ style: ["map-renderer", CSS], one: draw, many: draw });
