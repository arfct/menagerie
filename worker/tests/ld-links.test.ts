import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { LD_JSON, typeFor } from "../src/entities/types";
import { resolveHint, sniffSubtype } from "../src/resolvers";
import { familyFromTitle, parseFontUrl } from "../src/resolvers/fonts";
import { activityOf, climbOf, distanceOf, durationOf, nameFromUrl, parseTrailUrl } from "../src/resolvers/trails";
import { contactInput } from "../src/vocab/convert";
import { call, makePerson, type Json } from "./helpers";

// Contact, Typeface, and Route on the vocabulary (plans/43, 5): a vCard
// written by an older client is stored as a Contact, kept by each person
// apart; Google Fonts families and foundry pages resolve to Typefaces;
// AllTrails, Strava, Komoot, and Gaia pages resolve to Routes, from the URL
// alone when the site walls the Worker off; every body passes its schema.

const VCARD = "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lovelace;Ada;;;\r\nFN:Ada Lovelace\r\nORG:Analytical Engines\r\nTITLE:Analyst\r\nTEL;TYPE=WORK:+44 20 7946 0000\r\nTEL;TYPE=CELL:+44 7700 900000\r\nEMAIL:ada@example.com\r\nEND:VCARD\r\n";

const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

const GOOGLE_META = {
  family: "Instrument Sans",
  designers: [{ name: "Rodrigo Fuenzalida" }, { name: "Jordan Egstad" }],
  category: "Sans Serif",
  license: "ofl",
  fonts: { "400": {}, "400i": {}, "500": {}, "500i": {}, "600": {}, "600i": {}, "700": {}, "700i": {} },
  description: "<p>Instrument Sans is a font designed for the <a href=\"https://www.instrument.com\">Instrument</a> brand.</p>",
};

const KLIM = `<!doctype html><html lang="en"><head>
<title>Söhne – Klim Type Foundry</title>
<meta property="og:title" content="Söhne – Klim Type Foundry">
<meta property="og:site_name" content="Klim Type Foundry">
<meta property="og:image" content="https://klim.co.nz/images/soehne-og.png">
<meta property="og:description" content="Söhne is the memory of Akzidenz-Grotesk framed through the reality of Helvetica.">
<link rel="canonical" href="https://klim.co.nz/retail-fonts/soehne/">
</head><body></body></html>`;

const ALLTRAILS = `<!doctype html><html><head>
<title>Mount Tamalpais East Peak Loop, California - 1,234 Reviews, Map | AllTrails</title>
<meta property="og:title" content="Mount Tamalpais East Peak Loop, California - 1,234 Reviews, Map | AllTrails">
<meta property="og:site_name" content="AllTrails">
<meta property="og:image" content="https://images.alltrails.com/east-peak.jpg">
<meta property="og:description" content="Explore this 7.7-mile loop trail near Mill Valley, California. Elevation gain 2,129 ft. Generally considered a challenging route, it takes an average of 4 h 12 min to complete.">
<link rel="canonical" href="https://www.alltrails.com/trail/us/california/mount-tamalpais-east-peak-loop">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Place","name":"Mount Tamalpais East Peak Loop","geo":{"@type":"GeoCoordinates","latitude":37.9235,"longitude":-122.5965}}</script>
</head><body></body></html>`;

const KOMOOT = `<!doctype html><html><head>
<meta property="og:title" content="Sylvan Loop | hike | Komoot">
<meta property="og:site_name" content="Komoot">
<meta property="og:image" content="https://d2exd72xrrp1s7.cloudfront.net/www/tour-810608779.jpg">
<meta property="og:description" content="Detailed maps and GPS navigation for the hike: &quot;Sylvan Loop&quot; 01:47 h 6.06 km">
<script type="application/ld+json">{"@context":"https://schema.org","@type":["Trip","Product"],"url":"https://www.komoot.com/smarttour/e810608779/sylvan-loop","name":"Sylvan Loop","description":"Hike the easy 3.8-mile Sylvan Loop in Edgewood Park & Nature Preserve, gaining 610 feet, with views from Ridgeview Trail.","additionalProperty":[{"@type":"PropertyValue","name":"Sport","value":"Hiking"},{"@type":"PropertyValue","name":"Distance","value":"6.06 km"},{"@type":"PropertyValue","name":"Duration","value":"PT1H47M"}],"itinerary":{"@type":"ItemList","itemListElement":[{"@type":"ListItem","position":1,"item":{"@type":"Place","name":"Sylvan Trail","geo":{"@type":"GeoCoordinates","latitude":37.469642,"longitude":-122.276563}}}]}}</script>
</head><body></body></html>`;

/** The sites as fakes: Google's catalog and specimen pages, a foundry, AllTrails, Komoot; Strava and Commercial Type wall the Worker off. */
function sites(log: string[] = []): typeof fetch {
  return async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    log.push(url);
    if (url === "https://fonts.google.com/metadata/fonts/Instrument+Sans") return new Response(`)]}'\n${JSON.stringify(GOOGLE_META)}`, { headers: { "content-type": "application/json" } });
    if (url.startsWith("https://fonts.google.com/metadata/fonts/")) return new Response("not found", { status: 404 });
    if (url.startsWith("https://fonts.google.com/specimen/")) return html(`<html><head><title>Wavy Grotesk - Google Fonts</title><meta name="description" content="Wavy Grotesk is a grotesque with waves."><meta property="og:site_name" content="Google Fonts"></head></html>`);
    if (url.startsWith("https://klim.co.nz/")) return html(KLIM);
    if (url.startsWith("https://www.alltrails.com/trail/us/california/mount-tamalpais")) return html(ALLTRAILS);
    if (url.startsWith("https://www.komoot.com/smarttour/")) return html(KOMOOT);
    // A bot wall: a challenge page with a 403.
    return html("<html><head><title>Just a moment...</title></head></html>", 403);
  };
}

const bodyOf = (c: { entity_input?: { body: string } }) => JSON.parse(c.entity_input!.body) as Json;

describe("contacts on the vocabulary", () => {
  it("stores a vCard written to POST /entities as a Contact, one per person", async () => {
    const ada = await makePerson("keeper");
    const bob = await makePerson("other");
    const mine = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "text/vcard", body: VCARD } });
    expect(mine.status).toBe(201);
    expect(mine.json).toMatchObject({ media_type: LD_JSON, subtype: "Contact", title: "Ada Lovelace" });
    expect(mine.json.problems).toBeUndefined();
    const body = JSON.parse(mine.json.body as string) as Json;
    expect(body).toMatchObject({ "@type": "Contact", name: "Ada Lovelace", givenName: "Ada", familyName: "Lovelace", telephone: ["+44 20 7946 0000", "+44 7700 900000"], email: "ada@example.com", jobTitle: "Analyst", worksFor: { "@type": "Organization", name: "Analytical Engines" } });
    expect(checkBody("Contact", body)).toEqual([]);
    // A contact is never shared: the same card from someone else is their own row.
    const theirs = await call("POST", "/entities", { headers: bob.headers, body: { media_type: "text/vcard", bytes_base64: btoa(VCARD) } });
    expect(theirs.status).toBe(201);
    expect(theirs.json.subtype).toBe("Contact");
    expect(theirs.json.id).not.toBe(mine.json.id);
  });

  it("stores a vCard added with add_items as a Contact, and keeps a vCard it cannot name as it was", async () => {
    const p = await makePerson("adder");
    const c = (await call("POST", "/collections", { headers: p.headers, body: { title: "People" } })).json as { id: string };
    const added = await call("POST", `/collections/${c.id}/items`, { headers: p.headers, body: { items: [
      { entity: { media_type: "text/vcard", body: VCARD } },
      { entity: { media_type: "text/vcard", body: "BEGIN:VCARD\r\nVERSION:4.0\r\nTEL:+1 555 0100\r\nEND:VCARD\r\n", title: "Unnamed" } },
    ] } });
    expect((added.json.results as Json[]).map((r) => [r.status, r.problems])).toEqual([["added", undefined], ["added", undefined]]);
    const items = (await call("GET", `/collections/${c.id}`, { headers: p.headers })).json.items as { entity: Json }[];
    expect(items.map((i) => [i.entity.media_type, i.entity.subtype ?? null, i.entity.title])).toEqual([[LD_JSON, "Contact", "Ada Lovelace"], ["text/vcard", null, "Unnamed"]]);
  });

  it("is personal by class, and leaves Person and other writes alone", () => {
    expect(typeFor(LD_JSON, "Contact")).toMatchObject({ key: "contact", mode: "personal", publicRecord: false });
    expect(typeFor(LD_JSON, "Person").key).not.toBe("contact");
    const md = { media_type: "text/markdown", body: "# Hi" };
    expect(contactInput(md)).toBe(md);
  });
});

describe("typefaces as links", () => {
  it("reads Google Fonts and foundry URLs, and titles without the foundry's name", () => {
    expect(parseFontUrl("https://fonts.google.com/specimen/Instrument+Sans")).toEqual({ google: "Instrument Sans" });
    expect(parseFontUrl("https://www.klim.co.nz/retail-fonts/soehne/")).toEqual({ host: "klim.co.nz" });
    expect(parseFontUrl("https://klim.co.nz/")).toBeNull();
    expect(parseFontUrl("https://example.com/fonts/x")).toBeNull();
    for (const host of ["commercialtype.com", "fontshare.com", "fonts.adobe.com", "futurefonts.xyz", "pangrampangram.com", "displaay.net", "grillitype.com", "abcdinamo.com", "typotheque.com", "productiontype.com", "colophon-foundry.org"]) expect(parseFontUrl(`https://${host}/a-family`)).toEqual({ host });
    expect(familyFromTitle("GT America | Grilli Type", "Grilli Type")).toBe("GT America");
    expect(familyFromTitle("Graphik Typeface – Commercial Type", null)).toBe("Graphik");
    expect(sniffSubtype(LD_JSON, null, { uri: "google-fonts:Inter" })).toBe("Typeface");
  });

  it("resolves a Google Fonts specimen from the family's catalog metadata, with its id and URL as aliases", async () => {
    const out = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://fonts.google.com/specimen/Instrument+Sans" } }, { fetcher: sites() });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ subtype: "Typeface", title: "Instrument Sans", subtitle: "Rodrigo Fuenzalida, Jordan Egstad · Google Fonts", confidence: 0.95, aliases: ["google-fonts:Instrument+Sans", "https://fonts.google.com/specimen/Instrument+Sans"] });
    const body = bodyOf(out[0]!);
    expect(body).toEqual({
      "@context": "https://types.artifact.com/context.jsonld",
      "@type": "Typeface",
      name: "Instrument Sans",
      url: "https://fonts.google.com/specimen/Instrument+Sans",
      creator: [{ "@type": "Person", name: "Rodrigo Fuenzalida" }, { "@type": "Person", name: "Jordan Egstad" }],
      publisher: { "@type": "Organization", name: "Google Fonts" },
      typefaceClassification: "SansSerif",
      styleCount: 8,
      license: "https://openfontlicense.org",
      description: "Instrument Sans is a font designed for the Instrument brand.",
    });
    expect(checkBody("Typeface", body)).toEqual([]);
    // A family's name, asked for as a typeface, looks up the same family; a name Google lacks finds nothing.
    const byName = await resolveHint(env, null, { type: LD_JSON, subtype: "Typeface", hint: { text: "instrument sans" } }, { fetcher: sites() });
    expect(byName[0]).toMatchObject({ title: "Instrument Sans", confidence: 0.9 });
    expect(await resolveHint(env, null, { type: LD_JSON, subtype: "Typeface", hint: { text: "Söhne" } }, { fetcher: sites() })).toEqual([]);
  });

  it("falls back to the specimen page and the family's name when the catalog has nothing", async () => {
    const out = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://fonts.google.com/specimen/Wavy+Grotesk" } }, { fetcher: sites() });
    const body = bodyOf(out[0]!);
    expect(body).toMatchObject({ name: "Wavy Grotesk", url: "https://fonts.google.com/specimen/Wavy+Grotesk", publisher: { name: "Google Fonts" }, description: "Wavy Grotesk is a grotesque with waves." });
    expect(checkBody("Typeface", body)).toEqual([]);
  });

  it("resolves a foundry's page from its snapshot, and a walled one from its URL", async () => {
    const [klim] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://klim.co.nz/retail-fonts/soehne/" } }, { fetcher: sites() });
    const body = bodyOf(klim!);
    expect(body).toEqual({
      "@context": "https://types.artifact.com/context.jsonld",
      "@type": "Typeface",
      name: "Söhne",
      url: "https://klim.co.nz/retail-fonts/soehne",
      creator: { "@type": "Organization", name: "Klim Type Foundry" },
      image: "https://klim.co.nz/images/soehne-og.png",
      description: "Söhne is the memory of Akzidenz-Grotesk framed through the reality of Helvetica.",
    });
    expect(klim).toMatchObject({ subtype: "Typeface", aliases: ["https://klim.co.nz/retail-fonts/soehne"], confidence: 0.9 });
    expect(klim!.entity_input!.image).toBe("https://klim.co.nz/images/soehne-og.png");
    expect(checkBody("Typeface", body)).toEqual([]);
    const [walled] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://commercialtype.com/catalog/graphik" } }, { fetcher: sites() });
    expect(bodyOf(walled!)).toMatchObject({ name: "Graphik", url: "https://commercialtype.com/catalog/graphik", creator: { name: "Commercial Type" } });
    expect(checkBody("Typeface", bodyOf(walled!))).toEqual([]);
  });

  it("is a public record found by its Google Fonts id, and adds from a resolve", async () => {
    expect(typeFor(LD_JSON, "Typeface")).toMatchObject({ key: "typeface", mode: "global_override", publicRecord: true });
    const p = await makePerson("typist");
    const c = (await call("POST", "/collections", { headers: p.headers, body: { title: "Type" } })).json as { id: string };
    const [found] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://fonts.google.com/specimen/Instrument+Sans" } }, { fetcher: sites() });
    const added = await call("POST", `/collections/${c.id}/items`, { headers: p.headers, body: { items: [{ entity: found!.entity_input }] } });
    expect((added.json.results as Json[])[0]).toMatchObject({ status: "added" });
    expect((added.json.results as Json[])[0]!.problems).toBeUndefined();
    const again = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "google-fonts:Instrument+Sans" } }, { fetcher: sites() });
    expect(again[0]!.entity_id).toBe((added.json.results as Json[])[0]!.entity_id);
  });
});

describe("routes as links", () => {
  it("reads route URLs, names, activities, and the numbers pages write", () => {
    expect(parseTrailUrl("https://www.alltrails.com/trail/us/california/dipsea-trail")).toMatchObject({ key: "alltrails.com", site: "AllTrails" });
    expect(parseTrailUrl("https://www.strava.com/segments/229781")).toMatchObject({ site: "Strava" });
    expect(parseTrailUrl("https://www.strava.com/routes/3101234567890")).toMatchObject({ site: "Strava" });
    expect(parseTrailUrl("https://www.komoot.com/de-de/tour/123456789")).toMatchObject({ site: "Komoot" });
    expect(parseTrailUrl("https://www.gaiagps.com/hike/12345/half-dome/")).toMatchObject({ site: "Gaia GPS" });
    expect(parseTrailUrl("https://www.strava.com/athletes/1")).toBeNull();
    expect(parseTrailUrl("https://www.alltrails.com/")).toBeNull();
    expect(nameFromUrl("https://www.alltrails.com/trail/us/california/dipsea-trail")).toBe("Dipsea Trail");
    expect(nameFromUrl("https://www.strava.com/segments/229781")).toBe("Strava segment");
    expect(nameFromUrl("https://www.komoot.com/tour/123456789-mount-tam")).toBe("Mount Tam");
    expect(activityOf("Hawk Hill | Strava Ride Segment in Sausalito")).toBe("ride");
    expect(activityOf("a kayak trip")).toBe("paddle");
    expect(activityOf("Backcountry skiing at Tahoe")).toBe("ski");
    expect(activityOf("Morning Run")).toBe("run");
    expect(distanceOf("Explore this 7.7-mile loop")).toBe("7.7 mi");
    expect(distanceOf("Distance: 12,4 km")).toBe("12.4 km");
    expect(climbOf("Elevation gain 2,129 ft")).toBe(649);
    expect(climbOf("12.4 km with 640 m elevation gain")).toBe(640);
    expect(durationOf("it takes an average of 4 h 12 min")).toBe("PT4H12M");
    expect(durationOf("Duration: 03:30 h")).toBe("PT3H30M");
    expect(durationOf("640 m up")).toBeNull();
  });

  it("resolves an AllTrails trail from its page: stats, picture, and place", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://www.alltrails.com/trail/us/california/mount-tamalpais-east-peak-loop?ref=x" } }, { fetcher: sites() });
    const body = bodyOf(c!);
    expect(body).toEqual({
      "@context": "https://types.artifact.com/context.jsonld",
      "@type": "Route",
      name: "Mount Tamalpais East Peak Loop, California",
      url: "https://www.alltrails.com/trail/us/california/mount-tamalpais-east-peak-loop",
      activity: "hike",
      distance: "7.7 mi",
      elevationGain: { "@type": "QuantitativeValue", value: 649, unitCode: "MTR" },
      duration: "PT4H12M",
      image: "https://images.alltrails.com/east-peak.jpg",
      description: "Explore this 7.7-mile loop trail near Mill Valley, California. Elevation gain 2,129 ft. Generally considered a challenging route, it takes an average of 4 h 12 min to complete.",
      contentLocation: { "@type": "Place", name: "Mount Tamalpais East Peak Loop", geo: { "@type": "GeoCoordinates", latitude: 37.9235, longitude: -122.5965 } },
    });
    expect(c).toMatchObject({ subtype: "Route", subtitle: "AllTrails · 7.7 mi · hike", confidence: 0.9 });
    expect(c!.aliases).toContain("https://www.alltrails.com/trail/us/california/mount-tamalpais-east-peak-loop");
    expect(checkBody("Route", body)).toEqual([]);
  });

  it("resolves a Komoot tour from its Trip JSON-LD: the sport, distance, time, climb, and first place", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://www.komoot.com/smarttour/e810608779/sylvan-loop" } }, { fetcher: sites() });
    const body = bodyOf(c!);
    expect(body).toMatchObject({ "@type": "Route", name: "Sylvan Loop", url: "https://www.komoot.com/smarttour/e810608779/sylvan-loop", activity: "hike", distance: "6.1 km", elevationGain: { value: 186, unitCode: "MTR" }, duration: "PT1H47M", image: "https://d2exd72xrrp1s7.cloudfront.net/www/tour-810608779.jpg" });
    expect(body.contentLocation).toEqual({ "@type": "Place", name: "Sylvan Trail", geo: { "@type": "GeoCoordinates", latitude: 37.469642, longitude: -122.276563 } });
    expect(checkBody("Route", body)).toEqual([]);
  });

  it("still makes a thin Route when Strava or AllTrails walls the Worker off", async () => {
    const [strava] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://www.strava.com/activities/987654321" } }, { fetcher: sites() });
    expect(bodyOf(strava!)).toEqual({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Route", name: "Strava activity", url: "https://www.strava.com/activities/987654321" });
    expect(strava).toMatchObject({ subtype: "Route", confidence: 0.6, aliases: ["https://www.strava.com/activities/987654321"] });
    const [trail] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://www.alltrails.com/trail/us/california/dipsea-trail" } }, { fetcher: sites() });
    expect(bodyOf(trail!)).toMatchObject({ name: "Dipsea Trail", activity: "hike", url: "https://www.alltrails.com/trail/us/california/dipsea-trail" });
    for (const c of [strava!, trail!]) expect(checkBody("Route", bodyOf(c))).toEqual([]);
  });

  it("is a link record, global with overrides, never public", () => {
    expect(typeFor(LD_JSON, "Route")).toMatchObject({ key: "route", mode: "global_override", publicRecord: false });
  });
});

describe("what agents are told to write", () => {
  it("writes Contact, Typeface, and Route as JSON-LD, each with a JSON Schema", async () => {
    for (const name of ["Contact", "Typeface", "Route"]) {
      const res = await call("GET", `/types/${name}`);
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({ write: { media_type: LD_JSON, subtype: name }, context: "https://types.artifact.com/context.jsonld" });
      expect(res.json.json_schema).not.toBeNull();
    }
    const vcard = await call("GET", `/types/${encodeURIComponent("text/vcard")}`);
    expect(vcard.json.write).toEqual({ media_type: LD_JSON, subtype: "Contact" });
  });
});
