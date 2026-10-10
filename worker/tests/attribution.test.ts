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
    expect(got.kettle!.source).toEqual({ name: "Eater", url: "https://eater.com/best", person: null });
    expect(got.pan!.source).toEqual({ name: "Sam", url: null, person: null });
    expect(got.pot!.source).toBeNull();

    // Changing the source keeps the note, and the other way around.
    await call("PATCH", `/collections/${id}/items/${got.pan!.id}`, { headers: ada.headers, body: { note: "From the market" } });
    await call("PATCH", `/collections/${id}/items/${got.pan!.id}`, { headers: ada.headers, body: { source: { url: "https://example.com/pans" } } });
    await call("PATCH", `/collections/${id}/items/${got.kettle!.id}`, { headers: ada.headers, body: { source: null } });
    got = await items(id, ada.headers);
    expect(got.pan).toMatchObject({ note: "From the market", source: { name: null, url: "https://example.com/pans", person: null } });
    expect(got.kettle!.source).toBeNull();

    const r = await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [got.kettle!.id, got.pot!.id], source: { name: "The Infatuation", url: "https://theinfatuation.com/list" } } });
    expect(r.json).toEqual({ updated: 2, skipped: [] });
    got = await items(id, ada.headers);
    expect(got.kettle!.source).toEqual({ name: "The Infatuation", url: "https://theinfatuation.com/list", person: null });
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
    expect(moved.source).toEqual({ name: "Apartment Therapy", url: null, person: null });
    expect(moved.agent).toEqual({ name: "test" });
  });

  it("goes out with the collection's exports", async () => {
    const ada = await makePerson("exporter");
    const id = await list(ada.headers);
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("Kettle", { source: { name: "Eater", url: "https://eater.com/best", person: null } }), thing("Pan", { source: { name: "Sam" } })] } });
    const csv = (await call("GET", `/collections/${id}/export?format=csv`, { headers: ada.headers })).text.trim().split("\n");
    expect(csv[0]!.endsWith(",source,source_url,source_person")).toBe(true);
    expect(csv[1]!.endsWith(",Eater,https://eater.com/best,")).toBe(true);
    expect(csv[2]!.endsWith(",Sam,,")).toBe(true);
    const md = (await call("GET", `/collections/${id}/export?format=markdown`, { headers: ada.headers })).text;
    expect(md).toContain("via [Eater](https://eater.com/best)");
    expect(md).toContain("via Sam");
    const json = (await call("GET", `/collections/${id}/export?format=json`, { headers: ada.headers })).json;
    expect((json.itemListElement as Json[])[0]!.source).toEqual({ name: "Eater", url: "https://eater.com/best" });
  });
});

describe("crediting a person", () => {
  it("takes a handle as the source's person, shows them, and refuses a handle that names no one", async () => {
    const ada = await makePerson("crediter");
    const sam = await makePerson("sam");
    const id = await list(ada.headers);
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("Bowl", { source: { person: `@${sam.handle}` } })] } });
    const bowl = (await items(id, ada.headers)).Bowl!;
    expect(bowl.source).toMatchObject({ name: null, url: null, person: { id: sam.id, handle: sam.handle } });
    const bad = await call("PATCH", `/collections/${id}/items/${bowl.id}`, { headers: ada.headers, body: { source: { person: "nobody-here-at-all" } } });
    expect(bad.status).toBe(400);
    expect(String(bad.json.message)).toMatch(/names no one/);
  });

  it("credits whoever added the item a thing was saved from, naming their collection only when it is public", async () => {
    const sam = await makePerson("finder");
    const ada = await makePerson("saver");
    const open = (await call("POST", "/collections", { headers: sam.headers, body: { title: "Sam's pizza" } })).json;
    const closed = (await call("POST", "/collections", { headers: sam.headers, body: { title: "Secret spots" } })).json;
    await call("POST", `/collections/${open.id}/grants`, { headers: sam.headers, body: { principal_kind: "public", role: "view" } });
    await call("POST", `/collections/${closed.id}/grants`, { headers: sam.headers, body: { principal_kind: "person", principal_id: ada.handle, role: "view" } });
    const fromOpen = ((await call("POST", `/collections/${open.id}/items`, { headers: sam.headers, body: { items: [thing("Lucali")] } })).json.added as Json[])[0]!;
    const fromClosed = ((await call("POST", `/collections/${closed.id}/items`, { headers: sam.headers, body: { items: [thing("Hidden bar")] } })).json.added as Json[])[0]!;

    const mine = await list(ada.headers);
    await call("POST", `/collections/${mine}/items`, {
      headers: ada.headers,
      body: { items: [{ entity_id: (fromOpen.entity as Json).id, from_item_id: fromOpen.id }, { entity_id: (fromClosed.entity as Json).id, from_item_id: fromClosed.id }] },
    });
    const got = await items(mine, ada.headers);
    expect(got.Lucali!.source).toMatchObject({ name: "Sam's pizza", url: `${env.PUBLIC_ORIGIN}/@${sam.handle}/${open.slug}`, person: { id: sam.id } });
    // A list shared only with Ada is never named where her own items show.
    expect(got["Hidden bar"]!.source).toMatchObject({ name: null, url: null, person: { id: sam.id } });
  });

  it("credits nothing for a thing the viewer added themselves, and lets a source given outright win", async () => {
    const ada = await makePerson("self");
    const first = await list(ada.headers);
    const own = ((await call("POST", `/collections/${first}/items`, { headers: ada.headers, body: { items: [thing("Mug")] } })).json.added as Json[])[0]!;
    const second = await list(ada.headers);
    await call("POST", `/collections/${second}/items`, { headers: ada.headers, body: { items: [{ entity_id: (own.entity as Json).id, from_item_id: own.id }] } });
    expect((await items(second, ada.headers)).Mug!.source).toBeNull();

    const sam = await makePerson("other");
    const theirs = await list(sam.headers);
    await call("POST", `/collections/${theirs}/grants`, { headers: sam.headers, body: { principal_kind: "public", role: "view" } });
    const cup = ((await call("POST", `/collections/${theirs}/items`, { headers: sam.headers, body: { items: [thing("Cup")] } })).json.added as Json[])[0]!;
    await call("POST", `/collections/${second}/items`, { headers: ada.headers, body: { items: [{ entity_id: (cup.entity as Json).id, from_item_id: cup.id, source: { name: "A shop" } }] } });
    expect((await items(second, ada.headers)).Cup!.source).toEqual({ name: "A shop", url: null, person: null });
  });

  it("credits the item a thing was marked from when marking keeps it in Saved", async () => {
    const sam = await makePerson("marked-from");
    const ada = await makePerson("marker");
    const theirs = await list(sam.headers);
    await call("POST", `/collections/${theirs}/grants`, { headers: sam.headers, body: { principal_kind: "public", role: "view" } });
    const lamp = ((await call("POST", `/collections/${theirs}/items`, { headers: sam.headers, body: { items: [thing("Lamp")] } })).json.added as Json[])[0]!;
    await call("PUT", `/entities/${(lamp.entity as Json).id}/marks`, { headers: ada.headers, body: { want: true, from_item_id: lamp.id } });
    const saved = (await call("GET", "/me/saved", { headers: ada.headers })).json.items as Json[];
    const kept = saved.find((i) => (i.entity as Json).title === "Lamp")!;
    expect(kept.source).toMatchObject({ name: "Finds", person: { id: sam.id } });
  });
});

