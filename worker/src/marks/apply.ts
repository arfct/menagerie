import type { Env } from "../../workers/env";
import { record } from "../activity/log";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { addMembers, memberOf, savedFor, type ItemSource, type RelationRow } from "../collections/store";
import { dropHeart, putHeart } from "../hearts/store";
import { notifyHeart } from "../social/notify";
import { ensureProfile, marksFor, NO_MARKS, setMarks, type MarkChange, type MarkResult } from "./store";

// Setting marks, with what follows from it (plans/25): the person's profile
// exists, the thing is kept in their Saved, and each mark turned on is one
// activity row, logged on the person's Saved, where Friends reads it. A heart
// on a thing is given on an item (plans/62 decision 6): heartThing logs it on
// that item's collection and tells whoever added the item, in the day's one
// notice for that collection (decision 7a).

/** Keeps the thing in the person's Saved, with the credit for where it was found (plans/37). */
async function keep(env: Env, viewer: Viewer, entityId: string, credit?: ItemSource | null) {
  const saved = await savedFor(env, viewer);
  const item = await memberOf(env, saved.id, entityId);
  if (item) return { saved, item };
  const { added } = await addMembers(env, viewer, saved.id, [{ entityId, source: credit ?? null }]);
  return { saved, item: added[0] ?? (await memberOf(env, saved.id, entityId)) };
}

const marksNow = async (env: Env, viewer: Viewer, entityId: string) => (await marksFor(env, viewer, [entityId])).get(entityId) ?? { ...NO_MARKS };

export async function applyMarks(env: Env, viewer: Viewer, entityId: string, change: MarkChange, credit?: ItemSource | null): Promise<MarkResult> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const { like, ...rest } = change;
  const result = await setMarks(env, viewer, entityId, rest);
  if (like === false) {
    // The status alias clearing: the heart on the thing's item in Saved, where the alias gave it.
    const saved = await savedFor(env, viewer);
    const item = await memberOf(env, saved.id, entityId);
    if (item) await dropHeart(env, viewer, { toKind: "relation", toId: item.id, attrs: { item_id: item.id } });
  }
  const marking = change.want || change.done || change.own || like;
  if (!marking) return like === false ? { marks: await marksNow(env, viewer, entityId), turnedOn: result.turnedOn } : result;
  const { saved, item } = await keep(env, viewer, entityId, credit);
  for (const kind of result.turnedOn) {
    await record(env, { resourceKind: "entity", resourceId: saved.id, viewer, verb: "marked", targetKind: "entity", targetId: entityId, attrs: { kind, private: result.marks.private } });
  }
  if (like === true && item) {
    // The status alias's "recommend", and Saved's add with it: a heart on the thing in Saved, the person's own.
    await putHeart(env, viewer, { toKind: "relation", toId: item.id, attrs: { item_id: item.id } }, null, result.marks.private ? "me" : "inherit");
    return { marks: await marksNow(env, viewer, entityId), turnedOn: result.turnedOn };
  }
  return result;
}

/**
 * A heart on the thing on an item (plans/62 decision 6): one per person per
 * item, so the same thing in two collections has two. The thing is kept in
 * the person's Saved; a new heart is logged on the collection and tells the
 * person who added the item.
 */
export async function heartThing(env: Env, viewer: Viewer, item: RelationRow, emoji: string | null): Promise<void> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const entityId = item.to_id!;
  // A thing whose marks the person keeps private keeps its hearts private too.
  const mine = await marksNow(env, viewer, entityId);
  const fresh = await putHeart(env, viewer, { toKind: "relation", toId: item.id, attrs: { item_id: item.id } }, emoji, mine.private ? "me" : "inherit");
  await keep(env, viewer, entityId);
  if (!fresh) return;
  const seq = await record(env, { resourceKind: "entity", resourceId: item.from_id, viewer, verb: "liked", targetKind: "relation", targetId: item.id, attrs: emoji ? { emoji } : {} });
  await notifyHeart(env, seq, item.from_id, item.author_id, viewer.personId);
}

/** Takes back the person's heart on the thing on an item; their hearts on it elsewhere stay. */
export async function unheartThing(env: Env, viewer: Viewer, item: RelationRow): Promise<void> {
  await dropHeart(env, viewer, { toKind: "relation", toId: item.id, attrs: { item_id: item.id } });
}

/**
 * The bulk form (plans/06, bulk tools): the same change to many things, the
 * person's profile and Saved looked up once. Each mark turned on is still
 * its own activity row, as Friends reads them one by one. It takes no like: a
 * heart is given on an item (plans/62 decision 6).
 */
export async function applyMarksMany(env: Env, viewer: Viewer, entityIds: string[], change: Omit<MarkChange, "like">): Promise<number> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const marking = change.want || change.done || change.own;
  const saved = marking ? await savedFor(env, viewer) : null;
  const unsaved: string[] = [];
  for (const entityId of entityIds) {
    const result = await setMarks(env, viewer, entityId, change);
    if (!saved) continue;
    if (!(await memberOf(env, saved.id, entityId))) unsaved.push(entityId);
    for (const kind of result.turnedOn) {
      await record(env, { resourceKind: "entity", resourceId: saved.id, viewer, verb: "marked", targetKind: "entity", targetId: entityId, attrs: { kind, private: result.marks.private } });
    }
  }
  if (saved && unsaved.length) await addMembers(env, viewer, saved.id, unsaved.map((entityId) => ({ entityId })));
  return entityIds.length;
}
