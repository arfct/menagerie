import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminApp } from "../src/admin/routes";
import { getCredits } from "../src/credits/credits";
import { SYSTEM_OWNER, getAliases, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";
import { wikimedia } from "./wikimedia";

// Writes to shared records (#228, plan 62 item 2.2): a place, film, or book
// is one row everyone who saved it sees. A later writer's aliases are not
// added to it, a link someone adds is not identity, the credits read writes
// its Person rows as the system under a budget, and a wrong title is
// corrected per person (an override) or for everyone (the operator route).

afterEach(() => vi.unstubAllGlobals());

let n = 0;
const place = (name: string) => JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name, address: `${++n} Shared St` });

async function itemsOf(collection: string, headers: Record<string, string>): Promise<Json[]> {
  return (await call("GET", `/collections/${collection}`, { headers })).json.items as Json[];
}

describe("the picture on a shared record", () => {
  it("is set by the first writer's image, and not by a later writer's (#134)", async () => {
    const a = await makePerson("pica");
    const b = await makePerson("picb");
    const picture = async (id: unknown) => (await env.DB.prepare("SELECT preview_src FROM entity WHERE id = ?").bind(id).first<{ preview_src: string | null }>())!.preview_src;
    const bare = { media_type: LD_JSON, subtype: "Place", body: place("No Picture Cafe") };
    const made = await call("POST", "/entities", { headers: a.headers, body: bare });
    expect(made.status).toBe(201);
    const again = await call("POST", "/entities", { headers: b.headers, body: { ...bare, image: "https://evil.example/a.jpg" } });
    expect(again.json.id).toBe(made.json.id);
    expect(await picture(made.json.id)).toBeNull();
    // The same through add_items.
    const list = (await call("POST", "/collections", { headers: b.headers, body: { title: "B" } })).json.id as string;
    const added = await call("POST", `/collections/${list}/items`, { headers: b.headers, body: { items: [{ entity: { ...bare, image: "https://evil.example/b.jpg" } }] } });
    expect(((added.json.added as Json[])[0]!.entity as Json).id).toBe(made.json.id);
    expect(await picture(made.json.id)).toBeNull();
    // A new record still takes the picture it arrives with.
    const fresh = await call("POST", "/entities", { headers: b.headers, body: { media_type: LD_JSON, subtype: "Place", body: place("Pictured Cafe"), image: "https://good.example/c.jpg" } });
    expect(await picture(fresh.json.id)).toBe("https://good.example/c.jpg");
  });
});

describe("aliases on a shared record", () => {
  it("keeps a place's aliases when a second person saves it with an extra one, and says so", async () => {
    const a = await makePerson("sra");
    const b = await makePerson("srb");
    const body = place("Tartine Bakery");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Place", body, aliases: ["google-place:TartineA1"] } });
    expect(one.status).toBe(201);
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: LD_JSON, subtype: "Place", body, aliases: ["google-place:TartineA1", "osm:node/111"] } });
    expect(two.status).toBe(200);
    expect(two.json.id).toBe(one.json.id);
    expect(two.headers.get("X-Aliases-Not-Added")).toBe("osm:node/111");
    expect(await getAliases(env, one.json.id as string)).toEqual(["google-place:TartineA1"]);
  });

  it("finds the record by an identifier a later writer sends, and adds none of their others", async () => {
    const a = await makePerson("sra");
    const b = await makePerson("srb");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Place", body: place("Zuni Cafe"), aliases: ["google-place:ZuniA1"] } });
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: LD_JSON, subtype: "Place", body: place("Zuni Café (Market St)"), aliases: ["google-place:ZuniA1", "osm:way/222"] } });
    expect(two.json.id).toBe(one.json.id);
    expect(await getAliases(env, one.json.id as string)).toEqual(["google-place:ZuniA1"]);
  });

  it("still adds the server's own aliases to a shared record", async () => {
    const first = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(place("Bi-Rite")), aliases: ["google-place:BiRite1"], ownerId: "someone" });
    const again = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(place("Bi-Rite Market")), aliases: ["google-place:BiRite1", "osm:node/333"], ownerId: "resolver", serverAliases: true });
    expect(again.entity.id).toBe(first.entity.id);
    expect(await getAliases(env, first.entity.id)).toEqual(["google-place:BiRite1", "osm:node/333"]);
  });
});

describe("a link someone adds is not identity (plan 50 over plan 56)", () => {
  it("lists a recognized IMDb link on a shared film and leaves the film's aliases as they were", async () => {
    const b = await makePerson("srb");
    const film = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name: "Coyote vs. Acme", identifier: `sr-${++n}` })), title: "Coyote vs. Acme", aliases: ["wikidata:Q99999990"], ownerId: "someone" });
    const list = (await call("POST", "/collections", { headers: b.headers, body: { title: "Films" } })).json.id as string;
    await call("POST", `/collections/${list}/items`, { headers: b.headers, body: { items: [{ entity_id: film.entity.id }] } });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    const added = await call("POST", `/entities/${film.entity.id}/anchors`, { headers: b.headers, body: { url: "https://www.imdb.com/title/tt11145118/" } });
    expect(added.status).toBe(201);
    expect(await getAliases(env, film.entity.id)).toEqual(["wikidata:Q99999990"]);
    const got = await call("GET", `/entities/${film.entity.id}`, { headers: b.headers });
    expect((got.json.anchors as Json[]).map((x) => x.url)).toContain("https://www.imdb.com/title/tt11145118/");
  });
});

describe("the credits read writes as the system, under a budget", () => {
  it("makes Person rows no person owns, and no more than the budget", async () => {
    vi.stubGlobal("fetch", wikimedia());
    const rope = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name: "Rope", identifier: "sr-rope" })), title: "Rope", aliases: ["imdb:tt0040746"], ownerId: "someone" });
    const credits = await getCredits(env, rope.entity, wikimedia(), 2);
    // Everyone is still credited, by name and id.
    expect(credits.filter((c) => c.role === "actor")).toHaveLength(10);
    const people = await env.DB.prepare("SELECT owner_id FROM entity WHERE subtype = 'Person' AND scope = ''").all<{ owner_id: string }>();
    expect(people.results).toHaveLength(2);
    expect(people.results.every((r) => r.owner_id === SYSTEM_OWNER)).toBe(true);
  });
});

describe("correcting a shared record", () => {
  it("an override by A changes A's title and not B's, on the thing and in their lists", async () => {
    const a = await makePerson("sra");
    const b = await makePerson("srb");
    const body = place("Tartine");
    const listA = (await call("POST", "/collections", { headers: a.headers, body: { title: "Bakeries" } })).json.id as string;
    const listB = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bakeries" } })).json.id as string;
    const added = await call("POST", `/collections/${listA}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "Place", body, title: "Tartine" } }] } });
    const id = ((added.json.added as Json[])[0]!.entity as Json).id as string;
    await call("POST", `/collections/${listB}/items`, { headers: b.headers, body: { items: [{ entity_id: id }] } });

    const set = await call("PUT", `/entities/${id}/override`, { headers: a.headers, body: { title: "Tartine Bakery (Guerrero)" } });
    expect(set.status).toBe(200);
    expect(set.json.title).toBe("Tartine Bakery (Guerrero)");
    expect((await call("GET", `/entities/${id}`, { headers: a.headers })).json.title).toBe("Tartine Bakery (Guerrero)");
    expect((await call("GET", `/entities/${id}`, { headers: b.headers })).json.title).toBe("Tartine");
    expect(((await itemsOf(listA, a.headers))[0]!.entity as Json).title).toBe("Tartine Bakery (Guerrero)");
    expect(((await itemsOf(listB, b.headers))[0]!.entity as Json).title).toBe("Tartine");
    // The shared row itself is untouched.
    expect((await env.DB.prepare("SELECT title FROM entity WHERE id = ?").bind(id).first<{ title: string }>())!.title).toBe("Tartine");

    await call("PUT", `/entities/${id}/override`, { headers: a.headers, body: { title: null } });
    expect((await call("GET", `/entities/${id}`, { headers: a.headers })).json.title).toBe("Tartine");
  });

  it("refuses an override on a thing of the viewer's own", async () => {
    const a = await makePerson("sra");
    const marble = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Marble", body: JSON.stringify({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Marble", baseColor: "#2563eb", seed: ++n }) } });
    expect(marble.status).toBe(201);
    expect((await call("PUT", `/entities/${marble.json.id}/override`, { headers: a.headers, body: { title: "Mine" } })).status).toBe(400);
  });

  it("lets the operator correct the shared row for everyone", async () => {
    const TOKEN = "t".repeat(40);
    const row = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(place("Wrong Name")), title: "Wrong Name", aliases: ["google-place:Op1", "osm:node/444"], ownerId: "someone" });
    const ask = (body: unknown, token = TOKEN) =>
      adminApp().request(`http://localhost/admin/entities/${row.entity.id}`, { method: "PATCH", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, { ...env, ADMIN_TOKEN: TOKEN });
    expect((await ask({ title: "Right Name" }, "x".repeat(40))).status).toBe(404);
    const res = await ask({ title: "Right Name", remove_aliases: ["osm:node/444"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: row.entity.id, title: "Right Name", aliases: ["google-place:Op1"] });
  });
});
