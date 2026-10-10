import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCanonicalPage, recallMapsPreview } from "../src/entities/page";
import { getEntity, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import type { Viewer } from "../src/auth/viewer";
import { call, makePerson, type Json } from "./helpers";

// Plan 38: a place is a rich link to its Google Maps page. Its short links
// expand from their redirects alone; its picture and rating come from that
// page's link preview, read on a device and checked here; a client's picture
// gives way to it; and an item can carry a picture of its own.

const CID = "12186516540852036484";
const SHORT = "https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic";
const LONG = `https://maps.google.com/?q=Shukette,+230+9th+Ave,+New+York,+NY+10001&ftid=0x89c259a8a3d9a6b9:0xa91f343a1ae86384&entry=gps`;
const PHOTO = "https://lh3.googleusercontent.com/gps-cs-s/shukette-bar=w800-k-no";
const SHUKETTE = { id: "ChIJshukette", displayName: { text: "Shukette" }, formattedAddress: "230 9th Ave, New York, NY 10001", location: { latitude: 40.7466, longitude: -73.9993 }, primaryType: "middle_eastern_restaurant", googleMapsUri: `https://maps.google.com/?cid=${CID}&g_mp=x` };
const SHUKA = { id: "ChIJshuka", displayName: { text: "Shuka" }, formattedAddress: "38 Macdougal St, New York, NY 10012", googleMapsUri: "https://maps.google.com/?cid=777" };
const PREVIEW = { url: SHORT, og: { "og:title": "Shukette · 4.8★(4981) · Middle Eastern restaurant", "og:description": "230 9th Ave, New York, NY 10001", "og:image": PHOTO } };

const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" };
const viewer = (personId: string): Viewer => ({ personId, clientId: "session", via: null, scopes: ["read", "write:collections"], tokenId: null });

/** The short link's redirect, Google's search, and a log of every address asked for. */
function google(places: Record<string, unknown>[], log: string[] = []): typeof fetch {
  return async (input) => {
    const url = String(input);
    log.push(url);
    if (url === SHORT) return new Response(null, { status: 302, headers: { location: LONG } });
    if (url.endsWith("/places:searchText")) return new Response(JSON.stringify({ places }), { headers: { "content-type": "application/json" } });
    if (url.includes("maps.google.com") || url.includes("www.google.com")) throw new Error(`the Worker must never load a Maps page: ${url}`);
    throw new TypeError("fetch failed");
  };
}

describe("a Google short link", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("resolves to the place its Maps page names, proven by the customer id, without loading that page", async () => {
    const log: string[] = [];
    const [c, ...rest] = await resolveHint(withKey, null, { type: LD_JSON, hint: { url: SHORT } }, { fetcher: google([SHUKA, SHUKETTE], log) });
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ title: "Shukette", subtype: "Place", confidence: 1, page: { url: `https://maps.google.com/?cid=${CID}`, domain: "maps.google.com", site_name: "Google Maps", rating: null } });
    expect(c!.aliases).toContain(`https://maps.google.com/?cid=${CID}`);
    // The redirect was read, the search asked by name and address, and no Maps page fetched.
    expect(log[0]).toBe(SHORT);
    expect(log.filter((u) => u.includes("maps.google.com"))).toEqual([]);
  });

  it("takes the photo and rating a device read, when the name matches, and remembers them for the place", async () => {
    const ada = await makePerson("sharer");
    const [c] = await resolveHint(withKey, viewer(ada.id), { type: LD_JSON, hint: { url: SHORT, page: PREVIEW } }, { fetcher: google([SHUKETTE]) });
    expect(c!.entity_input!.image).toBe(PHOTO);
    expect(c!.page).toMatchObject({ rating: 4.8, rating_count: 4981 });
    expect((await recallMapsPreview(env, CID))!.preview).toMatchObject({ name: "Shukette", rating: 4.8, image: PHOTO });
  });

  it("ignores a preview for another place, a picture that is not Google's photo, and one sent by nobody signed in", async () => {
    const ada = await makePerson("liar");
    const other = { ...PREVIEW, og: { ...PREVIEW.og, "og:title": "Somewhere Else · 1.0★(2)" } };
    const [c] = await resolveHint(withKey, viewer(ada.id), { type: LD_JSON, hint: { url: "https://maps.google.com/?cid=777", page: other } }, { fetcher: google([SHUKA]) });
    expect(c!.entity_input!.image).toBeUndefined();
    expect(c!.page!.rating).toBeNull();
    const fake = { ...PREVIEW, og: { ...PREVIEW.og, "og:image": "https://evil.example/not-shukette.jpg" } };
    const [d] = await resolveHint(withKey, viewer(ada.id), { type: LD_JSON, hint: { url: "https://maps.google.com/?cid=777", page: { ...fake, og: { ...fake.og, "og:title": "Shuka · 4.2★(900)" } } } }, { fetcher: google([SHUKA]) });
    expect(d!.entity_input!.image).toBeUndefined();
    await resolveHint(withKey, null, { type: LD_JSON, hint: { url: "https://maps.google.com/?cid=777", page: { url: "https://maps.google.com/?cid=777", og: { "og:title": "Shuka · 2.0★(3)", "og:image": PHOTO } } } }, { fetcher: google([SHUKA]) });
    expect((await recallMapsPreview(env, "777"))?.preview.rating).not.toBe(2);
  });

  it("makes a place from the link alone when the Places API isn't set up", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { url: SHORT, page: PREVIEW } }, { fetcher: google([]) });
    expect(c).toMatchObject({ title: "Shukette", subtitle: "230 9th Ave, New York, NY 10001", confidence: 0.9, aliases: [`https://maps.google.com/?cid=${CID}`] });
    expect(c!.entity_input!.image).toBe(PHOTO);
    expect(JSON.parse(c!.entity_input!.body)).toMatchObject({ "@type": "Place", name: "Shukette", additionalType: "Middle Eastern restaurant", sameAs: `https://maps.google.com/?cid=${CID}` });
  });
});

describe("a place's canonical page", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is stored with the place: the page, its rating, and its photo, shown as the thing's link preview", async () => {
    const ada = await makePerson("keeper");
    const list = (await call("POST", "/collections", { headers: ada.headers, body: { title: "NYC" } })).json.id as string;
    vi.stubGlobal("fetch", google([SHUKETTE]));
    const r = await call("POST", `/collections/${list}/items`, { headers: ada.headers, body: { items: [{ resolve: { type: LD_JSON, hint: { url: SHORT, page: PREVIEW } } }] }, env: withKey });
    const entity = ((r.json.added as Json[])[0]!.entity as Json);
    const row = (await getEntity(env, entity.id as string))!;
    expect(row).toMatchObject({ page_url: `https://maps.google.com/?cid=${CID}`, page_site: "Google Maps", page_rating: 4.8, page_rating_count: 4981, preview_src: PHOTO, preview_origin: "page" });
    const got = (await call("GET", `/entities/${entity.id}`, { headers: ada.headers })).json;
    expect(got.page).toMatchObject({ url: `https://maps.google.com/?cid=${CID}`, domain: "maps.google.com", site_name: "Google Maps", rating: 4.8, rating_count: 4981 });
    expect(got.preview_url).toBe("https://lh3.googleusercontent.com/gps-cs-s/shukette-bar=w640-k-no");
  });

  it("replaces a picture a client offered first, and never the thing's own or a better one", async () => {
    const ada = await makePerson("replacer");
    const body = JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Shukette", sameAs: `https://maps.google.com/?cid=${CID}` });
    const { entity } = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(body), title: "Shukette", aliases: [], ownerId: ada.id });
    await env.DB.prepare("UPDATE entity SET preview_src = 'https://example.com/first.jpg', preview_origin = 'client', page_fetched_at = NULL, page_url = NULL WHERE id = ?").bind(entity.id).run();
    await applyCanonicalPage(env, (await getEntity(env, entity.id))!, { preview: { name: "Shukette", rating: 4.7, ratingCount: 10, image: PHOTO }, read_at: new Date().toISOString() });
    expect(await getEntity(env, entity.id)).toMatchObject({ preview_src: PHOTO, preview_origin: "page", page_rating: 4.7 });
    // A client's picture offered later doesn't replace the page's.
    vi.stubGlobal("fetch", google([]));
    await call("POST", "/entities", { headers: ada.headers, body: { media_type: LD_JSON, subtype: "Place", body, image: "https://example.com/later.jpg" } });
    expect((await getEntity(env, entity.id))!.preview_src).toBe(PHOTO);
  });
});

describe("an item's own picture", () => {
  it("shows in place of the shared one, changes nothing shared, travels with the item, and refuses a bad link", async () => {
    const ada = await makePerson("picky");
    const list = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Mine" } })).json.id as string;
    const thing = { entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name: "Lamp", image: "https://example.com/lamp.jpg" }), title: "Lamp" } };
    const added = ((await call("POST", `/collections/${list}/items`, { headers: ada.headers, body: { items: [{ ...thing, image: "http://example.com/my-lamp.jpg" }] } })).json.added as Json[])[0]!;
    expect(added.image).toBe("https://example.com/my-lamp.jpg");
    const row = (await getEntity(env, (added.entity as Json).id as string))!;
    expect(row.preview_src ?? null).not.toBe("https://example.com/my-lamp.jpg");
    const cleared = (await call("PATCH", `/collections/${list}/items/${added.id}`, { headers: ada.headers, body: { image: null } })).json;
    expect(cleared.image).toBeNull();
    expect((await call("PATCH", `/collections/${list}/items/${added.id}`, { headers: ada.headers, body: { image: "javascript:alert(1)" } })).status).toBe(400);
    expect((await call("POST", `/collections/${list}/items`, { headers: ada.headers, body: { items: [{ ...thing, image: "http://localhost/x.jpg" }] } })).status).toBe(400);
  });
});
