import { LD_JSON } from "../entities/types";
import { pageAliases, type PageSnapshot } from "../pages/snapshot";
import { stripTags } from "./html";
import { canonicalUrl, type Candidate, type Hint, type Resolver } from "./types";

// Routes as links (plans/43, 5): a trail, route, segment, activity, or
// tour page on AllTrails, Strava, Komoot, or Gaia GPS becomes a Route from
// the page's snapshot: its name, picture, and description, the activity
// from the URL or the page's words, and the distance, climb, time, and
// place where the page's metadata or JSON-LD gives them. AllTrails and
// Strava often wall the Worker off; then the Route comes from the URL
// alone (a name from the slug, the activity from the path), so a link
// still saves as a route.

const CONTEXT = "https://types.artifact.com/context.jsonld";
export const ROUTE = "Route";

/** The sites that keep routes, by host, with the activity a page there is when nothing else says. */
const SITES: Record<string, { name: string; activity?: string }> = {
  "alltrails.com": { name: "AllTrails", activity: "hike" },
  "strava.com": { name: "Strava" },
  "komoot.com": { name: "Komoot" },
  "komoot.de": { name: "Komoot" },
  "gaiagps.com": { name: "Gaia GPS" },
};

/** Which pages on each site are routes. */
const ROUTE_PATHS: Record<string, RegExp> = {
  "alltrails.com": /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:trail|explore\/trail|explore\/recording|explore\/map|explore\/route)\//i,
  "strava.com": /^\/(?:routes|segments|activities)\/\d+/i,
  "komoot.com": /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:tour|smarttour|guide|collection)\//i,
  "komoot.de": /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:tour|smarttour|guide|collection)\//i,
  "gaiagps.com": /^\/(?:hike|public|datasummary|map|trail|route|track)/i,
};

/** Words for each activity, as sites and their pages write them; the first activity whose word appears wins. */
const ACTIVITIES: [string, RegExp][] = [
  ["ski", /\b(ski|skiing|ski tour(?:ing)?|backcountry skiing|splitboard|nordic)\b/i],
  ["paddle", /\b(paddle|paddling|kayak(?:ing)?|canoe(?:ing)?|sup|rowing|packraft(?:ing)?)\b/i],
  ["ride", /\b(ride|riding|cycling|bike|biking|bike ride|mtb|mountain bik(?:e|ing)|gravel|road cycling|touring bicycle|e-?bike)\b/i],
  ["run", /\b(run|running|trail run(?:ning)?|jog(?:ging)?)\b/i],
  ["hike", /\b(hike|hiking|walk|walking|trek|trekking|backpack(?:ing)?|scramble)\b/i],
];

/** The activity a text names, or null. */
export function activityOf(text: string | null | undefined): string | null {
  if (!text) return null;
  for (const [activity, re] of ACTIVITIES) if (re.test(text)) return activity;
  return null;
}

const hostKey = (host: string) => Object.keys(SITES).find((k) => host === k || host.endsWith(`.${k}`)) ?? null;

/** What a route URL is: its site's key and name, and the path; null when the URL is not a route page on a known site. */
export function parseTrailUrl(url: string): { key: string; site: string; path: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const key = hostKey(u.hostname.toLowerCase());
  if (!key || !ROUTE_PATHS[key]!.test(u.pathname)) return null;
  return { key, site: SITES[key]!.name, path: u.pathname };
}

/** A slug as words: "mount-tamalpais-east-peak-loop" is "Mount Tamalpais East Peak Loop". */
const fromSlug = (slug: string) => decodeURIComponent(slug).replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());

/** A route's name from its URL alone: the last slug that is words, or the site and kind for a numeric id. */
export function nameFromUrl(url: string): string {
  const parsed = parseTrailUrl(url);
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  const slug = [...parts].reverse().find((p) => /[a-z]/i.test(p) && !/^\d+$/.test(p) && !/^(trail|tour|smarttour|routes?|segments?|activities|explore|recording|map|hike|public|track|datasummary|guide|collection|[a-z]{2}(-[a-z]{2})?)$/i.test(p));
  // Komoot ids carry the name after the number: /tour/123456789-mount-tam.
  const named = slug ?? parts.map((p) => /^\d+-(.+)$/.exec(p)?.[1]).find(Boolean);
  if (named) return fromSlug(named.replace(/^\d+-/, ""));
  const kind = /\/(routes|segments|activities|tour)\//i.exec(new URL(url).pathname)?.[1]?.toLowerCase().replace(/s$/, "").replace("activitie", "activity");
  return [parsed?.site ?? new URL(url).hostname, kind].filter(Boolean).join(" ");
}

/** A route page's title less its site and kind words: "Mount Tam Loop | hike | Komoot" is "Mount Tam Loop". */
export function nameFromTitle(title: string, site: string): string {
  const parts = stripTags(title).split(/\s+\|\s+|\s+[–—]\s+/).map((s) => s.trim()).filter(Boolean);
  const kept = parts.filter((p) => !p.toLowerCase().includes(site.toLowerCase()) && !/^(hike|run|ride|bike ride|walk|ski|paddle|cycling|mountain biking|running|hiking)$/i.test(p));
  return (kept[0] ?? parts[0] ?? "").replace(/\s+-\s+[\d,]+\s+Reviews.*$/i, "").replace(/\s+-\s+(?:map|maps|reviews).*$/i, "").slice(0, 200);
}

/** A number as the page writes it, with thousands commas or a decimal comma. */
function numberOf(s: string): number {
  return /,\d{3}(?!\d)/.test(s) ? Number(s.replace(/,/g, "")) : Number(s.replace(",", "."));
}

const UNIT_WORDS: Record<string, string> = { km: "km", kilometers: "km", kilometres: "km", mi: "mi", mile: "mi", miles: "mi" };

/** The distance a text gives, as text in its own unit ("12.4 km", "7.7 mi"), or null. */
export function distanceOf(text: string): string | null {
  const m = /(?:distance|length)(?::\s*|\s+of\s+|\s+)([\d.,]+)\s*-?\s*(km|kilometers|kilometres|mi|miles?)\b/i.exec(text) ?? /([\d.,]+)\s*-?\s*(km|kilometers|kilometres|mi|miles?)\b/i.exec(text);
  if (!m) return null;
  const n = numberOf(m[1]!);
  return Number.isFinite(n) && n > 0 ? `${Math.round(n * 10) / 10} ${UNIT_WORDS[m[2]!.toLowerCase()]}` : null;
}

/** The climb a text gives, in meters, or null. */
export function climbOf(text: string): number | null {
  const m = /(?:elevation gain|elev\.? gain|elevation|gain|gaining|uphill|ascent|climb(?:ing)?)(?::\s*|\s+of\s+|\s+)([\d.,]+)\s*(m|meters|metres|ft|feet)\b/i.exec(text) ?? /([\d.,]+)\s*(m|meters|metres|ft|feet)\s+(?:of\s+)?(?:elevation gain|elev\.? gain|uphill|ascent|climb(?:ing)?|gain|up)\b/i.exec(text);
  if (!m) return null;
  const n = numberOf(m[1]!);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(/^f/i.test(m[2]!) ? n * 0.3048 : n);
}

/** The time a text gives, as an ISO 8601 duration, or null: "3h 10m", "3 hr 10 min", Komoot's "03:10 h". */
export function durationOf(text: string): string | null {
  const clock = /\b(\d{1,2}):(\d{2})\s*h\b/i.exec(text);
  const words = /\b(\d+)\s*(?:h|hr|hrs|hours?)\b\s*(?:(\d+)\s*(?:m|min|mins|minutes?)\b)?/i.exec(text) ?? /\b()(\d+)\s*(?:min|mins|minutes)\b/i.exec(text);
  let h = 0;
  let m = 0;
  if (clock) [h, m] = [Number(clock[1]), Number(clock[2])];
  else if (words) [h, m] = [Number(words[1] || 0), Number(words[2] ?? 0)];
  else return null;
  if (!h && !m) return null;
  return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}`;
}

/** Every node in the page's JSON-LD, @graph and mainEntity opened. */
function nodes(jsonld: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    out.push(o);
    if (o["@graph"]) visit(o["@graph"]);
    if (o.mainEntity) visit(o.mainEntity);
    if (o.contentLocation) visit(o.contentLocation);
    if (o.location) visit(o.location);
    // A Komoot tour is a Trip whose itinerary lists the places along it.
    if (o.itinerary) visit(o.itinerary);
    if (o.itemListElement) visit(o.itemListElement);
    if (o.item) visit(o.item);
  };
  visit(jsonld);
  return out;
}

/** Coordinates the page gives: a JSON-LD geo, or og:latitude and og:longitude. */
export function geoOf(snap: PageSnapshot): { latitude: number; longitude: number; name?: string } | null {
  for (const n of nodes(snap.jsonld)) {
    const g = n.geo as { latitude?: unknown; longitude?: unknown } | undefined;
    const lat = Number(g?.latitude);
    const lng = Number(g?.longitude);
    if (g && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { latitude: lat, longitude: lng, ...(typeof n.name === "string" && n.geo ? { name: stripTags(n.name) } : {}) };
  }
  const lat = Number(snap.meta["og:latitude"] ?? snap.meta["place:location:latitude"]);
  const lng = Number(snap.meta["og:longitude"] ?? snap.meta["place:location:longitude"]);
  return snap.meta["og:latitude"] !== undefined && Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
}

/** Text from the page's JSON-LD that may carry the numbers: distances, climbs, and times as properties, a Trip's named properties (Sport, Distance, Duration), and its description. */
function ldFacts(snap: PageSnapshot): string {
  const out: string[] = [];
  for (const n of nodes(snap.jsonld)) {
    const types = (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]).map(String);
    for (const p of Array.isArray(n.additionalProperty) ? n.additionalProperty : []) {
      const pv = p as { name?: unknown; value?: unknown };
      if (typeof pv.name === "string" && (typeof pv.value === "string" || typeof pv.value === "number")) out.push(`${pv.name} ${pv.value}`);
    }
    if (types.some((t) => /^(Trip|TouristTrip|ExerciseAction|Route)$/.test(t)) && typeof n.description === "string") out.push(stripTags(n.description));
    for (const [k, label] of [["distance", "distance"], ["length", "length"], ["elevationGain", "elevation gain"], ["timeRequired", ""], ["duration", ""]] as const) {
      const v = n[k];
      if (typeof v === "string" || typeof v === "number") out.push(`${label} ${v}`);
      else if (v && typeof v === "object" && (v as { value?: unknown }).value !== undefined) {
        const q = v as { value: unknown; unitCode?: string; unitText?: string };
        const unit = ({ MTR: "m", KMT: "km", SMI: "mi", FOT: "ft" } as Record<string, string>)[String(q.unitCode ?? "").toUpperCase()] ?? q.unitText ?? "";
        out.push(`${label} ${q.value} ${unit}`);
      }
    }
  }
  return out.join(". ");
}

/** A Route from what a page and its URL say; with no snapshot, from the URL alone. */
export function routeFromPage(url: string, snap: PageSnapshot | null): Record<string, unknown> {
  const canonical = snap?.canonical_url ?? canonicalUrl(url) ?? url;
  const parsed = parseTrailUrl(canonical) ?? parseTrailUrl(url);
  const site = parsed?.site ?? new URL(canonical).hostname.replace(/^www\./, "");
  const name = (snap?.title ? nameFromTitle(snap.title, site) : "") || nameFromUrl(canonical);
  const body: Record<string, unknown> = { "@context": CONTEXT, "@type": ROUTE, name, url: canonical };
  const words = [snap?.title, snap?.meta["og:type"], snap ? ldFacts(snap) : null, snap?.description].filter(Boolean).join(". ");
  const activity = activityOf(parsed?.path.replace(/[/_-]+/g, " ")) ?? activityOf(snap?.title) ?? activityOf(words) ?? (parsed ? SITES[parsed.key]!.activity : null) ?? null;
  if (activity) body.activity = activity;
  if (snap) {
    const facts = [ldFacts(snap), stripTags(snap.description ?? ""), stripTags(snap.title ?? "")].join(". ");
    const distance = distanceOf(facts);
    if (distance) body.distance = distance;
    const climb = climbOf(facts);
    if (climb) body.elevationGain = { "@type": "QuantitativeValue", value: climb, unitCode: "MTR" };
    const iso = /\bP(?:\d+D)?T(?:\d+H)?(?:\d+M)?(?:\d+S)?\b/.exec(ldFacts(snap))?.[0];
    const duration = iso && iso !== "PT" ? iso : durationOf(stripTags(snap.description ?? ""));
    if (duration) body.duration = duration;
    if (snap.images[0]) body.image = snap.images[0];
    const description = stripTags(snap.description ?? "").slice(0, 2000);
    if (description) body.description = description;
    const geo = geoOf(snap);
    if (geo) body.contentLocation = { "@type": "Place", ...(geo.name && geo.name !== name ? { name: geo.name } : {}), geo: { "@type": "GeoCoordinates", latitude: geo.latitude, longitude: geo.longitude } };
  }
  return body;
}

export function routeCandidate(url: string, snap: PageSnapshot | null): Candidate {
  const body = routeFromPage(url, snap);
  const name = body.name as string;
  const aliases = snap ? pageAliases(snap) : [body.url as string];
  const site = parseTrailUrl(body.url as string)?.site ?? parseTrailUrl(url)?.site;
  const stats = [body.distance, body.activity].filter(Boolean).join(" · ");
  const image = typeof body.image === "string" ? body.image : undefined;
  return {
    media_type: LD_JSON,
    subtype: ROUTE,
    title: name,
    subtitle: [site, stats].filter(Boolean).join(" · "),
    aliases,
    // A route read from its page is as sure as a page; one read from its URL alone is a guess at the name.
    confidence: snap?.title ? 0.9 : 0.6,
    entity_input: { media_type: LD_JSON, subtype: ROUTE, body: JSON.stringify(body), title: name, aliases, ...(image ? { image } : {}) },
  };
}

export const trailsResolver: Resolver = {
  key: "trails",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON || !hint.url || (subtype && subtype !== ROUTE)) return false;
    // Any page, when the caller asks for a route.
    return Boolean(parseTrailUrl(hint.url)) || subtype === ROUTE;
  },
  async resolve(ctx, hint: Hint) {
    return [routeCandidate(hint.url!, await ctx.snapshot())];
  },
};
