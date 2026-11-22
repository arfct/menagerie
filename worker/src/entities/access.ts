import type { Viewer } from "../auth/viewer";
import { TYPES, typeFor } from "./types";
import type { EntityRow } from "./store";

// Entity visibility. Entities carry no grants of their own (plans/03):
// a viewer sees an entity when they own it, when its type is a public
// record (a place, a film), or when a collection they can view contains it.
// For a personal-scope thing, only a collection its owner owns, or an item
// its owner added, counts (collections/store.ts, REFERENCE_HOLDS).
// The third clause arrives with collections in step 5; canSeeEntity takes a
// callback for it so this module does not import the collection code.

export type MemberCheck = (viewer: Viewer | null, entityId: string) => Promise<boolean>;

export const PUBLIC_RECORD_TYPES = TYPES.filter((t) => t.publicRecord);

/** A shared public record (plans/69, decision 1): a type whose records anyone may read, kept in the shared scope. Such a thing stands alone, with no collection. */
export const isPublicRecord = (row: Pick<EntityRow, "media_type" | "subtype" | "scope">): boolean => row.scope === "" && typeFor(row.media_type, row.subtype).publicRecord;

export async function canSeeEntity(viewer: Viewer | null, row: EntityRow, viaCollection: MemberCheck = async () => false): Promise<boolean> {
  if (viewer && row.owner_id === viewer.personId) return true;
  if (isPublicRecord(row)) return true;
  return viaCollection(viewer, row.id);
}

/**
 * A personal-scope thing (plans/62, 1.4): stored in its owner's own scope,
 * such as a note, a contact, a marble, or a profile. Collections are unique
 * scope and shared records scope '', so neither is.
 */
export function isPersonalRow(row: Pick<EntityRow, "scope" | "owner_id">): boolean {
  return row.scope !== "" && row.scope === row.owner_id;
}

/** A person's own profile record: the Person row whose id is the person's (ensureProfile). */
export function isProfileRow(row: Pick<EntityRow, "id" | "subtype" | "owner_id" | "scope">): boolean {
  return row.subtype === "Person" && row.id === row.owner_id && row.scope === row.owner_id;
}

/** SQL fragment and binds selecting entities the viewer may see without a collection. */
export function visibleWhere(viewer: Viewer | null): { sql: string; binds: unknown[] } {
  const pairs = PUBLIC_RECORD_TYPES.map(() => "(?, ?)").join(", ");
  const publicBinds = PUBLIC_RECORD_TYPES.flatMap((t) => [t.mediaType, t.subtype ?? null]);
  const publicSql = `(scope = '' AND (media_type, subtype) IN (VALUES ${pairs}))`;
  if (!viewer) return { sql: publicSql, binds: publicBinds };
  return { sql: `(owner_id = ? OR ${publicSql})`, binds: [viewer.personId, ...publicBinds] };
}

/** The alias scopes a viewer may resolve against: global plus their personal scope. */
export function aliasScopes(viewer: Viewer | null): string[] {
  return viewer ? ["", viewer.personId] : [""];
}
