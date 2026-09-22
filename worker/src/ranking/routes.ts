import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast } from "../access/roleFor";
import { record } from "../activity/log";
import { requireScope } from "../auth/viewer";
import { serializeEntity } from "../entities/routes";
import { getEntity } from "../entities/store";
import { collectionRole, getCollection, memberOf } from "../collections/store";
import { advance, applyRecompare, recordComparison, type NextStep } from "./index";

// next_comparison and compare (plans/06, Rank). Only the owner ranks: a
// ranked collection is one person's taste; editors may add items for them.

export const ranking = new Hono<ApiEnv>();

async function serializeStep(env: ApiEnv["Bindings"], step: NextStep) {
  if (step.done) return { done: true, position: step.position };
  const entity = await getEntity(env, step.against!.to_id!);
  return { done: false, against: entity ? await serializeEntity(env, entity) : undefined, remaining: step.remaining };
}

ranking.get("/:id/ranking/next", validated("nextComparison"), requireScope("read"), async (c) => {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, c.var.viewer, row);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (row.subtype !== "ranked") return c.json({ error: "invalid", message: "Not a ranked collection" }, 400);
  if (!roleAtLeast(role, "admin")) return c.json({ error: "forbidden", message: "Only the owner ranks" }, 403);
  const { entity_id } = c.var.validated.query as { entity_id: string };
  try {
    return c.json(await serializeStep(c.env, await advance(c.env, row.id, entity_id)));
  } catch (err) {
    if ((err as Error).message === "not_a_member") return c.json({ error: "not_found", message: "That entity is not in this collection" }, 404);
    throw err;
  }
});

ranking.post("/:id/ranking/compare", validated("compare"), requireScope("write:collections"), async (c) => {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, c.var.viewer, row);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (row.subtype !== "ranked") return c.json({ error: "invalid", message: "Not a ranked collection" }, 400);
  if (!roleAtLeast(role, "admin")) return c.json({ error: "forbidden", message: "Only the owner ranks" }, 403);
  const { winner, loser } = c.var.validated.body as { winner: string; loser: string };
  if (winner === loser) return c.json({ error: "invalid", message: "winner and loser must differ" }, 400);
  const [w, l] = await Promise.all([memberOf(c.env, row.id, winner), memberOf(c.env, row.id, loser)]);
  if (!w || !l) return c.json({ error: "not_found", message: "Both entities must be in this collection" }, 404);
  const viewer = c.var.viewer!;
  await recordComparison(c.env, viewer, row.id, winner, loser);
  await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "compared", targetKind: "entity", targetId: winner, attrs: { loser } });
  // Whichever side is still unranked is the one being inserted; both ranked is a re-compare.
  const inserting = w.position === null ? winner : l.position === null ? loser : null;
  if (inserting === null) {
    await applyRecompare(c.env, row.id, winner, loser);
    return c.json({ done: true });
  }
  return c.json(await serializeStep(c.env, await advance(c.env, row.id, inserting)));
});
