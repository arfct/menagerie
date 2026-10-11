// A route as a link (plans/43, 5): an Artifact Route, the record of a
// track kept on AllTrails, Strava, Komoot, or Gaia GPS. Pure reading
// (`parseRoute`, the stats line) for `node --test`, and the card the map
// module draws for one route and its preview: the page's picture, the
// stats line (distance · climb · time · activity), the site's name, and
// Open. In a collection's map, a route that names a place with
// coordinates (`contentLocation.geo`) is a pin beside the GPX tracks; the
// map module asks `routePoint` for it.
import { el, ensureStyle, safeHref } from "./el.js";
import { formatClimb, formatDuration } from "./gpx.js";

const CSS = `
.r-route { font-size: 15px; line-height: 1.5; color: inherit; }
.r-route .picture { overflow: hidden; aspect-ratio: 1.91 / 1; max-height: 360px; border-radius: 12px; background: rgba(127,127,127,0.12); }
.r-route .picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
.r-route .body { padding: 14px 4px 4px; display: grid; gap: 6px; }
.r-route.full .body { padding: 16px; max-width: 720px; }
.r-route .site { font-size: 13px; opacity: 0.7; }
.r-route h1 { font-size: 1.2em; line-height: 1.3; margin: 0; }
.r-route p { margin: 0; }
.r-route .stats { font-weight: 600; }
.r-route .actions { display: flex; gap: 8px; margin-top: 6px; }
.r-route .actions a { font: inherit; font-size: 14px; font-weight: 600; color: inherit; text-decoration: none; border: 1px solid rgba(127,127,127,0.35); border-radius: 999px; padding: 6px 14px; }
.r-route .actions a:hover { background: rgba(127,127,127,0.1); }
.r-route.preview { height: 100%; }
.r-route.preview .picture { height: 100%; max-height: none; aspect-ratio: auto; border-radius: 0; }
.r-route.preview .tile { display: grid; place-content: center; gap: 6px; height: 100%; padding: 12px; box-sizing: border-box; text-align: center; background: #e7efe4; color: #1c2a1c; }
.r-route.preview .tile .name { font-weight: 600; font-size: 13px; }
.r-route.preview .tile .stats { font-size: 12px; opacity: 0.8; font-weight: normal; }
`;

/** The sites that keep routes, by host, for the line under the picture. */
const SITES = { "alltrails.com": "AllTrails", "strava.com": "Strava", "komoot.com": "Komoot", "komoot.de": "Komoot", "gaiagps.com": "Gaia GPS" };

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** A host's site name, or the host without www. */
export function siteOf(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const key = Object.keys(SITES).find((k) => host === k || host.endsWith(`.${k}`));
    return key ? SITES[key] : host;
  } catch {
    return null;
  }
}

/** An ISO 8601 duration (PT3H10M, P1DT2H) in seconds, or null. */
export function isoSeconds(v) {
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(String(v ?? "").trim());
  if (!m || !m.slice(1).some(Boolean)) return null;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

/** A QuantitativeValue of climb in meters: MTR or no unit as meters, FOT as feet; a bare number as meters. Null when it says nothing. */
export function metersOf(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (!v || typeof v !== "object") return null;
  const n = Number(v.value);
  if (!Number.isFinite(n)) return null;
  return String(v.unitCode ?? "MTR").toUpperCase() === "FOT" ? n * 0.3048 : n;
}

/** Where a route is: the coordinates of its `contentLocation`, or null. */
export function geoOf(d) {
  for (const place of list(d?.contentLocation)) {
    const lat = Number(place?.geo?.latitude);
    const lng = Number(place?.geo?.longitude);
    if (place?.geo && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Whether params (or an item) carry a Route: the subtype, or a JSON-LD body whose @type is Route. */
export function isRoute(p) {
  if (p.subtype === "Route") return true;
  if (!/^application\/ld\+json/i.test(p.media_type ?? "") || typeof p.body !== "string") return false;
  try {
    const d = JSON.parse(p.body);
    return list(d?.["@type"]).some((t) => String(t).replace(/^.*[:/]/, "") === "Route");
  } catch {
    return false;
  }
}

/** The record a Route body draws, or null when it does not parse. */
export function parseRoute(p) {
  let d;
  try {
    d = JSON.parse(p.body);
  } catch {
    return null;
  }
  if (Array.isArray(d)) d = d[0];
  if (!d || typeof d !== "object") return null;
  const url = typeof d.url === "string" ? d.url : null;
  const image = list(d.image)[0];
  return {
    name: (typeof d.name === "string" && d.name) || p.title || "Route",
    url,
    site: url ? siteOf(url) : null,
    activity: typeof d.activity === "string" ? d.activity : null,
    distance: typeof d.distance === "string" ? d.distance : null,
    climb: metersOf(list(d.elevationGain)[0]),
    seconds: isoSeconds(d.duration),
    image: typeof image === "string" ? image : typeof image?.url === "string" ? image.url : null,
    description: typeof d.description === "string" ? d.description : null,
    geo: geoOf(d),
  };
}

/** "12.4 km · 640 m up · 3 h 10 · hike", with only the parts the route has. */
export function statsLine(r, units = "km") {
  return [r.distance, r.climb ? `${formatClimb(r.climb, units)} up` : null, r.seconds ? formatDuration(r.seconds) : null, r.activity].filter(Boolean).join(" · ");
}

/** A route's pin for a collection's map, `{ lat, lng, name, stats }`, or null when it names no coordinates. */
export function routePoint(item, units = "km") {
  const r = parseRoute(item);
  if (!r?.geo) return null;
  return { ...r.geo, name: r.name, stats: statsLine(r, units) };
}

function picture(src) {
  const box = el("div.picture", el("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: () => box.remove() }));
  return box;
}

/** The card for one route. */
export function drawRouteOne(host, p, units = "km") {
  ensureStyle("route", CSS);
  const r = parseRoute(p);
  if (!r) return host.replaceChildren(el("div.r-route", el("p", "This route could not be read.")));
  const full = p.display !== "inline";
  const src = p.preview?.url ?? r.image;
  const link = safeHref(r.url);
  const stats = statsLine(r, units);
  host.replaceChildren(el("div.r-route", { class: `r-route one ${full ? "full" : ""}` }, [
    src ? picture(src) : null,
    el("div.body", [
      r.site ? el("div.site", r.site) : null,
      full ? el("h1", r.name) : null,
      stats ? el("p.stats", stats) : null,
      r.description ? el("p", r.description) : null,
      link ? el("div.actions", el("a", { href: link, target: "_top", rel: "noopener noreferrer" }, `Open on ${r.site ?? "the site"}`)) : null,
    ]),
  ]));
}

/** The tile for one route: its picture, else its name and stats. */
export function drawRoutePreview(host, p, units = "km") {
  ensureStyle("route", CSS);
  const r = parseRoute(p);
  const src = p.preview?.url ?? r?.image;
  if (src) return host.replaceChildren(el("div.r-route.preview", picture(src)));
  const stats = r ? statsLine(r, units) : "";
  host.replaceChildren(el("div.r-route.preview", el("div.tile", [el("div.name", r?.name ?? p.title ?? "Route"), stats ? el("div.stats", stats) : null])));
}
