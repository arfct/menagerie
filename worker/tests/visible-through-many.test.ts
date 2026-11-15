import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Plan 62, item 2.5 (#231): whether a thing is visible through a collection
// does not depend on how many collections hold it.

type Person = Awaited<ReturnType<typeof makePerson>>;

async function list(p: Person, title: string) {
  return (await call("POST", "/collections", { headers: p.headers, body: { title } })).json.id as string;
}
async function add(p: Person, collectionId: string, entityId: string) {
  expect((await call("POST", `/collections/${collectionId}/items`, { headers: p.headers, body: { items: [{ entity_id: entityId }] } })).status).toBe(200);
}

async function scenario(sharedFirst: boolean) {
  const a = await makePerson("ada");
  const b = await makePerson("bob");
  const n = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/markdown", body: `held in many places ${sharedFirst}`, title: "Many" } });
  const id = n.json.id as string;
  const share = async () => {
    const c = await list(a, "For Bob");
    await add(a, c, id);
    await call("POST", `/collections/${c}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
  };
  if (sharedFirst) await share();
  for (let i = 0; i < 30; i++) await add(a, await list(a, `Private ${i}`), id);
  if (!sharedFirst) await share();
  return { a, b, id };
}

describe("visible through many collections", () => {
  it("lets B read a thing held in 30 private collections and one shared, shared one made first", async () => {
    const { b, id } = await scenario(true);
    expect((await call("GET", `/entities/${id}`, { headers: b.headers })).status).toBe(200);
    expect((await call("GET", `/entities/${id}/bytes`, { headers: b.headers })).status).toBe(200);
  });

  it("lets B read a thing held in 30 private collections and one shared, shared one made last", async () => {
    const { b, id } = await scenario(false);
    expect((await call("GET", `/entities/${id}`, { headers: b.headers })).status).toBe(200);
    expect((await call("GET", `/entities/${id}/bytes`, { headers: b.headers })).status).toBe(200);
    // And a stranger still sees nothing.
    const c = await makePerson("cy");
    expect((await call("GET", `/entities/${id}`, { headers: c.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${id}`)).status).toBe(404);
  });
});
