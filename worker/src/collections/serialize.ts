import type { Env } from "../../workers/env";
import { visibilityPreset, type Role } from "../access/roleFor";
import { serializePerson, type PersonRow } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { serializeEntity } from "../entities/routes";
import { PREVIEW_COLUMNS, previewOf } from "../entities/preview";
import { type EntityRow, getAliasesFor } from "../entities/store";
import { attrsOf, descriptionOf, metadataOf, ensureSlug, parseBody, sectionsOf, type CollectionRow, type GrantRow, type RelationRow } from "./store";
import { NO_MARKS, statusOf } from "../marks/store";
import { marksAndOverrides } from "../entities/override";
import { commentCounts } from "../comments/routes";
import { heartCounts, heartKey, noReactions, type Reactions } from "../hearts/store";
import { firstPartyClientFor } from "../oauth/firstparty";
import { partsOf, resolve as resolveType } from "@menagerie/spec/catalog";
import { collectionIdPath } from "../slug";
import { chosenLinks, itemPicture, linkKey, type LinkPicture } from "./picture";

// Shapes from spec/openapi.yaml: CollectionSummary, Collection, Item.
//
// Every read here costs a fixed number of trips however many rows it covers
// (plans/17): summaries in one batch, items in one parallel round after
// their member rows. tests/budget.test.ts holds the ceilings.

/** Ids per IN (...) list, under D1's 100 bound parameters with room for a few more. */
const PER = 90;
const inList = (n: number) => new Array(n).fill("?").join(", ");
function chunks<T>(xs: T[], size = PER): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** People by id, in one statement per 90. */
export async function peopleById(env: Env, ids: string[]): Promise<Map<string, PersonRow>> {
  const out = new Map<string, PersonRow>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return out;
  const res = await env.DB.batch(chunks(unique).map((c) => env.DB.prepare(`SELECT * FROM person WHERE deleted_at IS NULL AND id IN (${inList(c.length)})`).bind(...c)));
  for (const r of res) for (const p of r.results as PersonRow[]) out.set(p.id, p);
  return out;
}

/**
 * People by id, and in the same trip who made each personal thing (its scope
 * is its owner: a Recast, plans/59), by entity id; for a copy, the original's owner.
 */
async function peopleAndMakers(env: Env, ids: string[], entityIds: string[]): Promise<[Map<string, PersonRow>, Map<string, PersonRow>]> {
  const people = new Map<string, PersonRow>();
  const makers = new Map<string, PersonRow>();
  const who = chunks([...new Set(ids.filter(Boolean))]);
  const things = chunks([...new Set(entityIds.filter(Boolean))]);
  if (who.length + things.length === 0) return [people, makers];
  const res = await env.DB.batch([
    ...who.map((c) => env.DB.prepare(`SELECT * FROM person WHERE deleted_at IS NULL AND id IN (${inList(c.length)})`).bind(...c)),
    // A copy of someone's personal thing (plans/62, 1.4) names who made the original, while it stands.
    ...things.map((c) => env.DB.prepare(`SELECT e.id AS entity_id, p.* FROM entity e LEFT JOIN relation d ON d.kind = 'derived_from' AND d.from_id = e.id LEFT JOIN entity o ON o.id = d.to_id AND o.deleted_at IS NULL JOIN person p ON p.id = coalesce(o.owner_id, e.owner_id) AND p.deleted_at IS NULL WHERE e.scope = e.owner_id AND e.id IN (${inList(c.length)})`).bind(...c)),
  ]);
  res.slice(0, who.length).forEach((r) => { for (const p of r.results as PersonRow[]) people.set(p.id, p); });
  res.slice(who.length).forEach((r) => { for (const { entity_id, ...p } of r.results as (PersonRow & { entity_id: string })[]) makers.set(entity_id, p as PersonRow); });
  return [people, makers];
}

const clientNames = new Map<string, Promise<string | null>>();
export async function clientName(env: Env, clientId: string | null): Promise<string | null> {
  if (!clientId) return null;
  // Client names change rarely; one lookup per isolate serves every item added through that client.
  if (!clientNames.has(clientId)) clientNames.set(clientId, env.DB.prepare("SELECT name FROM oauth_client WHERE id = ?").bind(clientId).first<{ name: string }>().then((r) => r?.name ?? null));
  return clientNames.get(clientId)!;
}

const deletedPerson = (id: string) => ({ id, handle: "deleted", display_name: "Deleted person" });

type TypeCount = { media_type: string; subtype: string | null; count: number };

/**
 * Each section with the number of things in it. A member whose section is
 * null, or names one no longer there, is in the first section, as the page
 * shows it (plans/30).
 */
function withCounts<S extends { id: string }>(sections: S[], counts: Map<string | null, number> | undefined): { sec: S; n: number }[] {
  const ids = new Set(sections.map((s) => s.id));
  const out = sections.map((sec) => ({ sec, n: 0 }));
  for (const [section, n] of counts ?? []) {
    const at = section && ids.has(section) ? out.findIndex((x) => x.sec.id === section) : 0;
    out[at]!.n += n;
  }
  return out;
}
type Preview = { entity_id: string; media_type: string; subtype: string | null; title: string | null } & ReturnType<typeof previewOf>;
type PreviewRow = Pick<EntityRow, "id" | "media_type" | "preview_key" | "preview_src" | "preview_hash" | "preview_width" | "preview_height">;

export async function serializeSummary(env: Env, row: CollectionRow, role: Role) {
  return (await summarize(env, [row], [role]))[0]!;
}

/**
 * Summaries for any number of collections in one batch: grants, type
 * counts, the first four previews, provenance, owners, and covers.
 */
export async function summarize(env: Env, rows: CollectionRow[], roles: Role[]) {
  if (rows.length === 0) return [];
  // Collections made before slugs existed get one on first read; a write, so rare.
  const slugs = await Promise.all(rows.map((r) => ensureSlug(env, r)));
  const bodies = rows.map(parseBody);
  const ids = rows.map((r) => r.id);
  const withCover = rows.flatMap((r, i) => (bodies[i]!.cover_entity_id ? [{ id: r.id, entityId: bodies[i]!.cover_entity_id! }] : []));
  const ownerIds = [...new Set(rows.map((r) => r.owner_id))];

  const stmts: D1PreparedStatement[] = [];
  const kinds: ("grants" | "types" | "previews" | "derived" | "tags" | "comments" | "owners" | "covers" | "sectionCounts")[] = [];
  for (const c of chunks(ids)) {
    const list = inList(c.length);
    stmts.push(env.DB.prepare(`SELECT resource_id, principal_kind, principal_id, role, granted_by, created_at FROM access_grant WHERE resource_kind = 'entity' AND resource_id IN (${list}) ORDER BY created_at`).bind(...c));
    kinds.push("grants");
    stmts.push(
      env.DB.prepare(
        `SELECT r.from_id, e.media_type, e.subtype, count(*) AS count
           FROM relation r JOIN entity e ON e.id = r.to_id
          WHERE r.kind = 'member' AND r.from_id IN (${list})
          GROUP BY r.from_id, e.media_type, e.subtype
          ORDER BY count DESC, e.media_type, e.subtype`,
      ).bind(...c),
    );
    kinds.push("types");
    // The first four members by list order, then the live ones among them, as previewsFor did one by one,
    // each with the item's own picture or its chosen link's (plans/65).
    stmts.push(
      env.DB.prepare(
        `SELECT p.from_id, p.attrs, e.id, e.media_type, e.subtype, e.title, ${PREVIEW_COLUMNS("e")}, ${LINK_COLUMNS}
           FROM (SELECT from_id, to_id, attrs, ROW_NUMBER() OVER (PARTITION BY from_id ORDER BY position IS NULL, position, id) AS rn
                   FROM relation WHERE kind = 'member' AND from_id IN (${list})) p
           JOIN entity e ON e.id = p.to_id AND e.deleted_at IS NULL
           ${linkJoin("p")}
          WHERE p.rn <= 4
          ORDER BY p.from_id, p.rn`,
      ).bind(...c),
    );
    kinds.push("previews");
    stmts.push(env.DB.prepare(`SELECT from_id, to_id FROM relation WHERE kind = 'derived_from' AND from_id IN (${list})`).bind(...c));
    kinds.push("derived");
    // The tags items carry, counted per collection (plans/20).
    stmts.push(
      env.DB.prepare(
        `SELECT r.from_id, j.value AS tag, count(*) AS count
           FROM relation r, json_each(r.attrs, '$.tags') j
          WHERE r.kind = 'member' AND r.from_id IN (${list})
          GROUP BY r.from_id, j.value
          ORDER BY tag`,
      ).bind(...c),
    );
    kinds.push("tags");
    // Comments on the collection and on its items, counted per collection (plans/22).
    stmts.push(
      env.DB.prepare(
        `SELECT from_id AS collection_id, count(*) AS count FROM relation WHERE kind = 'comment' AND to_kind = 'entity' AND from_id IN (${list}) GROUP BY from_id
         UNION ALL
         SELECT m.from_id AS collection_id, count(*) AS count FROM relation c JOIN relation m ON m.id = c.from_id AND m.kind = 'member'
          WHERE c.kind = 'comment' AND c.to_kind = 'relation' AND m.from_id IN (${list}) GROUP BY m.from_id`,
      ).bind(...c, ...c),
    );
    kinds.push("comments");
    // How many things each section holds (plans/30), counted as the page places them.
    stmts.push(env.DB.prepare(`SELECT from_id, section, count(*) AS n FROM relation WHERE kind = 'member' AND from_id IN (${list}) GROUP BY from_id, section`).bind(...c));
    kinds.push("sectionCounts");
  }
  for (const c of chunks(ownerIds)) {
    stmts.push(env.DB.prepare(`SELECT * FROM person WHERE deleted_at IS NULL AND id IN (${inList(c.length)})`).bind(...c));
    kinds.push("owners");
  }
  // The cover counts only while its thing is still in the collection (plans/51), so a removed or moved item stops being the cover by itself.
  for (const c of chunks(withCover, PER / 2)) {
    stmts.push(
      env.DB.prepare(
        `SELECT r.id AS item_id, r.from_id, r.attrs, e.id, e.media_type, e.subtype, e.title, ${PREVIEW_COLUMNS("e")}, ${LINK_COLUMNS}
           FROM relation r JOIN entity e ON e.id = r.to_id AND e.deleted_at IS NULL
           ${linkJoin("r")}
          WHERE r.kind = 'member' AND r.from_id IN (${inList(c.length)}) AND r.to_id IN (${inList(c.length)})`,
      ).bind(...c.map((x) => x.id), ...c.map((x) => x.entityId)),
    );
    kinds.push("covers");
  }
  const results = await env.DB.batch(stmts);

  const grants = new Map<string, GrantRow[]>();
  const types = new Map<string, TypeCount[]>();
  const previews = new Map<string, Preview[]>();
  const derived = new Map<string, string>();
  const tags = new Map<string, { tag: string; count: number }[]>();
  const comments = new Map<string, number>();
  const sectionCounts = new Map<string, Map<string | null, number>>();
  const owners = new Map<string, PersonRow>();
  const covers = new Map<string, { item_id: string; preview: Preview }>();
  const coverOf = new Map(withCover.map((x) => [x.id, x.entityId]));
  results.forEach((res, i) => {
    const kind = kinds[i]!;
    for (const r of res.results as Record<string, unknown>[]) {
      if (kind === "grants") {
        const { resource_id, ...g } = r as unknown as GrantRow & { resource_id: string };
        grants.set(resource_id, [...(grants.get(resource_id) ?? []), g as GrantRow]);
      } else if (kind === "types") {
        const { from_id, ...t } = r as unknown as TypeCount & { from_id: string };
        types.set(from_id, [...(types.get(from_id) ?? []), t]);
      } else if (kind === "previews") {
        const e = r as ItemPreviewRow & { from_id: string };
        const preview = itemPreview(env, e);
        previews.set(e.from_id, [...(previews.get(e.from_id) ?? []), preview]);
      } else if (kind === "derived") {
        const d = r as { from_id: string; to_id: string };
        if (!derived.has(d.from_id)) derived.set(d.from_id, d.to_id);
      } else if (kind === "tags") {
        const t = r as { from_id: string; tag: string; count: number };
        const list = tags.get(t.from_id) ?? [];
        if (list.length < 50) list.push({ tag: t.tag, count: t.count });
        tags.set(t.from_id, list);
      } else if (kind === "sectionCounts") {
        const x = r as { from_id: string; section: string | null; n: number };
        const m = sectionCounts.get(x.from_id) ?? new Map<string | null, number>();
        m.set(x.section, x.n);
        sectionCounts.set(x.from_id, m);
      } else if (kind === "comments") {
        const x = r as { collection_id: string; count: number };
        comments.set(x.collection_id, (comments.get(x.collection_id) ?? 0) + x.count);
      } else if (kind === "owners") {
        owners.set((r as unknown as PersonRow).id, r as unknown as PersonRow);
      } else {
        const c = r as ItemPreviewRow & { item_id: string; from_id: string };
        if (coverOf.get(c.from_id) !== c.id) continue;
        covers.set(c.from_id, { item_id: c.item_id, preview: itemPreview(env, c) });
      }
    }
  });

  return rows.map((row, i) => {
    const body = bodies[i]!;
    const owner = owners.get(row.owner_id);
    const g = grants.get(row.id) ?? [];
    const t = types.get(row.id) ?? [];
    const cover = covers.get(row.id);
    // The type (plans/15): declared, or the one type every item shares.
    const declared = body.item_type ? { media_type: body.item_type, subtype: body.item_subtype ?? null } : null;
    const inferred = t.length === 1 ? { media_type: t[0]!.media_type, subtype: t[0]!.subtype } : null;
    return {
      id: row.id,
      owner: owner ? serializePerson(owner) : { id: row.owner_id, handle: "deleted", display_name: "Deleted person" },
      kind: row.subtype,
      title: body.title,
      slug: slugs[i]!,
      // The link to hand out, so no client composes one: /@{handle}/{slug}; Saved, which only its owner sees, at /saved; a deleted owner's at /c/{title-slug}-{id}.
      url: row.subtype === "saved" ? `${env.PUBLIC_ORIGIN}/saved` : owner ? `${env.PUBLIC_ORIGIN}/@${owner.handle}/${slugs[i]!}` : `${env.PUBLIC_ORIGIN}${collectionIdPath({ id: row.id, title: body.title })}`,
      default_view: body.default_view ?? null,
      default_sort: body.default_sort ?? null,
      rank_tier: body.rank_tier ?? null,
      // The first section's header, as a line (plans/30).
      description: descriptionOf(body),
      sections: withCounts(sectionsOf(body), sectionCounts.get(row.id)).map(({ sec, n }) => ({ id: sec.id, header: sec.header ?? null, view: sec.view ?? null, display: sec.display ?? null, item_type: sec.item_type ?? null, item_subtype: sec.item_subtype ?? null, item_count: n })),
      cover_item_id: cover?.item_id ?? null,
      cover_url: cover?.preview.preview_url ?? null,
      // A chosen cover is the collection's picture alone; otherwise the first four make the mosaic.
      previews: cover ? [cover.preview] : (previews.get(row.id) ?? []),
      region: body.region ?? null,
      item_type: body.item_type ?? null,
      item_subtype: body.item_subtype ?? null,
      type: declared ?? inferred,
      type_source: declared ? ("declared" as const) : inferred ? ("items" as const) : null,
      types: t,
      category: body.category ?? null,
      item_count: t.reduce((n, x) => n + x.count, 0),
      role: roles[i]!,
      visibility: visibilityPreset(g),
      shared_with: g.filter((x) => x.principal_kind === "person" || x.principal_kind === "group").length,
      derived_from: derived.get(row.id) ?? null,
      display: body.display ?? null,
      tags: tags.get(row.id) ?? [],
      comment_count: comments.get(row.id) ?? 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });
}

/**
 * The agent an item was added through (plans/37): the name stored with it,
 * or, for items from before names were stored, the client's name unless the
 * client is one of the product's own apps.
 */
function agentOf(env: Env, r: RelationRow, clientName: string | null): { name: string } | null {
  const stored = attrsOf<{ agent?: string }>(r).agent;
  if (stored) return { name: stored };
  if (!r.via_client_id || !clientName || firstPartyClientFor(env, r.via_client_id)) return null;
  return { name: clientName };
}

/** The chosen link's picture columns (plans/65), joined to a member row aliased `m`. */
const LINK_COLUMNS = "a.url AS link_url, a.image_src AS link_src, a.image_hash AS link_hash, a.image_width AS link_width, a.image_height AS link_height";
const linkJoin = (m: string) => `LEFT JOIN entity_anchor a ON a.entity_id = e.id AND a.url = json_extract(${m}.attrs, '$.link')`;
type ItemPreviewRow = PreviewRow & { attrs: string | null; subtype: string | null; title: string | null; link_url: string | null; link_src: string | null; link_hash: string | null; link_width: number | null; link_height: number | null };

/** An item's picture in the mosaic and as the cover: its own or its chosen link's when it has one (plans/38, plans/65), else the thing's. */
function itemPreview(env: Env, c: ItemPreviewRow): Preview {
  const chosen: LinkPicture | null = c.link_url ? { url: c.link_url, image_src: c.link_src, image_hash: c.link_hash, image_width: c.link_width, image_height: c.link_height } : null;
  const own = itemPicture(attrsOf<{ image?: string; link?: string }>(c as unknown as RelationRow), chosen);
  const shared = previewOf(env, c);
  return { entity_id: c.id, media_type: c.media_type, subtype: c.subtype, title: c.title, ...(own ? { preview_url: own.image, preview_hash: own.image_hash, preview_width: own.image_width, preview_height: own.image_height } : shared) };
}

/** The item's picture fields: the picture, its blur and size, and the link in use; all null when the thing's picture shows. */
function pictureFields(r: RelationRow, links: Map<string, LinkPicture>) {
  const attrs = attrsOf<{ image?: string; link?: string }>(r);
  const p = itemPicture(attrs, attrs.link ? links.get(linkKey(r.to_id!, attrs.link)) : null);
  return { image: p?.image ?? null, image_hash: p?.image_hash ?? null, image_width: p?.image_width ?? null, image_height: p?.image_height ?? null, link: p?.link ?? null };
}

/** Where the thing came from, as the item records it (plans/37); a credited person who has left is dropped. */
function sourceOf(r: RelationRow, people: Map<string, PersonRow>) {
  const s = attrsOf<{ source?: { name?: string; url?: string; person_id?: string } }>(r).source;
  const person = s?.person_id ? people.get(s.person_id) : undefined;
  if (!s || !(s.name || s.url || person)) return null;
  return { name: s.name ?? null, url: s.url ?? null, person: person ? serializePerson(person) : null };
}

/** Items for a page of member rows: one statement for the rows, then everything else in parallel. */
/** An item's rank under a rank sort (plans/54): the score asked for, the viewer's own, and how many rankings the score is from. */
export interface ItemRank { score: number | null; my_score: number | null; ranked_by: number }

export async function serializeItems(env: Env, viewer: Viewer | null, rows: RelationRow[], scores?: Map<string, ItemRank>) {
  const entityIds = rows.map((r) => r.to_id!).filter(Boolean);
  const itemIds = rows.map((r) => r.id);
  // The viewer's marks (plans/25) take the round statuses took, and the hearts on items and their parts one statement (plans/61).
  // The viewer's title overrides on shared records (#228) ride in the marks' batch.
  const [entities, [marks, overrides], hearts, aliases, [adders, makers], vias, comments, links] = await Promise.all([
    entitiesById(env, entityIds),
    marksAndOverrides(env, viewer, entityIds),
    heartCounts(env, viewer, itemIds),
    getAliasesFor(env, entityIds),
    // The adders, the people sources credit (plans/37), and the makers of personal things, in one trip.
    peopleAndMakers(env, [...rows.map((r) => r.author_id), ...rows.map((r) => attrsOf<{ source?: { person_id?: string } }>(r).source?.person_id ?? "")], entityIds),
    Promise.all(rows.map((r) => clientName(env, r.via_client_id))),
    commentCounts(env, itemIds),
    // The links chosen for items' pictures (plans/65); no trip when none is.
    chosenLinks(env, rows),
  ]);
  const out = [];
  for (const [i, r] of rows.entries()) {
    const e = entities.get(r.to_id!);
    if (!e) continue;
    const adder = adders.get(r.author_id);
    const reactions = hearts.get(r.id) ?? noReactions();
    // A type with parts (a Recast's castings) carries their reactions by key, for the parts the thing has now (plans/61, decision 3).
    const partSpec = resolveType({ media_type: e.media_type, subtype: e.subtype }).parts;
    let parts: Record<string, Reactions> | undefined;
    if (partSpec) {
      parts = {};
      for (const p of partsOf(partSpec, e.body)) {
        const x = hearts.get(heartKey(r.id, p.key));
        if (x && (x.total > 0 || x.mine)) parts[p.key] = x;
      }
    }
    out.push({
      id: r.id,
      entity: await serializeEntity(env, overrides.has(e.id) ? { ...e, title: overrides.get(e.id)! } : e, aliases.get(e.id) ?? []),
      position: r.position ?? 0,
      // Null is the default section, whatever its id (plans/30).
      section: r.section ?? null,
      note: attrsOf<{ note?: string }>(r).note ?? null,
      tags: attrsOf<{ tags?: string[] }>(r).tags ?? [],
      metadata: metadataOf(r),
      status: statusOf(marks.get(e.id)),
      marks: viewer ? marks.get(e.id) ?? NO_MARKS : null,
      score: scores?.get(e.id)?.score ?? null,
      ...(scores ? { my_score: scores.get(e.id)?.my_score ?? null, ranked_by: scores.get(e.id)?.ranked_by ?? 0 } : {}),
      added_by: adder ? serializePerson(adder) : deletedPerson(r.author_id),
      // Who made the thing, when it is personal (plans/59: a Recast is its maker's); null for shared records and pages.
      made_by: e.scope && e.scope === e.owner_id ? (makers.get(e.id) ? serializePerson(makers.get(e.id)!) : deletedPerson(e.owner_id)) : null,
      agent: agentOf(env, r, vias[i] ?? null),
      source: sourceOf(r, adders),
      // The item's own picture, by its address (plans/38) or its chosen link (plans/65), sized as the thing's would be.
      ...pictureFields(r, links),
      via: vias[i] ?? null,
      // A heart belongs to the thing and remembers the item it was given on; it counts, and shows as the viewer's, where it was given.
      reactions,
      ...(parts ? { parts } : {}),
      likes: reactions.total,
      liked: reactions.mine !== null,
      comment_count: comments.get(r.id) ?? 0,
      created_at: r.created_at,
    });
  }
  return out;
}

/** Entities by id, deleted ones included as a member list has always shown them, in one statement per 90. */
export async function entitiesById(env: Env, ids: string[]): Promise<Map<string, EntityRow>> {
  const out = new Map<string, EntityRow>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return out;
  const res = await env.DB.batch(chunks(unique).map((c) => env.DB.prepare(`SELECT * FROM entity WHERE id IN (${inList(c.length)})`).bind(...c)));
  for (const r of res) for (const e of r.results as EntityRow[]) out.set(e.id, e);
  return out;
}
