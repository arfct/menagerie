import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { ensureProfile } from "../src/marks/store";
import { nowIso, ulid } from "../src/db/ids";
import { call, makePerson, type Json } from "./helpers";

// Plan 62, item 1.4 (#222): adding a thing by id must not republish someone
// else's personal-scope thing. A non-owner's add copies it into their own
// scope; a profile is refused; a shared record is referenced as before. A
// reference written before the rule (by someone who neither owns the thing
// nor the collection) grants nothing.

type Person = Awaited<ReturnType<typeof makePerson>>;

async function list(p: Person, title: string, visibility?: string) {
  const r = await call("POST", "/collections", { headers: p.headers, body: { title, ...(visibility ? { visibility } : {}) } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
async function note(p: Person, text: string) {
  const r = await call("POST", "/entities", { headers: p.headers, body: { media_type: "text/markdown", body: text, title: text.slice(0, 20) } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
async function addById(p: Person, collectionId: string, entityId: string) {
  return call("POST", `/collections/${collectionId}/items`, { headers: p.headers, body: { items: [{ entity_id: entityId }] } });
}
const itemIds = (j: Json) => (j.items as { entity: { id: string } }[]).map((i) => i.entity.id);

describe("republish by reference", () => {
  it("copies a private note B adds by id, and revoking B leaves A's note unreadable through B's collection", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const secretNote = await note(a, "# my diary\n\nonly for me and bob");
    const shared = await list(a, "Shared with Bob");
    expect((await addById(a, shared, secretNote)).status).toBe(200);
    await call("POST", `/collections/${shared}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    expect((await call("GET", `/entities/${secretNote}`, { headers: b.headers })).status).toBe(200);

    const mine = await list(b, "Bob's public", "public");
    const added = await addById(b, mine, secretNote);
    expect(added.status).toBe(200);
    const result = (added.json.results as Json[])[0]!;
    expect(result.status).toBe("added");
    // A copy in Bob's scope, not A's row; it says where it came from.
    const copyId = result.entity_id as string;
    expect(copyId).not.toBe(secretNote);
    const copy = await env.DB.prepare("SELECT owner_id, scope FROM entity WHERE id = ?").bind(copyId).first<{ owner_id: string; scope: string }>();
    expect(copy).toEqual({ owner_id: b.id, scope: b.id });
    const derived = await env.DB.prepare("SELECT to_id FROM relation WHERE kind = 'derived_from' AND from_id = ?").bind(copyId).first<{ to_id: string }>();
    expect(derived?.to_id).toBe(secretNote);

    // A revokes Bob. (Removing all access at once is the web app's alone, plans/62 decision 4.)
    expect((await call("DELETE", `/collections/${shared}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.id } })).status).toBe(204);
    // Signed out: Bob's public collection shows his copy, never A's row, and A's id and bytes are closed.
    const pub = await call("GET", `/collections/${mine}`);
    expect(pub.status).toBe(200);
    expect(itemIds(pub.json)).toEqual([copyId]);
    expect((await call("GET", `/entities/${secretNote}`)).status).toBe(404);
    expect((await call("GET", `/entities/${secretNote}/bytes`)).status).toBe(404);
    expect((await call("GET", `/entities/${secretNote}`, { headers: b.headers })).status).toBe(404);
    // Bob keeps his copy.
    expect((await call("GET", `/entities/${copyId}/bytes`)).text).toContain("only for me and bob");
  });

  it("gives nothing through a reference written before the rule by someone who owns neither the thing nor the collection", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const contact = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Contact", body: JSON.stringify({ "@type": "Contact", name: "Dr. Private", telephone: "+1 555 0100" }), title: "Dr. Private" } });
    expect(contact.status).toBe(201);
    const contactId = contact.json.id as string;
    const mine = await list(b, "Bob's public", "public");
    const now = nowIso();
    // The row add_items used to write: Bob's collection, Bob as author, A's contact.
    await env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, position, visibility, created_at, updated_at) VALUES (?, 'member', ?, ?, 'entity', ?, 1, 'inherit', ?, ?)")
      .bind(ulid(), mine, contactId, b.id, now, now)
      .run();
    expect((await call("GET", `/entities/${contactId}`)).status).toBe(404);
    expect((await call("GET", `/entities/${contactId}/bytes`)).status).toBe(404);
    expect((await call("GET", `/entities/${contactId}`, { headers: b.headers })).status).toBe(404);
    const pub = await call("GET", `/collections/${mine}`);
    expect(pub.status).toBe(200);
    expect(itemIds(pub.json)).not.toContain(contactId);
    expect(JSON.stringify(pub.json)).not.toContain("555 0100");
  });

  it("keeps the owner's own placement: an editor sees what the owner added, and the owner may add to someone else's collection", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const c = await makePerson("cy");
    const bobs = await list(b, "Bob's shared");
    await call("POST", `/collections/${bobs}/grants`, { headers: b.headers, body: { principal_kind: "person", principal_id: a.handle, role: "edit" } });
    await call("POST", `/collections/${bobs}/grants`, { headers: b.headers, body: { principal_kind: "person", principal_id: c.handle, role: "view" } });
    const mine = await note(a, "ada's recipe card");
    const added = await addById(a, bobs, mine);
    // A owns the note, so it is referenced, not copied, and Cy sees it through Bob's collection.
    expect((added.json.results as Json[])[0]!.entity_id).toBe(mine);
    expect((await call("GET", `/entities/${mine}/bytes`, { headers: c.headers })).status).toBe(200);
    // Bob adds it to another collection of his own: that copies.
    const other = await list(b, "Bob's other");
    expect((await addById(b, other, mine)).json.results).toMatchObject([{ status: "added" }]);
    expect(((await addById(b, other, mine)).json.results as Json[])[0]!.entity_id).not.toBe(mine);
  });

  it("refuses a profile added by anyone but its owner, and references shared records", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    await ensureProfile(env, { id: a.id, display_name: a.handle });
    const shared = await list(a, "Shared");
    await call("POST", `/collections/${shared}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    expect(((await addById(a, shared, a.id)).json.results as Json[])[0]!.status).toBe("added");
    const place = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name: "Corner cafe" }), title: "Corner cafe" } });
    await addById(a, shared, place.json.id as string);
    const mine = await list(b, "Bob's");
    expect(((await addById(b, mine, a.id)).json.results as Json[])[0]!.status).toBe("unresolved");
    const p = ((await addById(b, mine, place.json.id as string)).json.results as Json[])[0]!;
    expect(p).toMatchObject({ status: "added", entity_id: place.json.id });
  });

  it("copies on copy, move, and duplicate out of someone else's collection", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const n = await note(a, "copy me if you can");
    const shared = await list(a, "Shared");
    await addById(a, shared, n);
    await call("POST", `/collections/${shared}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "edit" } });
    const got = await call("GET", `/collections/${shared}`, { headers: b.headers });
    const itemId = (got.json.items as Json[])[0]!.id as string;
    const mine = await list(b, "Bob's");
    const copied = await call("POST", `/collections/${shared}/items/copy`, { headers: b.headers, body: { item_ids: [itemId], to: mine } });
    expect(copied.status).toBe(200);
    expect(((copied.json.copied as Json[])[0]!.entity as Json).id).not.toBe(n);
    const dup = await call("POST", `/collections/${shared}/duplicate`, { headers: b.headers, body: {} });
    expect(dup.status).toBe(201);
    expect(itemIds(dup.json)).not.toContain(n);
    expect(itemIds(dup.json)).toHaveLength(1);
    const moveTo = await list(b, "Bob's moved");
    const moved = await call("POST", `/collections/${shared}/items/move`, { headers: b.headers, body: { item_ids: [itemId], to: moveTo } });
    expect(moved.status).toBe(200);
    expect(((moved.json.moved as Json[])[0]!.entity as Json).id).not.toBe(n);
  });
});
