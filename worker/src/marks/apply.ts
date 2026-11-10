import type { Env } from "../../workers/env";
import { record } from "../activity/log";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { addMembers, memberOf, savedFor, type ItemSource } from "../collections/store";
import { notify } from "../social/notify";
import { ensureProfile, setMarks, type MarkChange, type MarkResult } from "./store";

// Setting marks, with what follows from it (plans/25): the person's profile
// exists, the thing is kept in their Saved, and each mark turned on is one
// activity row. A like given on an item is logged on that item's collection,
// as plan 22's likes were, and tells whoever added the item; every other mark
// is logged on the person's Saved, where Friends reads it.

export async function applyMarks(env: Env, viewer: Viewer, entityId: string, change: MarkChange, item?: { id: string; collectionId: string; authorId: string } | null, credit?: ItemSource | null): Promise<MarkResult> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const result = await setMarks(env, viewer, entityId, item ? { ...change, item_id: item.id } : change);
  const marking = change.want || change.done || change.own || change.like;
  if (!marking) return result;
  const saved = await savedFor(env, viewer);
  // Kept in Saved with the credit for where it was found, when it was marked from someone's item (plans/37).
  if (!(await memberOf(env, saved.id, entityId))) await addMembers(env, viewer, saved.id, [{ entityId, source: credit ?? null }]);
  for (const kind of result.turnedOn) {
    if (kind === "like" && item) {
      const seq = await record(env, { resourceKind: "entity", resourceId: item.collectionId, viewer, verb: "liked", targetKind: "relation", targetId: item.id, attrs: change.emoji ? { emoji: change.emoji } : {} });
      await notify(env, seq, [item.authorId], viewer.personId);
    } else {
      await record(env, { resourceKind: "entity", resourceId: saved.id, viewer, verb: "marked", targetKind: "entity", targetId: entityId, attrs: { kind, private: result.marks.private } });
    }
  }
  return result;
}

/**
 * The bulk form (plans/06, bulk tools): the same change to many things, the
 * person's profile and Saved looked up once. Each mark turned on is still
 * its own activity row, as Friends reads them one by one. A like given here
 * names no item.
 */
export async function applyMarksMany(env: Env, viewer: Viewer, entityIds: string[], change: MarkChange): Promise<number> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const marking = change.want || change.done || change.own || change.like;
  const saved = marking ? await savedFor(env, viewer) : null;
  const unsaved: string[] = [];
  for (const entityId of entityIds) {
    const result = await setMarks(env, viewer, entityId, { ...change, item_id: undefined });
    if (!saved) continue;
    if (!(await memberOf(env, saved.id, entityId))) unsaved.push(entityId);
    for (const kind of result.turnedOn) {
      await record(env, { resourceKind: "entity", resourceId: saved.id, viewer, verb: "marked", targetKind: "entity", targetId: entityId, attrs: { kind, private: result.marks.private } });
    }
  }
  if (saved && unsaved.length) await addMembers(env, viewer, saved.id, unsaved.map((entityId) => ({ entityId })));
  return entityIds.length;
}
