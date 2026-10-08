import { decode as decodePng, convertIndexedToRgb } from "fast-png";
import decodeJpeg, { init as initJpeg } from "@jsquash/jpeg/decode";
import jpegWasm from "@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import decodeWebp, { init as initWebp } from "@jsquash/webp/decode";
import webpWasm from "@jsquash/webp/codec/dec/webp_dec.wasm";
import { GifReader } from "omggif";
import { rgbaToThumbHash } from "thumbhash";
import { probeImage, type ImageInfo } from "./probe";

// A preview's placeholder (plans/29): the image decoded once, scaled to
// 100 pixels or less on its long side, and kept as a ThumbHash of 17 to 25
// bytes, base64. JPEG and WebP decode with WebAssembly; each decode gets a
// fresh instance, so the memory one large image grows is let go with it
// rather than held by this Worker for every request after. PNG and GIF
// decode in plain JavaScript for the same reason. AVIF has no decoder
// here: it keeps its size and gets no hash.

/** Past this many pixels a decode would crowd the Worker's 128 MB; such images get no hash. */
export const MAX_HASH_PIXELS = 8_000_000;
const HASH_SIDE = 100;

// jSquash's init takes the compiled module first, though its types name only the options.
type WasmInit = (module: WebAssembly.Module) => Promise<void>;

// The WebAssembly decoders build their result as an ImageData, which Workers don't have.
if (typeof (globalThis as { ImageData?: unknown }).ImageData === "undefined") {
  (globalThis as { ImageData?: unknown }).ImageData = class {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    colorSpace = "srgb";
    constructor(a: Uint8ClampedArray | number, b: number, c?: number) {
      if (typeof a === "number") {
        this.width = a;
        this.height = b;
        this.data = new Uint8ClampedArray(a * b * 4);
      } else {
        this.data = a;
        this.width = b;
        this.height = c ?? a.length / 4 / b;
      }
    }
  };
}

export interface Hashed {
  hash: string | null;
  width: number;
  height: number;
}

/** Reads source pixel i into out as RGBA, 0 to 255. */
type Sampler = (i: number, out: Uint8Array) => void;

/** Box-filters the image down to at most HASH_SIDE on its long side, as RGBA. */
function shrink(width: number, height: number, sample: Sampler): { w: number; h: number; rgba: Uint8Array } {
  const scale = Math.min(1, HASH_SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const sum = new Float64Array(w * h * 4);
  const count = new Uint32Array(w * h);
  const px = new Uint8Array(4);
  for (let y = 0; y < height; y++) {
    const ty = Math.min(h - 1, Math.floor((y * h) / height));
    for (let x = 0; x < width; x++) {
      const t = ty * w + Math.min(w - 1, Math.floor((x * w) / width));
      sample(y * width + x, px);
      sum[t * 4] += px[0]!;
      sum[t * 4 + 1] += px[1]!;
      sum[t * 4 + 2] += px[2]!;
      sum[t * 4 + 3] += px[3]!;
      count[t]!++;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let t = 0; t < w * h; t++) for (let c = 0; c < 4; c++) rgba[t * 4 + c] = Math.round(sum[t * 4 + c]! / Math.max(1, count[t]!));
  return { w, h, rgba };
}

const rgbaSampler = (data: ArrayLike<number>): Sampler => (i, out) => {
  out[0] = data[i * 4]!;
  out[1] = data[i * 4 + 1]!;
  out[2] = data[i * 4 + 2]!;
  out[3] = data[i * 4 + 3]!;
};

function pngSampler(bytes: Uint8Array, info: ImageInfo): Sampler | null {
  const png = decodePng(bytes);
  if (png.width !== info.width || png.height !== info.height) return null;
  let data: ArrayLike<number> = png.data;
  let channels = png.channels;
  let shift = png.depth === 16 ? 8 : 0;
  if (png.palette) {
    data = convertIndexedToRgb(png);
    channels = data.length / (png.width * png.height);
    shift = 0;
  } else if (png.depth < 8) {
    return null;
  }
  return (i, out) => {
    const at = i * channels;
    const v = (k: number) => data[at + k]! >> shift;
    if (channels <= 2) {
      out[0] = out[1] = out[2] = v(0);
      out[3] = channels === 2 ? v(1) : 255;
    } else {
      out[0] = v(0);
      out[1] = v(1);
      out[2] = v(2);
      out[3] = channels === 4 ? v(3) : 255;
    }
  };
}

async function sampler(bytes: Uint8Array, info: ImageInfo): Promise<Sampler | null> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  switch (info.format) {
    case "jpeg": {
      await (initJpeg as unknown as WasmInit)(jpegWasm);
      const img = await decodeJpeg(buffer);
      return img.width === info.width && img.height === info.height ? rgbaSampler(img.data) : null;
    }
    case "webp": {
      await (initWebp as unknown as WasmInit)(webpWasm);
      const img = await decodeWebp(buffer);
      return img.width === info.width && img.height === info.height ? rgbaSampler(img.data) : null;
    }
    case "png":
      return pngSampler(bytes, info);
    case "gif": {
      // The first frame, drawn onto the logical screen.
      const gif = new GifReader(bytes);
      const pixels = new Uint8Array(gif.width * gif.height * 4);
      gif.decodeAndBlitFrameRGBA(0, pixels);
      return gif.width === info.width && gif.height === info.height ? rgbaSampler(pixels) : null;
    }
    default:
      return null;
  }
}

/**
 * The size and ThumbHash of an image's bytes. Null when the bytes are no
 * image this reads; a null hash when the image is too large or its format
 * has no decoder here, or the decode fails.
 */
export async function hashImage(bytes: Uint8Array): Promise<Hashed | null> {
  const info = probeImage(bytes);
  if (!info) return null;
  const size = { width: info.width, height: info.height };
  if (info.width * info.height > MAX_HASH_PIXELS) return { hash: null, ...size };
  try {
    const sample = await sampler(bytes, info);
    if (!sample) return { hash: null, ...size };
    const { w, h, rgba } = shrink(info.width, info.height, sample);
    const hash = rgbaToThumbHash(w, h, rgba);
    let bin = "";
    for (const b of hash) bin += String.fromCharCode(b);
    return { hash: btoa(bin), ...size };
  } catch {
    return { hash: null, ...size };
  }
}
