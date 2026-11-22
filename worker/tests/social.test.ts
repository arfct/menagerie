import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { createSession } from "../src/auth/session";
import { LD_JSON } from "../src/entities/types";
import { secret, sha256Hex } from "../src/db/ids";
import { call, makePerson, type Json } from "./helpers";

// Step 11's exit tests: after a block neither person appears to the other
// on any surface enumerated here; after deletion no row names the person
// except tombstoned comments, and the handle resolves to nothing.

async function place(headers: Record<string, string>, name: string) {
  return (await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } })).json.id as string;
}
const items = (j: Json) => j.items as Json[];

describe("graph", () => {
  it("adding to Friends is one person's act, told once; both added is friends; removing is quiet (plans/48)", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    expect((await call("PUT", `/people/${b.handle}/follow`, { headers: a.headers })).status).toBe(404);
    const rel = (await call("GET", `/people/${b.handle}`, { headers: a.headers })).json.relationship as Json;
    expect(rel).toEqual({ you_share: false, shares_with_you: false, friends: false, blocked: false });

    // Ada adds Bob: at once, one way.
    const added = await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    expect(added.json).toEqual({ you_share: true, shares_with_you: false, friends: false, blocked: false });
    expect(((await call("GET", `/people/${a.handle}`, { headers: b.headers })).json.relationship as Json)).toMatchObject({ shares_with_you: true, you_share: false });
    // Ada's Friends holds Bob; Bob sees Ada under who shares with him, new, and the rail counts it until he looks.
    expect((await call("GET", "/me/friends", { headers: a.headers })).json).toMatchObject({ friends: [{ id: b.id, mutual: false }], shares_with_you: [] });
    expect((await call("GET", "/me/friends", { headers: b.headers })).json).toMatchObject({ friends: [], shares_with_you: [{ id: a.id, new: true }] });
    expect((await call("GET", "/me/nav", { headers: b.headers })).json.waiting).toEqual({ friends: 1, inbox: 0 });
    expect((await call("POST", "/me/friends/seen", { headers: b.headers })).status).toBe(204);
    expect((await call("GET", "/me/nav", { headers: b.headers })).json.waiting).toEqual({ friends: 0, inbox: 0 });
    expect(((await call("GET", "/me/friends", { headers: b.headers })).json.shares_with_you as Json[])[0]!.new).toBe(false);
    // Bob was told; adding again tells nothing new.
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).map((n) => (n.activity as Json).verb)).toEqual(["friend_added"]);
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).length).toBe(1);

    // Ada's friends-shared collection is Bob's to see; Bob's isn't Ada's until he adds her.
    const adas = (await call("POST", "/collections", { headers: a.headers, body: { title: "Ada's friends", visibility: "friends" } })).json;
    const bobs = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob's friends", visibility: "friends" } })).json;
    expect((await call("GET", `/collections/${adas.id}`, { headers: b.headers })).status).toBe(200);
    expect((await call("GET", `/collections/${bobs.id}`, { headers: a.headers })).status).toBe(404);

    // Bob adds back: friends.
    expect((await call("POST", `/people/${a.handle}/friend`, { headers: b.headers })).json).toMatchObject({ friends: true });
    expect((await call("GET", `/collections/${bobs.id}`, { headers: a.headers })).status).toBe(200);
    expect(items((await call("GET", "/me/notifications", { headers: a.headers })).json).map((n) => (n.activity as Json).verb)).toEqual(["befriended"]);
    expect((await call("GET", "/me/friends", { headers: a.headers })).json).toMatchObject({ friends: [{ id: b.id, mutual: true }] });

    // Ada removes Bob, quietly: Bob loses Ada's, keeps adding his; nobody is told.
    expect((await call("DELETE", `/people/${b.handle}/friend`, { headers: a.headers })).status).toBe(204);
    expect((await call("GET", `/collections/${adas.id}`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/collections/${bobs.id}`, { headers: a.headers })).status).toBe(200);
    expect(((await call("GET", `/people/${b.handle}`, { headers: a.headers })).json.relationship as Json)).toMatchObject({ you_share: false, shares_with_you: true, friends: false });
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).length).toBe(1);
  });

  it("the feed is who you added; marks and adds are told only as their owners allow (plans/48)", async () => {
    const a = await makePerson("fen");
    const b = await makePerson("gil");
    await call("POST", "/collections", { headers: b.headers, body: { title: "Gil's spots", visibility: "friends" } });
    // Gil adds Fen: Fen's feed stays empty until Fen adds Gil.
    await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
    expect(items((await call("GET", "/me/feed", { headers: a.headers })).json)).toEqual([]);
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    const verbs = items((await call("GET", "/me/feed", { headers: a.headers })).json).map((x) => x.verb);
    expect(verbs).toContain("created");
    // Gil's one-way add of Fen was never anyone's news; becoming friends is.
    expect(verbs).not.toContain("friend_added");
    // Overlap reads Gil's marks only because Gil added Fen.
    expect((await call("GET", `/people/${b.handle}/overlap`, { headers: a.headers })).status).toBe(200);
    await call("DELETE", `/people/${a.handle}/friend`, { headers: b.headers });
    expect((await call("GET", `/people/${b.handle}/overlap`, { headers: a.headers })).status).toBe(403);
  });

  it("adding a friend, by profile or by email, never sends an email (decided 2026-10-17)", async () => {
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).startsWith("https://api.resend.com/")) sent.push(String(input));
      return new Response("{}", { status: 200 });
    });
    try {
      const mailEnv = { ...env, RESEND_API_KEY: "re_test", SESSION_SECRET: "mail-test", SEND_FROM_EMAIL: "Menagerie <hello@menagerie.fyi>" as const };
      const a = await makePerson("kai");
      const b = await makePerson("lea");
      const leaEmail = `lea-${Math.random().toString(36).slice(2, 8)}@example.com`;
      await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)").bind(leaEmail, b.id, leaEmail, new Date().toISOString()).run();
      await call("POST", `/people/${b.handle}/friend`, { headers: a.headers, env: mailEnv });
      // A known address adds at once; an unknown one waits. Neither mails anyone.
      const c = await makePerson("max");
      expect((await call("POST", "/me/friend-invites", { headers: c.headers, body: { email: leaEmail }, env: mailEnv })).json.kind).toBe("added");
      expect((await call("POST", "/me/friend-invites", { headers: c.headers, body: { email: `nobody-${Math.random().toString(36).slice(2, 8)}@example.com` }, env: mailEnv })).status).toBe(201);
      expect(sent).toEqual([]);
      expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).map((n) => (n.activity as Json).verb)).toEqual(["friend_added", "friend_added"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a friend link opens its owner's profile and changes nothing; adding is the opener's act", async () => {
    const a = await makePerson("linker");
    const b = await makePerson("opener");
    const made = await call("POST", "/me/friend-link", { headers: a.headers, body: {} });
    expect(made.status).toBe(200);
    // The link is the owner's profile with the token, so it unfurls and lands as them.
    expect(String(made.json.url)).toMatch(new RegExp(`/@${a.handle}\\?friend=[A-Za-z0-9_-]{8,}$`));
    const token = new URL(String(made.json.url)).searchParams.get("friend")!;
    expect((await call("POST", "/me/friend-link", { headers: a.headers, body: {} })).json.url).toBe(made.json.url);
    expect((await call("GET", `/invites/${token}`)).json).toEqual({ kind: "person", person: expect.objectContaining({ handle: a.handle }) });

    // Opening it says where the opener stands and shares nothing either way.
    const opened = await call("POST", `/invites/${token}`, { headers: b.headers });
    expect(opened.json).toMatchObject({ kind: "person", person: { id: a.id, relationship: { you_share: false, shares_with_you: false } } });
    expect((await call("GET", "/me/friends", { headers: a.headers })).json).toMatchObject({ friends: [], shares_with_you: [] });
    // The opener adds the owner; the owner hears, and can add back.
    await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
    expect((await call("GET", "/me/friends", { headers: a.headers })).json).toMatchObject({ shares_with_you: [{ id: b.id }] });

    // A block either way makes the link do nothing; regenerating retires it.
    const d = await makePerson("blocked");
    await call("PUT", `/people/${d.handle}/block`, { headers: a.headers });
    expect((await call("POST", `/invites/${token}`, { headers: d.headers })).status).toBe(404);
    await call("POST", "/me/friend-link", { headers: a.headers, body: { regenerate: true } });
    const e = await makePerson("late");
    expect((await call("POST", `/invites/${token}`, { headers: e.headers })).status).toBe(404);
    expect((await call("GET", `/invites/${token}`)).status).toBe(404);
  });

  it("offers the people you already share a collection with, and a new collection follows your default (plans/48)", async () => {
    const a = await makePerson("hana");
    const b = await makePerson("ivo");
    const c = await makePerson("jun");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Shared" } })).json;
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
    expect(((await call("GET", "/me/known", { headers: a.headers })).json.people as Json[]).map((p) => p.id)).toEqual([b.id]);
    expect(((await call("GET", "/me/known", { headers: b.headers })).json.people as Json[]).map((p) => p.id)).toEqual([a.id]);
    expect((await call("GET", "/me/known", { headers: c.headers })).json.people).toEqual([]);
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    expect((await call("GET", "/me/known", { headers: a.headers })).json.people).toEqual([]);

    // Private unless the maker chose Friends.
    expect((await call("GET", "/me", { headers: a.headers })).json).toMatchObject({ default_visibility: "private" });
    const quiet = (await call("POST", "/collections", { headers: a.headers, body: { title: "Mine" } })).json;
    expect((await call("GET", `/collections/${quiet.id}`, { headers: b.headers })).status).toBe(404);
    await call("PATCH", "/me", { headers: a.headers, body: { default_visibility: "friends" } });
    expect((await call("GET", "/me", { headers: a.headers })).json).toMatchObject({ default_visibility: "friends" });
    const open = (await call("POST", "/collections", { headers: a.headers, body: { title: "Ours" } })).json;
    expect((await call("GET", `/collections/${open.id}`, { headers: b.headers })).status).toBe(200);
    // Saying so still wins.
    const said = (await call("POST", "/collections", { headers: a.headers, body: { title: "Still mine", visibility: "private" } })).json;
    expect((await call("GET", `/collections/${said.id}`, { headers: b.headers })).status).toBe(404);
  });

  it("block hides each person from the other everywhere and breaks every edge and grant", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    // Build every relationship, then block.
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
    const shared = (await call("POST", "/collections", { headers: a.headers, body: { title: "Shared with Bob", visibility: "friends" } })).json;
    await call("POST", `/collections/${shared.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "edit" } });
    const pub = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob public", visibility: "public" } })).json;
    await call("PUT", `/collections/${pub.id}/follow`, { headers: a.headers });
    expect((await call("GET", `/collections/${shared.id}`, { headers: b.headers })).status).toBe(200);

    expect((await call("PUT", `/people/${b.handle}/block`, { headers: a.headers })).status).toBe(204);

    // Profiles, search, collections, and the friends preset all close in both directions.
    expect((await call("GET", `/people/${b.handle}`, { headers: a.headers })).status).toBe(404);
    expect((await call("GET", `/people/${a.handle}`, { headers: b.headers })).status).toBe(404);
    expect(items((await call("GET", `/people?q=${a.handle.slice(0, 6)}`, { headers: b.headers })).json).some((p) => p.id === a.id)).toBe(false);
    expect((await call("GET", `/collections/${shared.id}`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/collections/${pub.id}`, { headers: a.headers })).status).toBe(404);
    expect(items((await call("GET", "/collections?followed=true", { headers: a.headers })).json)).toEqual([]);
    expect(items({ items: (await call("GET", "/me/friends", { headers: a.headers })).json.friends })).toEqual([]);
    const edges = await env.DB.prepare("SELECT kind FROM edge WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").bind(a.id, b.id, b.id, a.id).all<{ kind: string }>();
    expect(edges.results.map((e) => e.kind)).toEqual(["block"]);
    const grants = await env.DB.prepare("SELECT count(*) AS n FROM access_grant WHERE principal_id IN (?, ?)").bind(a.id, b.id).first<{ n: number }>();
    expect(grants?.n).toBe(0);
    // Bob cannot request or comment his way back in.
    expect((await call("POST", `/people/${a.handle}/friend`, { headers: b.headers })).status).toBe(404);
    // A logged-out visitor still sees Bob's public list; the block cannot identify them (plans/03).
    expect((await call("GET", `/collections/${pub.id}`)).status).toBe(200);
    // Unblock restores nothing automatically.
    expect((await call("DELETE", `/people/${b.handle}/block`, { headers: a.headers })).status).toBe(204);
    expect((await call("GET", `/people/${b.handle}`, { headers: a.headers })).status).toBe(200);
    expect(((await call("GET", `/people/${b.handle}`, { headers: a.headers })).json.relationship as Json).friends).toBe(false);
  });
});

describe("groups", () => {
  it("owner-only add by default, members may leave, grants follow the group", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const cc = await makePerson("cyd");
    const g = await call("POST", "/groups", { headers: a.headers, body: { name: "Brooklyn crew", members: [b.handle, "nobody-here-x"] } });
    expect(g.status).toBe(201);
    expect(g.headers.get("x-missing-handles")).toBe("nobody-here-x");
    expect(items({ items: g.json.members }).map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
    expect((await call("POST", `/groups/${g.json.id}/members`, { headers: b.headers, body: { members: [cc.handle] } })).status).toBe(403);
    expect((await call("GET", `/groups/${g.json.id}`, { headers: cc.headers })).status).toBe(404);
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Crew list" } })).json;
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "group", principal_id: g.json.id, role: "edit" } });
    expect((await call("GET", `/collections/${list.id}`, { headers: b.headers })).json.role).toBe("edit");
    expect((await call("DELETE", `/groups/${g.json.id}/members/${b.handle}`, { headers: b.headers })).status).toBe(204);
    expect((await call("GET", `/collections/${list.id}`, { headers: b.headers })).status).toBe(404);
    expect(items((await call("GET", "/groups", { headers: a.headers })).json).map((x) => x.id)).toEqual([g.json.id]);
    expect((await call("DELETE", `/groups/${g.json.id}`, { headers: a.headers })).status).toBe(204);
    const acl = await call("GET", `/collections/${list.id}/acl`, { headers: a.headers });
    expect(acl.json.grants).toEqual([]);
  });
});

describe("comments and reactions", () => {
  it("need the comment role, thread one level, notify the owner, and tombstone on account deletion", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const cc = await makePerson("cyd");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Comments" } })).json;
    const p = await place(a.headers, "Commented place");
    const item = ((await call("POST", `/collections/${list.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p }] } })).json.added as Json[])[0]!;
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: cc.handle, role: "view" } });
    expect((await call("POST", "/comments", { headers: cc.headers, body: { target_kind: "collection", target_id: list.id, body: "nope" } })).status).toBe(403);
    const root = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: item.id, body: "Is the bun good?" } });
    expect(root.status).toBe(201);
    const reply = await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: item.id, body: "Yes.", parent_id: root.json.id } });
    expect(reply.status).toBe(201);
    // A reply to a reply joins the thread one level deep and records what it answered (plans/22).
    const deeper = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: item.id, body: "deeper", parent_id: reply.json.id } });
    expect(deeper.status).toBe(201);
    expect(deeper.json).toMatchObject({ parent_id: reply.json.parent_id, reply_to: reply.json.id });
    expect((await call("PUT", "/reactions", { headers: b.headers, body: { item_id: item.id, emoji: "☕" } })).status).toBe(204);
    expect((await call("PUT", "/reactions", { headers: cc.headers, body: { item_id: item.id, emoji: "☕" } })).status).toBe(403);
    const got = await call("GET", `/collections/${list.id}`, { headers: a.headers });
    expect(items(got.json)[0]!.reactions).toEqual({ counts: { "☕": 1 }, total: 1, mine: null });
    const notes = items((await call("GET", "/me/notifications", { headers: a.headers })).json).map((n) => (n.activity as Json).verb);
    // A reaction is a heart, logged as liked (plans/61, decision 12).
    expect(notes).toEqual(["liked", "commented", "commented"]);
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).map((n) => (n.activity as Json).verb)).toContain("commented");
    // Cyd (view only) cannot delete Bob's comment; Ada (admin) can delete a reply; Bob deleting the root removes the thread.
    expect((await call("DELETE", `/comments/${root.json.id}`, { headers: cc.headers })).status).toBe(403);
    expect((await call("DELETE", `/comments/${reply.json.id}`, { headers: a.headers })).status).toBe(204);
    // Tombstone: Bob deletes his account; his comment stays with no author and an empty body.
    const bobSession = await createSession(env.DB, b.id);
    expect((await call("DELETE", "/me", { headers: { cookie: `session=${bobSession.cookieValue}` } })).status).toBe(204);
    const stone = await env.DB.prepare("SELECT author_id, attrs FROM relation WHERE id = ?").bind(root.json.id).first<{ author_id: string; attrs: string }>();
    expect(stone?.author_id).toBe("");
    expect(JSON.parse(stone!.attrs)).toMatchObject({ tombstoned: true, body: "" });
  });
});

describe("invites and requests", () => {
  it("invites by email become grants at sign-up, and requests resolve to grants", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Invite me", visibility: "link" } })).json;
    const email = `invitee-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const inv = await call("POST", `/collections/${list.id}/invites`, { headers: a.headers, body: { email, role: "edit" } });
    expect(inv.status).toBe(201);
    expect(inv.json).toMatchObject({ email, role: "edit" });
    expect(((await call("GET", `/collections/${list.id}/acl`, { headers: a.headers })).json.pending as Json[]).length).toBe(1);
    // The invitee signs up with that address and holds edit.
    const { findOrCreatePerson } = await import("../src/auth/people");
    const { person } = await findOrCreatePerson(env, { provider: "google", subject: `g-${email}`, email });
    const s = await createSession(env.DB, person.id);
    expect((await call("GET", `/collections/${list.id}`, { headers: { cookie: `session=${s.cookieValue}` } })).json.role).toBe("edit");
    // A known address becomes a grant at once.
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('google', ?, ?, ?, ?)").bind(`g-${b.handle}`, b.id, `${b.handle}@example.com`, new Date().toISOString()).run();
    const direct = await call("POST", `/collections/${list.id}/invites`, { headers: a.headers, body: { email: `${b.handle}@example.com`, role: "view" } });
    expect(direct.status).toBe(201);
    expect(direct.json).toMatchObject({ principal_kind: "person", role: "view" });
    // Bob asks for edit; Ada grants it.
    const req = await call("POST", `/collections/${list.id}/requests`, { headers: b.headers, body: { role: "edit" } });
    expect(req.status).toBe(201);
    expect((await call("POST", `/collections/${list.id}/requests`, { headers: b.headers, body: { role: "edit" } })).status).toBe(409);
    expect(items((await call("GET", `/collections/${list.id}/requests`, { headers: a.headers })).json).length).toBe(1);
    const resolved = await call("POST", `/collections/${list.id}/requests/${req.json.id}`, { headers: a.headers, body: { decision: "granted" } });
    expect(resolved.json.status).toBe("granted");
    expect((await call("GET", `/collections/${list.id}`, { headers: b.headers })).json.role).toBe("edit");
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).map((n) => (n.activity as Json).verb)).toContain("granted");
  });
});

describe("emailed invites (plans/44)", () => {
  // The token travels only in the email, so a test sets a known one on the invite.
  async function invite(owner: { headers: Record<string, string> }, collectionId: string, email: string, role = "edit") {
    const res = await call("POST", `/collections/${collectionId}/invites`, { headers: owner.headers, body: { email, role } });
    expect(res.status).toBe(201);
    const token = secret(16);
    await env.DB.prepare("UPDATE pending_grant SET token_hash = ? WHERE id = ?").bind(await sha256Hex(token), res.json.id).run();
    return { id: res.json.id as string, token };
  }
  const addr = (base: string) => `${base}-${Math.random().toString(36).slice(2, 8)}@example.com`;

  it("an invite stores a hashed token that expires in fourteen days", async () => {
    const a = await makePerson("ink");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Hashed" } })).json;
    const res = await call("POST", `/collections/${list.id}/invites`, { headers: a.headers, body: { email: addr("hash"), role: "view" } });
    const row = await env.DB.prepare("SELECT token_hash, expires_at, created_at FROM pending_grant WHERE id = ?").bind(res.json.id).first<{ token_hash: string; expires_at: string; created_at: string }>();
    expect(row!.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(row!.expires_at) - Date.parse(row!.created_at)).toBe(14 * 86_400_000);
  });

  it("opening says what it is and changes nothing; accepting with another account adds the address, once", async () => {
    const a = await makePerson("amy");
    const b = await makePerson("ben");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Dinner" } })).json;
    const email = addr("ben-work");
    const { token } = await invite(a, list.id as string, email);
    const peek = await call("GET", `/invites/${token}`);
    expect(peek.json).toMatchObject({ kind: "email", invite: "collection", collection: { id: list.id, title: "Dinner" }, by: { handle: a.handle }, role: "edit" });
    // The page never names the address, not even shortened.
    expect(JSON.stringify(peek.json)).not.toContain("example.com");
    expect((await call("GET", `/collections/${list.id}`, { headers: b.headers })).status).toBe(404);

    const accepted = await call("POST", `/invites/${token}`, { headers: b.headers });
    expect(accepted.status).toBe(200);
    expect(accepted.json).toMatchObject({ kind: "collection", collection: { id: list.id, role: "edit" }, email_added: true });
    const identity = await env.DB.prepare("SELECT person_id FROM auth_identity WHERE provider = 'email' AND subject = ?").bind(email).first<{ person_id: string }>();
    expect(identity?.person_id).toBe(b.id);
    expect(items((await call("GET", "/me/notifications", { headers: a.headers })).json).map((n) => (n.activity as Json).verb)).toContain("granted");
    // Spent: the link works once.
    expect((await call("POST", `/invites/${token}`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/invites/${token}`)).status).toBe(404);
    // The address now signs in to Ben's account.
    const { findOrCreatePerson } = await import("../src/auth/people");
    expect((await findOrCreatePerson(env, { provider: "email", subject: email, email })).person.id).toBe(b.id);
  });

  it("continue as the invited address signs in as it and accepts", async () => {
    const a = await makePerson("cal");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Picnic" } })).json;
    const email = addr("newcomer");
    const { token } = await invite(a, list.id as string, email, "comment");
    const res = await call("POST", `/auth/invite/${token}`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`/welcome?next=${encodeURIComponent(`/c/picnic-${(list.id as string).toLowerCase()}`)}`);
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect((await call("GET", `/collections/${list.id}`, { headers: { cookie } })).json.role).toBe("comment");
    expect((await call("POST", `/auth/invite/${token}`)).status).toBe(404);
  });

  it("refuses an expired invite, and one whose address another account has", async () => {
    const a = await makePerson("dee");
    const b = await makePerson("eli");
    const c = await makePerson("fay");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Book club" } })).json;
    const old = await invite(a, list.id as string, addr("late"));
    await env.DB.prepare("UPDATE pending_grant SET expires_at = ? WHERE id = ?").bind(new Date(Date.now() - 1000).toISOString(), old.id).run();
    expect((await call("GET", `/invites/${old.token}`)).status).toBe(404);
    expect((await call("POST", `/invites/${old.token}`, { headers: b.headers })).status).toBe(404);

    const email = addr("fay-home");
    const theirs = await invite(a, list.id as string, email);
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('google', ?, ?, ?, ?)").bind(`g-${email}`, c.id, email, new Date().toISOString()).run();
    expect((await call("POST", `/invites/${theirs.token}`, { headers: b.headers })).status).toBe(409);
    expect((await call("GET", `/collections/${list.id}`, { headers: b.headers })).status).toBe(404);
  });
});

describe("friend invites by email (plans/44)", () => {
  const addr = (base: string) => `${base}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  async function inviteFriend(from: { headers: Record<string, string> }, email: string) {
    const res = await call("POST", "/me/friend-invites", { headers: from.headers, body: { email } });
    if (res.status !== 201) return { res, token: "" };
    const token = secret(16);
    await env.DB.prepare("UPDATE friend_invite SET token_hash = ? WHERE id = ?").bind(await sha256Hex(token), (res.json.invite as Json).id).run();
    return { res, token };
  }

  it("a known address, first or added, adds that person to Friends now", async () => {
    const a = await makePerson("gus");
    const b = await makePerson("hal");
    const added = addr("hal-alt");
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)").bind(added, b.id, added, new Date().toISOString()).run();
    const res = await call("POST", "/me/friend-invites", { headers: a.headers, body: { email: added.toUpperCase() } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ kind: "added", person: { handle: b.handle, relationship: { you_share: true } } });
    expect(items((await call("GET", "/me/notifications", { headers: b.headers })).json).map((n) => (n.activity as Json).verb)).toContain("friend_added");
    expect((await call("POST", "/me/friend-invites", { headers: b.headers, body: { email: added } })).status).toBe(400);
  });

  it("an unknown address waits, seen only by the sender; an earlier emailed link still makes friends and adds the address", async () => {
    const a = await makePerson("ida");
    const b = await makePerson("jon");
    const email = addr("jon-work");
    const { res, token } = await inviteFriend(a, email);
    expect(res.json).toMatchObject({ kind: "invite", invite: { email } });
    expect((await call("POST", "/me/friend-invites", { headers: a.headers, body: { email } })).status).toBe(409);
    expect(((await call("GET", "/me/friend-invites", { headers: a.headers })).json.invites as Json[]).map((i) => i.email)).toEqual([email]);
    expect((await call("GET", "/me/friend-invites", { headers: b.headers })).json.invites).toEqual([]);

    const peek = await call("GET", `/invites/${token}`);
    expect(peek.json).toMatchObject({ kind: "email", invite: "friend", by: { handle: a.handle } });
    expect(JSON.stringify(peek.json)).not.toContain("example.com");

    const accepted = await call("POST", `/invites/${token}`, { headers: b.headers });
    expect(accepted.json).toMatchObject({ kind: "person", person: { handle: a.handle, relationship: { friends: true } }, email_added: true });
    expect((await call("GET", "/me/friend-invites", { headers: a.headers })).json.invites).toEqual([]);
    expect((await call("POST", `/invites/${token}`, { headers: b.headers })).status).toBe(404);
  });

  it("continue with the invited address signs up and makes friends at once", async () => {
    const a = await makePerson("lou");
    const { token } = await inviteFriend(a, addr("fresh"));
    const res = await call("POST", `/auth/invite/${token}`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/welcome?next=%2Ffriends");
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const friends = await call("GET", "/me/friends", { headers: { cookie } });
    expect((friends.json.friends as Json[]).map((p) => p.handle)).toEqual([a.handle]);
    expect(friends.json.friends).toMatchObject([{ mutual: true }]);
    expect(friends.json.shares_with_you).toEqual([]);
  });

  it("signing up with an invited address puts you in the sender's Friends; withdrawing stops the link", async () => {
    const a = await makePerson("kit");
    const email = addr("newbie");
    await inviteFriend(a, email);
    const { findOrCreatePerson } = await import("../src/auth/people");
    const { person } = await findOrCreatePerson(env, { provider: "google", subject: `g-${email}`, email });
    const s = await createSession(env.DB, person.id);
    const friends = await call("GET", "/me/friends", { headers: { cookie: `session=${s.cookieValue}` } });
    expect((friends.json.shares_with_you as Json[]).map((p) => p.handle)).toContain(a.handle);

    const other = await inviteFriend(a, addr("gone"));
    expect((await call("DELETE", `/me/friend-invites/${(other.res.json.invite as Json).id}`, { headers: a.headers })).status).toBe(204);
    expect((await call("GET", `/invites/${other.token}`)).status).toBe(404);
  });
});

describe("share emails and unsubscribe", () => {
  async function withMail<T>(run: (sent: { to: string[]; subject: string; text: string; headers?: Record<string, string> }[], mailEnv: typeof env) => Promise<T>) {
    const sent: { to: string[]; subject: string; text: string; headers?: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("https://api.resend.com/")) sent.push(JSON.parse(String(init?.body)));
      return new Response("{}", { status: 200 });
    });
    try {
      const mailEnv = { ...env, RESEND_API_KEY: "re_test", SESSION_SECRET: "mail-test", SEND_FROM_EMAIL: "Menagerie <hello@menagerie.fyi>" as const };
      return await run(sent, mailEnv);
    } finally {
      vi.unstubAllGlobals();
    }
  }
  const mailOf = async (personId: string) => {
    const email = `p-${Math.random().toString(36).slice(2, 8)}@example.com`;
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)").bind(email, personId, email, new Date().toISOString()).run();
    return email;
  };

  it("a share with one person is emailed once, with unsubscribe; a role change, Friends, and a link aren't", async () => {
    await withMail(async (sent, mailEnv) => {
      const a = await makePerson("nell");
      const b = await makePerson("omar");
      const bEmail = await mailOf(b.id);
      const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Picnic spots" } })).json;
      await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" }, env: mailEnv });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: [bEmail], subject: `${a.handle} shared “Picnic spots” with you` });
      expect(sent[0]!.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
      expect(sent[0]!.headers!["List-Unsubscribe"]).toMatch(/^<https?:\/\/[^>]+\/api\/unsubscribe\/[A-Za-z0-9_.-]+>$/);
      expect(sent[0]!.headers!["List-Unsubscribe"]).not.toContain("example.com");
      // A role change isn't news; sharing with Friends or a link emails no one.
      await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "edit" }, env: mailEnv });
      await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "friends", role: "view" }, env: mailEnv });
      await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "link", role: "view" }, env: mailEnv });
      expect(sent).toHaveLength(1);
    });
  });

  it("one click unsubscribes: no more shares or invites by email, sign-in links still come; Settings can turn it back on", async () => {
    await withMail(async (sent, mailEnv) => {
      const a = await makePerson("pia");
      const b = await makePerson("quin");
      await mailOf(b.id);
      const session = await createSession(env.DB, b.id);
      const bSession = { cookie: `session=${session.cookieValue}` };
      const one = (await call("POST", "/collections", { headers: a.headers, body: { title: "One" } })).json;
      await call("POST", `/collections/${one.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" }, env: mailEnv });
      const oneClick = sent[0]!.headers!["List-Unsubscribe"]!.slice(1, -1);
      const token = oneClick.split("/api/unsubscribe/")[1]!;
      // Opening the link changes nothing; posting to it does.
      expect((await call("GET", `/unsubscribe/${token}`, { env: mailEnv })).json).toEqual({ unsubscribed: false });
      expect((await call("POST", `/unsubscribe/${token}`, { env: mailEnv })).json).toEqual({ unsubscribed: true });
      expect((await call("GET", `/unsubscribe/${token}`, { env: mailEnv })).json).toEqual({ unsubscribed: true });
      expect((await call("POST", "/unsubscribe/not-a-real-token-at-all", { env: mailEnv })).status).toBe(400);
      expect((await call("GET", "/me/emails", { headers: bSession })).json.share_emails).toBe(false);
      const two = (await call("POST", "/collections", { headers: a.headers, body: { title: "Two" } })).json;
      await call("POST", `/collections/${two.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" }, env: mailEnv });
      expect(sent).toHaveLength(1);
      // Settings turns it back on, for every address on the account.
      await call("PATCH", "/me", { headers: b.headers, body: { share_emails: true } });
      expect((await call("GET", "/me/emails", { headers: bSession })).json.share_emails).toBe(true);
      const three = (await call("POST", "/collections", { headers: a.headers, body: { title: "Three" } })).json;
      await call("POST", `/collections/${three.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" }, env: mailEnv });
      expect(sent).toHaveLength(2);
    });
  });

  it("an invite to an unsubscribed address isn't emailed, and still waits", async () => {
    await withMail(async (sent, mailEnv) => {
      const a = await makePerson("rae");
      const email = `stranger-${Math.random().toString(36).slice(2, 8)}@example.com`;
      const first = (await call("POST", "/collections", { headers: a.headers, body: { title: "First" } })).json;
      await call("POST", `/collections/${first.id}/invites`, { headers: a.headers, body: { email, role: "view" }, env: mailEnv });
      expect(sent).toHaveLength(1);
      expect(sent[0]!.text).toContain("/unsubscribe/");
      const token = sent[0]!.headers!["List-Unsubscribe"]!.slice(1, -1).split("/api/unsubscribe/")[1]!;
      await call("POST", `/unsubscribe/${token}`, { env: mailEnv });
      const second = (await call("POST", "/collections", { headers: a.headers, body: { title: "Second" } })).json;
      expect((await call("POST", `/collections/${second.id}/invites`, { headers: a.headers, body: { email, role: "view" }, env: mailEnv })).status).toBe(201);
      expect(sent).toHaveLength(1);
    });
  });
});

describe("welcome (plans/45)", () => {
  it("lists who invited you from the invites you took up, never anyone else", async () => {
    const a = await makePerson("oli");
    const b = await makePerson("pat");
    const stranger = await makePerson("quinn");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Welcome list" } })).json;
    const email = `welcome-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const res = await call("POST", `/collections/${list.id}/invites`, { headers: a.headers, body: { email, role: "view" } });
    const token = secret(16);
    await env.DB.prepare("UPDATE pending_grant SET token_hash = ? WHERE id = ?").bind(await sha256Hex(token), res.json.id).run();
    expect((await call("GET", "/me/invited-by", { headers: b.headers })).json.people).toEqual([]);
    await call("POST", `/invites/${token}`, { headers: b.headers });
    const people = (await call("GET", "/me/invited-by", { headers: b.headers })).json.people as Json[];
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ handle: a.handle, via: "collection", relationship: { you_share: false, shares_with_you: false } });
    expect(JSON.stringify(people)).not.toContain(stranger.handle);
  });
});

describe("addresses (plans/44)", () => {
  it("an admin sees the addresses they invited, not another admin's", async () => {
    const a = await makePerson("lee");
    const b = await makePerson("mo");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Co-run" } })).json;
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "admin" } });
    const mine = `mine-${Math.random().toString(36).slice(2, 8)}@example.com`;
    await call("POST", `/collections/${list.id}/invites`, { headers: a.headers, body: { email: mine, role: "view" } });
    const seenByB = (await call("GET", `/collections/${list.id}/acl`, { headers: b.headers })).json.pending as Json[];
    expect(seenByB).toHaveLength(1);
    expect(seenByB[0]).toMatchObject({ email: null, invited_by: { handle: a.handle } });
    expect(JSON.stringify(seenByB)).not.toContain("example.com");
    expect(((await call("GET", `/collections/${list.id}/acl`, { headers: a.headers })).json.pending as Json[])[0]!.email).toBe(mine);
  });

  it("lists addresses and removes one email sign-in alone uses, never the last way in", async () => {
    const { findOrCreatePerson } = await import("../src/auth/people");
    const first = `first-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const added = `added-${Math.random().toString(36).slice(2, 8)}@example.com`;
    const { person } = await findOrCreatePerson(env, { provider: "google", subject: `g-${first}`, email: first });
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)").bind(added, person.id, added, new Date().toISOString()).run();
    const s = await createSession(env.DB, person.id);
    const headers = { cookie: `session=${s.cookieValue}` };
    const listed = (await call("GET", "/me/emails", { headers })).json.emails as Json[];
    expect(listed).toEqual([
      { email: first, sign_in: ["google"], removable: false },
      { email: added, sign_in: ["email"], removable: true },
    ]);
    expect((await call("DELETE", `/me/emails/${encodeURIComponent(first)}`, { headers })).status).toBe(400);
    expect((await call("DELETE", `/me/emails/${encodeURIComponent(added)}`, { headers })).status).toBe(204);
    expect(((await call("GET", "/me/emails", { headers })).json.emails as Json[]).map((e) => e.email)).toEqual([first]);
    // An agent's token cannot manage addresses.
    const agent = await makePerson("nia");
    expect((await call("GET", "/me/emails", { headers: agent.headers })).status).toBe(403);
  });
});

describe("feed", () => {
  it("shows activity from friends on collections you may see, newest first", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
    const pub = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob public", visibility: "public" } })).json;
    const priv = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob private" } })).json;
    const p = await place(b.headers, "Feed place");
    await call("POST", `/collections/${pub.id}/items`, { headers: b.headers, body: { items: [{ entity_id: p }] } });
    await call("POST", `/collections/${priv.id}/items`, { headers: b.headers, body: { items: [{ entity_id: p }] } });
    const feed = await call("GET", "/me/feed", { headers: a.headers });
    expect(feed.status).toBe(200);
    const rows = items(feed.json);
    expect(rows.every((r) => (r.actor as Json).id === b.id)).toBe(true);
    expect(rows.filter((r) => r.collection).map((r) => `${r.verb}:${(r.collection as Json | null)?.title}`)).toEqual(["added:Bob public", "granted:Bob public", "created:Bob public"]);
  });
});

describe("account deletion", () => {
  it("leaves no row naming the person except tombstones, and the handle resolves to nothing", async () => {
    const a = await makePerson("gone");
    const b = await makePerson("stays");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Mine", visibility: "public" } })).json;
    const p = await place(a.headers, "Their place");
    await call("POST", `/collections/${list.id}/items`, { headers: a.headers, body: { items: [{ entity_id: p }] } });
    await call("PUT", `/entities/${p}/status`, { headers: a.headers, body: { status: "been" } });
    await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
    await call("POST", "/groups", { headers: a.headers, body: { name: "G", members: [b.handle] } });
    const bl = (await call("POST", "/collections", { headers: b.headers, body: { title: "Bob's", visibility: "public" } })).json;
    await call("POST", `/collections/${bl.id}/grants`, { headers: b.headers, body: { principal_kind: "person", principal_id: a.handle, role: "edit" } });
    const handle = a.handle;
    const s = await createSession(env.DB, a.id);
    expect((await call("DELETE", "/me", { headers: a.headers })).status).toBe(403);
    expect((await call("DELETE", "/me", { headers: { cookie: `session=${s.cookieValue}` } })).status).toBe(204);

    expect((await call("GET", `/people/${handle}`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/collections/${list.id}`)).status).toBe(404);
    expect((await call("GET", "/me", { headers: a.headers })).status).toBe(401);
    const tables: [string, string][] = [
      ["person", "id"], ["auth_identity", "person_id"], ["session", "person_id"], ["edge", "from_id"], ["edge", "to_id"],
      ["person_group", "owner_id"], ["group_member", "person_id"], ["access_grant", "principal_id"], ["access_grant", "granted_by"],
      ["pending_grant", "invited_by"], ["access_request", "requester_id"], ["notification", "person_id"], ["oauth_token", "person_id"],
      ["relation", "author_id"], ["entity", "owner_id"], ["activity", "actor_id"], ["handle_redirect", "person_id"], ["entity_override", "person_id"],
    ];
    for (const [table, col] of tables) {
      const r = await env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${col} = ?`).bind(a.id).first<{ n: number }>();
      expect(r?.n, `${table}.${col}`).toBe(0);
    }
    // The place they stored is a shared public record and stays, ownerless.
    expect((await call("GET", `/entities/${p}`)).status).toBe(200);
    // The handle is free again.
    const again = await makePerson("gone");
    expect(again.handle).not.toBe(handle);
    const { handleTaken } = await import("../src/auth/people");
    expect(await handleTaken(env, handle)).toBe(false);
  });

  it("adds whoever opens an invite link as a person at its role, never lowering one", async () => {
    const owner = await makePerson("inviter");
    const guest = await makePerson("guest");
    const c = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Supper club" } })).json;
    const made = await call("POST", `/collections/${c.id}/invite-link`, { headers: owner.headers, body: { role: "comment" } });
    expect(made.status).toBe(200);
    const token = String(made.json.url).split("/i/")[1]!;
    // The same link comes back until it is regenerated.
    expect((await call("POST", `/collections/${c.id}/invite-link`, { headers: owner.headers, body: { role: "comment" } })).json.url).toBe(made.json.url);
    expect((await call("GET", `/collections/${c.id}`, { headers: guest.headers })).status).toBe(404);

    expect((await call("GET", `/invites/${token}`)).json).toMatchObject({ kind: "collection", collection: { id: c.id, title: "Supper club" }, by: { handle: owner.handle } });
    const accepted = await call("POST", `/invites/${token}`, { headers: guest.headers });
    expect(accepted.status).toBe(200);
    expect(accepted.json).toMatchObject({ kind: "collection", collection: { id: c.id, role: "comment" } });
    const acl = await call("GET", `/collections/${c.id}/acl`, { headers: owner.headers });
    expect((acl.json.grants as Json[]).filter((g) => g.principal_kind === "person").map((g) => [(g.principal as Json).handle, g.role])).toEqual([[guest.handle, "comment"]]);

    // An editor who opens a view link stays an editor.
    const view = String((await call("POST", `/collections/${c.id}/invite-link`, { headers: owner.headers, body: { role: "view" } })).json.url).split("/i/")[1]!;
    await call("POST", `/collections/${c.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: guest.handle, role: "edit" } });
    expect(((await call("POST", `/invites/${view}`, { headers: guest.headers })).json.collection as Json).role).toBe("edit");
    // The owner opening their own link changes nothing.
    expect(((await call("POST", `/invites/${token}`, { headers: owner.headers })).json.collection as Json).role).toBe("admin");

    // Regenerating retires the old link.
    await call("POST", `/collections/${c.id}/invite-link`, { headers: owner.headers, body: { role: "comment", regenerate: true } });
    expect((await call("POST", `/invites/${token}`, { headers: guest.headers })).status).toBe(404);
    // Signed out, it asks who you are.
    expect((await call("POST", `/invites/${view}`)).status).toBe(401);
  });

  it("shows open access requests and pending email invites with the grants, and withdraws an invite", async () => {
    const owner = await makePerson("asked");
    const asker = await makePerson("asker");
    const c = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Members only" } })).json;
    // A viewer by link asks to edit.
    const link = String((await call("POST", `/collections/${c.id}/link`, { headers: owner.headers, body: {} })).json.url);
    const key = new URL(link).searchParams.get("key")!;
    expect((await call("POST", `/collections/${c.id}/requests`, { headers: asker.headers, body: { role: "edit", token: key } })).status).toBeLessThan(300);
    const invited = await call("POST", `/collections/${c.id}/invites`, { headers: owner.headers, body: { email: "nobody-yet@example.com", role: "comment" } });
    expect(invited.status).toBe(201);
    const acl = await call("GET", `/collections/${c.id}/acl`, { headers: owner.headers });
    expect((acl.json.requests as Json[]).map((q) => [(q.requester as Json).handle, q.role, q.status])).toEqual([[asker.handle, "edit", "open"]]);
    expect((acl.json.pending as Json[]).map((p) => p.email)).toEqual(["nobody-yet@example.com"]);
    // Withdrawn, it is gone; a second withdraw finds nothing.
    const id = (acl.json.pending as Json[])[0]!.id as string;
    expect((await call("DELETE", `/collections/${c.id}/invites/${id}`, { headers: owner.headers })).status).toBe(204);
    expect((await call("DELETE", `/collections/${c.id}/invites/${id}`, { headers: owner.headers })).status).toBe(404);
    expect(((await call("GET", `/collections/${c.id}/acl`, { headers: owner.headers })).json.pending as Json[])).toEqual([]);
  });
});

describe("the bell (plans/49)", () => {
  const bell = async (headers: Record<string, string>) => items((await call("GET", "/me/notifications?attention=true", { headers })).json).map((n) => ({ verb: (n.activity as Json).verb, read: n.read }));
  const inbox = async (headers: Record<string, string>) => ((await call("GET", "/me/nav", { headers })).json.waiting as Json).inbox;

  it("holds a collection shared with you and a request for yours; comments and friend adds stay out", async () => {
    const a = await makePerson("bella");
    const b = await makePerson("belb");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Shared one" } })).json;
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
    // A role change isn't a new share.
    await call("POST", `/collections/${list.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
    expect(await bell(b.headers)).toEqual([{ verb: "granted", read: false }]);
    expect(await inbox(b.headers)).toBe(1);
    // b comments; the owner hears of it, but not in the bell. A friend add is Sharing's.
    await call("POST", "/comments", { headers: b.headers, body: { target_kind: "collection", target_id: list.id, body: "Nice." } });
    await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
    expect(items((await call("GET", "/me/notifications", { headers: a.headers })).json).length).toBe(2);
    expect(await bell(a.headers)).toEqual([]);
    expect(await inbox(a.headers)).toBe(0);
    // Marking read clears the count.
    const ids = items((await call("GET", "/me/notifications?attention=true", { headers: b.headers })).json).map((n) => n.id);
    await call("POST", "/me/notifications", { headers: b.headers, body: { ids } });
    expect(await inbox(b.headers)).toBe(0);
    expect(await bell(b.headers)).toEqual([{ verb: "granted", read: true }]);
  });

  it("clears a request once it's answered", async () => {
    const a = await makePerson("belc");
    const b = await makePerson("beld");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Wanted", visibility: "public" } })).json;
    const req = await call("POST", `/collections/${list.id}/requests`, { headers: b.headers, body: { role: "edit" } });
    expect(await bell(a.headers)).toEqual([{ verb: "requested_access", read: false }]);
    expect(await inbox(a.headers)).toBe(1);
    await call("POST", `/collections/${list.id}/requests/${req.json.id}`, { headers: a.headers, body: { decision: "granted" } });
    expect(await inbox(a.headers)).toBe(0);
    // And the requester hears they're in.
    expect(await bell(b.headers)).toEqual([{ verb: "granted", read: false }]);
  });
});
