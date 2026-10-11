import { contactFromVCard } from "@menagerie/renderers/vcard";

// Former media types written as the vocabulary's bodies (plans/43, 5): an
// older client or agent that still writes a type's old form gets the new
// one stored, on POST /entities, on add_items with `entity`, and on
// replacing an item's thing. Rows stored before stay as they were; their
// renderers read both forms. One function per type, each a no-op for any
// other input.

const LD_JSON = "application/ld+json";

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
