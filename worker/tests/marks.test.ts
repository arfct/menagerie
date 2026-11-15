import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Marks (plans/25): want, done, own, and like, as edges from a person to a
// thing; the type's words; who sees them; and the move from statuses.

async function thing(headers: Record<string, string>, subtype: string, name: string) {
  return (await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype, body: JSON.stringify({ "@type": subtype, name }), title: name } })).json.id as string;
}
async function friends(a: { handle: string; headers: Record<string, string> }, b: { handle: string; headers: Record<string, string> }) {
  await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
  await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
}
const items = (j: Json) => j.items as Json[];

describe("marks", () => {
  it("sets each mark on its own, with the type's words; done clears want, and want can come back", async () => {
    const a = await makePerson("reader");
    const book = await thing(a.headers, "Book", "Piranesi");
    const want = await call("PUT", `/entities/${book}/marks`, { headers: a.headers, body: { want: true, own: true } });
    expect(want.status).toBe(200);
    expect(want.json).toMatchObject({ want: true, own: true, done: null, like: null, private: false });
    expect(want.json.words).toMatchObject({ want: { label: "Want to read", again: "Want to read again" }, done: { label: "Read", verb: "read" }, own: { label: "Own" } });

    // Finishing ends the want; owning it stays.
    const read = await call("PUT", `/entities/${book}/marks`, { headers: a.headers, body: { done: true } });
    expect(read.json).toMatchObject({ want: false, own: true, done: { times: 1 } });
    // Wanting it again, and reading it again, count.
    await call("PUT", `/entities/${book}/marks`, { headers: a.headers, body: { want: true } });
    const again = await call("PUT", `/entities/${book}/marks`, { headers: a.headers, body: { done: true, want: true } });
    expect(again.json).toMatchObject({ want: true, done: { times: 2 } });
    // Clearing one leaves the rest.
    expect((await call("PUT", `/entities/${book}/marks`, { headers: a.headers, body: { own: false } })).json).toMatchObject({ own: false, want: true });

    // A marked thing is kept in Saved, and Saved filters by mark.
    const saved = await call("GET", "/me/saved?mark=done", { headers: a.headers });
    expect(items(saved.json).map((i) => (i.entity as Json).id)).toEqual([book]);
    expect(items(saved.json)[0]).toMatchObject({ marks: { want: true, done: { times: 2 } }, status: "been" });
    expect(items((await call("GET", "/me/saved?mark=own", { headers: a.headers })).json)).toEqual([]);
  });

  it("keeps the status routes as aliases for one release", async () => {
    const a = await makePerson("legacy");
    const place = await thing(a.headers, "Place", "Canlis");
    expect((await call("PUT", `/entities/${place}/status`, { headers: a.headers, body: { status: "been" } })).status).toBe(200);
    expect((await call("GET", `/entities/${place}/marks`, { headers: a.headers })).json).toMatchObject({ done: { times: 1 }, want: false });
    expect((await call("GET", `/entities/${place}/status`, { headers: a.headers })).json).toEqual({ status: "been" });
    await call("PUT", `/entities/${place}/status`, { headers: a.headers, body: { status: "recommend" } });
    expect((await call("GET", `/entities/${place}/marks`, { headers: a.headers })).json).toMatchObject({ like: { item_id: expect.any(String) } });
    await call("PUT", `/entities/${place}/status`, { headers: a.headers, body: { status: null } });
    expect((await call("GET", `/entities/${place}/marks`, { headers: a.headers })).json).toMatchObject({ want: false, done: null, own: false, like: null });
  });

  it("counts a like on the item it was given on, one per item, and leaves private likes out", async () => {
    const owner = await makePerson("lister");
    const fan = await makePerson("fan");
    const quiet = await makePerson("quiet");
    const place = await thing(owner.headers, "Place", "Shilin");
    const l1 = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Night markets", visibility: "public" } })).json;
    const l2 = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Taipei", visibility: "public" } })).json;
    const i1 = ((await call("POST", `/collections/${l1.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: place }] } })).json.added as Json[])[0]!.id as string;
    const i2 = ((await call("POST", `/collections/${l2.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: place }] } })).json.added as Json[])[0]!.id as string;
    for (const id of [l1.id, l2.id]) await call("POST", `/collections/${id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: fan.handle, role: "comment" } });
    await call("POST", `/collections/${l1.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: quiet.handle, role: "comment" } });

    expect((await call("PUT", `/collections/${l1.id}/items/${i1}/like`, { headers: fan.headers })).status).toBe(204);
    const one = items((await call("GET", `/collections/${l1.id}`, { headers: fan.headers })).json)[0]!;
    expect(one).toMatchObject({ likes: 1, liked: true, marks: { like: { item_id: i1 } } });
    // A heart given on the other list is a second heart (plans/62 decision 6): the first stays.
    await call("PUT", `/collections/${l2.id}/items/${i2}/like`, { headers: fan.headers });
    expect(items((await call("GET", `/collections/${l1.id}`, { headers: fan.headers })).json)[0]).toMatchObject({ likes: 1, liked: true });
    expect(items((await call("GET", `/collections/${l2.id}`, { headers: fan.headers })).json)[0]).toMatchObject({ likes: 1, liked: true });
    // A like kept private shows to its giver and counts for no one: the one counted is the fan's.
    await call("PUT", "/hearts", { headers: quiet.headers, body: { collection: l1.id, target: { item: i1 } } });
    await call("PUT", `/entities/${place}/marks`, { headers: quiet.headers, body: { private: true } });
    expect(items((await call("GET", `/collections/${l1.id}`, { headers: quiet.headers })).json)[0]).toMatchObject({ likes: 1, liked: true });
    // Unliking takes back the heart on that item only.
    expect((await call("DELETE", `/collections/${l2.id}/items/${i2}/like`, { headers: fan.headers })).status).toBe(204);
    expect(items((await call("GET", `/collections/${l2.id}`, { headers: fan.headers })).json)[0]).toMatchObject({ likes: 0, liked: false });
    expect(items((await call("GET", `/collections/${l1.id}`, { headers: fan.headers })).json)[0]).toMatchObject({ likes: 1, liked: true });
    // A like is a heart, given in a collection (plans/61): marks no longer take one.
    const other = await thing(fan.headers, "Place", "Elsewhere");
    expect((await call("PUT", `/entities/${other}/marks`, { headers: fan.headers, body: { like: true, item_id: i1 } })).status).toBe(400);
  });

  it("shows marks to friends who may see the thing, and never private ones or to strangers", async () => {
    const a = await makePerson("goer");
    const b = await makePerson("pal");
    const c = await makePerson("stranger");
    await friends(a, b);
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Eats", visibility: "public" } })).json;
    const place = await thing(a.headers, "Place", "Canlis");
    // Places are global things anyone may see; an event is kept in its maker's own scope.
    const hidden = await thing(a.headers, "Event", "A private party");
    const added = await call("POST", `/collections/${list.id}/items`, { headers: a.headers, body: { items: [{ entity_id: place }] } });
    await call("PUT", `/entities/${place}/marks`, { headers: a.headers, body: { done: true } });
    await call("PUT", "/hearts", { headers: a.headers, body: { collection: list.id, target: { item: (added.json.added as Json[])[0]!.id } } });
    await call("PUT", `/entities/${hidden}/marks`, { headers: a.headers, body: { want: true } });

    // A friend on the thing's page sees how their friend marked it; a stranger sees no one.
    const seen = await call("GET", `/entities/${place}/marks`, { headers: b.headers });
    expect((seen.json.friends as Json[]).map((f) => [(f.person as Json).handle, (f.kinds as string[]).sort()])).toEqual([[a.handle, ["done", "like"]]]);
    expect((await call("GET", `/entities/${place}/marks`, { headers: c.headers })).json.friends).toEqual([]);

    // The feed tells the friend about the mark on a thing they can reach, and not about one they can't; the heart is logged on its collection (plans/61).
    const feed = items((await call("GET", "/me/feed", { headers: b.headers })).json).filter((x) => x.verb === "marked");
    expect(feed.map((x) => [(x.target as Json).id, (x.attrs as Json).kind]).sort()).toEqual([[place, "done"]]);

    // Private for one thing: gone from the friend's view.
    await call("PUT", `/entities/${place}/marks`, { headers: a.headers, body: { private: true } });
    expect((await call("GET", `/entities/${place}/marks`, { headers: b.headers })).json.friends).toEqual([]);
    await call("PUT", `/entities/${place}/marks`, { headers: a.headers, body: { private: false } });
    // Only me, for everything: gone too, the overlap included.
    await call("PUT", `/entities/${place}/marks`, { headers: b.headers, body: { want: true } });
    expect(items((await call("GET", `/people/${a.handle}/overlap`, { headers: b.headers })).json).map((x) => [x.mine, (x.theirs as string[]).sort()])).toEqual([[["want"], ["done", "like"]]]);
    expect((await call("PATCH", "/me", { headers: a.headers, body: { marks_visibility: "me" } })).status).toBe(200);
    expect((await call("GET", "/me", { headers: a.headers })).json.marks_visibility).toBe("me");
    expect((await call("GET", `/entities/${place}/marks`, { headers: b.headers })).json.friends).toEqual([]);
    expect(items((await call("GET", `/people/${a.handle}/overlap`, { headers: b.headers })).json)).toEqual([]);
    expect(items((await call("GET", "/me/feed", { headers: b.headers })).json).filter((x) => x.verb === "marked")).toEqual([]);
  });

  it("gives every new account a profile with its own id, seen by friends", async () => {
    const { findOrCreatePerson } = await import("../src/auth/people");
    const { person } = await findOrCreatePerson(env, { provider: "email", subject: `profile-${Date.now()}`, email: null, name: "Pat" });
    const row = await env.DB.prepare("SELECT media_type, subtype, scope, owner_id, title FROM entity WHERE id = ?").bind(person.id).first();
    expect(row).toMatchObject({ media_type: LD_JSON, subtype: "Person", scope: person.id, owner_id: person.id, title: "Pat" });
    const grant = await env.DB.prepare("SELECT principal_kind, role FROM access_grant WHERE resource_id = ?").bind(person.id).first();
    expect(grant).toMatchObject({ principal_kind: "friends", role: "view" });
  });

  it("moves statuses and item likes into marks, one of each per person and thing", async () => {
    const a = await makePerson("mover");
    const place = await thing(a.headers, "Place", "Old place");
    const book = await thing(a.headers, "Book", "Old book");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Old list" } })).json;
    const item = ((await call("POST", `/collections/${list.id}/items`, { headers: a.headers, body: { items: [{ entity_id: place }] } })).json.added as Json[])[0]!.id as string;
    const saved = (await call("GET", "/me/saved?limit=0", { headers: a.headers })).json.id as string;
    const now = new Date().toISOString();
    // Rows as they were before plan 25: a status from Saved, and a like as a reaction on the membership.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'status', ?, ?, 'entity', ?, ?, 'me', ?, ?)").bind("01OLDSTATUSPLACE0000000001", saved, place, a.id, JSON.stringify({ status: "been" }), now, now),
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'status', ?, ?, 'entity', ?, ?, 'me', ?, ?)").bind("01OLDSTATUSBOOK00000000001", saved, book, a.id, JSON.stringify({ status: "recommend" }), now, now),
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'reaction', ?, NULL, 'relation', ?, ?, 'inherit', ?, ?)").bind("01OLDLIKE00000000000000001", item, a.id, JSON.stringify({ emoji: "like" }), now, now),
    ]);
    // The migration's moves, run again over those rows (the schema parts already ran).
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0008"))!;
    const moves = migration.queries.flatMap((q) => q.split(/;\s*\n/)).map((q) => q.replace(/^(\s*--.*\n)*/, "").trim()).filter((q) => /^(UPDATE|DELETE)\b/i.test(q));
    for (const q of moves) await env.DB.prepare(q).run();

    const marks = await env.DB.prepare("SELECT kind, from_id, to_id, attrs, visibility FROM relation WHERE from_id = ? AND kind IN ('want', 'done', 'own', 'like') ORDER BY kind, to_id").bind(a.id).all<{ kind: string; to_id: string; attrs: string; visibility: string }>();
    expect(marks.results.map((m) => [m.kind, m.to_id, JSON.parse(m.attrs), m.visibility])).toEqual(
      [
        ["done", place, { times: 1, last_at: now }, "inherit"],
        ["like", book, {}, "inherit"],
        ["like", place, { item_id: item }, "inherit"],
      ].sort((x, y) => `${x[0]}${x[1]}`.localeCompare(`${y[0]}${y[1]}`)),
    );
    expect((await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'status'").first<{ n: number }>())?.n).toBe(0);
    // The like counts on its item again.
    expect(items((await call("GET", `/collections/${list.id}`, { headers: a.headers })).json)[0]).toMatchObject({ likes: 1, liked: true });
  });
});
