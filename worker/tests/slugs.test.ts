import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Plan 10: every collection has a slug, unique per owner, readable at
// /@{handle}/{slug}; an old slug keeps redirecting; bulk move and remove.

async function place(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } });
  return r.json.id as string;
}

describe("slugs", () => {
  it("makes a slug from the title and keeps it unique per owner", async () => {
    const a = await makePerson("ada");
    const one = await call("POST", "/collections", { headers: a.headers, body: { title: "Tokyo ramen, ranked!" } });
    expect(one.json.slug).toBe("tokyo-ramen-ranked");
    const two = await call("POST", "/collections", { headers: a.headers, body: { title: "Tokyo Ramen Ranked" } });
    expect(two.json.slug).toBe("tokyo-ramen-ranked-2");
    const b = await makePerson("bob");
    const theirs = await call("POST", "/collections", { headers: b.headers, body: { title: "Tokyo ramen ranked" } });
    expect(theirs.json.slug).toBe("tokyo-ramen-ranked");
    const explicit = await call("POST", "/collections", { headers: a.headers, body: { title: "Anything", slug: "ramen" } });
    expect(explicit.json.slug).toBe("ramen");
  });

  it("resolves by handle and slug, and old slugs redirect after a change", async () => {
    const a = await makePerson("ada");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Coffee" } });
    const got = await call("GET", `/people/${a.handle}/collections/coffee`, { headers: a.headers });
    expect(got.status).toBe(200);
    expect(got.json.id).toBe(c.json.id);
    const renamed = await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { slug: "best-coffee", title: "Best coffee" } });
    expect(renamed.status).toBe(200);
    expect(renamed.json).toMatchObject({ slug: "best-coffee", title: "Best coffee" });
    const old = await call("GET", `/people/${a.handle}/collections/coffee`, { headers: a.headers });
    expect(old.status).toBe(200);
    expect(old.json.slug).toBe("best-coffee");
    const other = await call("POST", "/collections", { headers: a.headers, body: { title: "Coffee" } });
    expect(other.json.slug).toBe("coffee-2");
    const clash = await call("PATCH", `/collections/${other.json.id}`, { headers: a.headers, body: { slug: "best-coffee" } });
    expect(clash.status).toBe(409);
  });

  it("gives every collection its canonical link as url, following a renamed slug", async () => {
    const a = await makePerson("ada");
    const created = await call("POST", "/collections", { headers: a.headers, body: { title: "Best cinnamon roll in every state" } });
    const url = `http://localhost:5173/@${a.handle}/best-cinnamon-roll-in-every-state`;
    expect(created.json.url).toBe(url);
    expect((await call("GET", `/collections/${created.json.id}`, { headers: a.headers })).json.url).toBe(url);
    const listed = await call("GET", "/collections", { headers: a.headers });
    expect((listed.json.items as Json[]).find((x) => x.id === created.json.id)?.url).toBe(url);
    const renamed = await call("PATCH", `/collections/${created.json.id}`, { headers: a.headers, body: { slug: "rolls" } });
    expect(renamed.json.url).toBe(`http://localhost:5173/@${a.handle}/rolls`);
    const saved = await call("GET", "/me/saved", { headers: a.headers });
    expect(saved.json.url).toBe("http://localhost:5173/saved");
  });

  it("hides a private collection behind its readable address from others", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    await call("POST", "/collections", { headers: a.headers, body: { title: "Secret" } });
    expect((await call("GET", `/people/${a.handle}/collections/secret`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/people/${a.handle}/collections/secret`)).status).toBe(404);
  });

  it("gives the share link the key form", async () => {
    const a = await makePerson("ada");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Shared" } });
    const link = await call("POST", `/collections/${c.json.id}/link`, { headers: a.headers, body: {} });
    expect(link.json.url).toMatch(new RegExp(`^http://localhost:5173/@${a.handle}/shared\\?key=`));
    // The address it hands out keeps working after the slug changes.
    const key = new URL(link.json.url as string).searchParams.get("key")!;
    await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { slug: "renamed" } });
    const old = await call("GET", `/people/${a.handle}/collections/shared?token=${key}`);
    expect(old.json).toMatchObject({ id: c.json.id, slug: "renamed" });
  });
});

describe("bulk move and remove", () => {
  it("moves items between two collections and removes many at once", async () => {
    const a = await makePerson("ada");
    const from = await call("POST", "/collections", { headers: a.headers, body: { title: "From" } });
    const to = await call("POST", "/collections", { headers: a.headers, body: { title: "To" } });
    const ids = [await place(a.headers, "One"), await place(a.headers, "Two"), await place(a.headers, "Three")];
    const added = await call("POST", `/collections/${from.json.id}/items`, { headers: a.headers, body: { items: ids.map((id) => ({ entity_id: id, note: `note ${id}` })) } });
    const items = added.json.added as Json[];
    expect(items).toHaveLength(3);
    const moved = await call("POST", `/collections/${from.json.id}/items/move`, { headers: a.headers, body: { item_ids: [items[0]!.id, items[1]!.id], to: to.json.id } });
    expect(moved.status).toBe(200);
    expect((moved.json.moved as Json[]).map((i) => (i.entity as Json).id)).toEqual([ids[0], ids[1]]);
    expect(((moved.json.moved as Json[])[0]!.note as string)).toBe(`note ${ids[0]}`);
    const fromNow = await call("GET", `/collections/${from.json.id}`, { headers: a.headers });
    expect((fromNow.json.items as Json[]).map((i) => (i.entity as Json).id)).toEqual([ids[2]]);
    const toNow = await call("GET", `/collections/${to.json.id}`, { headers: a.headers });
    expect(toNow.json.item_count).toBe(2);
    const removed = await call("POST", `/collections/${from.json.id}/items/remove`, { headers: a.headers, body: { item_ids: [items[2]!.id] } });
    expect(removed.json).toEqual({ removed: 1 });
    expect((await call("GET", `/collections/${from.json.id}`, { headers: a.headers })).json.item_count).toBe(0);
  });

  it("refuses a move into a collection the viewer cannot edit", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const mine = await call("POST", "/collections", { headers: a.headers, body: { title: "Mine" } });
    const theirs = await call("POST", "/collections", { headers: b.headers, body: { title: "Theirs", visibility: "public" } });
    const id = await place(a.headers, "One");
    const added = await call("POST", `/collections/${mine.json.id}/items`, { headers: a.headers, body: { items: [{ entity_id: id }] } });
    const res = await call("POST", `/collections/${mine.json.id}/items/move`, { headers: a.headers, body: { item_ids: [(added.json.added as Json[])[0]!.id], to: theirs.json.id } });
    expect(res.status).toBe(403);
  });
});

describe("shared with you", () => {
  it("lists collections others granted the viewer, directly or through a group", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const direct = await call("POST", "/collections", { headers: a.headers, body: { title: "Direct" } });
    await call("POST", `/collections/${direct.json.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    await call("POST", "/collections", { headers: a.headers, body: { title: "Not shared" } });
    const own = await call("POST", "/collections", { headers: b.headers, body: { title: "Bob's own" } });
    const res = await call("GET", "/collections?shared=true", { headers: b.headers });
    expect(res.status).toBe(200);
    const titles = (res.json.items as Json[]).map((c) => c.title);
    expect(titles).toEqual(["Direct"]);
    expect(titles).not.toContain(own.json.title);
    expect((await call("GET", "/collections?shared=true")).status).toBe(401);
  });
});

describe("previews", () => {
  it("serves an image entity as its own preview and 404s when there is none", async () => {
    const a = await makePerson("ada");
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    const img = await call("POST", "/entities", { headers: a.headers, body: { media_type: "image/png", bytes_base64: png, title: "dot" } });
    expect(img.status).toBe(201);
    expect(img.json.preview_url).toMatch(/\/api\/entities\/.*\/preview$/);
    const got = await call("GET", `/entities/${img.json.id}/preview`, { headers: a.headers });
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    const txt = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/plain", body: "no image", title: "t" } });
    expect(txt.json.preview_url).toBeNull();
    expect((await call("GET", `/entities/${txt.json.id}/preview`, { headers: a.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${img.json.id}/preview`)).status).toBe(404);
  });
});
