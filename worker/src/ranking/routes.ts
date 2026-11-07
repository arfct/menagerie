import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { requireScope } from "../auth/viewer";
import { serializeEntity } from "../entities/routes";
import { getEntity } from "../entities/store";
import { entitiesById } from "../collections/serialize";
import { collectionRole, getCollection, memberOf, type CollectionRow } from "../collections/store";
import { advance, applyRecompare, forget, impliedTier, isTier, placedInOrder, rankingOf, recordComparison, setTier, TIERS, undoLast, type Advance, type Tier } from "./index";

// The ranking calls (plans/54). Anyone who can comment on a collection ranks
// it for themselves; nobody's ranking changes anyone else's. GET /ranking
// hands the compare card everything it needs in one trip, so it can run the
// search on the device and send answers behind the taps.

export const ranking = new Hono<ApiEnv>();

async function loadRanker(c: Context<ApiEnv>): Promise<{ row: CollectionRow; role: Role } | Response> {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, c.var.viewer, row);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (row.subtype === "saved") return c.json({ error: "invalid", message: "Saved isn't ranked" }, 400);
  if (!roleAtLeast(role, "comment")) return c.json({ error: "forbidden", message: "Ranking needs the comment role" }, 403);
  return { row, role };
}

async function serializeStep(env: ApiEnv["Bindings"], step: Advance) {
  if ("ask" in step) return { done: false, ask: step.ask };
  if (step.done) return { done: true, position: step.position };
  const entity = await getEntity(env, step.against!);
  return { done: false, against: entity ? await serializeEntity(env, entity, []) : undefined, remaining: step.remaining };
}

ranking.get("/:id/ranking", validated("getRanking"), requireScope("read"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const mine = await rankingOf(c.env, r.row.id, c.var.viewer!.personId);
  const placed = new Set(placedInOrder(mine).map((x) => x.entity));
  const rows = await entitiesById(c.env, mine.members);
  const entities: Record<string, unknown> = {};
  await Promise.all(mine.members.map(async (id) => {
    const e = rows.get(id);
    if (e) entities[id] = await serializeEntity(c.env, e, []);
  }));
  return c.json({
    implied_tier: impliedTier(r.row),
    tiers: Object.fromEntries(TIERS.map((t) => [t, mine.tiers[t].map((x) => x.entity)])),
    unplaced: mine.members.filter((id) => !placed.has(id)).map((id) => ({ entity_id: id, tier: mine.pending.get(id)?.tier ?? null })),
    answers: mine.answers,
    entities,
  });
});

ranking.get("/:id/ranking/next", validated("nextComparison"), requireScope("read"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const { entity_id } = c.var.validated.query as { entity_id: string };
  try {
    return c.json(await serializeStep(c.env, await advance(c.env, r.row, c.var.viewer!.personId, entity_id)));
  } catch (err) {
    if ((err as Error).message === "not_a_member") return c.json({ error: "not_found", message: "That entity is not in this collection" }, 404);
    throw err;
  }
});

ranking.post("/:id/ranking/tier", validated("rankTier"), requireScope("write:collections"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const { entity_id, tier } = c.var.validated.body as { entity_id: string; tier: Tier | null };
  if (tier !== null && !isTier(tier)) return c.json({ error: "invalid", message: "tier is liked, fine, or disliked" }, 400);
  if (!(await memberOf(c.env, r.row.id, entity_id))) return c.json({ error: "not_found", message: "That entity is not in this collection" }, 404);
  await setTier(c.env, c.var.viewer!.personId, r.row.id, entity_id, tier);
  return c.json(await serializeStep(c.env, await advance(c.env, r.row, c.var.viewer!.personId, entity_id)));
});

ranking.post("/:id/ranking/compare", validated("compare"), requireScope("write:collections"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const { winner, loser, tie } = c.var.validated.body as { winner: string; loser: string; tie?: boolean };
  if (winner === loser) return c.json({ error: "invalid", message: "winner and loser must differ" }, 400);
  const [w, l] = await Promise.all([memberOf(c.env, r.row.id, winner), memberOf(c.env, r.row.id, loser)]);
  if (!w || !l) return c.json({ error: "not_found", message: "Both entities must be in this collection" }, 404);
  const [we, le] = await Promise.all([getEntity(c.env, winner), getEntity(c.env, loser)]);
  if (we && le && (we.media_type !== le.media_type || (we.subtype ?? null) !== (le.subtype ?? null))) return c.json({ error: "invalid", message: "Only things of one type rank against each other" }, 400);
  const viewer = c.var.viewer!;
  const before = await rankingOf(c.env, r.row.id, viewer.personId);
  const placed = new Set(placedInOrder(before).map((x) => x.entity));
  await recordComparison(c.env, viewer, r.row.id, winner, loser, Boolean(tie));
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "compared", targetKind: "entity", targetId: winner, attrs: { loser, ...(tie ? { tie: true } : {}) } });
  // Both unplaced is a bulk pair (plans/54, phase 4): it places neither, as on the card; each is placed when asked about.
  if (!placed.has(winner) && !placed.has(loser)) return c.json({ done: false });
  // Whichever side is still unplaced is the one being placed; both placed is a re-compare.
  const inserting = !placed.has(winner) ? winner : !placed.has(loser) ? loser : null;
  if (inserting === null) {
    if (!tie) await applyRecompare(c.env, r.row, viewer.personId, winner, loser);
    return c.json({ done: true });
  }
  return c.json(await serializeStep(c.env, await advance(c.env, r.row, viewer.personId, inserting)));
});

ranking.delete("/:id/ranking/items/:entity_id", validated("rerank"), requireScope("write:collections"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const entityId = c.var.validated.params.entity_id!;
  if (!(await memberOf(c.env, r.row.id, entityId))) return c.json({ error: "not_found", message: "That entity is not in this collection" }, 404);
  await forget(c.env, c.var.viewer!.personId, r.row.id, entityId);
  return c.body(null, 204);
});

ranking.delete("/:id/ranking/last", validated("undoComparison"), requireScope("write:collections"), async (c) => {
  const r = await loadRanker(c);
  if (r instanceof Response) return r;
  const undone = await undoLast(c.env, c.var.viewer!.personId, r.row.id);
  if (!undone) return c.json({ error: "not_found", message: "Nothing to undo" }, 404);
  return c.json({ undone });
});
