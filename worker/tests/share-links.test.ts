import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Where a thing can be sent from its own page: a recipe is no public record,
// so its bare address opens for no one else. It is shared inside a collection
// that opens by link or to everyone, at the item's address there.

type Person = Awaited<ReturnType<typeof makePerson>>;
interface Links { standalone: string | null; collections: { id: string; title: string; url: string }[] }

async function thing(p: Person, subtype: string, name: string) {
  const r = await call("POST", "/entities", { headers: p.headers, body: { media_type: "application/ld+json", subtype, title: name, body: JSON.stringify({ "@context": "https://schema.org", "@type": subtype, name }) } });
  expect([200, 201]).toContain(r.status);
  return r.json.id as string;
}
async function list(p: Person, title: string, entityId: string, visibility = "private") {
  const id = (await call("POST", "/collections", { headers: p.headers, body: { title, visibility } })).json.id as string;
  expect((await call("POST", `/collections/${id}/items`, { headers: p.headers, body: { items: [{ entity_id: entityId }] } })).status).toBe(200);
  return id;
}
const links = async (id: string, headers: Record<string, string> = {}) => {
  const r = await call("GET", `/entities/${id}/share-links`, { headers });
  return { status: r.status, body: r.json as unknown as Links };
};

describe("share links", () => {
  it("shares a recipe in its link-shared collection, with the key that opens it", async () => {
    const a = await makePerson("ada");
    const recipe = await thing(a, "Recipe", `Cookies ${a.handle}`);
    const recipes = await list(a, "Recipes", recipe, "link");
    await list(a, "Secret", recipe);

    const { status, body } = await links(recipe, a.headers);
    expect(status).toBe(200);
    expect(body.standalone).toBeNull();
    // The private collection is not offered.
    expect(body.collections.map((c) => c.id)).toEqual([recipes]);
    const url = new URL(body.collections[0]!.url);
    expect(url.pathname).toBe(`/@${a.handle}/recipes/e/cookies-${a.handle}-${recipe.toLowerCase()}`);
    const key = url.searchParams.get("key")!;
    // Signed out, the bare thing is closed and the key opens it.
    expect((await call("GET", `/entities/${recipe}`)).status).toBe(404);
    expect((await call("GET", `/entities/${recipe}?token=${encodeURIComponent(key)}`)).status).toBe(200);
  });

  it("needs no key where the collection is public", async () => {
    const a = await makePerson("ada");
    const recipe = await thing(a, "Recipe", `Soup ${a.handle}`);
    await list(a, "Open", recipe, "public");
    const { body } = await links(recipe, a.headers);
    expect(body.collections).toHaveLength(1);
    expect(body.collections[0]!.url).not.toContain("key=");
    // Which public collections hold a thing is not told to a stranger (plans/05).
    const b = await makePerson("bob");
    expect((await links(recipe, b.headers)).body.collections).toEqual([]);
    expect((await links(recipe)).body.collections).toEqual([]);
  });

  it("offers nothing where no collection would open, and hides the thing from others", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const recipe = await thing(a, "Recipe", `Stew ${a.handle}`);
    await list(a, "Secret", recipe);
    expect((await links(recipe, a.headers)).body.collections).toEqual([]);
    expect((await links(recipe, b.headers)).status).toBe(404);
    expect((await links(recipe)).status).toBe(404);
  });

  it("gives a link's visitor only the key they came with", async () => {
    const a = await makePerson("ada");
    const recipe = await thing(a, "Recipe", `Pie ${a.handle}`);
    const one = await list(a, "One", recipe, "link");
    await list(a, "Two", recipe, "link");
    const mine = (await links(recipe, a.headers)).body.collections;
    expect(mine).toHaveLength(2);
    const key = new URL(mine.find((c) => c.id === one)!.url).searchParams.get("key")!;
    const { body } = await links(recipe, { cookie: `lk_${one}=${encodeURIComponent(key)}` });
    expect(body.collections.map((c) => c.id)).toEqual([one]);
    expect(new URL(body.collections[0]!.url).searchParams.get("key")).toBe(key);
  });

  it("names no key to a person who may view a link-shared collection but not manage it", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const recipe = await thing(a, "Recipe", `Tart ${a.handle}`);
    const id = await list(a, "Shared", recipe, "link");
    expect((await call("POST", `/collections/${id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.id, role: "view" } })).status).toBeLessThan(300);
    const { status, body } = await links(recipe, b.headers);
    expect(status).toBe(200);
    expect(body.collections).toEqual([]);
  });

  it("shares a public record at its own address", async () => {
    const a = await makePerson("ada");
    const film = await thing(a, "Movie", `Rope ${a.handle}`);
    expect((await links(film)).body.standalone).toMatch(new RegExp(`/e/rope-.*${film.toLowerCase()}$`));
  });
});
