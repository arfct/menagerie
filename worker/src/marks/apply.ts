import type { Env } from "../../workers/env";
import { record } from "../activity/log";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { addMembers, memberOf, savedFor } from "../collections/store";
import { notify } from "../social/notify";
import { ensureProfile, setMarks, type MarkChange, type MarkResult } from "./store";

// Setting marks, with what follows from it (plans/25): the person's profile
// exists, the thing is kept in their Saved, and each mark turned on is one
// activity row. A like given on an item is logged on that item's collection,
// as plan 22's likes were, and tells whoever added the item; every other mark
// is logged on the person's Saved, where Friends reads it.

export async function applyMarks(env: Env, viewer: Viewer, entityId: string, change: MarkChange, item?: { id: string; collectionId: string; authorId: string } | null): Promise<MarkResult> {
  const person = await getPerson(env, viewer.personId);
  if (person) await ensureProfile(env, person);
  const result = await setMarks(env, viewer, entityId, item ? { ...change, item_id: item.id } : change);
  const marking = change.want || change.done || change.own || change.like;
  if (!marking) return result;
  const saved = await savedFor(env, viewer);
  if (!(await memberOf(env, saved.id, entityId))) await addMembers(env, viewer, saved.id, [{ entityId }]);
  for (const kind of result.turnedOn) {
    if (kind === "like" && item) {
      const seq = await record(env, { resourceKind: "entity", resourceId: item.collectionId, viewer, verb: "liked", targetKind: "relation", targetId: item.id, attrs: {} });
      await notify(env, seq, [item.authorId], viewer.personId);
    } else {
      await record(env, { resourceKind: "entity", resourceId: saved.id, viewer, verb: "marked", targetKind: "entity", targetId: entityId, attrs: { kind, private: result.marks.private } });
    }
  }
  return result;
}
