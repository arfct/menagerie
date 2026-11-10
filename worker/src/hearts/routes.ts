import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast } from "../access/roleFor";
import { record } from "../activity/log";
import { requireScope, type Viewer } from "../auth/viewer";
import { collectionRole, getCollection, type CollectionRow, type RelationRow } from "../collections/store";
import { getEntity } from "../entities/store";
import { applyMarks } from "../marks/apply";
import { notify } from "../social/notify";
import { partsOf, resolve as resolveType } from "@menagerie/spec/catalog";
import { readEmoji } from "./emoji";
import { dropHeart, heartCounts, heartKey, noReactions, putHeart, type HeartTarget, type Reactions } from "./store";

// PUT and DELETE /hearts (plans/61, decision 9): one heart for everything a
// person can point at in a collection. A heart on a thing on an item is the
// like mark (plans/25), set through marks so it keeps the thing in Saved; a
// heart on a part, a comment, or the collection is a like row to it. Each new
// heart is logged on the collection as `liked`, with its emoji, and tells
// whoever added the item, wrote the comment, or owns the collection, unless
// that is the person who hearted (decision 12).

export const hearts = new Hono<ApiEnv>();

interface HeartBody {
  collection: string;
  target: { item?: string; comment?: string; collection?: string };
  part?: string;
  emoji?: string | null;
}

/** Where a heart goes and what follows from it, once the viewer may give it. */
export interface Resolved {
  collection: CollectionRow;
  /** The thing on an item: the like mark. */
  thing?: { entityId: string; item: RelationRow };
  /** Any other target. */
  row?: HeartTarget;
  /** What the activity row names, and who hears of it. */
  targetKind: "entity" | "relation";
  targetId: string;
  attrs: Record<string, unknown>;
  tell: string;
  /** What the answer counts. */
  anchor: string;
  part: string | null;
}

type Fail = { status: 400 | 403 | 404; error: string; message?: string };

/** The target named by a heart call, checked against the viewer's role: comment for items, parts, and comments; view for the collection. */
export async function resolveHeart(env: ApiEnv["Bindings"], viewer: Viewer, body: HeartBody, taking = false): Promise<Resolved | Fail> {
  const t = body.target ?? {};
  const named = [t.item, t.comment, t.collection].filter(Boolean);
  if (named.length !== 1) return { status: 400, error: "invalid", message: "target names exactly one of item, comment, or collection" };
  if (body.part && !t.item) return { status: 400, error: "invalid", message: "part goes with target.item" };
  const collection = await getCollection(env, body.collection);
  if (!collection) return { status: 404, error: "not_found" };
  const role = await collectionRole(env, viewer, collection);
  if (!role) return { status: 404, error: "not_found" };
  // Taking a heart back needs only to see the collection.
  const needs = t.collection || taking ? "view" : "comment";
  if (!roleAtLeast(role, needs)) return { status: 403, error: "forbidden", message: `Needs the ${needs} role` };

  if (t.collection) {
    if (t.collection !== collection.id) return { status: 404, error: "not_found", message: "target.collection is the collection" };
    return { collection, row: { toKind: "entity", toId: collection.id, attrs: { item_id: collection.id } }, targetKind: "entity", targetId: collection.id, attrs: {}, tell: collection.owner_id, anchor: collection.id, part: null };
  }
  if (t.comment) {
    const c = await env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(t.comment).first<RelationRow>();
    if (!c || (JSON.parse(c.attrs ?? "{}") as { tombstoned?: boolean }).tombstoned) return { status: 404, error: "not_found" };
    // The comment's collection: directly, or through its item.
    const on = c.to_kind === "relation" ? (await env.DB.prepare("SELECT from_id FROM relation WHERE kind = 'member' AND id = ?").bind(c.from_id).first<{ from_id: string }>())?.from_id : c.from_id;
    if (on !== collection.id) return { status: 404, error: "not_found", message: "No such comment in this collection" };
    return { collection, row: { toKind: "relation", toId: c.id, attrs: {} }, targetKind: "relation", targetId: c.id, attrs: { comment_id: c.id }, tell: c.author_id, anchor: c.id, part: null };
  }
  const item = await env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND id = ?").bind(t.item!).first<RelationRow>();
  if (!item || item.from_id !== collection.id || !item.to_id) return { status: 404, error: "not_found", message: "No such item in this collection" };
  if (body.part) {
    // A part is one the thing has now: an edit that changed the casting ended it.
    const e = await getEntity(env, item.to_id);
    const spec = e ? resolveType({ media_type: e.media_type, subtype: e.subtype }).parts : null;
    if (!e || !spec || !partsOf(spec, e.body).some((p) => p.key === body.part)) return { status: 404, error: "not_found", message: "No such part on this item" };
    return { collection, row: { toKind: "relation", toId: item.id, attrs: { item_id: item.id, part: body.part } }, targetKind: "relation", targetId: item.id, attrs: { part: body.part }, tell: item.author_id, anchor: item.id, part: body.part };
  }
  return { collection, thing: { entityId: item.to_id, item }, targetKind: "relation", targetId: item.id, attrs: {}, tell: item.author_id, anchor: item.id, part: null };
}

/** Sets the viewer's reaction on a resolved target; logs and tells when it is new. */
export async function giveHeart(env: ApiEnv["Bindings"], viewer: Viewer, r: Resolved, emoji: string | null): Promise<void> {
  if (r.thing) {
    // The like mark: applyMarks logs and tells for a new one.
    await applyMarks(env, viewer, r.thing.entityId, { like: true, emoji }, { id: r.thing.item.id, collectionId: r.collection.id, authorId: r.thing.item.author_id });
    return;
  }
  if (await putHeart(env, viewer, r.row!, emoji)) {
    const seq = await record(env, { resourceKind: "entity", resourceId: r.collection.id, viewer, verb: "liked", targetKind: r.targetKind, targetId: r.targetId, attrs: { ...r.attrs, ...(emoji ? { emoji } : {}) } });
    await notify(env, seq, [r.tell], viewer.personId);
  }
}

export async function takeHeart(env: ApiEnv["Bindings"], viewer: Viewer, r: Resolved): Promise<void> {
  if (r.thing) await applyMarks(env, viewer, r.thing.entityId, { like: false });
  else await dropHeart(env, viewer, r.row!);
}

export async function reactionsOf(env: ApiEnv["Bindings"], viewer: Viewer, r: Resolved): Promise<Reactions> {
  return (await heartCounts(env, viewer, [r.anchor])).get(heartKey(r.anchor, r.part)) ?? noReactions();
}

const fail = (c: Context<ApiEnv>, f: Fail) => c.json({ error: f.error, ...(f.message ? { message: f.message } : {}) }, f.status);

hearts.put("/", validated("heart"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const body = c.var.validated.body as HeartBody;
  const emoji = readEmoji(body.emoji);
  if (!emoji.ok) return c.json({ error: "invalid", message: emoji.message }, 400);
  const r = await resolveHeart(c.env, viewer, body);
  if ("status" in r) return fail(c, r);
  await giveHeart(c.env, viewer, r, emoji.emoji);
  return c.json(await reactionsOf(c.env, viewer, r));
});

hearts.delete("/", validated("unheart"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const body = c.var.validated.body as HeartBody;
  const r = await resolveHeart(c.env, viewer, body, true);
  if ("status" in r) return fail(c, r);
  await takeHeart(c.env, viewer, r);
  return c.json(await reactionsOf(c.env, viewer, r));
});
