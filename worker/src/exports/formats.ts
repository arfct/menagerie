import type { Env } from "../../workers/env";
import { parseBody, type CollectionRow, type RelationRow } from "../collections/store";
import { getEntity, readBytes, type EntityRow } from "../entities/store";
import { LIST_MEDIA_TYPE } from "../entities/types";

// export_collection (plans/05, Promises): JSON, GeoJSON, KML, CSV, and the
// ephemeral link. The JSON form is the collection with every item's bytes
// inline, so it re-imports whole. Cached in R2 under
// export/{collection_id}/{format}/{activity_seq} (plans/02).

export interface ExportItem {
  entity: EntityRow;
  body: string | null;
  note: string | null;
  position: number | null;
  added_at: string;
}

export async function collectItems(env: Env, rows: RelationRow[]): Promise<ExportItem[]> {
  const out: ExportItem[] = [];
  for (const r of rows) {
    const entity = await getEntity(env, r.to_id!);
    if (!entity) continue;
    const bytes = await readBytes(env, entity);
    out.push({ entity, body: bytes ? new TextDecoder().decode(bytes) : null, note: (JSON.parse(r.attrs ?? "{}") as { note?: string }).note ?? null, position: r.position, added_at: r.created_at });
  }
  return out;
}

export function exportJson(row: CollectionRow, items: ExportItem[], origin: string): string {
  const body = parseBody(row);
  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      media_type: LIST_MEDIA_TYPE,
      kind: row.subtype,
      id: row.id,
      url: `${origin}/c/${row.id}`,
      name: body.title,
      description: body.description ?? undefined,
      region: body.region ?? undefined,
      category: body.category ?? undefined,
      dateCreated: row.created_at,
      dateModified: row.updated_at,
      itemListElement: items.map((it, i) => ({
        "@type": "ListItem",
        position: i + 1,
        note: it.note ?? undefined,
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
    return g ? [{ type: "Feature", geometry: { type: "Point", coordinates: [g.lng, g.lat] }, properties: { name: g.name, address: g.address, note: it.note ?? undefined, entity_id: it.entity.id } }] : [];
  });
  return JSON.stringify({ type: "FeatureCollection", name: parseBody(row).title, features }, null, 2);
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export function exportKml(row: CollectionRow, items: ExportItem[]): string {
  const body = parseBody(row);
  const placemarks = items.flatMap((it) => {
    const g = geoOf(it);
    if (!g) return [];
    const desc = [g.address, it.note].filter(Boolean).join("\n");
    return [`    <Placemark><name>${xml(g.name)}</name>${desc ? `<description>${xml(desc)}</description>` : ""}<Point><coordinates>${g.lng},${g.lat},0</coordinates></Point></Placemark>`];
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n    <name>${xml(body.title)}</name>${body.description ? `\n    <description>${xml(body.description)}</description>` : ""}\n${placemarks.join("\n")}\n  </Document>\n</kml>\n`;
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(items: ExportItem[], origin: string): string {
  const header = ["position", "title", "type", "note", "latitude", "longitude", "address", "url", "entity_id"];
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
    return [i + 1, it.entity.title ?? "", it.entity.subtype ?? it.entity.media_type, it.note ?? "", g?.lat ?? "", g?.lng ?? "", g?.address ?? "", url || `${origin}/e/${it.entity.id}`, it.entity.id].map(csvCell).join(",");
  });
  return [header.join(","), ...lines].join("\n") + "\n";
}

export const FORMATS = {
  json: { contentType: "application/json; charset=utf-8", ext: "json" },
  geojson: { contentType: "application/geo+json; charset=utf-8", ext: "geojson" },
  kml: { contentType: "application/vnd.google-earth.kml+xml; charset=utf-8", ext: "kml" },
  csv: { contentType: "text/csv; charset=utf-8", ext: "csv" },
} as const;

export type Format = keyof typeof FORMATS | "link";

export async function latestSeq(env: Env, collectionId: string): Promise<number> {
  const r = await env.DB.prepare("SELECT max(seq) AS s FROM activity WHERE resource_kind = 'entity' AND resource_id = ?").bind(collectionId).first<{ s: number | null }>();
  return r?.s ?? 0;
}
