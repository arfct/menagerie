// What a dropped file is, by its extension and, for the two ambiguous ones,
// a look at its text (plans/42): an .xml is a mail filter export when it is
// an Atom feed with Gmail's apps: namespace and a search when its root is
// an OpenSearch description; a .json is a keyboard layout when it is a
// keyboard-layout-editor array of rows. Pure, so it tests without a File.

export const BY_EXT: Record<string, string> = {
  md: "text/markdown", markdown: "text/markdown", txt: "text/plain", json: "application/json", geojson: "application/geo+json", gpx: "application/gpx+xml", html: "text/html", htm: "text/html",
  sh: "text/x-shellscript", bash: "text/x-shellscript", zsh: "text/x-shellscript", toml: "application/toml", yaml: "application/yaml", yml: "application/yaml", ini: "application/x-ini", css: "text/css", xml: "application/xml",
  vcf: "text/vcard",
};
/** Binary files saved as their bytes, like photos: fonts by extension, since browsers name their types unevenly. */
export const BYTES_BY_EXT: Record<string, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
/** The extensions the file picker offers, with their dot. */
export const ACCEPT = `image/*,${[...Object.keys(BY_EXT), ...Object.keys(BYTES_BY_EXT)].map((e) => `.${e}`).join(",")},text/*`;
export const TEXT_TYPES = new Set(Object.values(BY_EXT));

/** The media type a binary file is kept as by its extension, or null. */
export function bytesType(name: string): string | null {
  return BYTES_BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** A JSON value that is a keyboard-layout-editor array: rows of keys, with an optional metadata object first. */
function isKle(data: unknown): boolean {
  if (!Array.isArray(data) || data.length === 0) return false;
  const rows = data.filter((r) => Array.isArray(r));
  return rows.length > 0 && rows.length >= data.length - 1 && rows.some((r: unknown[]) => r.some((k) => typeof k === "string"));
}

/** The media type the file's text says it is, when the extension alone does not; else the extension's type. */
export function sniffText(type: string, text: string): string {
  if (type === "application/xml") {
    const head = text.slice(0, 4000);
    if (/<OpenSearchDescription[\s>]/i.test(head)) return "application/opensearchdescription+xml";
    if (/<feed[\s>]/.test(head) && /xmlns:apps=|<apps:/.test(text)) return "application/atom+xml";
    return "text/plain";
  }
  if (type === "application/json") {
    try {
      const data = JSON.parse(text) as unknown;
      if (isKle(data)) return "application/vnd.menagerie.keyboard+json";
      if (data && typeof data === "object" && "layout" in data && isKle((data as { layout: unknown }).layout)) return "application/vnd.menagerie.keyboard+json";
    } catch {
      // Not JSON after all; it stays what the extension said and the API answers.
    }
  }
  return type;
}

/** The media type a file is read as: the extension's, else the browser's, text types only; null when it is not text the product keeps. */
export function textType(name: string, mime: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = BY_EXT[ext] ?? mime;
  if (TEXT_TYPES.has(type)) return type;
  if (type.startsWith("text/")) return "text/plain";
  return null;
}
