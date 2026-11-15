import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAliases } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// An edit carries its edges (#229, plan 62 item 2.3): editing a thing makes
// a new entity row for the item, and the editor's marks, the item's hearts,
// the links the editor added, and an own thing's aliases come along. Other
// people's marks stay on the old row.

afterEach(() => vi.unstubAllGlobals());

const itemsOf = async (list: string, h: Record<string, string>) => (await call("GET", `/collections/${list}`, { headers: h })).json.items as Json[];
let n = 0;

describe("edits carry edges", () => {
  it("keeps the editor's mark, the item's hearts, and the link on the edited thing, and leaves others' marks behind", async () => {
    const a = await makePerson("ed");
    const b = await makePerson("edb");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Bakeries" } })).json.id as string;
    await call("POST", `/collections/${list}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
    const body = JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Tartine", address: `${++n} Guerrero St` });
    const added = await call("POST", `/collections/${list}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "Place", body, title: "Tartine" } }] } });
    const item = (added.json.added as Json[])[0]!;
    const old = (item.entity as Json).id as string;

    expect((await call("PUT", `/entities/${old}/marks`, { headers: a.headers, body: { done: true } })).status).toBe(200);
    expect((await call("PUT", `/entities/${old}/marks`, { headers: b.headers, body: { want: true } })).status).toBe(200);
    expect((await call("PUT", "/hearts", { headers: a.headers, body: { collection: list, target: { item: item.id } } })).status).toBe(200);
    expect((await call("PUT", "/hearts", { headers: b.headers, body: { collection: list, target: { item: item.id }, emoji: "🔥" } })).status).toBe(200);
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect((await call("POST", `/entities/${old}/anchors`, { headers: a.headers, body: { url: "https://tartine.example/guerrero" } })).status).toBe(201);

    const edited = await call("PUT", `/collections/${list}/items/${item.id}/entity`, {
      headers: a.headers,
      body: { entity: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Tartine Bakery", address: `${n} Guerrero St` }) } },
    });
    expect(edited.status).toBe(200);
    const next = (edited.json.entity as Json).id as string;
    expect(next).not.toBe(old);

    // The item still shows the mark, the hearts (the editor's own among them), and the link.
    const [read] = await itemsOf(list, a.headers);
    expect((read!.entity as Json).id).toBe(next);
    expect(read!.marks).toMatchObject({ done: { times: 1 } });
    expect(read!.reactions).toMatchObject({ counts: { "♥": 1, "🔥": 1 }, total: 2, mine: "♥" });
    expect(((await call("GET", `/entities/${next}`, { headers: a.headers })).json.anchors as Json[]).map((x) => x.url)).toContain("https://tartine.example/guerrero");
    expect((await call("GET", `/entities/${next}/marks`, { headers: b.headers })).json).toMatchObject({ like: { item_id: item.id, emoji: "🔥" } });

    // The old row shows none of the editor's marks or links; the other person's mark stays there.
    const left = await env.DB.prepare("SELECT from_id, kind FROM relation WHERE to_id = ? AND mark_key IS NOT NULL ORDER BY kind").bind(old).all<{ from_id: string; kind: string }>();
    expect(left.results).toEqual([{ from_id: b.id, kind: "want" }]);
    // The hearts stayed on the item, once each, and none moved onto either row.
    const hearts = await env.DB.prepare("SELECT from_id, to_id, to_kind FROM relation WHERE kind = 'like' AND json_extract(attrs, '$.item_id') = ? ORDER BY from_id").bind(item.id).all<{ from_id: string; to_id: string; to_kind: string }>();
    expect(hearts.results).toEqual([a.id, b.id].sort().map((from_id) => ({ from_id, to_id: item.id, to_kind: "relation" })));
    expect((await env.DB.prepare("SELECT count(*) AS n FROM entity_anchor WHERE entity_id = ? AND added_by = ?").bind(old, a.id).first<{ n: number }>())!.n).toBe(0);
  });

  it("carries an own thing's aliases to the edited row", async () => {
    const a = await makePerson("ed");
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Marbles" } })).json.id as string;
    const marble = (seed: number) => JSON.stringify({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Marble", baseColor: "#2563eb", seed });
    const seed = 1000 + ++n;
    const added = await call("POST", `/collections/${list}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "Marble", body: marble(seed), aliases: ["wikidata:Q4115189"] } }] } });
    const item = (added.json.added as Json[])[0]!;
    const old = (item.entity as Json).id as string;
    expect(await getAliases(env, old)).toEqual(["wikidata:Q4115189"]);
    const edited = await call("PUT", `/collections/${list}/items/${item.id}/entity`, { headers: a.headers, body: { entity: { media_type: LD_JSON, subtype: "Marble", body: marble(seed + 1) } } });
    expect(edited.status).toBe(200);
    const next = (edited.json.entity as Json).id as string;
    expect(next).not.toBe(old);
    expect(await getAliases(env, next)).toEqual(["wikidata:Q4115189"]);
    expect(await getAliases(env, old)).toEqual([]);
  });
});
