import { useEffect, useState, type CSSProperties } from "react";
import { thumbHashToAverageRGBA, thumbHashToDataURL } from "thumbhash";

// The placeholder a preview's ThumbHash draws (plans/27). The server and the
// first client render paint the hash's average color, which costs nothing
// and matches on both sides; after mount the blurred picture replaces it.
// Both sit at half strength over the surface, so a placeholder reads as a
// tint of the picture rather than a picture. Pictures are cached by hash,
// so a grid of forty decodes each hash once.

const pictures = new Map<string, string>();

function bytesOf(hash: string): Uint8Array | null {
  try {
    const bin = atob(hash);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function averageOf(hash: string): string | null {
  const bytes = bytesOf(hash);
  if (!bytes) return null;
  try {
    const { r, g, b } = thumbHashToAverageRGBA(bytes);
    return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;
  } catch {
    return null;
  }
}

function pictureOf(hash: string): string | null {
  const hit = pictures.get(hash);
  if (hit) return hit;
  const bytes = bytesOf(hash);
  if (!bytes) return null;
  try {
    const url = thumbHashToDataURL(bytes);
    pictures.set(hash, url);
    return url;
  } catch {
    return null;
  }
}

/**
 * What a preview's hash paints, as custom properties the stylesheet lays
 * under the picture at half strength (plans/27): its average color at
 * first, then its blurred picture.
 */
export function usePlaceholder(hash: string | null | undefined): CSSProperties {
  const [picture, setPicture] = useState<string | null>(() => (hash ? (pictures.get(hash) ?? null) : null));
  useEffect(() => {
    setPicture(hash ? pictureOf(hash) : null);
  }, [hash]);
  if (!hash) return {};
  const color = averageOf(hash);
  return {
    ...(color ? { "--placeholder-color": color } : {}),
    ...(picture ? { "--placeholder": `url(${picture})` } : {}),
  } as CSSProperties;
}
