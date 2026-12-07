import type { Env } from "../../workers/env";
import { describe } from "@menagerie/spec/catalog";
import { descriptionOf, parseBody, sectionIdOf, sectionsOf, type CollectionRow, type RelationRow, type Section } from "../collections/store";
import { getPerson } from "../auth/people";
import { getEntity, readBytes, type EntityRow } from "../entities/store";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { collectionIdPath, thingSegment } from "../slug";

// export_collection (plans/05, Promises): JSON, GeoJSON, KML, CSV, markdown,
// and the ephemeral link. The JSON form is the collection with every item's bytes
// inline, so it re-imports whole. Cached in R2 under
// export/{collection_id}/{format}/{activity_seq} (plans/02).

export interface ExportItem {
  entity: EntityRow;
  body: string | null;
  note: string | null;
  /** The item's custom attributes (plans/72); empty when it has none. */
  metadata: Record<string, unknown>;
  /** Where the thing came from, as the item records it (plans/37), a credited person by handle. */
  source: { name?: string; url?: string; person?: string } | null;
  position: number | null;
  /** The section's id (plans/30); the first section's for members in the default. */
  section: string;
  added_at: string;
}

/** A stored source as exports write it: the credited person by handle, dropped when they have left. */
async function exportSource(env: Env, s: { name?: string; url?: string; person_id?: string } | undefined): Promise<ExportItem["source"]> {
  if (!s) return null;
  const person = s.person_id ? await getPerson(env, s.person_id) : null;
  const out = { ...(s.name ? { name: s.name } : {}), ...(s.url ? { url: s.url } : {}), ...(person ? { person: `@${person.handle}` } : {}) };
  return Object.keys(out).length ? out : null;
}

export async function collectItems(env: Env, row: CollectionRow, rows: RelationRow[]): Promise<ExportItem[]> {
  const body = parseBody(row);
  const out: ExportItem[] = [];
  for (const r of rows) {
    const entity = await getEntity(env, r.to_id!);
    if (!entity) continue;
    const bytes = await readBytes(env, entity);
    const attrs = JSON.parse(r.attrs ?? "{}") as { note?: string; metadata?: Record<string, unknown>; source?: { name?: string; url?: string; person_id?: string } };
    out.push({ entity, body: bytes ? new TextDecoder().decode(bytes) : null, note: attrs.note ?? null, metadata: attrs.metadata ?? {}, source: await exportSource(env, attrs.source), position: r.position, section: sectionIdOf(body, r.section), added_at: r.created_at });
  }
  return out;
}

/** The sections with ids, for an export; a plain collection has one with none, and its items carry no section. */
const sectioned = (row: CollectionRow): Section[] | null => {
  const list = sectionsOf(parseBody(row));
  return list.length > 1 || list[0]!.id ? list : null;
};

export function exportJson(row: CollectionRow, items: ExportItem[], origin: string): string {
  const body = parseBody(row);
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      media_type: LIST_MEDIA_TYPE,
      kind: row.subtype,
      id: row.id,
      url: `${origin}${collectionIdPath({ id: row.id, title: body.title })}`,
      name: body.title,
      description: descriptionOf(body) ?? undefined,
      // The sections as written (plans/30); each item names its own.
      sections: sectioned(row)?.map((sec) => ({ id: sec.id, header: sec.header ?? undefined, view: sec.view ?? undefined, item_type: sec.item_type ?? undefined, item_subtype: sec.item_subtype ?? undefined })),
      region: body.region ?? undefined,
      category: body.category ?? undefined,
      dateCreated: row.created_at,
      dateModified: row.updated_at,
      itemListElement: items.map((it, i) => ({
        "@type": "ListItem",
        position: i + 1,
        section: sectioned(row) ? it.section : undefined,
        note: it.note ?? undefined,
        metadata: Object.keys(it.metadata).length ? it.metadata : undefined,
        source: it.source ?? undefined,
        item: {
          id: it.entity.id,
          media_type: it.entity.media_type,
          subtype: it.entity.subtype ?? undefined,
          title: it.entity.title ?? undefined,
          content_hash: it.entity.content_hash,
          body: it.body,
        },
      })),
    },
    null,
    2,
  );
}

interface Geo { lat: number; lng: number; name: string; address?: string }

function geoOf(it: ExportItem): Geo | null {
  if (it.entity.subtype !== "Place" || !it.body) return null;
  try {
    const ld = JSON.parse(it.body) as { name?: string; address?: string | { streetAddress?: string }; geo?: { latitude?: number | string; longitude?: number | string } };
    const lat = Number(ld.geo?.latitude);
    const lng = Number(ld.geo?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng, name: ld.name ?? it.entity.title ?? "Place", address: typeof ld.address === "string" ? ld.address : ld.address?.streetAddress };
  } catch {
    return null;
  }
}

export function exportGeoJson(row: CollectionRow, items: ExportItem[]): string {
  const features = items.flatMap((it) => {
    const g = geoOf(it);
    return g ? [{ type: "Feature", geometry: { type: "Point", coordinates: [g.lng, g.lat] }, properties: { name: g.name, address: g.address, note: it.note ?? undefined, source: it.source?.name ?? undefined, source_url: it.source?.url ?? undefined, source_person: it.source?.person ?? undefined, section: sectioned(row) ? it.section : undefined, entity_id: it.entity.id } }] : [];
  });
  return JSON.stringify({ type: "FeatureCollection", name: parseBody(row).title, features }, null, 2);
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export function exportKml(row: CollectionRow, items: ExportItem[]): string {
  const body = parseBody(row);
  const placemarks = items.flatMap((it) => {
    const g = geoOf(it);
    if (!g) return [];
    const desc = [g.address, it.note, sourceLine(it)].filter(Boolean).join("\n");
    return [`    <Placemark><name>${xml(g.name)}</name>${desc ? `<description>${xml(desc)}</description>` : ""}<Point><coordinates>${g.lng},${g.lat},0</coordinates></Point></Placemark>`];
  });
  const description = descriptionOf(body);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n    <name>${xml(body.title)}</name>${description ? `\n    <description>${xml(description)}</description>` : ""}\n${placemarks.join("\n")}\n  </Document>\n</kml>\n`;
}

/** "via @sam, Eater (https://…)", the source as a line of text, or null. */
const sourceLine = (it: ExportItem) => {
  const s = it.source;
  if (!s) return null;
  const label = [s.person, s.name ?? (s.person ? null : s.url)].filter(Boolean).join(", ");
  return `via ${label}${s.url && (s.name || s.person) ? ` (${s.url})` : ""}`;
};

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(row: CollectionRow, items: ExportItem[], origin: string): string {
  const secs = sectioned(row);
  // A section column only when the collection has sections (plans/30), so older files read the same; the source columns go last for the same reason (plans/37).
  const header = ["position", "title", "type", "note", ...(secs ? ["section"] : []), "latitude", "longitude", "address", "url", "entity_id", "source", "source_url", "source_person"];
  const lines = items.map((it, i) => {
    const g = geoOf(it);
    let url = "";
    if (it.body && it.entity.media_type.endsWith("+json")) {
      try {
        url = String((JSON.parse(it.body) as { url?: string }).url ?? "");
      } catch {
        url = "";
      }
    }
    return [i + 1, it.entity.title ?? "", it.entity.subtype ?? it.entity.media_type, it.note ?? "", ...(secs ? [it.section] : []), g?.lat ?? "", g?.lng ?? "", g?.address ?? "", url || `${origin}/e/${thingSegment(it.entity)}`, it.entity.id, it.source?.name ?? "", it.source?.url ?? "", it.source?.person ?? ""].map(csvCell).join(",");
  });
  return [header.join(","), ...lines].join("\n") + "\n";
}

/**
 * The collection as a page to read (plans/30): the title, then each
 * section's header as written and its things as a list, each with its
 * catalog subtitle, its note, and a link. What a trip plan is for.
 */
export function exportMarkdown(row: CollectionRow, items: ExportItem[], origin: string): string {
  const body = parseBody(row);
  const secs = sectionsOf(body);
  const line = (it: ExportItem) => {
    const d = describe({ media_type: it.entity.media_type, subtype: it.entity.subtype, title: it.entity.title, body: it.body });
    const title = (d.title ?? it.entity.title ?? it.entity.subtype ?? it.entity.media_type).replace(/[[\]]/g, "");
    let url = "";
    if (it.body && it.entity.media_type.endsWith("+json")) {
      try {
        url = String((JSON.parse(it.body) as { url?: string }).url ?? "");
      } catch {
        url = "";
      }
    }
    const s = it.source;
    const named = s?.name || s?.url ? (s.url ? `[${(s.name ?? s.url).replace(/[[\]]/g, "")}](${s.url})` : s.name) : null;
    const via = s ? `via ${[s.person, named].filter(Boolean).join(", ")}` : null;
    const parts = [`[${title}](${url || `${origin}/e/${thingSegment(it.entity)}`})`, d.subtitle, it.note ? `— ${it.note}` : null, via].filter(Boolean);
    const text = it.entity.media_type === "text/markdown" || it.entity.media_type === "text/plain" ? it.body?.trim() : null;
    // A note's own words go in, indented under its line.
    return `- ${parts.join(" · ")}${text ? `\n${text.split("\n").map((l) => `  ${l}`).join("\n")}` : ""}`;
  };
  const out = [`# ${body.title}`, ""];
  for (const sec of secs) {
    const mine = items.filter((it) => it.section === sec.id);
    if (sec.header?.trim()) out.push(sec.header.trim(), "");
    if (mine.length) out.push(...mine.map(line), "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export const FORMATS = {
  json: { contentType: "application/json; charset=utf-8", ext: "json" },
  geojson: { contentType: "application/geo+json; charset=utf-8", ext: "geojson" },
  kml: { contentType: "application/vnd.google-earth.kml+xml; charset=utf-8", ext: "kml" },
  csv: { contentType: "text/csv; charset=utf-8", ext: "csv" },
  markdown: { contentType: "text/markdown; charset=utf-8", ext: "md" },
} as const;

export type Format = keyof typeof FORMATS | "link";

export async function latestSeq(env: Env, collectionId: string): Promise<number> {
  const r = await env.DB.prepare("SELECT max(seq) AS s FROM activity WHERE resource_kind = 'entity' AND resource_id = ?").bind(collectionId).first<{ s: number | null }>();
  return r?.s ?? 0;
}
