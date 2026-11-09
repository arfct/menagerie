// The product's picture of a thing (plans/29): its ThumbHash as a
// placeholder, and an outside image loaded without a referrer.
import { thumbHashToAverageRGBA, thumbHashToDataURL } from "thumbhash";
import { el } from "./el.js";

/** What a ThumbHash paints, as the custom properties a stylesheet lays under the picture. */
export function placeholder(hash) {
  if (!hash) return null;
  try {
    const bytes = Uint8Array.from(atob(hash), (c) => c.charCodeAt(0));
    const { r, g, b } = thumbHashToAverageRGBA(bytes);
    return { "--placeholder-color": `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`, "--placeholder": `url(${thumbHashToDataURL(bytes)})` };
  } catch {
    return null;
  }
}

/** A box filled by the picture, cropped; the hash shows until it loads, and stays if it fails. */
export function cover(tag, src, hash) {
  const img = el("img", { alt: "", loading: "lazy", referrerpolicy: "no-referrer", src, onerror: () => img.remove() });
  const box = el(tag, img);
  for (const [k, v] of Object.entries(placeholder(hash) ?? {})) box.style.setProperty(k, v);
  return box;
}
