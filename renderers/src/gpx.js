// GPX, read without a DOM (plans/42, 5): a tiny tag scanner turns the
// document into a tree, and plain functions turn that into GeoJSON lines
// and points plus the numbers a route is known by (distance, climb,
// descent, duration, pace). Pure, so `node --test` covers it; the map
// module draws what comes out and reads the locale itself.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** XML text with its character references resolved. */
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** A tag's local name: namespace prefixes (`gpxx:`, `ns3:`) are noise here. */
const local = (name) => name.slice(name.indexOf(":") + 1);

const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * Scans an XML document into `{ tag, attrs, children, text }` nodes. Enough
 * for GPX: start and end tags, self-closing tags, attributes in either
 * quote, the prolog, comments, and CDATA. Not a validator: an unclosed
 * element closes with its parent.
 */
export function parseXml(text) {
  const root = { tag: "", attrs: {}, children: [], text: "" };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) {
      const name = local(m[2]);
      // Close up to the matching open tag; a stray close tag is ignored.
      const at = stack.findLastIndex((n) => n.tag === name);
      if (at > 0) stack.length = at;
    } else if (m[3] !== undefined) {
      const attrs = {};
      for (const a of m[4].matchAll(ATTR)) attrs[local(a[1])] = decode(a[2] ?? a[3] ?? "");
      const node = { tag: local(m[3]), attrs, children: [], text: "" };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  return root;
}

const child = (node, tag) => node.children.find((c) => c.tag === tag);
const childText = (node, tag) => child(node, tag)?.text.trim() || null;
const children = (node, tag) => node.children.filter((c) => c.tag === tag);

/** A `wpt`, `rtept`, or `trkpt` as `{ lat, lon, ele, time, name }`, or null without coordinates. */
function pointOf(node) {
  const lat = Number(node.attrs.lat);
  const lon = Number(node.attrs.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const ele = Number(childText(node, "ele"));
  const t = childText(node, "time");
  const time = t ? Date.parse(t) : NaN;
  return { lat, lon, ele: Number.isFinite(ele) && childText(node, "ele") !== null ? ele : null, time: Number.isFinite(time) ? time : null, name: childText(node, "name"), desc: childText(node, "desc") ?? childText(node, "cmt") };
}

/**
 * A GPX document as `{ name, tracks, routes, waypoints }`: each track has a
 * name and segments (arrays of points), each route a name and points, and
 * waypoints are points with names. Returns null when the text is not GPX.
 */
export function parseGpx(text) {
  if (typeof text !== "string" || !/<gpx[\s>]/i.test(text)) return null;
  const gpx = child(parseXml(text), "gpx");
  if (!gpx) return null;
  const meta = child(gpx, "metadata");
  const tracks = children(gpx, "trk").map((trk) => ({ name: childText(trk, "name"), segments: children(trk, "trkseg").map((seg) => children(seg, "trkpt").map(pointOf).filter(Boolean)).filter((s) => s.length > 0) }));
  const routes = children(gpx, "rte").map((rte) => ({ name: childText(rte, "name"), points: children(rte, "rtept").map(pointOf).filter(Boolean) })).filter((r) => r.points.length > 0);
  const waypoints = children(gpx, "wpt").map(pointOf).filter(Boolean);
  const name = (meta && childText(meta, "name")) ?? tracks.find((t) => t.name)?.name ?? routes.find((r) => r.name)?.name ?? null;
  return { name, tracks: tracks.filter((t) => t.segments.length > 0), routes, waypoints };
}

const EARTH = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle meters between two `{ lat, lon }` points. */
export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.sqrt(h));
}

/** Meters of elevation change smaller than this are GPS jitter, not a hill (plans/42, 5). */
export const CLIMB_THRESHOLD = 3;

/** Every line a GPX draws, as arrays of points: each track segment, each route. */
function lines(gpx) {
  return [...gpx.tracks.flatMap((t) => t.segments), ...gpx.routes.map((r) => r.points)];
}

/**
 * The numbers for a route: `distance` in meters, `climb` and `descent` in
 * meters (elevation deltas summed once they pass the jitter threshold),
 * `duration` in seconds across the timed segments (null without times),
 * `pace` in seconds per kilometer (null without both), and `points`.
 */
export function statsOf(gpx) {
  let distance = 0;
  let climb = 0;
  let descent = 0;
  let duration = 0;
  let timed = false;
  let points = 0;
  for (const line of lines(gpx)) {
    points += line.length;
    let ref = null;
    for (let i = 0; i < line.length; i++) {
      const p = line[i];
      if (i > 0) distance += haversine(line[i - 1], p);
      if (p.ele !== null) {
        if (ref === null) ref = p.ele;
        else if (Math.abs(p.ele - ref) >= CLIMB_THRESHOLD) {
          if (p.ele > ref) climb += p.ele - ref;
          else descent += ref - p.ele;
          ref = p.ele;
        }
      }
    }
    const times = line.map((p) => p.time).filter((t) => t !== null);
    if (times.length >= 2) { duration += (times[times.length - 1] - times[0]) / 1000; timed = true; }
  }
  const dur = timed && duration > 0 ? Math.round(duration) : null;
  return { distance, climb, descent, duration: dur, pace: dur && distance > 0 ? dur / (distance / 1000) : null, points };
}

/** The GPX as a GeoJSON FeatureCollection: a line per track (one segment: LineString; more: MultiLineString) and per route, a Point per waypoint. Extra `properties` land on every feature. */
export function geojsonOf(gpx, properties = {}) {
  const coords = (pts) => pts.map((p) => (p.ele !== null ? [p.lon, p.lat, p.ele] : [p.lon, p.lat]));
  const features = [];
  for (const t of gpx.tracks) {
    const geometry = t.segments.length === 1 ? { type: "LineString", coordinates: coords(t.segments[0]) } : { type: "MultiLineString", coordinates: t.segments.map(coords) };
    features.push({ type: "Feature", geometry, properties: { ...properties, name: t.name ?? gpx.name ?? null, kind: "track" } });
  }
  for (const r of gpx.routes) features.push({ type: "Feature", geometry: { type: "LineString", coordinates: coords(r.points) }, properties: { ...properties, name: r.name ?? gpx.name ?? null, kind: "route" } });
  for (const w of gpx.waypoints) features.push({ type: "Feature", geometry: { type: "Point", coordinates: coords([w])[0] }, properties: { ...properties, name: w.name, address: w.desc, kind: "waypoint" } });
  return { type: "FeatureCollection", features };
}

/** The unit system a reader's language implies: miles and feet for en-US, meters everywhere else. The caller reads `navigator.language`; this does not. */
export function unitsFor(language) {
  return /^en-US$/i.test(String(language ?? "").trim()) ? "mi" : "km";
}

const MILE = 1609.344;
const FOOT = 0.3048;

/** Meters as "850 m", "12.4 km", "120 km"; or "0.5 mi", "7.7 mi" in miles. */
export function formatDistance(meters, units = "km") {
  if (units === "mi") {
    const mi = meters / MILE;
    return `${mi >= 100 ? Math.round(mi) : mi.toFixed(1)} mi`;
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km >= 100 ? Math.round(km) : km.toFixed(1)} km`;
}

/** Meters of climb as "640 m" or "2,100 ft". */
export function formatClimb(meters, units = "km") {
  const n = units === "mi" ? Math.round(meters / FOOT) : Math.round(meters);
  return `${n.toLocaleString("en")} ${units === "mi" ? "ft" : "m"}`;
}

/** Seconds as "48 min", "3 h 10", "1 h 05". */
export function formatDuration(seconds) {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Seconds per kilometer as "5:12 /km", or per mile as "8:22 /mi". */
export function formatPace(secondsPerKm, units = "km") {
  const s = Math.round(units === "mi" ? secondsPerKm * (MILE / 1000) : secondsPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} /${units}`;
}

/** The stats line under a map: "12.4 km · 640 m up · 3 h 10 · 5:12 /km", with only the parts the route has. */
export function formatStats(stats, units = "km") {
  const parts = [];
  if (stats.distance > 0) parts.push(formatDistance(stats.distance, units));
  if (Math.round(stats.climb) > 0) parts.push(`${formatClimb(stats.climb, units)} up`);
  if (stats.duration) parts.push(formatDuration(stats.duration));
  if (stats.pace) parts.push(formatPace(stats.pace, units));
  return parts.join(" · ");
}
