import { describe, expect, it } from "vitest";
import { call, makePerson, type Json } from "./helpers";
import { IMAGES } from "./fixtures/images";

// The cover item (plans/51): one thing in a collection chosen as its picture.

const LD = "application/ld+json";
const book = (name: string, image: string) => ({ entity: { media_type: LD, subtype: "Book", body: JSON.stringify({ "@context": "https://schema.org", "@type": "Book", name, image }) } });

async function listOfThree(base: string) {
  const ada = await makePerson(base);
  const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Books", visibility: "private" } });
  const id = list.json.id as string;
  const added = await call("POST", `/collections/${id}/items`, {
    headers: ada.headers,
    body: { items: [book("Tigana", "https://covers.openlibrary.org/b/id/1-L.jpg"), book("Sailing to Sarantium", "https://covers.openlibrary.org/b/id/2-L.jpg"), book("The Lions of Al-Rassan", "https://covers.openlibrary.org/b/id/3-L.jpg")] },
  });
  const items = added.json.added as { id: string; entity: { id: string } }[];
  return { ada, id, items };
}

const summaryOf = async (id: string, headers: Record<string, string>) => (await call("GET", `/collections/${id}`, { headers })).json as Json & { previews: { entity_id: string }[] };

describe("the cover item", () => {
  it("makes an item the collection's picture, alone, and clears it", async () => {
    const { ada, id, items } = await listOfThree("coverer");
    const third = items[2]!;
    expect((await call("PATCH", `/collections/${id}/items/${third.id}`, { headers: ada.headers, body: { cover: true } })).status).toBe(200);
    let s = await summaryOf(id, ada.headers);
    expect(s.cover_item_id).toBe(third.id);
    expect(s.previews.map((p) => p.entity_id)).toEqual([third.entity.id]);
    expect(s.cover_url).toBeTruthy();

    // Clearing from another item leaves the cover; clearing from the cover removes it.
    await call("PATCH", `/collections/${id}/items/${items[0]!.id}`, { headers: ada.headers, body: { cover: false } });
    expect((await summaryOf(id, ada.headers)).cover_item_id).toBe(third.id);
    await call("PATCH", `/collections/${id}/items/${third.id}`, { headers: ada.headers, body: { cover: false } });
    s = await summaryOf(id, ada.headers);
    expect(s.cover_item_id).toBeNull();
    expect(s.previews).toHaveLength(3);
    // The log says the picture changed, not that the collection was renamed.
    const verbs = ((await call("GET", `/collections/${id}/activity`, { headers: ada.headers })).json.items as { verb: string; attrs?: { cover_entity_id?: string | null } }[]).filter((a) => a.verb === "changed_cover" || a.verb === "renamed");
    expect(verbs.map((a) => [a.verb, a.attrs?.cover_entity_id ?? null])).toEqual([["changed_cover", null], ["changed_cover", third.entity.id]]);
  });

  it("uses the item's own picture", async () => {
    const { ada, id, items } = await listOfThree("ownpic");
    await call("PATCH", `/collections/${id}/items/${items[1]!.id}`, { headers: ada.headers, body: { cover: true, image: "https://example.com/mine.jpg" } });
    const s = await summaryOf(id, ada.headers);
    expect(s.cover_url).toContain("example.com/mine.jpg");
    const card = await call("GET", `/collections/${id}/og.png`, { headers: ada.headers });
    expect(card.status).toBe(302);
    expect(card.headers.get("location")).toContain("example.com/mine.jpg");
  });

  it("serves an uploaded picture as the share image", async () => {
    const ada = await makePerson("uploader");
    const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Photos", visibility: "private" } });
    const id = list.json.id as string;
    const added = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: "image/webp", bytes_base64: IMAGES.webp } }] } });
    const item = (added.json.added as { id: string }[])[0]!;
    await call("PATCH", `/collections/${id}/items/${item.id}`, { headers: ada.headers, body: { cover: true } });
    const card = await call("GET", `/collections/${id}/og.png?v=${item.id}`, { headers: ada.headers });
    expect(card.status).toBe(200);
    expect(card.headers.get("content-type")).toBe("image/webp");
  });

  it("refuses a cover that isn't in the collection", async () => {
    const { ada, id } = await listOfThree("outsider");
    // Things are stored by content, so the outside one has to differ from all three.
    const outside = await call("POST", "/entities", { headers: ada.headers, body: book("Ysabel", "https://covers.openlibrary.org/b/id/4-L.jpg").entity });
    const res = await call("PATCH", `/collections/${id}`, { headers: ada.headers, body: { cover_entity_id: outside.json.id } });
    expect(res.status).toBe(400);
  });

  it("stops being the cover when its item leaves", async () => {
    const { ada, id, items } = await listOfThree("leaver");
    await call("PATCH", `/collections/${id}/items/${items[0]!.id}`, { headers: ada.headers, body: { cover: true } });
    expect((await call("DELETE", `/collections/${id}/items/${items[0]!.id}`, { headers: ada.headers })).status).toBe(204);
    const s = await summaryOf(id, ada.headers);
    expect(s.cover_item_id).toBeNull();
    expect(s.cover_url).toBeNull();
    expect(s.previews).toHaveLength(2);
  });

  it("needs admin: an editor can't choose it", async () => {
    const { ada, id, items } = await listOfThree("sharer");
    const bo = await makePerson("editor");
    await call("POST", `/collections/${id}/grants`, { headers: ada.headers, body: { principal_kind: "person", principal_id: bo.handle, role: "edit" } });
    expect((await call("PATCH", `/collections/${id}/items/${items[0]!.id}`, { headers: bo.headers, body: { cover: true } })).status).toBe(403);
  });
});
