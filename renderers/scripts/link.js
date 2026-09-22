// The ephemeral link format, shared with itty-bitty: a URL fragment
// `#<title>/<data>` where data is a data URL whose bytes are deflate
// compressed and base64 encoded (`format=gz`), or one of the short schemes
// `r:` (application/ld+json), `h:` (text/html), `t:` (plain text, not
// compressed). Encoding and decoding both run in the client; a fragment
// never reaches a server. Works in browsers and in Workers.

const SHORT = {
  r: "application/ld+json;charset=utf-8;format=gz;base64",
  h: "text/html;charset=utf-8;format=gz;base64",
};

const enc = new TextEncoder();
const dec = new TextDecoder();

export function bytesToBase64(bytes) {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s);
}

export function base64ToBytes(b64) {
  const clean = b64.replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "");
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const blob = new Blob([bytes]);
  return new Uint8Array(await new Response(blob.stream().pipeThrough(stream)).arrayBuffer());
}

export async function deflate(bytes) {
  return pipe(bytes, new CompressionStream("deflate"));
}

export async function inflate(bytes) {
  try {
    return await pipe(bytes, new DecompressionStream("deflate"));
  } catch {
    return pipe(bytes, new DecompressionStream("gzip"));
  }
}

/** Title as itty-bitty writes it: spaces to underscores, then URI-encoded. */
export function encodeTitle(title) {
  return encodeURIComponent((title ?? "").trim().replace(/\s+/g, "_")).replace(/%2F/g, "/");
}

export function decodeTitle(s) {
  try {
    return decodeURIComponent(s).replace(/_/g, " ");
  } catch {
    return s;
  }
}

/**
 * Builds the fragment for bytes of a media type. Returns the string after
 * `#`, so the caller prefixes the render origin.
 */
export async function encodeLink({ title, mediaType, bytes, subtype }) {
  const compressed = await deflate(bytes);
  const b64 = bytesToBase64(compressed).replace(/=+$/, "");
  let data;
  if (mediaType === "application/ld+json" && !subtype) data = `r:${b64}`;
  else if (mediaType === "text/html") data = `h:${b64}`;
  else {
    const params = subtype ? `;subtype=${encodeURIComponent(subtype)}` : "";
    data = `data:${mediaType};charset=utf-8${params};format=gz;base64,${b64}`;
  }
  return `${encodeTitle(title)}/${data}`;
}

/** Parses a fragment (with or without `#`) into { title, mediaType, subtype, bytes }. */
export async function decodeLink(fragment) {
  let f = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  const slash = f.indexOf("/");
  const title = slash >= 0 ? decodeTitle(f.slice(0, slash)) : "";
  let data = slash >= 0 ? f.slice(slash + 1) : f;
  if (data.startsWith("?")) data = data.slice(1);

  let mediaType = "text/html";
  let subtype = null;
  let format = "gz";
  let payload;

  const short = /^([a-z]):(.*)$/s.exec(data);
  if (short && SHORT[short[1]]) {
    data = `data:${SHORT[short[1]]},${short[2]}`;
  } else if (short && short[1] === "t") {
    return { title, mediaType: "text/plain", subtype: null, bytes: enc.encode(decodeURIComponent(short[2])) };
  }
  if (data.startsWith("data:")) {
    const comma = data.indexOf(",");
    const head = data.slice(5, comma);
    payload = data.slice(comma + 1);
    const parts = head.split(";");
    mediaType = parts.shift() || "text/plain";
    const params = Object.fromEntries(parts.filter((p) => p.includes("=")).map((p) => p.split("=")));
    const isBase64 = parts.includes("base64");
    format = params.format ?? (isBase64 ? "base64" : "none");
    if (params.subtype) subtype = decodeURIComponent(params.subtype);
    if (!isBase64) return { title, mediaType, subtype, bytes: enc.encode(decodeURIComponent(payload)) };
  } else {
    // Bare base64: itty-bitty's original form, an HTML body.
    payload = data;
    format = payload.startsWith("XQA") ? "lzma" : "gz";
  }
  let bytes = base64ToBytes(payload);
  if (format === "gz") bytes = await inflate(bytes);
  else if (format === "lzma") throw new Error("LZMA links from the first itty-bitty are not supported here");
  return { title, mediaType, subtype, bytes };
}

export function textOf(bytes) {
  return dec.decode(bytes);
}
