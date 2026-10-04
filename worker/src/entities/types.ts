import { MARBLE_MEDIA_TYPE } from "../../app/lib/marble/params";

// The type registry: which media types the project knows, how each is
// identified, and its registry mode (plans/04). Anything not listed is
// stored in personal mode, identified by content hash.

export type RegistryMode = "global" | "global_override" | "personal" | "unique";

export interface EntityType {
  /** Short name used in resolvers and renderers. */
  key: string;
  mediaType: string;
  /** schema.org @type for JSON-LD types; the list kind for collections. */
  subtype?: string;
  mode: RegistryMode;
  /** Records anyone may read: public identifiers describing public things. */
  publicRecord: boolean;
  /** Alias URI schemes this type resolves by, in order of preference. */
  aliasSchemes: string[];
}

export const LIST_MEDIA_TYPE = "application/vnd.menagerie+json";
export const LD_JSON = "application/ld+json";
export const COLORS_MEDIA_TYPE = "text/vnd.menagerie.colors";
export { MARBLE_MEDIA_TYPE };

export const TYPES: EntityType[] = [
  { key: "list", mediaType: LIST_MEDIA_TYPE, mode: "unique", publicRecord: false, aliasSchemes: [] },
  { key: "place", mediaType: LD_JSON, subtype: "Place", mode: "global", publicRecord: true, aliasSchemes: ["google-place", "osm"] },
  { key: "recipe", mediaType: LD_JSON, subtype: "Recipe", mode: "global_override", publicRecord: false, aliasSchemes: ["https", "http"] },
  { key: "product", mediaType: LD_JSON, subtype: "Product", mode: "global_override", publicRecord: true, aliasSchemes: ["gtin", "asin", "https", "http"] },
  { key: "app", mediaType: LD_JSON, subtype: "SoftwareApplication", mode: "global_override", publicRecord: true, aliasSchemes: ["bundle", "https"] },
  { key: "film", mediaType: LD_JSON, subtype: "Movie", mode: "global", publicRecord: true, aliasSchemes: ["imdb"] },
  { key: "album", mediaType: LD_JSON, subtype: "MusicAlbum", mode: "global", publicRecord: true, aliasSchemes: ["upc"] },
  { key: "track", mediaType: LD_JSON, subtype: "MusicRecording", mode: "global", publicRecord: true, aliasSchemes: ["isrc"] },
  { key: "book", mediaType: LD_JSON, subtype: "Book", mode: "global_override", publicRecord: true, aliasSchemes: ["olwork", "isbn"] },
  { key: "colors", mediaType: COLORS_MEDIA_TYPE, mode: "global", publicRecord: false, aliasSchemes: [] },
  { key: "html", mediaType: "text/html", mode: "global", publicRecord: false, aliasSchemes: [] },
  { key: "markdown", mediaType: "text/markdown", mode: "global", publicRecord: false, aliasSchemes: [] },
  { key: "text", mediaType: "text/plain", mode: "global", publicRecord: false, aliasSchemes: [] },
  { key: "gpx", mediaType: "application/gpx+xml", mode: "global", publicRecord: false, aliasSchemes: ["osm"] },
  { key: "bookmark", mediaType: "text/uri-list", mode: "global_override", publicRecord: false, aliasSchemes: ["https", "http"] },
  { key: "contact", mediaType: "text/vcard", mode: "personal", publicRecord: false, aliasSchemes: [] },
  // A marble is drawn from its record, a color and a seed (plans/12); each is someone's own.
  { key: "marble", mediaType: MARBLE_MEDIA_TYPE, mode: "personal", publicRecord: false, aliasSchemes: [] },
];

/** Types whose cover the owner's browser draws and uploads, because no server can draw them. */
export const DRAWN_COVERS = new Set([MARBLE_MEDIA_TYPE]);

const FALLBACK: EntityType = { key: "unknown", mediaType: "*/*", mode: "personal", publicRecord: false, aliasSchemes: [] };

export function typeFor(mediaType: string, subtype?: string | null): EntityType {
  const mt = mediaType.toLowerCase();
  const exact = TYPES.find((t) => t.mediaType === mt && (t.subtype ?? null) === (subtype ?? null));
  if (exact) return exact;
  const byMedia = TYPES.find((t) => t.mediaType === mt && !t.subtype);
  return byMedia ?? { ...FALLBACK, mediaType: mt };
}

export function typeByKey(key: string): EntityType | undefined {
  return TYPES.find((t) => t.key === key);
}

export function isJsonMediaType(mediaType: string): boolean {
  return mediaType === "application/json" || mediaType.endsWith("+json");
}
