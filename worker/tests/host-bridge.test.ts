import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { hostAuthStep, hostSourceOf } from "../app/lib/hostAuth";
import BRIDGE_SOURCE from "../app/lib/hostBridge.ts?raw";
import { createSession } from "../src/auth/session";
import { secret, sha256Hex } from "../src/db/ids";
import { loadClient } from "../src/oauth/clients";
import { APP_IDS, firstPartyClientId, type FirstPartyClient } from "../src/oauth/firstparty";
import { call, makeAgentToken, makePerson } from "./helpers";

// #224 (plans/41, plan 62 decision 9): the share page framed by a Safari web
// extension acts only on a first-party extension token carried in the
// payload, never on the frame's cookie alone, since any Safari extension can
// frame the page.

async function firstPartyToken(personId: string, client: FirstPartyClient): Promise<string> {
  const clientId = firstPartyClientId(env, client);
  await loadClient(env, clientId);
  const token = `mfyi_a_${secret(32)}`;
  await env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at) VALUES (?, ?, ?, 'read write:collections', ?)").bind(await sha256Hex(token), clientId, personId, new Date().toISOString()).run();
  return token;
}

const asExtension = (token: string, cookie?: string) => ({ headers: { authorization: `Bearer ${token}`, ...(cookie ? { cookie } : {}) }, body: { client: "extension" } });

describe("the share page's bridge", () => {
  it("knows a payload's source by the frame's origin", () => {
    expect(hostSourceOf(`chrome-extension://${APP_IDS.chromeExtension}`, APP_IDS.chromeExtension)).toBe("chrome");
    expect(hostSourceOf("chrome-extension://someoneelse", APP_IDS.chromeExtension)).toBeNull();
    expect(hostSourceOf("safari-web-extension://8F2C-AAAA", APP_IDS.chromeExtension)).toBe("safari");
    expect(hostSourceOf("https://evil.example", APP_IDS.chromeExtension)).toBeNull();
    // The inline bridge marks each payload with the same sources.
    // (Read as source: the module imports the router, which this pool cannot load.)
    expect(BRIDGE_SOURCE).toContain('e.origin === "chrome-extension://${EXTENSION_ID}" ? "chrome"');
    expect(BRIDGE_SOURCE).toContain('e.origin.indexOf("safari-web-extension://") === 0 ? "safari"');
    expect(BRIDGE_SOURCE).toContain("receive(host.payload, source)");
  });

  it("a Safari payload with no token saves nothing, even with a session in the frame", () => {
    expect(hostAuthStep("safari", true, undefined)).toEqual({ act: "refuse" });
    expect(hostAuthStep("safari", false, undefined)).toEqual({ act: "refuse" });
    // With a token, the page asks the server to accept it as the extension's.
    expect(hostAuthStep("safari", true, "tok")).toEqual({ act: "exchange", client: "extension" });
    // Chrome's origin is pinned and the native sheets call in directly: the frame's session is enough.
    expect(hostAuthStep("chrome", true, undefined)).toEqual({ act: "ready" });
    expect(hostAuthStep("native", false, "tok")).toEqual({ act: "exchange" });
    expect(hostAuthStep("native", false, undefined)).toEqual({ act: "refuse" });
  });

  it("accepts a token for the extension's client, and no other client's", async () => {
    const p = await makePerson("safari-sharer");
    const ext = await firstPartyToken(p.id, "extension");
    const res = await call("POST", "/auth/session", asExtension(ext));
    expect(res.status).toBe(204);
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
    expect(cookie).toMatch(/^session=/);
    expect((await call("GET", "/me", { headers: { cookie } })).json.id).toBe(p.id);
    // The iOS app's token, a personal token, and an outside client's token are not the extension's.
    const ios = await firstPartyToken(p.id, "ios");
    expect((await call("POST", "/auth/session", asExtension(ios))).status).toBe(403);
    expect((await call("POST", "/auth/session", { ...asExtension(p.token) })).status).toBe(403);
    const agent = await makeAgentToken(p.id, "Other Extension");
    expect((await call("POST", "/auth/session", asExtension(agent.token))).status).toBe(403);
    // Without `client`, the native sheets' exchange still takes any first-party token.
    expect((await call("POST", "/auth/session", { headers: { authorization: `Bearer ${ios}` } })).status).toBe(204);
  });

  it("keeps the frame's session for the token's person and refuses another person's token", async () => {
    const p = await makePerson("safari-owner");
    const other = await makePerson("safari-other");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const mine = await call("POST", "/auth/session", asExtension(await firstPartyToken(p.id, "extension"), cookie));
    expect(mine.status).toBe(204);
    expect(mine.headers.get("set-cookie")).toBeNull();
    const theirs = await call("POST", "/auth/session", asExtension(await firstPartyToken(other.id, "extension"), cookie));
    expect(theirs.status).toBe(409);
    expect(theirs.headers.get("set-cookie")).toBeNull();
    expect((await call("GET", "/me", { headers: { cookie } })).json.id).toBe(p.id);
  });
});
