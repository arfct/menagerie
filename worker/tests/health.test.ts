import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { api } from "../src/api";

describe("GET /api/health", () => {
  it("answers with the migrated table count", async () => {
    const res = await api.request("/api/health", {}, env);
    expect(res.status).toBe(200);
    const body = await res.json<{ ok: boolean; tables: number }>();
    expect(body.ok).toBe(true);
<<<<<<< HEAD
    // 31, plus the two FTS5 search indexes of 0030 with five shadow tables each.
    expect(body.tables).toBe(43);
=======
    expect(body.tables).toBe(34);
>>>>>>> origin/main
  });

  it("returns JSON 404 for unknown API paths", async () => {
    const res = await api.request("/api/nothing", {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
