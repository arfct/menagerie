import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import migration from "../migrations/0027_private_writing.sql?raw";
import { createSession } from "../src/auth/session";
import { nowIso, ulid } from "../src/db/ids";
import { LD_JSON, MARBLE_MEDIA_TYPE } from "../src/entities/types";
import { call, makePerson } from "./helpers";

// Plan 62, item 1.7 (#225): what a person writes (markdown, text, HTML,
// prompts, configs) is stored in their own scope, so identical bytes from two
// people are two rows and neither learns the other stored them; deleting an
// account deletes its personal-scope rows and their R2 objects.

describe("private writing and account deletion", () => {
  it("keeps two people's identical markdown apart, and deleting one account deletes its bytes", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const long = `# Same words\n\n${"same ".repeat(15_000)}`;
    const save = (headers: Record<string, string>) => call("POST", "/entities", { headers, body: { media_type: "text/markdown", body: long, title: "Same" } });
    const ra = await save(a.headers);
    const rb = await save(b.headers);
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
    expect(ra.json.id).not.toBe(rb.json.id);
    // A second save by the same person is the same row.
    expect((await save(b.headers)).json.id).toBe(rb.json.id);
    const aId = ra.json.id as string;
    const bId = rb.json.id as string;
    const aRow = await env.DB.prepare("SELECT r2_key, scope FROM entity WHERE id = ?").bind(aId).first<{ r2_key: string; scope: string }>();
    expect(aRow!.scope).toBe(a.id);
    expect(aRow!.r2_key).toBeTruthy();
    expect(await env.BYTES.get(aRow!.r2_key)).not.toBeNull();

    // A also placed the note in a collection of Bob's.
    const bobs = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob's" } })).json.id as string;
    await call("POST", `/collections/${bobs}/grants`, { headers: b.headers, body: { principal_kind: "person", principal_id: a.handle, role: "edit" } });
    expect((await call("POST", `/collections/${bobs}/items`, { headers: a.headers, body: { items: [{ entity_id: aId }] } })).status).toBe(200);
    // And a drawn cover sits beside a marble of A's.
    const marble = await call("POST", "/entities", { headers: a.headers, body: { media_type: MARBLE_MEDIA_TYPE, body: JSON.stringify({ seed: 7, color: "#FF0000", style: "swirl" }) } });
    expect(marble.status).toBe(201);
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2];
    expect((await call("PUT", `/entities/${marble.json.id}/preview`, { headers: a.headers, body: { png_base64: btoa(String.fromCharCode(...PNG)) } })).status).toBe(204);
    expect(await env.BYTES.get(`preview/${marble.json.id}/card`)).not.toBeNull();

    const s = await createSession(env.DB, a.id);
    expect((await call("DELETE", "/me", { headers: { cookie: `session=${s.cookieValue}` } })).status).toBe(204);

    expect(await env.DB.prepare("SELECT id FROM entity WHERE id = ?").bind(aId).first()).toBeNull();
    expect(await env.BYTES.get(aRow!.r2_key)).toBeNull();
    expect(await env.BYTES.get(`preview/${marble.json.id}/card`)).toBeNull();
    expect(await env.DB.prepare("SELECT id FROM relation WHERE to_id = ?").bind(aId).first()).toBeNull();
    const bobsList = await call("GET", `/collections/${bobs}`, { headers: b.headers });
    expect(bobsList.status).toBe(200);
    expect(bobsList.json.items).toEqual([]);
    const still = await call("GET", `/entities/${bId}/bytes`, { headers: b.headers });
    expect(still.status).toBe(200);
    expect(still.text).toBe(long);
  });

  it("clears Recently deleted of their own entries and of removed items holding their personal things", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const note = (await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/markdown", body: `# Mine ${ulid()}`, title: "Mine" } })).json.id as string;
    const bobs = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob's" } })).json.id as string;
    await call("POST", `/collections/${bobs}/grants`, { headers: b.headers, body: { principal_kind: "person", principal_id: a.handle, role: "edit" } });
    const item = ((await call("POST", `/collections/${bobs}/items`, { headers: a.headers, body: { items: [{ entity_id: note }] } })).json.added as { id: string }[])[0]!.id;
    // Bob removes A's note from his collection; A deletes a collection of their own.
    expect((await call("DELETE", `/collections/${bobs}/items/${item}`, { headers: b.headers })).status).toBe(204);
    const adas = (await call("POST", "/collections", { headers: a.headers, body: { title: "Ada's" } })).json.id as string;
    expect((await call("DELETE", `/collections/${adas}`, { headers: a.headers })).status).toBe(204);
    const trash = async () => (await env.DB.prepare("SELECT id FROM trash WHERE id IN (?, ?)").bind(item, adas).all<{ id: string }>()).results.map((r) => r.id).sort();
    expect(await trash()).toEqual([item, adas].sort());

    const s = await createSession(env.DB, a.id);
    expect((await call("DELETE", "/me", { headers: { cookie: `session=${s.cookieValue}` } })).status).toBe(204);
    expect(await trash()).toEqual([]);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM trash_row WHERE trash_id IN (?, ?)").bind(item, adas).first<{ n: number }>())!.n).toBe(0);
    // The note is gone with A, so Bob has nothing to restore.
    expect((await call("POST", `/me/deleted/${item}/restore`, { headers: b.headers })).status).toBe(404);
  });

  it("does not tell a second writer that someone else stored the same prompt", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const body = JSON.stringify({ "@type": "Prompt", text: "You are a careful editor." });
    const ra = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Prompt", body, title: "Editor" } });
    const rb = await call("POST", "/entities", { headers: b.headers, body: { media_type: LD_JSON, subtype: "Prompt", body, title: "Editor" } });
    expect([ra.status, rb.status]).toEqual([201, 201]);
    expect(ra.json.id).not.toBe(rb.json.id);
    // A shared record is still one row.
    const place = { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name: "Same cafe" }), title: "Same cafe" };
    const pa = await call("POST", "/entities", { headers: a.headers, body: place });
    const pb = await call("POST", "/entities", { headers: b.headers, body: place });
    expect(pa.json.id).toBe(pb.json.id);
  });

  it("migration 0027 moves existing user-written rows into their owner's scope", async () => {
    const owner = await makePerson("old");
    const now = nowIso();
    const seed = async (mediaType: string, subtype: string | null, ownerId: string, body: string, alias?: string) => {
      const id = ulid();
      await env.DB.prepare("INSERT INTO entity (id, media_type, subtype, content_hash, scope, body, size, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?)")
        .bind(id, mediaType, subtype, `hash-${id}`, body, body.length, ownerId, now, now)
        .run();
      if (alias) await env.DB.prepare("INSERT INTO entity_alias (entity_id, uri, scope, created_at) VALUES (?, ?, '', ?)").bind(id, alias, now).run();
      return id;
    };
    const md = await seed("text/markdown", null, owner.id, "# old note", "https://example.com/old-note");
    const prompt = await seed(LD_JSON, "Prompt", owner.id, "{}");
    const yaml = await seed("application/yaml", null, owner.id, "a: 1");
    const orphan = await seed("text/plain", null, "", "nobody's");
    const place = await seed(LD_JSON, "Place", owner.id, "{}");
    const font = await seed("font/woff2", null, owner.id, "x");

    const stmts = migration.replace(/--.*$/gm, "").split(";").map((x) => x.trim()).filter(Boolean);
    // Twice: the migration is safe to run again.
    for (let i = 0; i < 2; i++) for (const sql of stmts) await env.DB.prepare(sql).run();

    const scopeOf = async (id: string) => (await env.DB.prepare("SELECT scope FROM entity WHERE id = ?").bind(id).first<{ scope: string }>())!.scope;
    expect(await scopeOf(md)).toBe(owner.id);
    expect(await scopeOf(prompt)).toBe(owner.id);
    expect(await scopeOf(yaml)).toBe(owner.id);
    // Rows with no owner, shared records, and fonts stay where they are.
    expect(await scopeOf(orphan)).toBe("");
    expect(await scopeOf(place)).toBe("");
    expect(await scopeOf(font)).toBe("");
    const alias = await env.DB.prepare("SELECT scope FROM entity_alias WHERE entity_id = ?").bind(md).first<{ scope: string }>();
    expect(alias?.scope).toBe(owner.id);
  });
});
