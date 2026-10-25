import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Moving to a place and copying between collections (plans/52).

const note = (t: string) => ({ entity: { media_type: "text/plain", body: t, title: t } });
type Item = { id: string; entity: { id: string; title: string }; note?: string | null; tags?: string[]; section?: string | null };

async function listWith(headers: Record<string, string>, title: string, names: string[], sections?: { header: string }[]) {
  const made = await call("POST", "/collections", { headers, body: { title, visibility: "private", ...(sections ? { sections } : {}) } });
  const id = made.json.id as string;
  const added = await call("POST", `/collections/${id}/items`, { headers, body: { items: names.map(note) } });
  return { id, sections: made.json.sections as { id: string }[], items: added.json.added as Item[] };
}
const titles = async (id: string, headers: Record<string, string>) => ((await call("GET", `/collections/${id}`, { headers })).json.items as Item[]).map((i) => i.entity.title);

describe("moving to a place", () => {
  it("puts several things after an item, in the order given", async () => {
    const ada = await makePerson("placer");
    const { id, items } = await listWith(ada.headers, "Five", ["a", "b", "c", "d", "e"]);
    const [a, , , d, e] = items;
    const res = await call("POST", `/collections/${id}/items/move`, { headers: ada.headers, body: { item_ids: [e!.id, d!.id], to: id, after: a!.id } });
    expect(res.status).toBe(200);
    expect(await titles(id, ada.headers)).toEqual(["a", "e", "d", "b", "c"]);
  });

  it("puts things at the start of a section with after: null", async () => {
    const ada = await makePerson("sectioner");
    const { id, items, sections } = await listWith(ada.headers, "Trip", ["a", "b", "c"], [{ header: "Day 1" }, { header: "Day 2" }]);
    await call("POST", `/collections/${id}/items/move`, { headers: ada.headers, body: { item_ids: [items[1]!.id], to: id, section: sections[1]!.id } });
    const res = await call("POST", `/collections/${id}/items/move`, { headers: ada.headers, body: { item_ids: [items[2]!.id], to: id, section: sections[1]!.id, after: null } });
    expect((res.json.moved as Item[])[0]!.section).toBe(sections[1]!.id);
    const all = (await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Item[];
    expect(all.filter((i) => i.section === sections[1]!.id).map((i) => i.entity.title)).toEqual(["c", "b"]);
  });

  it("places things moved to another collection after an item there", async () => {
    const ada = await makePerson("crosser");
    const from = await listWith(ada.headers, "From", ["x", "y"]);
    const to = await listWith(ada.headers, "To", ["p", "q"]);
    const res = await call("POST", `/collections/${from.id}/items/move`, { headers: ada.headers, body: { item_ids: [from.items[1]!.id], to: to.id, after: to.items[0]!.id } });
    expect(res.status).toBe(200);
    expect(await titles(to.id, ada.headers)).toEqual(["p", "y", "q"]);
    expect(await titles(from.id, ada.headers)).toEqual(["x"]);
  });
});

describe("copying", () => {
  it("copies with the note and tags, and leaves the original", async () => {
    const ada = await makePerson("copier");
    const from = await listWith(ada.headers, "Kay", ["Tigana"]);
    await call("PATCH", `/collections/${from.id}/items/${from.items[0]!.id}`, { headers: ada.headers, body: { note: "Lend to Bo", tags: ["fantasy"] } });
    const to = await listWith(ada.headers, "To lend", ["Ysabel"]);
    const res = await call("POST", `/collections/${from.id}/items/copy`, { headers: ada.headers, body: { item_ids: [from.items[0]!.id], to: to.id, after: null } });
    expect(res.status).toBe(200);
    const copied = (res.json.copied as Item[])[0]!;
    expect(copied).toMatchObject({ note: "Lend to Bo", tags: ["fantasy"] });
    expect(await titles(to.id, ada.headers)).toEqual(["Tigana", "Ysabel"]);
    expect(await titles(from.id, ada.headers)).toEqual(["Tigana"]);
    // Copying again skips what's already there.
    const again = await call("POST", `/collections/${from.id}/items/copy`, { headers: ada.headers, body: { item_ids: [from.items[0]!.id], to: to.id } });
    expect(again.json).toMatchObject({ copied: [], skipped: [from.items[0]!.entity.id] });
  });

  it("from a collection only viewed, credits the adder and leaves their note behind", async () => {
    const ada = await makePerson("owner");
    const bo = await makePerson("viewer");
    const from = await listWith(ada.headers, "Ada's", ["Ramiro"]);
    await call("PATCH", `/collections/${from.id}/items/${from.items[0]!.id}`, { headers: ada.headers, body: { note: "Ada's private thought" } });
    await call("POST", `/collections/${from.id}/grants`, { headers: ada.headers, body: { principal_kind: "person", principal_id: bo.handle, role: "view" } });
    const mine = await listWith(bo.headers, "Bo's", ["Something"]);
    const res = await call("POST", `/collections/${from.id}/items/copy`, { headers: bo.headers, body: { item_ids: [from.items[0]!.id], to: mine.id } });
    expect(res.status).toBe(200);
    const copied = (res.json.copied as (Item & { source?: { person?: { handle: string } } | null })[])[0]!;
    expect(copied.note ?? null).toBeNull();
    expect(copied.source?.person?.handle).toBe(ada.handle);
  });

  it("needs edit on the target and refuses its own collection", async () => {
    const ada = await makePerson("refuser");
    const bo = await makePerson("stranger");
    const from = await listWith(ada.headers, "Mine", ["one"]);
    const theirs = await listWith(bo.headers, "Theirs", ["two"]);
    expect((await call("POST", `/collections/${from.id}/items/copy`, { headers: ada.headers, body: { item_ids: [from.items[0]!.id], to: theirs.id } })).status).toBe(403);
    expect((await call("POST", `/collections/${from.id}/items/copy`, { headers: ada.headers, body: { item_ids: [from.items[0]!.id], to: from.id } })).status).toBe(400);
  });
});
