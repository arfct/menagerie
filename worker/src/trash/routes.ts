import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { record } from "../activity/log";
import { requireScope } from "../auth/viewer";
import { emptyTrash, listTrash, purgeTrash, restoreTrash } from "./store";

// /api/me/deleted: Recently deleted (plans/62, decision 4). Listing and
// restoring are tools an agent has; purging one entry or all of them cannot
// be undone, so it has no tool and answers only a signed-in browser.

export const deleted = new Hono<ApiEnv>();

const PURGE_REFUSED = { error: "forbidden", message: "Purging Recently deleted is done in the web app" } as const;

deleted.get("/", validated("listDeleted"), requireScope("read"), async (c) => {
  return c.json({ items: await listTrash(c.env, c.var.viewer!) });
});

deleted.delete("/", validated("emptyDeleted"), requireScope("write:collections"), async (c) => {
  if (c.var.viewer!.clientId !== "session") return c.json(PURGE_REFUSED, 403);
  await emptyTrash(c.env, c.var.viewer!);
  return c.body(null, 204);
});

deleted.post("/:id/restore", validated("restoreDeleted"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const r = await restoreTrash(c.env, viewer, c.var.validated.params.id!);
  if (!r.ok) return c.json({ error: r.status === 404 ? "not_found" : r.status === 403 ? "forbidden" : "conflict", message: r.message }, r.status);
  await record(c.env, { resourceKind: "entity", resourceId: r.collection_id, viewer, verb: "restored", ...(r.kind === "item" && r.entity_id ? { targetKind: "entity" as const, targetId: r.entity_id } : {}) });
  return c.json({ kind: r.kind, collection_id: r.collection_id });
});

deleted.delete("/:id", validated("purgeDeleted"), requireScope("write:collections"), async (c) => {
  if (c.var.viewer!.clientId !== "session") return c.json(PURGE_REFUSED, 403);
  return (await purgeTrash(c.env, c.var.viewer!, c.var.validated.params.id!)) ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});
