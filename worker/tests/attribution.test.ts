import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { firstPartyClientId } from "../src/oauth/firstparty";
import { nowIso, secret, sha256Hex } from "../src/db/ids";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// An item's attribution (plans/37): who added it, the agent they used, and
// where the thing came from.

const thing = (name: string, extra: Json = {}) => ({ entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name }), title: name }, ...extra });

async function list(headers: Record<string, string>) {
  return (await call("POST", "/collections", { headers, body: { title: "Finds" } })).json.id as string;
}

async function items(id: string, headers: Record<string, string>) {
  return Object.fromEntries(((await call("GET", `/collections/${id}`, { headers })).json.items as Json[]).map((i) => [(i.entity as Json).title, i]));
}

/** A token for one of the product's own clients, as the apps and extension hold. */
async function firstPartyToken(personId: string, name: "extension" | "ios") {
  const clientId = firstPartyClientId(env, name);
  const now = nowIso();
  await env.DB.prepare("INSERT OR IGNORE INTO oauth_client (id, name, redirect_uris, created_at) VALUES (?, ?, '[]', ?)").bind(clientId, `Menagerie ${name}`, now).run();
  const token = secret();
  await env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at) VALUES (?, ?, ?, 'read write:collections', ?)").bind(await sha256Hex(token), clientId, personId, now).run();
  return { authorization: `Bearer ${token}` };
}

describe("who added an item, and through which agent", () => {
  it("names the agent for an outside client and a personal token, and none for the product's own apps", async () => {
    const ada = await makePerson("adder");
    const id = await list(ada.headers);
    const claude = await makeAgentToken(ada.id, "Claude");
    const extension = await firstPartyToken(ada.id, "extension");
    await call("POST", `/collections/${id}/items`, { headers: claude.headers, body: { items: [thing("by claude")] } });
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("by token")] } });
    await call("POST", `/collections/${id}/items`, { headers: extension, body: { items: [thing("by extension")] } });
    const got = await items(id, ada.headers);
    for (const name of ["by claude", "by token", "by extension"]) expect((got[name]!.added_by as Json).id).toBe(ada.id);
    expect(got["by claude"]!.agent).toEqual({ name: "Claude" });
    // makePerson's personal token is named "test".
    expect(got["by token"]!.agent).toEqual({ name: "test" });
    expect(got["by extension"]!.agent).toBeNull();
    // via keeps its old meaning for clients that read it.
    expect(got["by claude"]!.via).toBe("Claude");
  });

  it("falls back to the client for items stored before agents were named", async () => {
    const ada = await makePerson("legacy");
    const id = await list(ada.headers);
    const claude = await makeAgentToken(ada.id, "Claude");
    const added = (await call("POST", `/collections/${id}/items`, { headers: claude.headers, body: { items: [thing("old")] } })).json.added as Json[];
    await env.DB.prepare("UPDATE relation SET attrs = NULL WHERE id = ?").bind(added[0]!.id).run();
    expect((await items(id, ada.headers)).old!.agent).toEqual({ name: "Claude" });
  });
});

describe("an item's source", () => {
  it("is set on add, changed and cleared one at a time, and set across many", async () => {
    const ada = await makePerson("sourcer");
    const id = await list(ada.headers);
    await call("POST", `/collections/${id}/items`, {
      headers: ada.headers,
      body: { items: [thing("kettle", { source: { name: " Eater ", url: "https://eater.com/best" } }), thing("pan", { source: { name: "Sam" } }), thing("pot")] },
    });
    let got = await items(id, ada.headers);
    expect(got.kettle!.source).toEqual({ name: "Eater", url: "https://eater.com/best" });
    expect(got.pan!.source).toEqual({ name: "Sam", url: null });
    expect(got.pot!.source).toBeNull();

    // Changing the source keeps the note, and the other way around.
    await call("PATCH", `/collections/${id}/items/${got.pan!.id}`, { headers: ada.headers, body: { note: "From the market" } });
    await call("PATCH", `/collections/${id}/items/${got.pan!.id}`, { headers: ada.headers, body: { source: { url: "https://example.com/pans" } } });
    await call("PATCH", `/collections/${id}/items/${got.kettle!.id}`, { headers: ada.headers, body: { source: null } });
    got = await items(id, ada.headers);
    expect(got.pan).toMatchObject({ note: "From the market", source: { name: null, url: "https://example.com/pans" } });
    expect(got.kettle!.source).toBeNull();

    const r = await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [got.kettle!.id, got.pot!.id], source: { name: "The Infatuation", url: "https://theinfatuation.com/list" } } });
    expect(r.json).toEqual({ updated: 2, skipped: [] });
    got = await items(id, ada.headers);
    expect(got.kettle!.source).toEqual({ name: "The Infatuation", url: "https://theinfatuation.com/list" });
    expect(got.pot!.source).toEqual(got.kettle!.source);
  });

  it("refuses a link that is not http or https, and stores nothing from that call", async () => {
    const ada = await makePerson("badlink");
    const id = await list(ada.headers);
    const bad = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("fine"), thing("bad", { source: { url: "javascript:alert(1)" } })] } });
    expect(bad.status).toBe(400);
    expect(String(bad.json.message)).toMatch(/items\[1\]\.source\.url/);
    expect(Object.keys(await items(id, ada.headers))).toEqual([]);
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("ok")] } });
    const ok = (await items(id, ada.headers)).ok!;
    expect((await call("PATCH", `/collections/${id}/items/${ok.id}`, { headers: ada.headers, body: { source: { url: "not a link" } } })).status).toBe(400);
  });

  it("travels with an item moved or duplicated, while the adder and agent become the mover's", async () => {
    const ada = await makePerson("mover");
    const from = await list(ada.headers);
    const to = await list(ada.headers);
    const claude = await makeAgentToken(ada.id, "Claude");
    await call("POST", `/collections/${from}/items`, { headers: claude.headers, body: { items: [thing("lamp", { source: { name: "Apartment Therapy" } })] } });
    const lamp = (await items(from, ada.headers)).lamp!;
    await call("POST", `/collections/${from}/items/move`, { headers: ada.headers, body: { item_ids: [lamp.id], to } });
    const moved = (await items(to, ada.headers)).lamp!;
    expect(moved.source).toEqual({ name: "Apartment Therapy", url: null });
    expect(moved.agent).toEqual({ name: "test" });
  });

  it("goes out with the collection's exports", async () => {
    const ada = await makePerson("exporter");
    const id = await list(ada.headers);
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("Kettle", { source: { name: "Eater", url: "https://eater.com/best" } }), thing("Pan", { source: { name: "Sam" } })] } });
    const csv = (await call("GET", `/collections/${id}/export?format=csv`, { headers: ada.headers })).text.trim().split("\n");
    expect(csv[0]!.endsWith(",source,source_url")).toBe(true);
    expect(csv[1]!.endsWith(",Eater,https://eater.com/best")).toBe(true);
    expect(csv[2]!.endsWith(",Sam,")).toBe(true);
    const md = (await call("GET", `/collections/${id}/export?format=markdown`, { headers: ada.headers })).text;
    expect(md).toContain("via [Eater](https://eater.com/best)");
    expect(md).toContain("via Sam");
    const json = (await call("GET", `/collections/${id}/export?format=json`, { headers: ada.headers })).json;
    expect((json.itemListElement as Json[])[0]!.source).toEqual({ name: "Eater", url: "https://eater.com/best" });
  });
});
