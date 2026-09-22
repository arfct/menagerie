import { Hono } from "hono";
import type { Env } from "../../workers/env";

// The API. Every route here is one operation in spec/openapi.yaml and, where
// the spec tags it, one MCP tool (plans/01, plans/06). Step 2 adds the
// generated validation; step 1 has the health route only.
export type ApiEnv = { Bindings: Env };

export const api = new Hono<ApiEnv>().basePath("/api");

api.get("/health", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT count(*) AS tables FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
  ).first<{ tables: number }>();
  return c.json({ ok: true, tables: row?.tables ?? 0 });
});

api.notFound((c) => c.json({ error: "not_found" }, 404));
