// Map renderer: a JSON-LD Place (one pin) or a GeoJSON FeatureCollection
// (many pins, from a collection of places). MapLibre GL over Protomaps
// vector tiles served from this origin's /tiles route (decision: MapLibre
// plus Protomaps on R2, plans/07). Without tiles the pins still show over
// a plain background, and a note says so.
// MapLibre 6 ships an ES module with named exports only, no default.
import * as maplibregl from "/vendor/maplibre-gl.mjs";

const dark = matchMedia("(prefers-color-scheme: dark)").matches;
let features = [];
try {
  const data = JSON.parse(window.params.body);
  if (data.type === "FeatureCollection") features = data.features ?? [];
  else if (data.type === "Feature") features = [data];
  else if (data.geo) {
    const g = data.geo;
    features = [{ type: "Feature", geometry: { type: "Point", coordinates: [Number(g.longitude), Number(g.latitude)] }, properties: { name: data.name, address: data.address, id: data.identifier } }];
  }
} catch {
  features = [];
}
features = features.filter((f) => f.geometry?.type === "Point" && f.geometry.coordinates.every((n) => Number.isFinite(n)));

document.head.appendChild(el("link", { rel: "stylesheet", href: "/vendor/maplibre-gl.css" }));
const root = el("div#map", { style: "position:absolute;inset:0" });
const note = el("div.map-note", { style: "position:absolute;left:8px;bottom:8px;font:12px system-ui;background:rgba(255,255,255,.85);color:#111;padding:4px 8px;border-radius:6px;display:none" });
document.body.style.margin = "0";
document.body.replaceChildren(root, note);

// MapLibre's worker, bundled as a classic script by renderers/build.mjs.
// Inside the product's sandboxed frame the origin is opaque (though
// location.origin still reads as this origin), so a worker can only start
// from a blob: URL this frame made, and only as a classic worker. MapLibre
// starts a classic worker only for a URL ending in .cjs, hence the fragment.
const workerSource = await (await fetch(new URL("/vendor/maplibre-gl-worker.cjs", location.href))).text();
maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" })) + "#maplibre-gl-worker.cjs");

// The style's tile URL is relative, and the worker, running from a blob:
// URL, has nothing to resolve it against; make it absolute. (Built by hand:
// new URL() would percent-encode the {z}/{x}/{y} placeholders.)
const style = await (await fetch(`/vendor/basemap-${dark ? "dark" : "light"}.json`)).json();
for (const source of Object.values(style.sources)) {
  source.tiles = source.tiles?.map((t) => (t.startsWith("/") ? new URL("/", location.href).origin + t : t));
}
const map = new maplibregl.Map({ container: root, style, center: [0, 20], zoom: 1, attributionControl: { compact: true } });
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

let tileFailures = 0;
map.on("error", (e) => {
  if (e?.error?.status === 404 || /tiles/.test(e?.error?.url ?? "")) {
    tileFailures++;
    if (tileFailures === 1) {
      note.textContent = "Basemap tiles are not set up on this server yet; pins are shown without a map.";
      note.style.display = "block";
      root.style.background = dark ? "#1c1917" : "#e7e5e4";
    }
  }
});

map.on("load", () => {
  map.addSource("pins", { type: "geojson", data: { type: "FeatureCollection", features } });
  map.addLayer({ id: "pins-halo", type: "circle", source: "pins", paint: { "circle-radius": 9, "circle-color": "#fff", "circle-opacity": 0.9 } });
  map.addLayer({ id: "pins", type: "circle", source: "pins", paint: { "circle-radius": 6, "circle-color": ["coalesce", ["get", "color"], "#0f766e"] } });
  map.addLayer({ id: "labels", type: "symbol", source: "pins", layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-font": ["Noto Sans Regular"] }, paint: { "text-color": dark ? "#f5f5f4" : "#1c1917", "text-halo-color": dark ? "#0c0a09" : "#fafaf9", "text-halo-width": 1.2 } });
  map.on("click", "pins", (e) => {
    const f = e.features?.[0];
    if (!f) return;
    const p = f.properties ?? {};
    const html = `<strong>${escapeHtml(p.name ?? "")}</strong>${p.address ? `<br><span style="color:#666">${escapeHtml(p.address)}</span>` : ""}${p.note ? `<br>${escapeHtml(p.note)}` : ""}`;
    new maplibregl.Popup({ closeButton: false }).setLngLat(f.geometry.coordinates).setHTML(html).addTo(map);
    if (p.entity_id) parent.postMessage({ select: p.entity_id }, "*");
  });
  map.on("mouseenter", "pins", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "pins", () => (map.getCanvas().style.cursor = ""));
  if (features.length === 1) map.jumpTo({ center: features[0].geometry.coordinates, zoom: 14 });
  else if (features.length > 1) {
    const b = new maplibregl.LngLatBounds();
    for (const f of features) b.extend(f.geometry.coordinates);
    map.fitBounds(b, { padding: 40, maxZoom: 15, duration: 0 });
  }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
if (window.params.title) document.title = window.params.title;
