import { describe, expect, it, vi } from "vitest";
import { createApi, type TokenStore } from "./api";
import { HttpError, SignedOut } from "./http";
import type { Tokens } from "./types";

const NOW = 1_000_000;
const fresh = (access: string, ttlMs = 3600_000): Tokens => ({ access, refresh: `r-${access}`, expires_at: NOW + ttlMs });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function store(initial: Tokens | null) {
  let tokens = initial;
  const s: TokenStore & { current: () => Tokens | null } = {
    get: vi.fn(async () => tokens),
    set: vi.fn(async (next: Tokens) => void (tokens = next)),
    clear: vi.fn(async () => void (tokens = null)),
    current: () => tokens,
  };
  return s;
}

function fakeFetch(responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init: init! });
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    return next;
  });
  return { f, calls, auth: (i: number) => (calls[i]!.init.headers as Record<string, string>).authorization };
}

describe("api auth", () => {
  it("sends the bearer token and parses the body", async () => {
    const { f, calls, auth } = fakeFetch([json(200, { candidates: [{ media_type: "x", confidence: 1 }] })]);
    const api = createApi({ store: store(fresh("tok")), refresh: vi.fn(), fetch: f, now: () => NOW });
    await expect(api.resolve({ url: "https://x" })).resolves.toEqual([{ media_type: "x", confidence: 1 }]);
    expect(calls[0]!.url).toBe("https://menagerie.fyi/api/entities/resolve");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ type: "application/ld+json", hint: { url: "https://x" } });
    expect(auth(0)).toBe("Bearer tok");
  });

  it("refreshes once on 401 and retries with the new token", async () => {
    const s = store(fresh("old"));
    const refresh = vi.fn(async () => fresh("new"));
    const { f, auth } = fakeFetch([json(401, { error: "unauthorized" }), json(200, { id: "saved" })]);
    const api = createApi({ store: s, refresh, fetch: f, now: () => NOW });
    await expect(api.saved()).resolves.toEqual({ id: "saved" });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("r-old");
    expect(auth(0)).toBe("Bearer old");
    expect(auth(1)).toBe("Bearer new");
    expect(s.current()?.access).toBe("new");
  });

  it("gives up after a second 401 and signs out", async () => {
    const s = store(fresh("old"));
    const refresh = vi.fn(async () => fresh("new"));
    const { f } = fakeFetch([json(401, {}), json(401, {})]);
    const api = createApi({ store: s, refresh, fetch: f, now: () => NOW });
    await expect(api.saved()).rejects.toBeInstanceOf(SignedOut);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledTimes(2);
    expect(s.current()).toBeNull();
  });

  it("signs out when the refresh itself is rejected", async () => {
    const s = store(fresh("old"));
    const refresh = vi.fn(async () => {
      throw new HttpError(400, "invalid_grant");
    });
    const { f } = fakeFetch([json(401, {})]);
    const api = createApi({ store: s, refresh, fetch: f, now: () => NOW });
    await expect(api.saved()).rejects.toBeInstanceOf(SignedOut);
    expect(s.current()).toBeNull();
  });

  it("keeps the tokens when the refresh fails for another reason", async () => {
    const s = store(fresh("old"));
    const refresh = vi.fn(async () => {
      throw new TypeError("network");
    });
    const { f } = fakeFetch([json(401, {})]);
    const api = createApi({ store: s, refresh, fetch: f, now: () => NOW });
    await expect(api.saved()).rejects.toThrow("network");
    expect(s.current()?.access).toBe("old");
  });

  it("refreshes before sending when the token is about to expire", async () => {
    const s = store(fresh("old", 10_000));
    const refresh = vi.fn(async () => fresh("new"));
    const { f, auth } = fakeFetch([json(200, { items: [{ id: "a", title: "A", role: "edit" }, { id: "b", title: "B", role: "view" }] })]);
    const api = createApi({ store: s, refresh, fetch: f, now: () => NOW });
    await expect(api.collections()).resolves.toEqual([{ id: "a", title: "A", role: "edit" }]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(auth(0)).toBe("Bearer new");
  });

  it("throws SignedOut without tokens and never calls the network", async () => {
    const { f } = fakeFetch([]);
    const api = createApi({ store: store(null), refresh: vi.fn(), fetch: f, now: () => NOW });
    await expect(api.saved()).rejects.toBeInstanceOf(SignedOut);
    expect(f).not.toHaveBeenCalled();
  });

  it("lists the person's own collections without filtering by role", async () => {
    const items = [{ id: "a", title: "A", role: "admin" }, { id: "b", title: "B", role: "view" }];
    const { f, calls } = fakeFetch([json(200, { items, next: null })]);
    const api = createApi({ store: store(fresh("tok")), refresh: vi.fn(), fetch: f, now: () => NOW });
    await expect(api.mine()).resolves.toEqual(items);
    expect(calls[0]!.url).toBe("https://menagerie.fyi/api/collections");
  });

  it("gets one collection with its items", async () => {
    const body = { id: "01ABC", title: "Tacos", role: "admin", items: [{ id: "i1", entity: { id: "e1", media_type: "text/uri-list" } }] };
    const { f, calls, auth } = fakeFetch([json(200, body)]);
    const api = createApi({ store: store(fresh("tok")), refresh: vi.fn(), fetch: f, now: () => NOW });
    await expect(api.collection("01ABC")).resolves.toEqual(body);
    expect(calls[0]!.url).toBe("https://menagerie.fyi/api/collections/01ABC");
    expect(auth(0)).toBe("Bearer tok");
  });

  it("loads a preview image with the token, and refuses URLs off the origin", async () => {
    const { f, calls, auth } = fakeFetch([new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/png" } })]);
    const api = createApi({ store: store(fresh("tok")), refresh: vi.fn(), fetch: f, now: () => NOW });
    const blob = await api.preview("https://menagerie.fyi/api/entities/e1/preview");
    expect(blob.size).toBe(3);
    expect(calls[0]!.url).toBe("https://menagerie.fyi/api/entities/e1/preview");
    expect(auth(0)).toBe("Bearer tok");
    expect((calls[0]!.init.headers as Record<string, string>).accept).toBe("image/*");
    await expect(api.preview("https://evil.example/api/entities/e1/preview")).rejects.toThrow("Not a Menagerie preview URL");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("posts entity inputs, or entity ids when the candidate has one", async () => {
    const { f, calls } = fakeFetch([json(200, { added: [], skipped: [] })]);
    const api = createApi({ store: store(fresh("tok")), refresh: vi.fn(), fetch: f, now: () => NOW });
    await api.addItems("col", [
      { media_type: "text/uri-list", confidence: 1, entity_input: { media_type: "text/uri-list", body: "https://x" } },
      { media_type: "application/ld+json", confidence: 1, entity_id: "e1" },
    ]);
    expect(calls[0]!.url).toBe("https://menagerie.fyi/api/collections/col/items");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ items: [{ entity: { media_type: "text/uri-list", body: "https://x" } }, { entity_id: "e1" }] });
  });
});
