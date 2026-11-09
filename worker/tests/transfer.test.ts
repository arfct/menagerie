import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Handing a collection on: only the owner, only to someone already on it; the
// slug moves (suffixed on a clash), the old address redirects, and the old
// owner stays on as admin.

describe("transfer ownership", () => {
  it("moves the collection, its address, and the roles", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Coffee" } });
    const id = c.json.id as string;
    await call("POST", "/collections", { headers: b.headers, body: { title: "Coffee" } });

    const stranger = await call("POST", `/collections/${id}/owner`, { headers: a.headers, body: { person_id: b.handle } });
    expect(stranger.status).toBe(400);

    await call("POST", `/collections/${id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "admin" } });
    const notOwner = await call("POST", `/collections/${id}/owner`, { headers: b.headers, body: { person_id: b.handle } });
    expect(notOwner.status).toBe(403);

    const moved = await call("POST", `/collections/${id}/owner`, { headers: a.headers, body: { person_id: b.handle } });
    expect(moved.status).toBe(200);
    expect((moved.json.owner as { handle: string }).handle).toBe(b.handle);
    expect(moved.json.slug).toBe("coffee-2");

    const old = await call("GET", `/people/${a.handle}/collections/coffee`, { headers: a.headers });
    expect(old.status).toBe(200);
    expect(old.json.id).toBe(id);
    const fresh = await call("GET", `/people/${b.handle}/collections/coffee-2`, { headers: b.headers });
    expect(fresh.json.id).toBe(id);

    const acl = await call("GET", `/collections/${id}/acl`, { headers: b.headers });
    const people = (acl.json.grants as { principal_kind: string; principal: { handle: string } | null; role: string }[]).filter((g) => g.principal_kind === "person");
    expect(people.map((g) => [g.principal?.handle, g.role])).toEqual([[a.handle, "admin"]]);

    const back = await call("POST", `/collections/${id}/owner`, { headers: a.headers, body: { person_id: a.handle } });
    expect(back.status).toBe(403);
  });
});

describe("the bell tells a transfer (plans/49)", () => {
  it("counts the new owner's notice as waiting and lists it with what asks for attention", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const id = (await call("POST", "/collections", { headers: a.headers, body: { title: "Tea" } })).json.id as string;
    await call("POST", `/collections/${id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "edit" } });
    await call("POST", "/me/notifications", { headers: b.headers, body: {} });
    const inbox = async () => ((await call("GET", "/me/nav", { headers: b.headers })).json.waiting as { inbox: number }).inbox;
    expect(await inbox()).toBe(0);

    expect((await call("POST", `/collections/${id}/owner`, { headers: a.headers, body: { person_id: b.handle } })).status).toBe(200);
    expect(await inbox()).toBe(1);
    const told = (await call("GET", "/me/notifications?attention=true", { headers: b.headers })).json.items as { activity: { verb: string } }[];
    expect(told.map((n) => n.activity.verb)).toEqual(["transferred", "granted"]);
    // The old owner, kept on as admin, is told nothing.
    expect(((await call("GET", "/me/nav", { headers: a.headers })).json.waiting as { inbox: number }).inbox).toBe(0);
  });
});
