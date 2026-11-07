import { Hono } from "hono";
import type { Env } from "../../workers/env";
import { sha256Hex } from "../db/ids";
import { backfillAnchors } from "../entities/backfill";

// Operator routes, outside the API and its spec: not for people or agents,
// so no OpenAPI operation and no MCP tool. Each answers only a bearer equal
// to the ADMIN_TOKEN secret; unset, or any other caller, sees a plain 404,
// as if the path did not exist.

export const ADMIN_PREFIX = "/admin/";

/** Whether the request carries the operator token; compared as digests, so the comparison takes the same time for any guess. */
async function isOperator(env: Env, auth: string | undefined): Promise<boolean> {
  const want = env.ADMIN_TOKEN;
  if (!want || want.length < 32 || !auth || !/^Bearer\s+/i.test(auth)) return false;
  const [a, b] = await Promise.all([sha256Hex(auth.replace(/^Bearer\s+/i, "").trim()), sha256Hex(want)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function adminApp() {
  const app = new Hono<{ Bindings: Env }>().basePath("/admin");
  app.use("*", async (c, next) => {
    if (!(await isOperator(c.env, c.req.header("authorization")))) return c.json({ error: "not_found" }, 404);
    await next();
    c.header("cache-control", "no-store");
  });

  /**
   * POST /admin/backfill/anchors?cursor=&limit=&dry=1: one batch of the
   * anchors backfill (plans/55). Returns {scanned, processed, failed,
   * remaining, cursor}; call again with the cursor until it is null.
   * worker/scripts/backfill-anchors.mjs runs the loop.
   */
  app.post("/backfill/anchors", async (c) => {
    const q = c.req.query();
    const limit = q.limit ? Number(q.limit) : undefined;
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) return c.json({ error: "invalid", message: "limit is a positive integer" }, 400);
    const cursor = q.cursor || null;
    if (cursor && !/^[0-9A-Za-z_-]{1,64}$/.test(cursor)) return c.json({ error: "invalid", message: "cursor is an entity id" }, 400);
    return c.json(await backfillAnchors(c.env, { cursor, limit, dry: q.dry === "1" }));
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
