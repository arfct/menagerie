/** The general access a share dialog offers: one preset at a time, beside the people and groups named. */
export type Preset = "private" | "friends" | "link" | "public";

/**
 * A collection's general access, read from its grants. People and groups
 * named one by one don't change it: a collection shared with a friend and
 * open to anyone with the link is "link", though its `visibility` reads
 * "custom" because it has both kinds of grant.
 */
export function generalAccess(grants: { principal_kind: string }[]): Preset {
  const kinds = new Set(grants.map((g) => g.principal_kind));
  if (kinds.has("public")) return "public";
  if (kinds.has("friends")) return "friends";
  if (kinds.has("link")) return "link";
  return "private";
}
