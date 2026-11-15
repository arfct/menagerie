import { MARBLE_MEDIA_TYPE } from "@menagerie/renderers/marble";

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

}

export const LIST_MEDIA_TYPE = "application/vnd.menagerie+json";
export const LD_JSON = "application/ld+json";
export const COLORS_MEDIA_TYPE = "text/vnd.menagerie.colors";
export { MARBLE_MEDIA_TYPE };

export const TYPES: EntityType[] = [
  { key: "list", mediaType: LIST_MEDIA_TYPE, mode: "unique", publicRecord: false },
  { key: "place", mediaType: LD_JSON, subtype: "Place", mode: "global", publicRecord: true },
  { key: "recipe", mediaType: LD_JSON, subtype: "Recipe", mode: "global_override", publicRecord: false },
  { key: "product", mediaType: LD_JSON, subtype: "Product", mode: "global_override", publicRecord: true },
  { key: "app", mediaType: LD_JSON, subtype: "SoftwareApplication", mode: "global_override", publicRecord: true },
  { key: "film", mediaType: LD_JSON, subtype: "Movie", mode: "global", publicRecord: true },
  { key: "album", mediaType: LD_JSON, subtype: "MusicAlbum", mode: "global", publicRecord: true },
  { key: "track", mediaType: LD_JSON, subtype: "MusicRecording", mode: "global", publicRecord: true },
  { key: "book", mediaType: LD_JSON, subtype: "Book", mode: "global_override", publicRecord: true },
  // A web page as a thing (plans/42): the page's own metadata, identified by its canonical URL.
  { key: "page", mediaType: LD_JSON, subtype: "WebPage", mode: "global_override", publicRecord: false },
  { key: "colors", mediaType: COLORS_MEDIA_TYPE, mode: "global", publicRecord: false },
  // Palettes, marbles, and prompts as JSON-LD (plans/43), stored as their former media types were; the former lines stay for old rows.
  { key: "palette", mediaType: LD_JSON, subtype: "Palette", mode: "global", publicRecord: false },
  { key: "marble", mediaType: LD_JSON, subtype: "Marble", mode: "personal", publicRecord: false },
  { key: "prompt", mediaType: LD_JSON, subtype: "Prompt", mode: "personal", publicRecord: false },
  // What a person writes (markdown, text, HTML, prompts, configs) is theirs (plans/62, 1.7): two people's identical bytes are two rows.
  { key: "html", mediaType: "text/html", mode: "personal", publicRecord: false },
  // A font is its file (plans/42): the same bytes saved by two people are one thing.
  { key: "font", mediaType: "font/ttf", mode: "global", publicRecord: false },
  { key: "font", mediaType: "font/otf", mode: "global", publicRecord: false },
  { key: "font", mediaType: "font/woff", mode: "global", publicRecord: false },
  { key: "font", mediaType: "font/woff2", mode: "global", publicRecord: false },
  { key: "markdown", mediaType: "text/markdown", mode: "personal", publicRecord: false },
  // Prompts, configs, keyboards, mail filters, and searches (plans/42): text a person could paste elsewhere, identified by its hash.
  { key: "prompt", mediaType: "text/vnd.menagerie.prompt", mode: "personal", publicRecord: false },
  { key: "shell", mediaType: "text/x-shellscript", mode: "personal", publicRecord: false },
  { key: "sh", mediaType: "application/x-sh", mode: "personal", publicRecord: false },
  { key: "toml", mediaType: "application/toml", mode: "personal", publicRecord: false },
  { key: "yaml", mediaType: "application/yaml", mode: "personal", publicRecord: false },
  { key: "yaml-text", mediaType: "text/x-yaml", mode: "personal", publicRecord: false },
  { key: "ini", mediaType: "application/x-ini", mode: "personal", publicRecord: false },
  { key: "css", mediaType: "text/css", mode: "personal", publicRecord: false },
  { key: "keyboard", mediaType: "application/vnd.menagerie.keyboard+json", mode: "personal", publicRecord: false },
  { key: "atom", mediaType: "application/atom+xml", mode: "personal", publicRecord: false },
  { key: "opensearch", mediaType: "application/opensearchdescription+xml", mode: "personal", publicRecord: false },
  { key: "text", mediaType: "text/plain", mode: "personal", publicRecord: false },
  { key: "gpx", mediaType: "application/gpx+xml", mode: "global", publicRecord: false },
  { key: "bookmark", mediaType: "text/uri-list", mode: "global_override", publicRecord: false },
  { key: "contact", mediaType: "text/vcard", mode: "personal", publicRecord: false },
  // A marble is drawn from its record, a color and a seed (plans/12); each is someone's own.
  { key: "marble", mediaType: MARBLE_MEDIA_TYPE, mode: "personal", publicRecord: false },
  // A contact is someone's own record of a person, never shared or merged with a public Person (plans/43).
  { key: "contact", mediaType: LD_JSON, subtype: "Contact", mode: "personal", publicRecord: false },
  // A person is a public figure, one shared record per Wikidata or IMDb id (plans/58). A user's profile is a Person row too, scoped to the user's id (ensureProfile): the one-record rule holds in scope '' only, so no profile meets a public figure.
  { key: "person", mediaType: LD_JSON, subtype: "Person", mode: "global", publicRecord: true },
  // A typeface is a public record of a family, found by its specimen page or Google Fonts name (plans/43).
  { key: "typeface", mediaType: LD_JSON, subtype: "Typeface", mode: "global_override", publicRecord: true },
  // A route is a link to the page that keeps the track (plans/43).
  { key: "route", mediaType: LD_JSON, subtype: "Route", mode: "global_override", publicRecord: false },
  { key: "dream-cast", mediaType: LD_JSON, subtype: "DreamCast", mode: "personal", publicRecord: false },
];

const FALLBACK: EntityType = { key: "unknown", mediaType: "*/*", mode: "personal", publicRecord: false };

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

/** Types whose body rides on the entity in listings: JSON, which a row's describe() reads, and GPX, which a collection's map draws from its items (plans/42, 5). */
export function carriesBody(mediaType: string): boolean {
  return isJsonMediaType(mediaType) || mediaType === "application/gpx+xml";
}
