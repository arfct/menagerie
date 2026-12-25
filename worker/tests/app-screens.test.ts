import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { operations } from "../src/api/spec";
import { nowIso, secret, sha256Hex } from "../src/db/ids";
import { loadClient } from "../src/oauth/clients";
import { firstPartyClientId, firstPartyMetadata, type FirstPartyClient } from "../src/oauth/firstparty";
import { call, makePerson } from "./helpers";

// Every operation the apps' screens use (plans/76, Screens), called with a
// token as the apps get it: issued to the first-party client, with the scope
// its client document names. Each call is a real one that succeeds, so a
// screen's data is known to be reachable before the screen is written.
// Agent runs (`restore` with a run) are not built yet (plans/75).

const SCREENS: Record<string, string[]> = {
  Collections: ["listCollections", "getNav", "getSaved", "listChanges"],
  "A collection": ["getCollection", "getCollectionBySlug"],
  "An item": ["getEntity", "listAnchors", "getEntityBytes", "getEntityPreview"],
  Search: ["search"],
  "Sharing a collection": ["getAcl", "grant", "revoke", "createLink", "invite", "listFriends"],
  "Comments and hearts": ["listComments", "comment", "heart", "unheart"],
  "The bell": ["notifications", "markNotificationsRead"],
  "Agent runs": ["collectionActivity"],
  Settings: ["getMe", "updateProfile"],
  "Recently deleted": ["listDeleted", "restoreDeleted"],
  Rendering: ["listTypeCatalog", "getRenderers"],
  "The web sheets' sign-in": ["authSession"],
};

async function appToken(personId: string, name: FirstPartyClient, scope = firstPartyMetadata(env, name).scope!) {
  const clientId = firstPartyClientId(env, name);
  await loadClient(env, clientId);
  const token = secret();
  await env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at) VALUES (?, ?, ?, ?, ?)").bind(await sha256Hex(token), clientId, personId, scope, nowIso()).run();
  return { authorization: `Bearer ${token}` };
}

interface Call { path?: Record<string, string>; query?: string; body?: unknown }

async function run(headers: Record<string, string>, id: string, c: Call = {}) {
  const op = operations.find((o) => o.operationId === id);
  if (!op) throw new Error(`no operation ${id}`);
  const path = op.path.replace(/\{(\w+)\}/g, (_, k: string) => encodeURIComponent(c.path![k]!));
  return call(op.method, path + (c.query ?? ""), { headers, ...(c.body === undefined ? {} : { body: c.body }) });
}

/** One call for each operation, against a collection of the person's own with one item in it. */
async function seed(name: string) {
  const p = await makePerson(name);
  const friend = await makePerson(`${name}-friend`);
  const list = (await call("POST", "/collections", { headers: p.headers, body: { title: "Screens" } })).json as { id: string; slug: string };
  const thing = (await call("POST", "/entities", { headers: p.headers, body: { media_type: "text/markdown", body: "# A note" } })).json as { id: string };
  const added = await call("POST", `/collections/${list.id}/items`, { headers: p.headers, body: { items: [{ entity_id: thing.id }] } });
  expect(added.status, added.text).toBeLessThan(300);
  const item = ((await call("GET", `/collections/${list.id}`, { headers: p.headers })).json.items as { id: string }[])[0]!;
  const gone = (await call("POST", "/collections", { headers: p.headers, body: { title: "Gone" } })).json as { id: string };
  await call("DELETE", `/collections/${gone.id}`, { headers: p.headers });
  const id = { id: list.id };
  const target = { collection: list.id, target: { item: item.id } };
  const calls: Record<string, Call> = {
    getCollection: { path: id },
    getCollectionBySlug: { path: { handle: p.handle, slug: list.slug } },
    getEntity: { path: { id: thing.id } },
    listAnchors: { path: { id: thing.id } },
    getEntityBytes: { path: { id: thing.id } },
    getEntityPreview: { path: { id: thing.id } },
    search: { query: "?q=note" },
    getAcl: { path: id },
    grant: { path: id, body: { principal_kind: "person", principal_id: friend.id, role: "view" } },
    revoke: { path: id, body: { principal_kind: "person", principal_id: friend.id } },
    createLink: { path: id, body: {} },
    invite: { path: id, body: { email: `${friend.handle}@example.com`, role: "view" } },
    listComments: { path: id },
    comment: { body: { target_kind: "collection", target_id: list.id, body: "Hello" } },
    heart: { body: target },
    unheart: { body: target },
    markNotificationsRead: { body: {} },
    collectionActivity: { path: id },
    updateProfile: { body: { display_name: "From the app" } },
    restoreDeleted: { path: { id: gone.id } },
  };
  return { person: p, calls };
}

const all = Object.values(SCREENS).flat();

describe.each(["ios", "android"] as const)("a token of the %s app", (name) => {
  let headers: Record<string, string>;
  let calls: Record<string, Call>;
  beforeAll(async () => {
    const s = await seed(`screens-${name}`);
    calls = s.calls;
    headers = await appToken(s.person.id, name);
  });

  it.each(Object.entries(SCREENS))("reaches what %s needs", async (_, ids) => {
    for (const id of ids) {
      const res = await run(headers, id, calls[id]);
      // This note has no stored picture, which is an answer and not a refusal.
      if (id === "getEntityPreview" && res.status === 404) continue;
      expect(res.status, `${id}: ${res.text.slice(0, 200)}`).toBeGreaterThanOrEqual(200);
      expect(res.status, `${id}: ${res.text.slice(0, 200)}`).toBeLessThan(300);
    }
  });
});

it("a token from before the wider scope is refused only what comments, hearts, sharing, and the profile need", async () => {
  const s = await seed("screens-old");
  const headers = await appToken(s.person.id, "ios", "read write:collections");
  const refused: string[] = [];
  for (const id of all) if ((await run(headers, id, s.calls[id])).status === 403) refused.push(id);
  expect(refused.sort()).toEqual(["comment", "createLink", "grant", "heart", "invite", "markNotificationsRead", "revoke", "unheart", "updateProfile"]);
});

describe("deleting the account from an app (plans/76, row 15)", () => {
  it("is refused to an app's token, whatever its scope: only a session may", async () => {
    const p = await makePerson("leaver");
    const wide = await run(await appToken(p.id, "ios"), "deleteAccount");
    expect(wide.status).toBe(403);
    expect(wide.json.message).toBe("Delete your account from a signed-in browser");
    expect((await run(await appToken(p.id, "ios", "read write:collections"), "deleteAccount")).status).toBe(403);
    expect((await call("GET", "/me", { headers: p.headers })).status).toBe(200);
  });

  it("works from the session an app's token starts for its web view", async () => {
    const p = await makePerson("web-leaver");
    const started = await run(await appToken(p.id, "ios"), "authSession");
    const cookie = started.headers.get("set-cookie")!.split(";")[0]!;
    expect((await run({ cookie }, "deleteAccount")).status).toBe(204);
    expect((await call("GET", "/me", { headers: p.headers })).status).toBe(401);
  });
});

it("keeps an app's token away from tokens, email addresses, and emptying Recently deleted", async () => {
  const p = await makePerson("screens-kept");
  const headers = await appToken(p.id, "android");
  expect((await run(headers, "createToken", { body: { name: "x", scopes: ["read"] } })).status).toBe(403);
  expect((await run(headers, "listEmails")).status).toBe(403);
  expect((await run(headers, "emptyDeleted")).status).toBe(403);
});

describe("webhooks", () => {
  it.each(["ios", "android"] as const)("refuses the %s app's token, and still takes the person's own session", async (name) => {
    const p = await makePerson(`hooks-${name}`);
    const app = await appToken(p.id, name);
    const body = { url: "https://example.com/hook" };
    expect((await call("POST", "/webhooks", { headers: app, body })).status).toBe(403);
    const made = await call("POST", "/webhooks", { headers: p.headers, body });
    expect(made.status, made.text).toBe(201);
    const id = (made.json as { id: string }).id;
    expect((await call("DELETE", `/webhooks/${id}`, { headers: app })).status).toBe(403);
    expect((await call("DELETE", `/webhooks/${id}`, { headers: p.headers })).status).toBe(204);
  });
});
