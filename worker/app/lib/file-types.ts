// What a dropped file is, by its extension (plans/42, plans/43). The Add
// flow keeps what a person writes or keeps as a document (notes, data, a
// small site, a contact card to import) and photos. Fonts and routes are
// saved as links to the pages that keep them, and the file-only types
// (configs, keyboard layouts, mail filters, search descriptions) are not
// offered: their renderers stay registered, so things saved before still
// draw, and agents may still write them. Any other text file is kept as
// plain text. Pure, so it tests without a File.

export const BY_EXT: Record<string, string> = {
  md: "text/markdown", markdown: "text/markdown", txt: "text/plain", json: "application/json", geojson: "application/geo+json", html: "text/html", htm: "text/html",
  // A contact card is imported: the server reads it into a Contact (plans/43).
  vcf: "text/vcard",
};
/** The extensions the file picker offers, with their dot. */
export const ACCEPT = `image/*,${Object.keys(BY_EXT).map((e) => `.${e}`).join(",")},text/*`;
export const TEXT_TYPES = new Set(Object.values(BY_EXT));

/** The media type a file is read as: the extension's, else the browser's; any other text is plain text; null when it is not text the product keeps. */
export function textType(name: string, mime: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = BY_EXT[ext] ?? mime;
  if (TEXT_TYPES.has(type)) return type;
  if (type.startsWith("text/")) return "text/plain";
  return null;
}
