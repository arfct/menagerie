import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Plan 62, item 2.4 (#230): a signed-out person who opened a link-shared
// collection gets the bytes and pictures of its things, by the lk_ cookie the
// page holds or a ?token= on the URL; the key opens only that collection's
// things.

type Person = Awaited<ReturnType<typeof makePerson>>;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80, 0x01]);
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

async function list(p: Person, title: string) {
  return (await call("POST", "/collections", { headers: p.headers, body: { title } })).json.id as string;
}
async function image(p: Person, salt: number) {
  const r = await call("POST", "/entities", { headers: p.headers, body: { media_type: "image/png", bytes_base64: b64(new Uint8Array([...PNG, salt])), title: `pic ${salt}` } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
async function add(p: Person, collectionId: string, entityId: string) {
  expect((await call("POST", `/collections/${collectionId}/items`, { headers: p.headers, body: { items: [{ entity_id: entityId }] } })).status).toBe(200);
}
async function linkKey(p: Person, collectionId: string) {
  const link = await call("POST", `/collections/${collectionId}/link`, { headers: p.headers });
  return new URL(link.json.url as string).searchParams.get("key")!;
}

describe("link viewer bytes", () => {
  it("serves an uploaded image's bytes and preview to a signed-out link holder, and nothing from another collection", async () => {
    const a = await makePerson("ada");
    const shared = await list(a, "Link shared");
    const other = await list(a, "Also mine");
    const pic = await image(a, 1);
    const elsewhere = await image(a, 2);
    await add(a, shared, pic);
    await add(a, other, elsewhere);
    const key = await linkKey(a, shared);
    // The other collection is link-shared too, under its own key.
    await linkKey(a, other);

    // No key: closed.
    expect((await call("GET", `/entities/${pic}/bytes`)).status).toBe(404);
    expect((await call("GET", `/entities/${pic}/preview`)).status).toBe(404);

    // The cookie the page set when the link was opened.
    const cookie = { cookie: `theme=dark; lk_${shared}=${encodeURIComponent(key)}` };
    const bytes = await call("GET", `/entities/${pic}/bytes`, { headers: cookie });
    expect(bytes.status).toBe(200);
    expect([...bytes.bytes]).toEqual([...PNG, 1]);
    expect((await call("GET", `/entities/${pic}/preview`, { headers: cookie })).status).toBe(200);
    expect((await call("GET", `/entities/${pic}`, { headers: cookie })).status).toBe(200);

    // The key on the URL.
    expect((await call("GET", `/entities/${pic}/bytes?token=${encodeURIComponent(key)}`)).status).toBe(200);
    expect((await call("GET", `/entities/${pic}/preview?token=${encodeURIComponent(key)}`)).status).toBe(200);

    // The key opens only its collection's things, whichever way it comes.
    expect((await call("GET", `/entities/${elsewhere}/bytes`, { headers: cookie })).status).toBe(404);
    expect((await call("GET", `/entities/${elsewhere}/preview`, { headers: cookie })).status).toBe(404);
    expect((await call("GET", `/entities/${elsewhere}/bytes?token=${encodeURIComponent(key)}`)).status).toBe(404);
    // A cookie named for the other collection but holding this key opens nothing there.
    expect((await call("GET", `/entities/${elsewhere}/bytes`, { headers: { cookie: `lk_${other}=${encodeURIComponent(key)}` } })).status).toBe(404);

    // Turning the link off closes the bytes again. (Removing all access is the
    // web app's alone since plans/62 decision 4; an agent token turns off the link.)
    expect((await call("DELETE", `/collections/${shared}/grants`, { headers: a.headers, body: { principal_kind: "link" } })).status).toBe(204);
    expect((await call("GET", `/entities/${pic}/bytes`, { headers: cookie })).status).toBe(404);
  });

  it("serves a body over 64 KB to a link holder", async () => {
    const a = await makePerson("ada");
    const shared = await list(a, "Long read");
    const long = `# Long\n\n${"word ".repeat(15_000)}`;
    const r = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/markdown", body: long, title: "Long" } });
    expect(r.status).toBe(201);
    const id = r.json.id as string;
    expect(r.json.body).toBeNull();
    await add(a, shared, id);
    const key = await linkKey(a, shared);
    expect((await call("GET", `/entities/${id}/bytes`)).status).toBe(404);
    const res = await call("GET", `/entities/${id}/bytes`, { headers: { cookie: `lk_${shared}=${key}` } });
    expect(res.status).toBe(200);
    expect(res.text).toBe(long);
  });

  it("compares the presented key's hash with the stored hash, and opens a key kept in clear from before 0024", async () => {
    const a = await makePerson("ada");
    const shared = await list(a, "Hashed key");
    const pic = await image(a, 3);
    await add(a, shared, pic);
    const key = await linkKey(a, shared);
    const row = await env.DB.prepare("SELECT token, token_hash FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(shared).first<{ token: string | null; token_hash: string | null }>();
    expect(row?.token).toBeNull();
    expect(row?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.token_hash).not.toBe(key);
    // The stored hash itself is not a key.
    expect((await call("GET", `/entities/${pic}/bytes?token=${row!.token_hash}`)).status).toBe(404);
    expect((await call("GET", `/entities/${pic}/bytes?token=${encodeURIComponent(key)}`)).status).toBe(200);

    // A row the Worker has not rewritten yet still holds its clear key.
    await env.DB.prepare("UPDATE link_token SET token = ?, token_hash = NULL, sealed = NULL WHERE resource_kind = 'entity' AND resource_id = ?").bind(key, shared).run();
    expect((await call("GET", `/entities/${pic}/bytes`, { headers: { cookie: `lk_${shared}=${encodeURIComponent(key)}` } })).status).toBe(200);
    expect((await call("GET", `/entities/${pic}/bytes?token=wrong-key-entirely`)).status).toBe(404);
  });
});
