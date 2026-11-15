// roleFor (plans/03) as a SQL condition, for reads that filter many rows by
// whether the viewer can open the collection each one sits in, in the same
// statement: hearts (plans/61, plans/62 decision 6). It mirrors roleFor's
// rules without a link token: the owner; otherwise no block either way, and a
// public grant, a grant to the person, a friends grant from an owner who added
// them, or a grant to a group they are in. A deleted collection opens for no
// one. A viewer of "" (signed out) opens only public collections.

/**
 * The condition that the collection whose id is the SQL expression `col` is
 * one the viewer can open, with the parameters it binds, in order.
 */
export function openableBy(col: string, viewerId: string | null): { sql: string; binds: string[] } {
  const v = viewerId ?? "";
  const sql = `EXISTS (SELECT 1 FROM entity oc WHERE oc.id = ${col} AND oc.deleted_at IS NULL AND (oc.owner_id = ? OR (
      NOT EXISTS (SELECT 1 FROM edge ob WHERE ob.kind = 'block' AND ((ob.from_id = oc.owner_id AND ob.to_id = ?) OR (ob.from_id = ? AND ob.to_id = oc.owner_id)))
      AND EXISTS (SELECT 1 FROM access_grant og WHERE og.resource_kind = 'entity' AND og.resource_id = oc.id AND (
        og.principal_kind = 'public'
        OR (og.principal_kind = 'person' AND og.principal_id = ?)
        OR (og.principal_kind = 'friends' AND EXISTS (SELECT 1 FROM edge of2 WHERE of2.kind = 'friend' AND of2.from_id = oc.owner_id AND of2.to_id = ?))
        OR (og.principal_kind = 'group' AND EXISTS (SELECT 1 FROM group_member ogm WHERE ogm.group_id = og.principal_id AND ogm.person_id = ?)))))))`;
  return { sql, binds: [v, v, v, v, v, v] };
}
