import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import { call, makePerson, type Json } from "./helpers";

// Plan 33: a place candidate carries its website's og:image as
// entity_input.image, so resolve_entity shows a picture and add_items with
// resolve keeps it as the preview, with no second pass. The website fetch is
// the page snapshot, bounded, and never the reason a resolve fails.

const SEY = { id: "ChIJsey123", displayName: { text: "Sey Coffee" }, formattedAddress: "18 Grattan St, Brooklyn, NY 11206", location: { latitude: 40.7052, longitude: -73.9339 }, primaryType: "coffee_shop", googleMapsUri: "https://maps.google.com/?cid=1", websiteUri: "https://www.seycoffee.com/?utm_source=maps" };
const NOSITE = { id: "ChIJnosite", displayName: { text: "Nameless Cart" }, formattedAddress: "Under the bridge", location: { latitude: 40.7, longitude: -73.9 } };
const BARE = { id: "ChIJbare", displayName: { text: "Bare Bones" }, formattedAddress: "1 Plain St", websiteUri: "https://bare.example/" };
const DOWN = { id: "ChIJdown", displayName: { text: "Gone Dark" }, formattedAddress: "2 Dark St", websiteUri: "https://down.example/" };
const SLOW = { id: "ChIJslow", displayName: { text: "Slow Loris" }, formattedAddress: "3 Slow St", websiteUri: "https://slow.example/" };

const SEY_PAGE = `<!doctype html><html><head><title>Sey Coffee</title><meta property="og:image" content="/images/roastery.jpg"></head><body>beans</body></html>`;
const BARE_PAGE = `<!doctype html><html><head><title>Bare Bones</title></head><body>no pictures here</body></html>`;

/** Google's two endpoints plus the places' own websites; a website not in `sites` is down (fetch throws). */
function fetcher(places: Record<string, unknown>[], sites: Record<string, string | (() => Promise<Response>)>, log: string[] = []): typeof fetch {
  return async (input) => {
    const url = String(input);
    log.push(url);
    if (url.endsWith("/places:searchText")) return new Response(JSON.stringify({ places }), { headers: { "content-type": "application/json" } });
    const detail = /\/places\/([^/?]+)$/.exec(url);
    if (detail) {
      const p = places.find((x) => x.id === decodeURIComponent(detail[1]!));
      return p ? new Response(JSON.stringify(p), { headers: { "content-type": "application/json" } }) : new Response("{}", { status: 404 });
    }
    const page = sites[url];
    if (page === undefined) throw new TypeError("fetch failed");
    if (typeof page === "function") return page();
    return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  };
}

const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" };
const SITES = { "https://www.seycoffee.com/?utm_source=maps": SEY_PAGE, "https://bare.example/": BARE_PAGE };

describe("place candidates carry a photo", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes the website's og:image, absolute, as entity_input.image", async () => {
    const [c] = await resolveHint(withKey, null, { type: LD_JSON, hint: { uri: "google-place:ChIJsey123" } }, { fetcher: fetcher([SEY], SITES) });
    expect(c).toMatchObject({ title: "Sey Coffee", confidence: 1 });
    expect(c!.entity_input!.image).toBe("https://www.seycoffee.com/images/roastery.jpg");
    // The body is Google's data as before: the picture rides beside it, not in it.
    expect(JSON.parse(c!.entity_input!.body)).not.toHaveProperty("image");
  });

  it("gives no image to a place without a website, or whose site names none", async () => {
    const log: string[] = [];
    const cands = await resolveHint(withKey, null, { type: LD_JSON, hint: { text: "anything" }, subtype: "Place" }, { fetcher: fetcher([NOSITE, BARE, SEY], SITES, log) });
    expect(cands.map((c) => c.title)).toEqual(["Nameless Cart", "Bare Bones", "Sey Coffee"]);
    expect(cands[0]!.entity_input!.image).toBeUndefined();
    expect(cands[1]!.entity_input!.image).toBeUndefined();
    expect(cands[2]!.entity_input!.image).toBe("https://www.seycoffee.com/images/roastery.jpg");
    // One fetch per website and none for the place with no site; Sey's page may already be in the shared snapshot cache.
    const sites = log.filter((u) => !u.includes("googleapis.com"));
    expect(sites).toContain("https://bare.example/");
    expect(sites.every((u) => u === "https://bare.example/" || u === "https://www.seycoffee.com/?utm_source=maps")).toBe(true);
  });

  it("a website that is down, or slow past the budget, costs the candidate its picture and nothing else", async () => {
    const never = () => new Promise<Response>(() => undefined);
    const cands = await resolveHint(withKey, null, { type: LD_JSON, hint: { text: "anything" }, subtype: "Place" }, { fetcher: fetcher([DOWN, SLOW, SEY], { ...SITES, "https://slow.example/": never }) });
    expect(cands.map((c) => c.title)).toEqual(["Gone Dark", "Slow Loris", "Sey Coffee"]);
    expect(cands[0]!.entity_input!.image).toBeUndefined();
    expect(cands[1]!.entity_input!.image).toBeUndefined();
    expect(cands[2]!.entity_input!.image).toBe("https://www.seycoffee.com/images/roastery.jpg");
  }, 15_000);

  it("add_items with resolve stores the picture as the item's preview in the same call", async () => {
    const ada = await makePerson("importer");
    const made = await call("POST", "/collections", { headers: ada.headers, body: { title: "Brooklyn coffee" } });
    vi.stubGlobal("fetch", fetcher([SEY], SITES));
    const r = await call("POST", `/collections/${made.json.id}/items`, { headers: ada.headers, body: { items: [{ resolve: { type: LD_JSON, hint: { uri: "google-place:ChIJsey123" } } }] }, env: withKey });
    expect(r.status).toBe(200);
    const added = r.json.added as Json[];
    expect(added).toHaveLength(1);
    const entity = added[0]!.entity as Json;
    expect(entity.title).toBe("Sey Coffee");
    const row = (await getEntity(env, entity.id as string))!;
    expect(row.preview_src).toBe("https://www.seycoffee.com/images/roastery.jpg");
    const got = await call("GET", `/entities/${entity.id}`, { headers: ada.headers });
    expect(got.json.preview_url).toBe("https://www.seycoffee.com/images/roastery.jpg");
  });
});
