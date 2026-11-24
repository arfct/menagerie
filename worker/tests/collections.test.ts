import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createSession } from "../src/auth/session";
import { LD_JSON } from "../src/entities/types";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// Step 5's exit tests: full CRUD through the API, activity on every write,
// and 404 on the collection and on its bytes for a viewer without a grant.

async function place(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } });
  return r.json.id as string;
}
async function upload(headers: Record<string, string>, text: string, title: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: "text/plain", body: text, title } });
  return r.json.id as string;
}
async function list(headers: Record<string, string>, title: string, extra: Json = {}) {
  const r = await call("POST", "/collections", { headers, body: { title, ...extra } });
  expect(r.status).toBe(201);
  return r.json;
}
const items = (j: Json) => j.items as Json[];

describe("collections", () => {
  it("creates, reads, renames, and deletes, recording activity", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Brooklyn coffee", { description: "the good ones" });
    expect(c).toMatchObject({ title: "Brooklyn coffee", kind: "list", role: "admin", visibility: "private", item_count: 0, items: [] });
    const id = c.id as string;
    const got = await call("GET", `/collections/${id}`, { headers: a.headers });
    expect(got.status).toBe(200);
    const renamed = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { title: "BK coffee" } });
    expect(renamed.json.title).toBe("BK coffee");
    const activity = await call("GET", `/collections/${id}/activity`, { headers: a.headers });
    expect(items(activity.json).map((x) => x.verb)).toEqual(["renamed", "created"]);
    expect((await call("DELETE", `/collections/${id}`, { headers: a.headers })).status).toBe(204);
    expect((await call("GET", `/collections/${id}`, { headers: a.headers })).status).toBe(404);
  });

  it("hides a private collection and its items' bytes from others and from logged-out viewers", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const c = await list(a.headers, "Private");
    const upl = await upload(a.headers, "my dotfiles", "dotfiles");
    await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity_id: upl }] } });
    expect((await call("GET", `/collections/${c.id}`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/collections/${c.id}`)).status).toBe(404);
    expect((await call("GET", `/entities/${upl}/bytes`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${upl}`)).status).toBe(404);
    expect((await call("POST", `/collections/${c.id}/items`, { headers: b.headers, body: { items: [{ entity_id: upl }] } })).status).toBe(404);
    // Sharing by link opens the collection and, through membership, the bytes.
    const link = await call("POST", `/collections/${c.id}/link`, { headers: a.headers });
    expect(link.status).toBe(200);
    const token = new URL(link.json.url as string).searchParams.get("key")!;
    const viaLink = await call("GET", `/collections/${c.id}?token=${token}`);
    expect(viaLink.status).toBe(200);
    expect(viaLink.json.role).toBe("view");
    expect(viaLink.json.visibility).toBe("link");
    // Membership makes the bytes visible to anyone the collection is visible to, a link holder included (plans/62, 2.4).
    expect((await call("GET", `/entities/${upl}/bytes?token=${token}`)).status).toBe(200);
    const viewGrant = await call("POST", `/collections/${c.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    expect(viewGrant.status).toBe(200);
    expect((await call("GET", `/entities/${upl}/bytes`, { headers: b.headers })).status).toBe(200);
    expect((await call("GET", `/entities/${upl}`, { headers: b.headers })).status).toBe(200);
    // View cannot add; edit can.
    expect((await call("POST", `/collections/${c.id}/items`, { headers: b.headers, body: { items: [{ entity_id: upl }] } })).status).toBe(403);
    await call("POST", `/collections/${c.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.id, role: "edit" } });
    const other = await place(b.headers, "Bob's place");
    const added = await call("POST", `/collections/${c.id}/items`, { headers: b.headers, body: { items: [{ entity_id: other, note: "try the bun" }] } });
    expect(added.status).toBe(200);
    expect(items({ items: added.json.added })[0]).toMatchObject({ note: "try the bun", added_by: { id: b.id } });
    // Revoke all closes it again; it is done from a signed-in browser (plans/62, decision 4).
    expect((await call("DELETE", `/collections/${c.id}/grants`, { headers: a.headers, body: { all: true } })).status).toBe(403);
    const session = await createSession(env.DB, a.id);
    expect((await call("DELETE", `/collections/${c.id}/grants`, { headers: { cookie: `session=${session.cookieValue}` }, body: { all: true } })).status).toBe(204);
    expect((await call("GET", `/collections/${c.id}?token=${token}`)).status).toBe(404);
    expect((await call("GET", `/collections/${c.id}`, { headers: b.headers })).status).toBe(404);
  });

  it("adds items in bulk, skips duplicates, resolves inline, and reports unresolved", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Bulk");
    const p1 = await place(a.headers, "Alpha");
    const p2 = await place(a.headers, "Beta");
    await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Gamma"}', title: "Gamma", aliases: ["google-place:GAMMA"] } });
    const r = await call("POST", `/collections/${c.id}/items`, {
      headers: a.headers,
      body: {
        items: [
          { entity_id: p1 },
          { entity_id: p2, note: "second" },
          { entity_id: p1 },
          { resolve: { type: LD_JSON, hint: { uri: "google-place:GAMMA" } } },
          { entity: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Delta"}', title: "Delta" } },
          { resolve: { type: LD_JSON, hint: { text: "nowhere at all" } } },
        ],
      },
    });
    expect(r.status).toBe(200);
    const added = r.json.added as Json[];
    expect(added.map((i) => (i.entity as Json).title)).toEqual(["Alpha", "Beta", "Gamma", "Delta"]);
    expect(r.json.skipped).toEqual([]);
    expect(r.json.unresolved).toEqual([{ index: 5, candidates: [] }]);
    const again = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p1 }] } });
    expect(again.json.added).toEqual([]);
    expect(again.json.skipped).toEqual([p1]);
    const got = await call("GET", `/collections/${c.id}`, { headers: a.headers });
    expect(got.json.item_count).toBe(4);
    const positions = items(got.json).map((i) => i.position as number);
    expect([...positions].sort((x, y) => x - y)).toEqual(positions);
  });

  it("creates one Saved when a new person's first saves arrive together", async () => {
    const a = await makePerson("ada");
    const names = Array.from({ length: 8 }, (_, i) => `Place ${i}`);
    const results = await Promise.all(names.map((name) => call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } })));
    expect(results.map((r) => r.status).every((s) => s === 200 || s === 201)).toBe(true);
    const { env } = await import("cloudflare:workers");
    const saved = await env.DB.prepare("SELECT COUNT(*) AS n FROM entity WHERE subtype = 'saved' AND owner_id = ? AND deleted_at IS NULL").bind(a.id).first<{ n: number }>();
    expect(saved?.n).toBe(1);
  });

  it("reorders with one row and inserts after an anchor", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Order");
    const ids = await Promise.all(["A", "B", "C"].map((n) => place(a.headers, n)));
    const added = (await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: ids.map((id) => ({ entity_id: id })) } })).json.added as Json[];
    const [ia, ib, ic] = added.map((i) => i.id as string);
    const titles = async () => items((await call("GET", `/collections/${c.id}`, { headers: a.headers })).json).map((i) => (i.entity as Json).title);
    expect(await titles()).toEqual(["A", "B", "C"]);
    expect((await call("POST", `/collections/${c.id}/reorder`, { headers: a.headers, body: { item_id: ic, after: null } })).status).toBe(200);
    expect(await titles()).toEqual(["C", "A", "B"]);
    await call("POST", `/collections/${c.id}/reorder`, { headers: a.headers, body: { item_id: ia, after: ib } });
    expect(await titles()).toEqual(["C", "B", "A"]);
    const d = await place(a.headers, "D");
    await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity_id: d }], after: ic } });
    expect(await titles()).toEqual(["C", "D", "B", "A"]);
    const e = await place(a.headers, "E");
    await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity_id: e }], after: null } });
    expect(await titles()).toEqual(["E", "C", "D", "B", "A"]);
    expect((await call("POST", `/collections/${c.id}/reorder`, { headers: a.headers, body: { item_id: ia, after: "01J8Z3A9K7QWERTYASDFGH1234" } })).status).toBe(404);
    // Note edit and removal.
    const noted = await call("PATCH", `/collections/${c.id}/items/${ia}`, { headers: a.headers, body: { note: "last" } });
    expect(noted.json.note).toBe("last");
    expect((await call("DELETE", `/collections/${c.id}/items/${ia}`, { headers: a.headers })).status).toBe(204);
    expect(await titles()).toEqual(["E", "C", "D", "B"]);
    const verbs = items((await call("GET", `/collections/${c.id}/activity`, { headers: a.headers })).json).map((x) => x.verb);
    expect(verbs).toEqual(["removed", "noted", "added", "added", "reordered", "reordered", "added", "created"]);
  });

  it("records agent writes with via and lists them in the activity log", async () => {
    const a = await makePerson("ada");
    const agent = await makeAgentToken(a.id, "Assistant");
    const c = await list(agent.headers, "Agent made");
    const p = await place(agent.headers, "Agent place");
    const added = await call("POST", `/collections/${c.id}/items`, { headers: agent.headers, body: { items: [{ entity_id: p }] } });
    expect((added.json.added as Json[])[0]!.via).toBe("Assistant");
    const act = items((await call("GET", `/collections/${c.id}/activity`, { headers: a.headers })).json);
    expect(act[0]).toMatchObject({ verb: "added", via: "Assistant", actor: { id: a.id } });
  });

  it("Saved is implicit, statuses live there, and private notes stay private", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const p = await place(a.headers, "Status place");
    const set = await call("PUT", `/entities/${p}/status`, { headers: a.headers, body: { status: "been" } });
    expect(set.status).toBe(200);
    expect(set.json.status).toBe("been");
    expect((await call("PUT", `/entities/${p}/note`, { headers: a.headers, body: { body: "get the cardamom bun" } })).status).toBe(204);
    const saved = await call("GET", "/me/saved", { headers: a.headers });
    expect(saved.json.kind).toBe("saved");
    expect(items(saved.json).map((i) => [(i.entity as Json).id, i.status])).toEqual([[p, "been"]]);
    expect(items((await call("GET", "/me/saved?status=want", { headers: a.headers })).json)).toEqual([]);
    // Bob's Saved is his own and empty; Saved never lists among collections.
    expect(items((await call("GET", "/me/saved", { headers: b.headers })).json)).toEqual([]);
    expect(items((await call("GET", "/collections", { headers: a.headers })).json).every((c) => c.kind !== "saved")).toBe(true);
    // Clearing the status leaves the item saved without a status.
    await call("PUT", `/entities/${p}/status`, { headers: a.headers, body: { status: null } });
    expect(items((await call("GET", "/me/saved", { headers: a.headers })).json)[0]!.status).toBeNull();
    // Saved cannot be shared or deleted.
    expect((await call("POST", `/collections/${saved.json.id}/link`, { headers: a.headers })).status).toBe(400);
    expect((await call("DELETE", `/collections/${saved.json.id}`, { headers: a.headers })).status).toBe(400);
  });

  it("duplicates with provenance and follows a collection", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const c = await list(a.headers, "Public list", { visibility: "public" });
    expect(c.visibility).toBe("public");
    const p = await place(a.headers, "Shared place");
    await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p, note: "worth it" }] } });
    const anon = await call("GET", `/collections/${c.id}`);
    expect(anon.status).toBe(200);
    expect(anon.json.role).toBe("view");
    const dup = await call("POST", `/collections/${c.id}/duplicate`, { headers: b.headers, body: { title: "My copy" } });
    expect(dup.status).toBe(201);
    expect(dup.json).toMatchObject({ title: "My copy", derived_from: c.id, owner: { id: b.id }, item_count: 1 });
    expect(items(dup.json)[0]!.note).toBe("worth it");
    expect((await call("PUT", `/collections/${c.id}/follow`, { headers: b.headers })).status).toBe(204);
    expect((await call("PUT", `/collections/${c.id}/follow`, { headers: a.headers })).status).toBe(400);
    const followed = await call("GET", "/collections?followed=true", { headers: b.headers });
    expect(items(followed.json).map((x) => x.id)).toEqual([c.id]);
    expect((await call("DELETE", `/collections/${c.id}/follow`, { headers: b.headers })).status).toBe(204);
    expect(items((await call("GET", "/collections?followed=true", { headers: b.headers })).json)).toEqual([]);
    // Ada's public lists are listable by handle; her private ones are not.
    await list(a.headers, "Hidden");
    const byHandle = await call("GET", `/collections?owner=${a.handle}`, { headers: b.headers });
    expect(items(byHandle.json).map((x) => x.title)).toEqual(["Public list"]);
  });

  it("shows the ACL to admins and lets friends presets resolve at read time", async () => {
    const a = await makePerson("ada");
    const f = await makePerson("friend");
    const c = await list(a.headers, "Friends only", { visibility: "friends" });
    expect((await call("GET", `/collections/${c.id}`, { headers: f.headers })).status).toBe(404);
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'friend', ?)").bind(a.id, f.id, now),
      env.DB.prepare("INSERT INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'friend', ?)").bind(f.id, a.id, now),
    ]);
    expect((await call("GET", `/collections/${c.id}`, { headers: f.headers })).status).toBe(200);
    const acl = await call("GET", `/collections/${c.id}/acl`, { headers: a.headers });
    expect(acl.status).toBe(200);
    expect((acl.json.grants as Json[]).map((g) => [g.principal_kind, g.role])).toEqual([["friends", "view"]]);
    expect((await call("GET", `/collections/${c.id}/acl`, { headers: f.headers })).status).toBe(403);
    expect((await call("POST", `/collections/${c.id}/grants`, { headers: f.headers, body: { principal_kind: "public", role: "view" } })).status).toBe(403);
  });

  it("makes a ranked collection a list that opens sorted by rank, still ordered by hand too (plans/54)", async () => {
    const a = await makePerson("ada");
    const made = await call("POST", "/collections", { headers: a.headers, body: { title: "Top", kind: "ranked" } });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ kind: "list", default_sort: "rank_owner" });
    const r = await list(a.headers, "Top coffee", { kind: "ranked", item_type: LD_JSON, category: "coffee" });
    const p = await place(a.headers, "Ranked place");
    const added = await call("POST", `/collections/${r.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p }] } });
    const itemId = (added.json.added as Json[])[0]!.id;
    expect((await call("POST", `/collections/${r.id}/reorder`, { headers: a.headers, body: { item_id: itemId, after: null } })).status).toBe(200);
  });

  it("counts the things a person keeps by kind, once each, only in collections they own", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const one = await list(a.headers, "Coffee");
    const two = await list(a.headers, "Dinner");
    const p1 = await place(a.headers, "Devoción");
    const p2 = await place(a.headers, "Sey");
    const note = await upload(a.headers, "grind finer", "note");
    await call("POST", `/collections/${one.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p1 }, { entity_id: p2 }, { entity_id: note }] } });
    await call("POST", `/collections/${two.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p1 }] } });
    const theirs = await list(b.headers, "Bob's");
    await call("POST", `/collections/${theirs.id}/items`, { headers: b.headers, body: { items: [{ entity_id: await place(b.headers, "Elsewhere") }] } });
    const r = await call("GET", "/me/types", { headers: a.headers });
    expect(r.status).toBe(200);
    expect(r.json.types).toEqual([
      { media_type: LD_JSON, subtype: "Place", count: 2 },
      { media_type: "text/plain", subtype: null, count: 1 },
    ]);
    expect((await call("GET", "/me/types")).status).toBe(401);
  });
});

describe("sorting collections", () => {
  it("lists newest first, most recently changed first, or by name", async () => {
    const ada = await makePerson("sorter");
    const made: string[] = [];
    for (const title of ["banana", "Apple", "cherry"]) made.push((await call("POST", "/collections", { headers: ada.headers, body: { title } })).json.id as string);
    // Renaming the first one made makes it the most recently changed.
    await env.DB.prepare("UPDATE entity SET updated_at = ? WHERE id = ?").bind("2099-01-01T00:00:00.000Z", made[0]).run();
    const titles = async (q: string) => ((await call("GET", `/collections${q}`, { headers: ada.headers })).json.items as Json[]).map((c) => c.title);
    expect(await titles("")).toEqual(["cherry", "Apple", "banana"]);
    expect(await titles("?sort=added")).toEqual(["cherry", "Apple", "banana"]);
    expect(await titles("?sort=updated")).toEqual(["banana", "cherry", "Apple"]);
    // Names sort without regard to case.
    expect(await titles("?sort=name")).toEqual(["Apple", "banana", "cherry"]);
    expect((await call("GET", "/collections?sort=size", { headers: ada.headers })).status).toBe(400);
    // A cursor from one order doesn't resume another.
    expect((await call("GET", `/collections?sort=name&cursor=${made[0]}`, { headers: ada.headers })).status).toBe(400);
  });

  it("sorts what's shared with the viewer by the same orders", async () => {
    const owner = await makePerson("lender");
    const reader = await makePerson("borrower");
    for (const title of ["zinnia", "aster"]) {
      const c = (await call("POST", "/collections", { headers: owner.headers, body: { title } })).json;
      await call("POST", `/collections/${c.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: reader.handle, role: "view" } });
    }
    const titles = async (q: string) => ((await call("GET", `/collections?shared=true${q}`, { headers: reader.headers })).json.items as Json[]).map((c) => c.title);
    expect(await titles("&sort=name")).toEqual(["aster", "zinnia"]);
    expect(await titles("&sort=added")).toEqual(["aster", "zinnia"]);
  });
});

describe("sorting a collection's items", () => {
  it("orders by hand, newest added, most recently changed, or name, and opens in the saved default", async () => {
    const ada = await makePerson("itemsorter");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Fruit" } })).json;
    for (const name of ["banana", "Apple", "cherry"]) {
      await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name }), title: name } }] } });
    }
    const all = (await call("GET", `/collections/${c.id}`, { headers: ada.headers })).json.items as Json[];
    // The first one added changes last, so it is the most recently changed.
    await env.DB.prepare("UPDATE relation SET updated_at = ? WHERE id = ?").bind("2099-01-01T00:00:00.000Z", all[0]!.id).run();
    const names = async (q: string) => {
      const res = (await call("GET", `/collections/${c.id}${q}`, { headers: ada.headers })).json;
      return { sort: res.sort, names: (res.items as Json[]).map((i) => (i.entity as Json).title) };
    };
    expect(await names("")).toEqual({ sort: "position", names: ["banana", "Apple", "cherry"] });
    expect(await names("?sort=added")).toEqual({ sort: "added", names: ["cherry", "Apple", "banana"] });
    expect(await names("?sort=updated")).toEqual({ sort: "updated", names: ["banana", "cherry", "Apple"] });
    expect(await names("?sort=name")).toEqual({ sort: "name", names: ["Apple", "banana", "cherry"] });

    // Saved as the default, it is the order the collection opens in; asking for another still works.
    expect((await call("PATCH", `/collections/${c.id}`, { headers: ada.headers, body: { default_sort: "name" } })).json.default_sort).toBe("name");
    expect(await names("")).toEqual({ sort: "name", names: ["Apple", "banana", "cherry"] });
    expect(await names("?sort=position")).toEqual({ sort: "position", names: ["banana", "Apple", "cherry"] });

    // A cursor from one order doesn't resume another.
    expect((await call("GET", `/collections/${c.id}?sort=position&cursor=k.name.WyJiIiwiYyJd`, { headers: ada.headers })).status).toBe(400);
    expect((await call("GET", `/collections/${c.id}?sort=name&cursor=1:abc`, { headers: ada.headers })).status).toBe(400);
  });

  it("keeps a person's Collections order on their account, and only theirs", async () => {
    const ada = await makePerson("keeper");
    expect((await call("GET", "/me", { headers: ada.headers })).json.collections_sort).toBeNull();
    await call("PATCH", "/me", { headers: ada.headers, body: { collections_sort: "name" } });
    expect((await call("GET", "/me", { headers: ada.headers })).json.collections_sort).toBe("name");
    expect((await call("PATCH", "/me", { headers: ada.headers, body: { collections_sort: "size" } })).status).toBe(400);
    await call("PATCH", "/me", { headers: ada.headers, body: { collections_sort: null } });
    expect((await call("GET", "/me", { headers: ada.headers })).json.collections_sort).toBeNull();
  });
});

describe("the light paths behind a page (plans/13 latency)", () => {
  it("types a collection by declaration or by its items, counts what it holds, and says who it is shared with", async () => {
    const a = await makePerson("typer");
    const b = await makePerson("typee");
    const recipe = (name: string) => ({ entity: { media_type: "application/ld+json", subtype: "Recipe", body: JSON.stringify({ "@type": "Recipe", name }), title: name } });
    const place = (name: string) => ({ entity: { media_type: "application/ld+json", subtype: "Place", body: JSON.stringify({ "@type": "Place", name }), title: name } });

    // Declared: the type is there before any item is.
    const declared = await call("POST", "/collections", { headers: a.headers, body: { title: "Weeknight", item_type: "application/ld+json", item_subtype: "Recipe" } });
    expect(declared.status).toBe(201);
    expect(declared.json).toMatchObject({ item_type: "application/ld+json", item_subtype: "Recipe", type: { media_type: "application/ld+json", subtype: "Recipe" }, type_source: "declared", types: [], item_count: 0, shared_with: 0 });

    // Inferred: every item agrees, then one does not.
    const plain = await call("POST", "/collections", { headers: a.headers, body: { title: "Mixed later" } });
    expect(plain.json).toMatchObject({ type: null, type_source: null, types: [] });
    await call("POST", `/collections/${plain.json.id}/items`, { headers: a.headers, body: { items: [recipe("Carbonara"), recipe("Cacio e pepe")] } });
    let got = await call("GET", `/collections/${plain.json.id}`, { headers: a.headers });
    expect(got.json).toMatchObject({ type: { media_type: "application/ld+json", subtype: "Recipe" }, type_source: "items", item_count: 2, types: [{ media_type: "application/ld+json", subtype: "Recipe", count: 2 }] });
    await call("POST", `/collections/${plain.json.id}/items`, { headers: a.headers, body: { items: [place("Tsuta")] } });
    got = await call("GET", `/collections/${plain.json.id}`, { headers: a.headers });
    expect(got.json).toMatchObject({ type: null, type_source: null, item_count: 3 });
    expect((got.json.types as { count: number }[]).map((t) => t.count)).toEqual([2, 1]);

    // Declaring wins over mixed items; clearing returns to inference.
    await call("PATCH", `/collections/${plain.json.id}`, { headers: a.headers, body: { item_type: "application/ld+json", item_subtype: "Recipe" } });
    got = await call("GET", `/collections/${plain.json.id}`, { headers: a.headers });
    expect(got.json).toMatchObject({ type_source: "declared", item_subtype: "Recipe" });
    await call("PATCH", `/collections/${plain.json.id}`, { headers: a.headers, body: { item_type: null, item_subtype: null } });
    got = await call("GET", `/collections/${plain.json.id}`, { headers: a.headers });
    expect(got.json).toMatchObject({ type: null, type_source: null, item_type: null });

    // Shared with named people shows as such, not as "custom" alone.
    await call("POST", `/collections/${plain.json.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    const list = await call("GET", "/collections", { headers: a.headers });
    const mine = (list.json.items as { id: string; shared_with: number; visibility: string }[]).find((c) => c.id === plain.json.id)!;
    expect(mine).toMatchObject({ shared_with: 1, visibility: "custom" });

    // Saved's types are its synthetic collections: the histogram, and the chip key as a filter.
    const savedId = (await call("GET", "/me/saved?limit=0", { headers: a.headers })).json.id as string;
    await call("POST", `/collections/${savedId}/items`, { headers: a.headers, body: { items: [recipe("Ragu"), place("Blue Bottle")] } });
    const saved = await call("GET", "/me/saved?limit=0", { headers: a.headers });
    expect((saved.json.types as { subtype: string; count: number }[]).map((t) => t.subtype).sort()).toEqual(["Place", "Recipe"]);
    const recipes = await call("GET", "/me/saved?type=application%2Fld%2Bjson%3BRecipe", { headers: a.headers });
    expect((recipes.json.items as { entity: { subtype: string } }[]).map((i) => i.entity.subtype)).toEqual(["Recipe"]);
    const ld = await call("GET", "/me/saved?type=application%2Fld%2Bjson", { headers: a.headers });
    expect((ld.json.items as unknown[]).length).toBe(2);
  });

  it("lists the viewer's own collections for the rail, newest change first, without Saved or anyone else's", async () => {
    const a = await makePerson("railer");
    const b = await makePerson("otherrailer");
    const first = await call("POST", "/collections", { headers: a.headers, body: { title: "First" } });
    await call("POST", "/collections", { headers: a.headers, body: { title: "Second", item_type: "application/ld+json", item_subtype: "Recipe" } });
    await call("POST", "/collections", { headers: b.headers, body: { title: "Not mine" } });
    await call("PATCH", `/collections/${first.json.id}`, { headers: a.headers, body: { title: "First, renamed" } });
    const nav = await call("GET", "/me/nav", { headers: a.headers });
    expect(nav.status).toBe(200);
    const list = nav.json.collections as { title: string; kind: string; slug: string; item_subtype: string | null }[];
    expect(list.map((c) => c.title)).toEqual(["First, renamed", "Second"]);
    expect(list[1]).toMatchObject({ kind: "list", item_subtype: "Recipe" });
    expect(list[0]!.slug).toBeTruthy();
    expect((await call("GET", "/me/nav")).status).toBe(401);
  });

  it("answers one thing's status without the whole Saved collection, and Saved alone with limit=0", async () => {
    const a = await makePerson("ada");
    const made = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/markdown", body: "# A note" } });
    const id = made.json.id as string;
    expect((await call("GET", `/entities/${id}/status`, { headers: a.headers })).json).toEqual({ status: null });
    await call("PUT", `/entities/${id}/status`, { headers: a.headers, body: { status: "want" } });
    expect((await call("GET", `/entities/${id}/status`, { headers: a.headers })).json).toEqual({ status: "want" });
    expect((await call("GET", `/entities/${id}/status`)).status).toBe(401);
    const summary = await call("GET", "/me/saved?limit=0", { headers: a.headers });
    expect(summary.status).toBe(200);
    expect(summary.json.items).toEqual([]);
    expect(summary.json.item_count).toBe(1);
    expect(((await call("GET", "/me/saved", { headers: a.headers })).json.items as unknown[]).length).toBe(1);
  });

  it("pages a long collection by a cursor, in hand order and in rank order", async () => {
    const a = await makePerson("pager");
    const plain = await list(a.headers, "Cast");
    // One add_items call makes and adds all 120: a request each took long enough to time out under a full parallel run.
    const made = await call("POST", `/collections/${plain.id}/items`, { headers: a.headers, body: { items: Array.from({ length: 120 }, (_, i) => ({ entity: { media_type: LD_JSON, subtype: "Contact", body: JSON.stringify({ name: `P${i}` }), title: `P${i}` } })) } });
    const ids = (made.json.added as Json[]).map((i) => (i.entity as Json).id as string);
    expect(ids).toHaveLength(120);
    const one = await call("GET", `/collections/${plain.id}`, { headers: a.headers });
    expect((one.json.items as Json[]).length).toBe(100);
    // The triple (plans/30): section, position, id; the default section is empty.
    expect(one.json.next).toMatch(/^:\d+:[0-9A-Z]{26}$/);
    const two = await call("GET", `/collections/${plain.id}?cursor=${encodeURIComponent(one.json.next as string)}`, { headers: a.headers });
    expect((two.json.items as Json[]).length).toBe(20);
    expect(two.json.next).toBeNull();
    const seen = new Set([...(one.json.items as Json[]), ...(two.json.items as Json[])].map((i) => (i.entity as Json).id));
    expect(seen.size).toBe(120);
    // A cursor from before plans/24, a bare position, still pages on; so does the pair from before plans/30.
    const old = await call("GET", `/collections/${plain.id}?cursor=${(one.json.items as Json[])[99]!.position}`, { headers: a.headers });
    expect((old.json.items as Json[]).length).toBe(20);
    const pair = await call("GET", `/collections/${plain.id}?cursor=${encodeURIComponent((one.json.next as string).slice(1))}`, { headers: a.headers });
    expect((pair.json.items as Json[]).length).toBe(20);

    // Sorted by rank with nothing ranked yet: everything in hand order, paged by an offset into the computed order (plans/54).
    const ranked = await list(a.headers, "Hot", { kind: "ranked", item_type: LD_JSON, item_subtype: "Contact" });
    await call("POST", `/collections/${ranked.id}/items`, { headers: a.headers, body: { items: ids.map((entity_id) => ({ entity_id })) } });
    const r1 = await call("GET", `/collections/${ranked.id}`, { headers: a.headers });
    expect((r1.json.items as Json[]).length).toBe(100);
    expect(r1.json.next).toMatch(/^k\.rank_owner\./);
    const r2 = await call("GET", `/collections/${ranked.id}?cursor=${encodeURIComponent(r1.json.next as string)}`, { headers: a.headers });
    expect((r2.json.items as Json[]).length).toBe(20);
    expect(r2.json.next).toBeNull();
    const all = new Set([...(r1.json.items as Json[]), ...(r2.json.items as Json[])].map((i) => (i.entity as Json).id));
    expect(all.size).toBe(120);
  });
});
