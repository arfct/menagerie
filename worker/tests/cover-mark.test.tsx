import { describe, expect, it } from "vitest";
import { ItemCard, ItemListRow } from "../app/components/Cards";
import type { Collection, Item } from "../app/lib/types";
import { call, makePerson } from "./helpers";
import { render } from "./render";

// The cover item in the views (plans/51): a small mark on the item chosen as
// the collection's picture, in the list and the grid, read from
// cover_item_id; nothing on the others.

const LD = "application/ld+json";
const book = (name: string) => ({ entity: { media_type: LD, subtype: "Book", body: JSON.stringify({ "@context": "https://schema.org", "@type": "Book", name }) } });
const MARK = /class="cover-mark(?: [^"]*)?"/g;

describe("the cover mark", () => {
  it("marks the chosen item, and only it, in the list and the grid", async () => {
    const ada = await makePerson("coverer");
    const id = ((await call("POST", "/collections", { headers: ada.headers, body: { title: "Books" } })).json.id) as string;
    const items = (await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [book("Tigana"), book("Piranesi")] } })).json.added as Item[];
    await call("PATCH", `/collections/${id}/items/${items[1]!.id}`, { headers: ada.headers, body: { cover: true } });
    const c = (await call("GET", `/collections/${id}`, { headers: ada.headers })).json as unknown as Collection;
    expect(c.cover_item_id).toBe(items[1]!.id);

    const list = await render(() => <ul>{items.map((item) => <ItemListRow key={item.id} item={item} to="/x" cover={item.id === c.cover_item_id} />)}</ul>);
    expect(list.match(MARK)).toHaveLength(1);
    // The mark sits in the second row, the cover's.
    expect(list.indexOf("cover-mark")).toBeGreaterThan(list.indexOf(`data-item-id="${items[1]!.id}"`));
    expect(list).toContain("The collection&#x27;s thumbnail");

    const grid = await render(() => <div>{items.map((item) => <ItemCard key={item.id} item={item} to="/x" cover={item.id === c.cover_item_id} />)}</div>);
    expect(grid.match(MARK)).toHaveLength(1);
    expect(grid.indexOf("cover-mark")).toBeGreaterThan(grid.indexOf(`data-item-id="${items[1]!.id}"`));

    // Back to the mosaic: no mark anywhere.
    await call("PATCH", `/collections/${id}`, { headers: ada.headers, body: { cover_entity_id: null } });
    const after = (await call("GET", `/collections/${id}`, { headers: ada.headers })).json as unknown as Collection;
    expect(after.cover_item_id).toBeNull();
    const cleared = await render(() => <ul>{items.map((item) => <ItemListRow key={item.id} item={item} to="/x" cover={item.id === after.cover_item_id} />)}</ul>);
    expect(cleared.match(MARK)).toBeNull();
  });
});
