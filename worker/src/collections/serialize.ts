import type { Env } from "../../workers/env";
import { visibilityPreset, type Role } from "../access/roleFor";
import { getPerson, serializePerson, type PersonRow } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { chunked } from "../db/d1";
import { serializeEntity } from "../entities/routes";
import { getEntity, type EntityRow, getAliasesFor } from "../entities/store";
import { attrsOf, derivedFrom, ensureSlug, grantsFor, members, parseBody, statusesFor, typeCounts, type CollectionRow, type RelationRow } from "./store";
import { reactionsFor } from "../comments/routes";

// Shapes from spec/openapi.yaml: CollectionSummary, Collection, Item.

const personCache = new Map<string, PersonRow | null>();
async function person(env: Env, id: string): Promise<PersonRow | null> {
  if (!personCache.has(id)) personCache.set(id, await getPerson(env, id));
  return personCache.get(id)!;
}

const clientNames = new Map<string, Promise<string | null>>();
export async function clientName(env: Env, clientId: string | null): Promise<string | null> {
  if (!clientId) return null;
  // Client names change rarely; one lookup per isolate serves every item added through that client.
  if (!clientNames.has(clientId)) clientNames.set(clientId, env.DB.prepare("SELECT name FROM oauth_client WHERE id = ?").bind(clientId).first<{ name: string }>().then((r) => r?.name ?? null));
  return clientNames.get(clientId)!;
}

export async function serializeSummary(env: Env, row: CollectionRow, role: Role) {
  const body = parseBody(row);
  const owner = await person(env, row.owner_id);
  const grants = await grantsFor(env, row.id);
  const cover = body.cover_entity_id ? await getEntity(env, body.cover_entity_id) : null;
  const slug = await ensureSlug(env, row);
  // The type (plans/15): declared, or the one type every item shares. The
  // histogram is the member count, grouped, so it costs no extra statement.
  const types = await typeCounts(env, row.id);
  const declared = body.item_type ? { media_type: body.item_type, subtype: body.item_subtype ?? null } : null;
  const inferred = types.length === 1 ? { media_type: types[0]!.media_type, subtype: types[0]!.subtype } : null;
  return {
    id: row.id,
    owner: owner ? serializePerson(owner) : { id: row.owner_id, handle: "deleted", display_name: "Deleted person" },
    kind: row.subtype,
    title: body.title,
    slug,
    default_view: body.default_view ?? null,
    description: body.description ?? null,
    cover_url: cover?.preview_key ? `${env.PUBLIC_ORIGIN}/api/entities/${cover.id}/preview` : null,
    previews: await previewsFor(env, row.id),
    region: body.region ?? null,
    item_type: body.item_type ?? null,
    item_subtype: body.item_subtype ?? null,
    type: declared ?? inferred,
    type_source: declared ? ("declared" as const) : inferred ? ("items" as const) : null,
    types,
    category: body.category ?? null,
    item_count: types.reduce((n, t) => n + t.count, 0),
    role,
    visibility: visibilityPreset(grants),
    shared_with: grants.filter((g) => g.principal_kind === "person" || g.principal_kind === "group").length,
    derived_from: await derivedFrom(env, row.id),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** The first four items, with a preview image when the entity has one, for a cover mosaic. */
async function previewsFor(env: Env, collectionId: string) {
  const rows = await members(env, collectionId, { limit: 4 });
  const out = [];
  for (const r of rows) {
    const e = await getEntity(env, r.to_id!);
    if (!e) continue;
    out.push({
      entity_id: e.id,
      media_type: e.media_type,
      subtype: e.subtype,
      title: e.title,
      preview_url: e.preview_key ? `${env.PUBLIC_ORIGIN}/api/entities/${e.id}/preview` : null,
    });
  }
  return out;
}

export async function serializeItems(env: Env, viewer: Viewer | null, rows: RelationRow[], scores?: Map<string, number>) {
  const entityIds = rows.map((r) => r.to_id!).filter(Boolean);
  const entities = new Map<string, EntityRow>();
  for (const batch of chunked(entityIds, 1)) {
    const res = await env.DB.prepare(`SELECT * FROM entity WHERE id IN (${batch.map(() => "?").join(", ")})`).bind(...batch).all<EntityRow>();
    for (const e of res.results) entities.set(e.id, e);
  }
  // Three statements for the page, not three per item.
  const [statuses, reactions, aliases] = await Promise.all([statusesFor(env, viewer, entityIds), reactionsFor(env, rows.map((r) => r.id)), getAliasesFor(env, entityIds)]);
  const out = [];
  for (const r of rows) {
    const e = entities.get(r.to_id!);
    if (!e) continue;
    const adder = await person(env, r.author_id);
    out.push({
      id: r.id,
      entity: await serializeEntity(env, e, aliases.get(e.id) ?? []),
      position: r.position ?? 0,
      note: attrsOf<{ note?: string }>(r).note ?? null,
      status: statuses.get(e.id) ?? null,
      score: scores?.get(e.id) ?? null,
      added_by: adder ? serializePerson(adder) : { id: r.author_id, handle: "deleted", display_name: "Deleted person" },
      via: await clientName(env, r.via_client_id),
      reactions: reactions.get(r.id) ?? {},
      created_at: r.created_at,
    });
  }
  return out;
}
