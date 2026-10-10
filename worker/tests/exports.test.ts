import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { decodeLink, textOf } from "@menagerie/renderers/link";
import { cardSvg } from "../src/exports/og";
import { deliverActivity, signPayload } from "../src/webhooks";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Step 13's exit tests: every collection exports in a format another system
// reads, a shared link renders with no server, webhooks deliver signed
// payloads, and the OpenGraph image answers.

async function seed() {
  const a = await makePerson("exporter");
  const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Brooklyn coffee", description: "the good ones", visibility: "link" } })).json as { id: string };
  const sey = { "@type": "Place", name: "Sey Coffee", address: "18 Grattan St", geo: { "@type": "GeoCoordinates", latitude: 40.7052, longitude: -73.9339 }, url: "https://seycoffee.com" };
  const palette = "#ff0000\n#00ff00\n";
  await call("POST", `/collections/${c.id}/items`, {
    headers: a.headers,
    body: { items: [
      { entity: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify(sey), title: "Sey Coffee" }, note: "cardamom bun, \"the\" one" },
      { entity: { media_type: "text/vnd.menagerie.colors", body: palette, title: "RG" } },
    ] },
  });
  return { a, c };
}

describe("export_collection", () => {
  it("writes JSON with bodies inline, GeoJSON and KML for places, CSV for everything, and caches by activity seq", async () => {
    const { a, c } = await seed();
    const json = await call("GET", `/collections/${c.id}/export?format=json`, { headers: a.headers });
    expect(json.status).toBe(200);
    expect(json.headers.get("content-disposition")).toBe('attachment; filename="Brooklyn_coffee.json"');
    expect(json.json).toMatchObject({ "@type": "ItemList", name: "Brooklyn coffee", kind: "list" });
    const elems = json.json.itemListElement as Json[];
    expect(elems).toHaveLength(2);
    expect(JSON.parse((elems[0]!.item as Json).body as string).name).toBe("Sey Coffee");
    expect(elems[0]!.note).toBe('cardamom bun, "the" one');

    const geo = await call("GET", `/collections/${c.id}/export?format=geojson`, { headers: a.headers });
    expect(geo.headers.get("content-type")).toMatch(/geo\+json/);
    expect((geo.json.features as Json[]).map((f) => (f.geometry as Json).coordinates)).toEqual([[-73.9339, 40.7052]]);

    const kml = await call("GET", `/collections/${c.id}/export?format=kml`, { headers: a.headers });
    expect(kml.text).toContain("<Placemark><name>Sey Coffee</name>");
    expect(kml.text).toContain("<coordinates>-73.9339,40.7052,0</coordinates>");
    expect(kml.text).toContain("&quot;the&quot; one");

    const csv = await call("GET", `/collections/${c.id}/export?format=csv`, { headers: a.headers });
    const lines = csv.text.trim().split("\n");
    expect(lines[0]).toBe("position,title,type,note,latitude,longitude,address,url,entity_id,source,source_url,source_person");
    expect(lines[1]).toMatch(/^1,Sey Coffee,Place,"cardamom bun, ""the"" one",40.7052,-73.9339,18 Grattan St,https:\/\/seycoffee.com,/);
    expect(lines[2]).toMatch(/^2,RG,text\/vnd\.menagerie\.colors,,,,,http:\/\/localhost:5173\/e\//);

    // Cached under the activity seq; a change writes a new key.
    const keys = await env.BYTES.list({ prefix: `export/${c.id}/` });
    expect(keys.objects.length).toBeGreaterThanOrEqual(4);
    await call("PATCH", `/collections/${c.id}`, { headers: a.headers, body: { title: "Renamed" } });
    const again = await call("GET", `/collections/${c.id}/export?format=json`, { headers: a.headers });
    expect(again.json.name).toBe("Renamed");
    // A viewer without access gets 404; a link holder gets the export.
    const b = await makePerson("other");
    expect((await call("GET", `/collections/${c.id}/export?format=csv`, { headers: b.headers })).status).toBe(404);
    const acl = await call("GET", `/collections/${c.id}/acl`, { headers: a.headers });
    const token = new URL(acl.json.link as string).searchParams.get("key")!;
    expect((await call("GET", `/collections/${c.id}/export?format=csv&token=${token}`)).status).toBe(200);
  });

  it("exports the whole collection as an ephemeral link that decodes to the JSON form", async () => {
    const { a, c } = await seed();
    const res = await call("GET", `/collections/${c.id}/export?format=link`, { headers: a.headers });
    expect(res.status).toBe(200);
    const decoded = await decodeLink(new URL(res.json.url as string).hash);
    expect(decoded.mediaType).toBe("application/vnd.menagerie+json");
    expect(decoded.subtype).toBe("list");
    expect(decoded.title).toBe("Brooklyn coffee");
    const data = JSON.parse(textOf(decoded.bytes)) as Json;
    expect((data.itemListElement as Json[]).length).toBe(2);
  });

  it("serves an OpenGraph card as a PNG, drawn from the collection", async () => {
    const { a, c } = await seed();
    const res = await call("GET", `/collections/${c.id}/og.png`, { headers: a.headers });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect([...res.bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const svg = cardSvg({ title: "Brooklyn coffee", subtitle: "2 items · @ada", lines: ["Sey Coffee"], footer: "x" });
    expect(svg).toContain("Brooklyn coffee");
    expect(svg).toContain("2 ITEMS");
    const long = cardSvg({ title: "A very long title that should wrap onto a second line and then be cut off because it keeps going", lines: ["one", "two"], footer: "x" });
    expect(long).toContain("…");
    // The name, two title lines, two things, and the footer.
    expect((long.match(/<text/g) ?? []).length).toBe(6);
  });
});

describe("webhooks", () => {
  it("registers, signs deliveries per Standard Webhooks, records status, and respects access", async () => {
    const { a, c } = await seed();
    const b = await makePerson("hooked");
    const created = await call("POST", "/webhooks", { headers: a.headers, body: { url: "https://hooks.example.com/in", collection_id: c.id } });
    expect(created.status).toBe(201);
    const secret = created.json.secret as string;
    expect(secret).toMatch(/^whsec_/);
    // Bob's unscoped hook only hears about collections he can see.
    const bobHook = await call("POST", "/webhooks", { headers: b.headers, body: { url: "https://hooks.example.com/bob" } });
    expect(bobHook.status).toBe(201);
    expect((await call("POST", "/webhooks", { headers: a.headers, body: { url: "http://plain.example/in" } })).status).toBe(400);

    const seq = (await env.DB.prepare("SELECT max(seq) AS s FROM activity WHERE resource_id = ?").bind(c.id).first<{ s: number }>())!.s;
    const received: { url: string; headers: Headers; body: string }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      received.push({ url: String(input), headers: new Headers(init?.headers), body: String(init?.body) });
      return new Response("ok", { status: 200 });
    };
    const delivered = await deliverActivity(env, seq, fetcher);
    expect(delivered).toBe(1);
    expect(received.map((r) => r.url)).toEqual(["https://hooks.example.com/in"]);
    const r = received[0]!;
    const id = r.headers.get("webhook-id")!;
    const ts = Number(r.headers.get("webhook-timestamp"));
    expect(r.headers.get("webhook-signature")).toBe(await signPayload(secret, id, ts, r.body));
    expect(JSON.parse(r.body)).toMatchObject({ type: "activity", collection_id: c.id, seq });
    const rows = await env.DB.prepare("SELECT status FROM webhook_delivery WHERE activity_seq = ?").bind(seq).all<{ status: number }>();
    expect(rows.results.map((x) => x.status)).toEqual([200]);
    // Once Bob can see the collection, his hook hears too.
    await call("POST", `/collections/${c.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    const seq2 = (await env.DB.prepare("SELECT max(seq) AS s FROM activity WHERE resource_id = ?").bind(c.id).first<{ s: number }>())!.s;
    received.length = 0;
    expect(await deliverActivity(env, seq2, fetcher)).toBe(2);
    expect(received.map((x) => x.url).sort()).toEqual(["https://hooks.example.com/bob", "https://hooks.example.com/in"]);
    const list = await call("GET", "/webhooks", { headers: a.headers });
    expect((list.json.items as Json[]).length).toBe(1);
    expect((list.json.items as Json[])[0]).not.toHaveProperty("secret");
    expect((await call("DELETE", `/webhooks/${created.json.id}`, { headers: a.headers })).status).toBe(204);
  });
});
