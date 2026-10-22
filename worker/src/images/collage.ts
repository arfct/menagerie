// Google's composite images (plans/50; docs/sources/google-share-links.md):
// a Knowledge Graph link preview's picture is drawn on request by
// dimg-pa.googleapis.com/ic/{payload}.png, where the payload is URL-safe
// base64 of a protobuf naming the thumbnails it tiles (field 1, repeated),
// the layout (field 2), the height and width (fields 4 and 5), and the
// background (field 6). Read from the URL alone, it says the picture is a
// matrix of other pictures, which ones, and its true size, which the page's
// own og:image:width and twitter:image:width often get wrong.

export interface Composite {
  /** The tiled thumbnails, in order: left to right, top to bottom. */
  cells: string[];
  /** Google's layout number; 4 tiles up to four in a 2x2 matrix. */
  layout: number | null;
  width: number | null;
  height: number | null;
  /** Rows and columns, when the layout and cell count say: 2 by 2 for four cells in layout 4. */
  grid: { rows: number; cols: number } | null;
}

function base64UrlBytes(s: string): Uint8Array | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** The fields of a flat protobuf message: each field's bytes or varints, in order. Null when it doesn't parse. */
function protoFields(b: Uint8Array): Map<number, (Uint8Array | number)[]> | null {
  const out = new Map<number, (Uint8Array | number)[]>();
  let i = 0;
  const varint = (): number | null => {
    let v = 0;
    let shift = 0;
    while (i < b.length) {
      const c = b[i++]!;
      v += (c & 0x7f) * 2 ** shift;
      if (c < 0x80) return v;
      shift += 7;
      if (shift > 49) return null;
    }
    return null;
  };
  while (i < b.length) {
    const key = varint();
    if (key === null) return null;
    const field = Math.floor(key / 8);
    const wire = key % 8;
    let value: Uint8Array | number;
    if (wire === 0) {
      const v = varint();
      if (v === null) return null;
      value = v;
    } else if (wire === 2) {
      const n = varint();
      if (n === null || i + n > b.length) return null;
      value = b.subarray(i, i + n);
      i += n;
    } else return null;
    out.set(field, [...(out.get(field) ?? []), value]);
  }
  return out;
}

/** A Google composite image's tiles, layout, and size, from its URL; null for any other image. */
export function googleComposite(url: string | null | undefined): Composite | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== "dimg-pa.googleapis.com") return null;
  const m = /^\/ic\/([A-Za-z0-9_-]+=*)\.(?:png|jpe?g|webp)$/.exec(u.pathname);
  const bytes = m ? base64UrlBytes(m[1]!.replace(/=+$/, "")) : null;
  const fields = bytes ? protoFields(bytes) : null;
  if (!fields) return null;
  const text = (v: Uint8Array | number) => (typeof v === "number" ? null : new TextDecoder().decode(v));
  const cells = (fields.get(1) ?? []).map(text).filter((s): s is string => Boolean(s && /^https:\/\//.test(s)));
  const num = (f: number) => {
    const v = fields.get(f)?.[0];
    return typeof v === "number" ? v : null;
  };
  const layout = num(2);
  // Layout 4 tiles the first four in two rows of two; fewer than four don't make a matrix.
  const grid = layout === 4 && cells.length >= 4 ? { rows: 2, cols: 2 } : null;
  return { cells, layout, width: num(5), height: num(4), grid };
}
