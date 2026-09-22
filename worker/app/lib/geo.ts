import type { Item } from "./types";

// Builds the GeoJSON a collection of places posts to the map renderer. Only
// items whose entity body is a JSON-LD Place with coordinates are included.

export interface PlaceFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { name: string; address?: string; note?: string; entity_id: string; status?: string | null };
}

export function placeFeatures(items: Item[]): PlaceFeature[] {
  const out: PlaceFeature[] = [];
  for (const item of items) {
    const e = item.entity;
    if (e.subtype !== "Place" || !e.body) continue;
    try {
      const ld = JSON.parse(e.body) as { name?: string; address?: string | { streetAddress?: string }; geo?: { latitude?: number | string; longitude?: number | string } };
      const lat = Number(ld.geo?.latitude);
      const lng = Number(ld.geo?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      out.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lng, lat] },
        properties: { name: ld.name ?? e.title ?? "Place", address: typeof ld.address === "string" ? ld.address : ld.address?.streetAddress, note: item.note ?? undefined, entity_id: e.id, status: item.status },
      });
    } catch {
      /* not JSON */
    }
  }
  return out;
}

export function featureCollection(features: PlaceFeature[]): string {
  return JSON.stringify({ type: "FeatureCollection", features });
}
