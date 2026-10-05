import { describe, expect, it, vi } from "vitest";
import { CLIENT_ID, ORIGIN } from "./config";
import { authorizeUrl, codeChallenge, exchangeCode, randomToken, refreshTokens } from "./oauth";

describe("PKCE", () => {
  it("derives the S256 challenge from RFC 7636's example verifier", async () => {
    await expect(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).resolves.toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("makes base64url tokens of the asked size", () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe("authorizeUrl", () => {
  it("carries every parameter the server requires", () => {
    const url = new URL(authorizeUrl({ redirectUri: "https://x.chromiumapp.org/oauth", state: "st", challenge: "ch" }));
    expect(url.origin + url.pathname).toBe(`${ORIGIN}/oauth/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CLIENT_ID,
      response_type: "code",
      redirect_uri: "https://x.chromiumapp.org/oauth",
      scope: "read write:collections",
      resource: `${ORIGIN}/mcp`,
      state: "st",
      code_challenge: "ch",
      code_challenge_method: "S256",
    });
  });
});

function tokenResponse() {
  return new Response(JSON.stringify({ access_token: "a1", token_type: "Bearer", expires_in: 86400, refresh_token: "r1", scope: "read" }), { status: 200 });
}

describe("token endpoint", () => {
  it("exchanges a code with a form-encoded body and maps the response", async () => {
    const f = vi.fn(async () => tokenResponse());
    const tokens = await exchangeCode({ code: "c", verifier: "v", redirectUri: "https://x/oauth" }, f, () => 1000);
    expect(tokens).toEqual({ access: "a1", refresh: "r1", expires_at: 1000 + 86400 * 1000 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/oauth/token`);
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({ client_id: CLIENT_ID, grant_type: "authorization_code", code: "c", code_verifier: "v", redirect_uri: "https://x/oauth" });
  });

  it("refreshes with the refresh grant", async () => {
    const f = vi.fn(async () => tokenResponse());
    await refreshTokens("old", f);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({ client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: "old" });
  });

  it("surfaces the server's error with its status", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Code used" }), { status: 400 }));
    await expect(refreshTokens("old", f)).rejects.toMatchObject({ status: 400, message: "Code used" });
  });
});
