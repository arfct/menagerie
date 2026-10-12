import { contactFromVCard } from "@menagerie/renderers/vcard";
import { MARBLE_MEDIA_TYPE, marbleBody, marbleName, readMarble } from "@menagerie/renderers/marble";
import { normalizeColorValue, paletteBody, paletteOf, parseColors } from "@menagerie/renderers/palette";
import { PROMPT_MEDIA_TYPE, promptFromMarkdown } from "@menagerie/renderers/prompt";
import { normalizePalette } from "../resolvers/colors";

// Former media types become JSON-LD on write (plans/43, step 5). Palettes,
// marbles, and prompts were stored as Menagerie's own formats; an older
// client or agent that still writes one gets the JSON-LD body the product
// writes now, read with the same functions the renderers draw with. Stored
// old rows are not touched and keep drawing. Pure: the store calls these.

const LD_JSON = "application/ld+json";
const COLORS_MEDIA_TYPE = "text/vnd.menagerie.colors";

/** Each former media type and the class it became. */
export const FORMER_MEDIA_TYPES: Record<string, string> = {
  [COLORS_MEDIA_TYPE]: "Palette",
  [MARBLE_MEDIA_TYPE]: "Marble",
  [PROMPT_MEDIA_TYPE]: "Prompt",
};

export interface Converted {
  mediaType: string;
  subtype: string;
  /** The JSON-LD body, before the store canonicalizes it. */
  body: Record<string, unknown>;
}

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const bare = (v: unknown): string | null => (typeof v === "string" ? v.replace(/^(artifact:|schema:|https:\/\/types\.artifact\.com\/|https?:\/\/schema\.org\/)/, "") : null);

/** A node's class: its `@type`, the first when it names several, without a prefix. */
export function classOf(node: unknown): string | null {
  if (!isNode(node)) return null;
  const t = node["@type"];
  return bare(Array.isArray(t) ? t[0] : t);
}

/** The text as a JSON-LD node of the class, when it already is one (an editor's draft sent under the former media type). */
function alreadyNode(text: string, cls: string): Node | null {
  if (!text.trimStart().startsWith("{")) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return classOf(parsed) === cls ? (parsed as Node) : null;
  } catch {
    return null;
  }
}

/** A former palette, one color per line or any form the paste resolver takes, as a Palette. */
export function paletteFromText(text: string): Node {
  return paletteBody(parseColors(normalizePalette(text)));
}

/** A former marble record as a Marble, or why it is not a marble. */
export function marbleFromRecord(text: string): { body: Node } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "Body is not JSON" };
  }
  const r = readMarble(parsed);
  return "error" in r ? r : { body: marbleBody(r.spec, r.name) };
}

/** A former prompt, markdown with front matter, as a Prompt. */
export function promptFromText(text: string): Node {
  return promptFromMarkdown(text);
}

const CONVERTERS: Record<string, (text: string) => { body: Node } | { error: string }> = {
  Palette: (text) => ({ body: paletteFromText(text) }),
  Marble: marbleFromRecord,
  Prompt: (text) => ({ body: promptFromText(text) }),
};

/** The class a former media type became, or null. */
export function formerClass(mediaType: string): string | null {
  return FORMER_MEDIA_TYPES[mediaType.split(";")[0]!.trim().toLowerCase()] ?? null;
}

/**
 * The JSON-LD form of a body written as a former media type; null for any
 * other media type. A body that is already the JSON-LD node is kept as it is.
 */
export function convertFormer(mediaType: string, text: string): Converted | { error: string } | null {
  const cls = formerClass(mediaType);
  if (!cls) return null;
  const node = alreadyNode(text, cls);
  const r = node ? { body: node } : CONVERTERS[cls]!(text);
  return "error" in r ? r : { mediaType: LD_JSON, subtype: cls, body: r.body };
}

/**
 * A JSON-LD node of these classes in the store's normal form, so the same
 * thing hashes the same however it was written: a palette's colors keep
 * their order and their values, with spaces and hex case made regular and
 * names trimmed, as the former list was; a marble that reads is written as
 * the maker writes it. Anything else is returned unchanged.
 */
export function normalizeArtifact(cls: string | null, value: unknown): unknown {
  if (!isNode(value)) return value;
  if (cls === "Palette" && Array.isArray(value.colors)) {
    return {
      ...value,
      colors: value.colors.map((c) => {
        if (!isNode(c) || typeof c.colorValue !== "string") return c;
        const { name, ...rest } = c;
        const trimmed = typeof name === "string" ? name.trim() : name;
        return { ...rest, colorValue: normalizeColorValue(c.colorValue), ...(trimmed ? { name: trimmed } : {}) };
      }),
    };
  }
  if (cls === "Marble") {
    const r = readMarble(value);
    return "error" in r ? value : { ...value, ...marbleBody(r.spec, r.name) };
  }
  return value;
}

/** The title a thing of these classes gets when the writer gives none: the body's name, and for a marble without one, its color and style. */
export function defaultTitle(mediaType: string, subtype: string | null, body: string): string | null {
  if (mediaType !== LD_JSON || !subtype || !(subtype in CONVERTERS)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isNode(parsed)) return null;
  const name = Array.isArray(parsed.name) ? parsed.name[0] : parsed.name;
  if (typeof name === "string" && name.trim()) return name.trim();
  if (subtype === "Marble") {
    const r = readMarble(parsed);
    return "error" in r ? null : marbleName(r.spec);
  }
  return subtype === "Palette" ? paletteBody(paletteOf(parsed).colors).name : null;
}

// Former media types written as the vocabulary's bodies (plans/43, 5): an
// older client or agent that still writes a type's old form gets the new
// one stored, on POST /entities, on add_items with `entity`, and on
// replacing an item's thing. Rows stored before stay as they were; their
// renderers read both forms. One function per type, each a no-op for any
// other input.

/** What a write carries, as the entity routes take it. */
interface Written {
  media_type: string;
  subtype?: string | null;
  body?: string;
  bytes_base64?: string;
  title?: string | null;
}

const mediaTypeOf = (input: Written) => input.media_type.split(";")[0]!.trim().toLowerCase();

/** The write's bytes as text: the body, or the base64 bytes decoded as UTF-8; null when neither reads. */
function textOf(input: Written): string | null {
  if (input.body !== undefined) return input.body;
  if (input.bytes_base64 === undefined) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(input.bytes_base64), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** A vCard as the Contact the vocabulary stores (renderers/src/vcard.js reads it); null when the text holds no named card. */
export function contactFromVcard(text: string): Record<string, unknown> | null {
  return contactFromVCard(text);
}

/**
 * A text/vcard write as an application/ld+json;Contact write, titled by the
 * card's name when the write has no title; any other write, or a vCard
 * with no name to keep, unchanged.
 */
export function contactInput<T extends Written>(input: T): T {
  const mt = mediaTypeOf(input);
  if (mt !== "text/vcard" && mt !== "text/x-vcard") return input;
  const text = textOf(input);
  const contact = text === null ? null : contactFromVcard(text);
  if (!contact) return input;
  const { bytes_base64: _bytes, ...rest } = input;
  return { ...rest, media_type: LD_JSON, subtype: "Contact", body: JSON.stringify(contact), title: input.title ?? (contact.name as string) } as T;
}
