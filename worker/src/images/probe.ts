// What an image is, read from its first bytes (plans/27, The fetch): the
// format from its signature rather than the server's word for it, and the
// size from its header, so an image too large to decode is turned away
// before any pixels are allocated.

export type ImageFormat = "jpeg" | "png" | "gif" | "webp" | "avif";

export interface ImageInfo {
  format: ImageFormat;
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
const u16be = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u16le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u24le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);
const u32be = (b: Uint8Array, at: number) => ((b[at]! << 24) >>> 0) + ((b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!);

/** The format the bytes start with, or null for anything that isn't one of the five. */
export function formatOf(b: Uint8Array): ImageFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, "PNG\r\n\x1a\n")) return "png";
  if (b.length >= 6 && (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a"))) return "gif";
  if (b.length >= 12 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "webp";
  if (b.length >= 12 && ascii(b, 4, "ftyp") && (ascii(b, 8, "avif") || ascii(b, 8, "avis"))) return "avif";
  return null;
}

/** The JPEG frame size, from the first start-of-frame marker. */
function jpegSize(b: Uint8Array): [number, number] | null {
  let at = 2;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    // SOF0 through SOF15, less DHT (C4), JPG (C8), and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return [u16be(b, at + 7), u16be(b, at + 5)];
    at += 2 + u16be(b, at + 2);
  }
  return null;
}

function webpSize(b: Uint8Array): [number, number] | null {
  if (b.length < 30) return null;
  if (ascii(b, 12, "VP8 ")) return [u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff];
  if (ascii(b, 12, "VP8L")) {
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (ascii(b, 12, "VP8X")) return [u24le(b, 24) + 1, u24le(b, 27) + 1];
  return null;
}

/** AVIF's size is in its ispe property; the first one is the primary image's in practice. */
function avifSize(b: Uint8Array): [number, number] | null {
  const end = Math.min(b.length - 16, 64 * 1024);
  for (let at = 0; at < end; at++) if (ascii(b, at, "ispe")) return [u32be(b, at + 8), u32be(b, at + 12)];
  return null;
}

/** The format and size, or null when the bytes are no image this reads or name no size. */
export function probeImage(b: Uint8Array): ImageInfo | null {
  const format = formatOf(b);
  if (!format) return null;
  const size =
    format === "jpeg" ? jpegSize(b)
    : format === "png" ? (b.length >= 24 && ascii(b, 12, "IHDR") ? [u32be(b, 16), u32be(b, 20)] as [number, number] : null)
    : format === "gif" ? (b.length >= 10 ? [u16le(b, 6), u16le(b, 8)] as [number, number] : null)
    : format === "webp" ? webpSize(b)
    : avifSize(b);
  if (!size || size[0] <= 0 || size[1] <= 0) return null;
  return { format, width: size[0], height: size[1] };
}
